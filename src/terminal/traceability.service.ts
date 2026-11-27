import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

const pad = (n: number, width = 5) => String(n).padStart(width, '0');
const outputNo = (sessionId: number) => `OUT-${pad(sessionId, 6)}`;
const opLabel = (o: { operationCode: string; operationName: string }) => `${o.operationCode} ${o.operationName}`;

const jobSelect = {
  id: true,
  jobNo: true,
  status: true,
  startedAt: true,
  completedAt: true,
  workOrder: { select: { id: true, workOrderNo: true, plannedQty: true, uom: { select: { uomCode: true } }, product: { select: { productCode: true } } } },
  operation: { select: { operationCode: true, operationName: true } },
};

// Traceability: forwards from a lot to what it became, and back from an output
// to what went into it. Read across the Execution records; nothing of its own.
@Injectable()
export class TraceabilityService {
  constructor(private prisma: PrismaService) {}

  async materialUsage() {
    const rows = await this.prisma.terminalJobMaterial.findMany({
      orderBy: { id: 'desc' },
      include: {
        material: { select: { materialCode: true } },
        reversals: { where: { status: 'APPROVED' }, select: { reversedQty: true } },
        job: { select: { ...jobSelect, workOrder: { select: { ...jobSelect.workOrder.select, materialRequirements: { select: { materialId: true, netQty: true } } } } } },
      },
    });
    return rows.map((m) => {
      const planned = m.job.workOrder.materialRequirements.filter((r) => r.materialId === m.materialId).reduce((n, r) => n + Number(r.netQty), 0);
      const reversed = m.reversals.reduce((n, r) => n + Number(r.reversedQty), 0);
      return {
        id: m.id,
        usageNo: `MU-${pad(m.id)}`,
        woNo: m.job.workOrder.workOrderNo,
        product: m.job.workOrder.product.productCode,
        operation: opLabel(m.job.operation),
        material: m.material.materialCode,
        lot: m.lotNo,
        plannedQty: planned || null,
        consumedQty: Number(m.recordedQty) - Number(m.balanceQty) - reversed,
        uom: m.uomCode,
        consumedAt: m.createdAt,
        status: m.job.status === 'COMPLETED' ? 'COMPLETED' : 'CONSUMING',
      };
    });
  }

  // One line per WIP unit: the execution that made it, the unit, and the
  // output it was recorded as.
  async production() {
    const units = await this.prisma.wipUnit.findMany({
      where: { status: { not: 'MERGED' } },
      orderBy: { id: 'desc' },
      include: {
        operation: { select: { operationCode: true, operationName: true } },
        workOrder: { select: { workOrderNo: true, product: { select: { productCode: true } } } },
        session: { select: { id: true, job: { select: { jobNo: true, materials: { select: { lotNo: true, material: { select: { materialCode: true } } } } } } } },
      },
    });
    return units.map((u) => ({
      id: u.id,
      traceNo: `PTR-${pad(u.id)}`,
      woNo: u.workOrder.workOrderNo,
      product: u.workOrder.product.productCode,
      operation: opLabel(u.operation),
      executionNo: u.session?.job.jobNo ?? null,
      wipNo: u.wipNo,
      outputNo: u.sessionId ? outputNo(u.sessionId) : null,
      material: [...new Set((u.session?.job.materials ?? []).map((m) => m.material.materialCode))].join(', ') || null,
      lot: [...new Set((u.session?.job.materials ?? []).map((m) => m.lotNo))].join(', ') || null,
      qty: Number(u.qty),
      status: u.status,
    }));
  }

