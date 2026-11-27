import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ExecutionService } from './execution.service';
import { ACTIVE_STATUSES, LIVE_STATUSES, PRODUCING_STATUSES } from './terminal.options';

const READY_MATERIAL = ['AVAILABLE', 'RESERVED', 'ALLOCATED'];
const CLOSED_WO = ['Completed', 'Cancelled'];
const seconds = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));

const woContext = {
  select: {
    id: true,
    workOrderNo: true,
    workOrderType: true,
    priority: true,
    plannedStart: true,
    plannedEnd: true,
    plannedQty: true,
    status: true,
    uom: { select: { uomCode: true } },
    product: { select: { productCode: true } },
    plant: { select: { unitName: true } },
    line: { select: { unitName: true } },
    productionOrder: { select: { orderNo: true } },
  },
};
type Wo = Prisma.PlannedWorkOrderGetPayload<typeof woContext>;

const jobInclude = {
  workOrder: woContext,
  operation: { select: { sequence: true, operationName: true, plannedQty: true, plannedEnd: true } },
  machine: { select: { equipmentCode: true } },
  terminal: { select: { terminalCode: true, workCenter: { select: { unitName: true } } } },
  sessions: { orderBy: { scanIn: 'asc' as const } },
  events: { orderBy: { id: 'asc' as const } },
};
type Job = Prisma.TerminalJobGetPayload<{ include: typeof jobInclude }>;

const opLabel = (o: { sequence: number; operationName: string }) => `${o.sequence} - ${o.operationName}`;
const output = (j: { sessions: { outputQty: Prisma.Decimal }[] }) => j.sessions.reduce((n, s) => n + Number(s.outputQty), 0);

// The columns every view can be filtered by.
const context = (w: Wo) => ({
  woNo: w.workOrderNo,
  productionOrder: w.productionOrder.orderNo,
  product: w.product.productCode,
  type: w.workOrderType,
  plant: w.plant.unitName,
  line: w.line.unitName,
  plannedStart: w.plannedStart,
  priority: w.priority,
});

// Shop Floor Monitoring: a live read across what the other Execution pages
// record. It writes nothing of its own.
@Injectable()
export class ShopFloorService {
  constructor(
    private prisma: PrismaService,
    private execution: ExecutionService,
  ) {}

  private liveJobs() {
    return this.prisma.terminalJob.findMany({
      where: { status: { in: LIVE_STATUSES } },
      include: jobInclude,
      orderBy: { id: 'desc' },
    });
  }

  private jobState(j: { status: string; pauseReason: string | null }) {
    if (j.status === 'PAUSED' && j.pauseReason === 'WAITING') return 'WAITING';
    return j.status;
  }

  // Plant and line for a station with nothing running, read off the tree:
  // company, plant, area, line, work centre.
  private async tree() {
    const units = await this.prisma.organizationUnit.findMany({ select: { id: true, unitName: true, parentId: true } });
    const byId = new Map(units.map((u) => [u.id, u]));
    return (id: number | null) => {
      const chain: { unitName: string }[] = [];
      for (let u = id ? byId.get(id) : undefined; u; u = u.parentId ? byId.get(u.parentId) : undefined) chain.unshift(u);
      return { plant: chain[1]?.unitName ?? null, line: chain[3]?.unitName ?? null };
    };
  }

  async stations() {
    const [terminals, jobs, place] = await Promise.all([
      this.prisma.operatorTerminal.findMany({ where: { isActive: true }, include: { workCenter: { select: { unitName: true } } }, orderBy: { terminalCode: 'asc' } }),
      this.liveJobs(),
      this.tree(),
    ]);
    return terminals.map((t) => {
      const mine = jobs.filter((j) => j.terminalId === t.id);
      const job = mine.find((j) => ACTIVE_STATUSES.includes(j.status)) ?? mine[0];
      const last = job?.events[job.events.length - 1]?.createdAt ?? null;
      return {
        id: t.id,
        ...(job ? context(job.workOrder) : {}),
        ...place(t.workCenterId),
        workCenter: t.workCenter?.unitName ?? null,
        station: t.terminalCode,
        status: job ? this.jobState(job) : 'IDLE',
        updatedAt: last,
      };
    });
  }