  // Lot → work order → execution → WIP → output, one tree per material lot.
  async tree() {
    const materials = await this.prisma.terminalJobMaterial.findMany({
      orderBy: { id: 'asc' },
      include: {
        material: { select: { materialCode: true } },
        job: {
          select: {
            ...jobSelect,
            sessions: {
              where: { outputQty: { gt: 0 } },
              select: { id: true, outputQty: true, wipUnits: { where: { parentId: null }, select: { wipNo: true, qty: true, status: true } } },
            },
          },
        },
      },
    });

    const lots = new Map<string, any>();
    for (const m of materials) {
      const lot = lots.get(m.lotNo) ?? {
        id: m.lotNo,
        lot: m.lotNo,
        material: m.material.materialCode,
        qty: 0,
        uom: m.uomCode,
        woNos: new Set<string>(),
        operations: new Set<string>(),
        statuses: new Set<string>(),
        workOrders: new Map<number, any>(),
      };
      lot.qty += Number(m.recordedQty);
      const j = m.job;
      const wo = lot.workOrders.get(j.workOrder.id) ?? {
        woNo: j.workOrder.workOrderNo,
        product: j.workOrder.product.productCode,
        qty: Number(j.workOrder.plannedQty),
        uom: j.workOrder.uom?.uomCode ?? null,
        executions: new Map<number, any>(),
      };
      wo.executions.set(j.id, {
        executionNo: j.jobNo,
        operation: opLabel(j.operation),
        status: j.status,
        steps: j.sessions.flatMap((s) =>
          s.wipUnits.map((u) => ({ wipNo: u.wipNo, outputNo: outputNo(s.id), qty: Number(u.qty), status: u.status })),
        ),
      });
      lot.workOrders.set(j.workOrder.id, wo);
      lot.woNos.add(j.workOrder.workOrderNo);
      lot.operations.add(opLabel(j.operation));
      lot.statuses.add(j.status);
      lots.set(m.lotNo, lot);
    }

    // Flat fields beside the tree so the page's filters can read them.
    return [...lots.values()].map((l) => ({
      id: l.id,
      lot: l.lot,
      material: l.material,
      qty: l.qty,
      uom: l.uom,
      woNo: [...l.woNos].join(', '),
      operation: [...l.operations].join(', '),
      status: [...l.statuses].join(', '),
      workOrders: [...l.workOrders.values()].map((w) => ({ ...w, executions: [...w.executions.values()] })),
    }));
  }

  // Every step in the order it happened, for the timeline.
  async timeline() {
    const [materials, units] = await Promise.all([
      this.prisma.terminalJobMaterial.findMany({
        include: { material: { select: { materialCode: true } }, job: { select: jobSelect } },
      }),
      this.prisma.wipUnit.findMany({
        where: { sessionId: { not: null }, parentId: null },
        include: { session: { select: { id: true, scanOut: true, job: { select: jobSelect } } } },
      }),
    ]);
    const rows: Record<string, unknown>[] = [];
    const add = (time: Date, kind: string, title: string, detail: string, j: Prisma.TerminalJobGetPayload<{ select: typeof jobSelect }>, extra: Record<string, unknown>) =>
      rows.push({ id: `${kind}-${rows.length}`, time, kind, title, detail, woNo: j.workOrder.workOrderNo, operation: opLabel(j.operation), status: j.status, ...extra });

    const jobs = new Map<number, Prisma.TerminalJobGetPayload<{ select: typeof jobSelect }>>();
    for (const m of materials) {
      jobs.set(m.job.id, m.job);
      add(m.createdAt, 'MATERIAL', `${m.lotNo} loaded`, `${Number(m.recordedQty)} ${m.uomCode ?? ''} of ${m.material.materialCode} into ${m.job.jobNo}`.trim(), m.job, { material: m.material.materialCode, lot: m.lotNo });
    }
    for (const u of units) {
      const j = u.session!.job;
      jobs.set(j.id, j);
      add(u.createdAt, 'OUTPUT', `${outputNo(u.session!.id)} recorded`, `${Number(u.qty)} into ${u.wipNo}`, j, {});
    }
    for (const j of jobs.values()) {
      add(j.startedAt, 'EXECUTION', `${j.jobNo} started`, `${opLabel(j.operation)} on ${j.workOrder.workOrderNo}`, j, {});
      if (j.completedAt) add(j.completedAt, 'EXECUTION', `${j.jobNo} completed`, `${opLabel(j.operation)} on ${j.workOrder.workOrderNo}`, j, {});
    }
    return rows.sort((a, b) => (b.time as Date).getTime() - (a.time as Date).getTime());
  }
}