  async resources() {
    const [equipment, jobs] = await Promise.all([
      this.prisma.equipment.findMany({
        select: { id: true, assetType: true, equipmentCode: true, status: true, parentId: true, organizationUnit: { select: { unitName: true } } },
        orderBy: { equipmentCode: 'asc' },
      }),
      this.liveJobs(),
    ]);
    return equipment.map((e) => {
      const machineId = e.assetType === 'Machine' ? e.id : e.parentId;
      const job = jobs.find((j) => j.machineId === machineId && j.machineId);
      const open = job?.sessions.find((s) => !s.scanOut);
      const down = ['Breakdown', 'Down', 'Maintenance', 'Inactive'].includes(e.status);
      return {
        id: e.id,
        ...(job ? context(job.workOrder) : {}),
        resourceType: e.assetType.toUpperCase(),
        resource: e.equipmentCode,
        workCenter: job?.terminal.workCenter?.unitName ?? e.organizationUnit?.unitName ?? null,
        currentWo: job?.workOrder.workOrderNo ?? null,
        status: down ? e.status.toUpperCase() : job ? this.jobState(job) : 'IDLE',
        since: open?.scanIn ?? job?.startedAt ?? null,
        updatedAt: job?.events[job.events.length - 1]?.createdAt ?? null,
      };
    });
  }

  // Whoever is on a job now, or was when it stopped. There is no shift roster
  // to say who else is free.
  async operators() {
    const jobs = await this.liveJobs();
    return jobs.flatMap((j) => {
      const session = j.sessions.find((s) => !s.scanOut) ?? j.sessions[j.sessions.length - 1];
      if (!session) return [];
      return [
        {
          id: session.id,
          ...context(j.workOrder),
          operator: session.workerName,
          terminal: j.terminal.terminalCode,
          operation: opLabel(j.operation),
          status: PRODUCING_STATUSES.includes(j.status) || ACTIVE_STATUSES.includes(j.status) ? 'WORKING' : this.jobState(j),
          since: session.scanOut ?? session.scanIn,
        },
      ];
    });
  }

  async wip() {
    const units = await this.prisma.wipUnit.findMany({
      where: { status: { not: 'MERGED' }, qty: { gt: 0 } },
      include: { workOrder: woContext, operation: { select: { sequence: true, operationName: true } } },
      orderBy: { id: 'desc' },
    });
    return units.map((u) => ({
      id: u.id,
      ...context(u.workOrder),
      wipNo: u.wipNo,
      operation: opLabel(u.operation),
      location: u.location,
      quantity: `${Number(u.qty)}${u.uomCode ? ` ${u.uomCode}` : ''}`,
      status: u.status,
      updatedAt: u.updatedAt,
    }));
  }

  async materialReadiness() {
    const rows = await this.prisma.materialRequirement.findMany({
      where: { workOrder: { status: { notIn: CLOSED_WO } } },
      include: { workOrder: woContext, operation: { select: { sequence: true, operationName: true } } },
    });
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = `${r.workOrderId}-${r.operationId}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    return [...groups.entries()].map(([id, list]) => {
      const ready = list.filter((r) => READY_MATERIAL.includes(r.readiness)).length;
      const shortage = list.length - ready;
      return {
        id,
        ...context(list[0].workOrder),
        operation: list[0].operation ? opLabel(list[0].operation) : null,
        requirements: list.length,
        ready,
        shortage,
        status: shortage ? 'SHORTAGE' : 'READY',
      };
    });
  }

  private openOrders() {
    return this.prisma.plannedWorkOrder.findMany({
      where: { status: { notIn: [...CLOSED_WO, 'Draft', 'Rejected'] } },
      select: {
        ...woContext.select,
        operations: {
          orderBy: { sequence: 'asc' },
          select: {
            id: true,
            sequence: true,
            operationName: true,
            plannedQty: true,
            plannedEnd: true,
            terminalJobs: { where: { jobType: 'STANDARD' }, select: { jobNo: true, status: true, startedAt: true, sessions: { select: { outputQty: true } } } },
          },
        },
      },
      orderBy: { plannedStart: 'asc' },
    });
  }

  async workOrderProgress() {
    const orders = await this.openOrders();
    return orders.map((w) => {
      // A unit is only finished when the last operation that reached it is.
      const started = w.operations.filter((o) => o.terminalJobs.length);
      const current = started[started.length - 1] ?? w.operations[0];
      const completed = current?.terminalJobs[0] ? output(current.terminalJobs[0]) : 0;
      const planned = Number(w.plannedQty);
      return {
        id: w.id,
        ...context(w),
        plannedQty: planned,
        completed,
        remaining: Math.max(0, planned - completed),
        completion: planned > 0 ? Math.round((completed / planned) * 100) : 0,
        currentOperation: current?.operationName ?? null,
        expectedCompletion: w.plannedEnd,
        status: w.status,
      };
    });
  }

  async operationProgress() {
    const orders = await this.openOrders();
    return orders.flatMap((w) =>
      w.operations.map((o) => {
        const job = o.terminalJobs[0];
        const planned = Number(o.plannedQty);
        const actual = job ? output(job) : 0;
        return {
          id: o.id,
          ...context(w),
          operation: opLabel(o),
          executionNo: job?.jobNo ?? null,
          planned,
          actual,
          completion: planned > 0 ? Math.round((actual / planned) * 100) : 0,
          start: job?.startedAt ?? null,
          estEnd: o.plannedEnd,
          status: job?.status ?? 'WAITING',
        };
      }),
    );
  }

  async quantities() {
    const jobs = await this.liveJobs();
    const now = new Date();
    return jobs.map((j) => {
      const losses = this.execution.losses(j);
      return {
        id: j.id,
        ...context(j.workOrder),
        workCenter: j.terminal.workCenter?.unitName ?? null,
        target: Number(j.reworkQty ?? j.operation.plannedQty),
        good: output(j),
        reject: losses.reduce((n, l) => n + l.rejectQty, 0),
        scrap: losses.reduce((n, l) => n + l.scrapQty, 0),
        snapshot: now,
        status: j.status,
      };
    });
  }

  // Stoppages open right now.
  async downtimes() {
    const events = await this.prisma.terminalEvent.findMany({
      where: { status: 'OPEN', eventType: { in: ['DOWNTIME', 'WAITING', 'BREAK'] } },
      include: { job: { include: { machine: { select: { equipmentCode: true } } } }, workOrder: woContext },
      orderBy: { id: 'desc' },
    });
    const now = new Date();
    return events.map((e) => ({
      id: e.id,
      ...(e.workOrder ? context(e.workOrder) : {}),
      machine: e.job?.machine?.equipmentCode ?? null,
      downtimeType: e.eventType === 'DOWNTIME' ? 'BREAKDOWN' : e.eventType,
      reason: e.reason,
      start: e.createdAt,
      durationSeconds: seconds(e.createdAt, now),
      status: 'ACTIVE',
    }));
  }

  // Latest inspection readings, with their limits from the product specification.
  async parameters() {
    const events = await this.prisma.terminalEvent.findMany({
      where: { eventType: 'INSPECTION' },
      include: { workOrder: woContext },
      orderBy: { id: 'desc' },
      take: 200,
    });
    const specs = await this.prisma.productSpecification.findMany({ include: { uom: { select: { uomCode: true } } } });
    const byId = new Map(specs.map((s) => [s.id, s]));
    return events.flatMap((e) => {
      const list = ((e.details as Prisma.JsonObject)?.characteristics ?? []) as Record<string, any>[];
      return list
        .filter((c) => c.actual !== '' && c.actual !== undefined)
        .map((c) => {
          const spec = byId.get(c.id);
          const num = (v?: Prisma.Decimal | null) => (v === null || v === undefined ? null : Number(v));
          return {
            id: `${e.id}-${c.id}`,
            ...(e.workOrder ? context(e.workOrder) : {}),
            parameter: c.characteristic,
            target: c.target != null ? `${c.target} ${c.uomCode ?? ''}`.trim() : spec?.target != null ? `${Number(spec.target)} ${spec.uom?.uomCode ?? ''}`.trim() : c.specification,
            actual: c.actual,
            // A plan's limits when the inspection had one, else the product's.
            lower: c.lowerLimit !== undefined ? c.lowerLimit : num(spec?.minimumLimit),
            upper: c.upperLimit !== undefined ? c.upperLimit : num(spec?.maximumLimit),
            result: c.result ? String(c.result).toUpperCase() : null,
            status: c.result ? String(c.result).toUpperCase() : null,
            time: e.createdAt,
          };
        });
    });
  }

  // Raised from the state of the floor as it is now, so an alert clears itself
  // when its cause does. Nothing here is stored.
  async alerts() {
    const [down, shortages, parameters] = await Promise.all([this.downtimes(), this.materialReadiness(), this.parameters()]);
    const rows: Record<string, unknown>[] = [];
    const add = (row: Record<string, unknown>) => rows.push({ id: rows.length + 1, alertNo: `ALT-${String(rows.length + 1).padStart(5, '0')}`, status: 'OPEN', ...row });

    for (const d of down.filter((x) => x.downtimeType === 'BREAKDOWN')) {
      add({ ...d, id: undefined, type: 'MACHINE_BREAKDOWN', alertType: 'MACHINE_BREAKDOWN', severity: 'CRITICAL', message: `${d.machine ?? 'Machine'}: ${d.reason ?? 'breakdown'}`, triggered: d.start, status: 'OPEN' });
    }
    for (const s of shortages.filter((x) => x.shortage > 0)) {
      add({ ...s, id: undefined, alertType: 'MATERIAL_SHORTAGE', severity: 'HIGH', message: `${s.shortage} of ${s.requirements} materials short`, triggered: null, status: 'OPEN' });
    }
    for (const p of parameters.filter((x) => x.result === 'FAIL')) {
      add({ ...p, id: undefined, alertType: 'PARAMETER_OUT_OF_LIMIT', severity: 'HIGH', message: `${p.parameter} out of limit: ${p.actual}`, triggered: p.time, status: 'OPEN' });
    }
    return rows.map((r, i) => ({ ...r, id: i + 1 }));
  }
}
