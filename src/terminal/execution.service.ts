import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

const pad = (n: number, width = 5) => String(n).padStart(width, '0');
const seconds = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));

// What a correction can touch. `key` is the row key in that entity's list, and a
// numeric field gets a number box in the dialog.
export const CORRECTION_ENTITIES: Record<string, { label: string; fields: { key: string; label: string; numeric?: boolean }[] }> = {
  quantity: {
    label: 'Quantity',
    fields: [
      { key: 'goodQty', label: 'Good Quantity', numeric: true },
      { key: 'rejectQty', label: 'Reject Quantity', numeric: true },
      { key: 'scrapQty', label: 'Scrap Quantity', numeric: true },
      { key: 'totalOutput', label: 'Total Output', numeric: true },
      { key: 'completedQty', label: 'Completed Quantity', numeric: true },
    ],
  },
  rejectScrap: {
    label: 'Reject / Scrap',
    fields: [
      { key: 'rejectQty', label: 'Reject Quantity', numeric: true },
      { key: 'scrapQty', label: 'Scrap Quantity', numeric: true },
      { key: 'reason', label: 'Reject Reason' },
      { key: 'disposition', label: 'Disposition' },
    ],
  },
  parameters: {
    label: 'Process Parameter',
    fields: [
      { key: 'actual', label: 'Actual Value' },
      { key: 'result', label: 'Result' },
    ],
  },
  labour: {
    label: 'Labour',
    fields: [
      { key: 'start', label: 'Start Time' },
      { key: 'end', label: 'End Time' },
      { key: 'hours', label: 'Labour Hours', numeric: true },
    ],
  },
  machine: {
    label: 'Machine Record',
    fields: [
      { key: 'start', label: 'Start Time' },
      { key: 'end', label: 'Stop Time' },
      { key: 'runningSeconds', label: 'Running Time' },
      { key: 'idleSeconds', label: 'Idle Time' },
      { key: 'cycleCount', label: 'Cycle Count', numeric: true },
    ],
  },
};

export const CORRECTION_REASONS = ['Wrong Entry', 'Measurement Error', 'Late Entry', 'System Error', 'Other'];

const jobInclude = {
  workOrder: {
    select: {
      workOrderNo: true,
      uom: { select: { uomCode: true } },
      product: { select: { productCode: true } },
    },
  },
  operation: { select: { sequence: true, operationCode: true, operationName: true, plannedQty: true } },
  machine: { select: { equipmentCode: true } },
  sessions: { orderBy: { scanIn: 'asc' as const } },
  events: { orderBy: { id: 'asc' as const } },
};

type Job = Prisma.TerminalJobGetPayload<{ include: typeof jobInclude }>;
type Row = Record<string, any>;

@Injectable()
export class ExecutionService {
  constructor(private prisma: PrismaService) {}

  private jobs() {
    return this.prisma.terminalJob.findMany({ include: jobInclude, orderBy: { id: 'desc' } });
  }

  private output = (j: Job) => j.sessions.reduce((n, s) => n + Number(s.outputQty), 0);
  private planned = (j: Job) => Number(j.reworkQty ?? j.operation.plannedQty);

  private worked(j: Job) {
    const now = new Date();
    return j.sessions.reduce((n, s) => n + seconds(s.scanIn, s.scanOut ?? now), 0);
  }

  // Applies corrections oldest first, so the latest one on a field wins.
  private async corrected(entity: string, rows: Row[]) {
    const corrections = await this.prisma.executionCorrection.findMany({ where: { entity }, orderBy: { id: 'asc' } });
    const byRef = new Map(rows.map((r) => [r.record, r]));
    const numeric = new Set(CORRECTION_ENTITIES[entity].fields.filter((f) => f.numeric).map((f) => f.key));
    for (const c of corrections) {
      const row = byRef.get(c.recordRef);
      if (!row) continue;
      row[c.field] = numeric.has(c.field) ? Number(c.correctedValue) : c.correctedValue;
      row.corrected = true;
    }
    return rows;
  }

  private common(j: Job) {
    return {
      jobId: j.id,
      executionNo: j.jobNo,
      woNo: j.workOrder.workOrderNo,
      product: j.workOrder.product.productCode,
      operation: j.operation.operationName,
      uom: j.workOrder.uom?.uomCode ?? null,
    };
  }

  // The floor's status, with the partial finish it doesn't distinguish.
  private status(j: Job) {
    if (j.status === 'COMPLETED' && this.output(j) < this.planned(j)) return 'PARTIALLY_COMPLETED';
    return j.status;
  }

  async sessions() {
    const jobs = await this.jobs();
    return jobs.map((j) => ({
      ...this.common(j),
      id: j.id,
      operation: `${j.operation.sequence} - ${j.operation.operationName}`,
      operator: j.sessions[j.sessions.length - 1]?.workerName ?? null,
      resource: j.machine?.equipmentCode ?? null,
      actualStart: j.startedAt,
      actualEnd: j.completedAt,
      durationSeconds: this.worked(j),
      status: this.status(j),
    }));
  }

  // Try run NG and trial run reject / scrap are the only rejects the floor
  // records today, so these are the counts behind Reject and Scrap.
  losses(j: Pick<Job, 'events'>) {
    const rows: Row[] = [];
    for (const e of j.events) {
      const d = (e.details ?? {}) as Prisma.JsonObject;
      if (e.eventType === 'TRY_RUN_END' && Number(d.qtyNg) > 0) {
        rows.push({ id: e.id, rejectQty: Number(d.qtyNg), scrapQty: 0, reason: 'Try Run NG' });
      }
      if (e.eventType === 'TRIAL_RUN' && e.status === 'CLOSED' && Number(d.rejectQty) + Number(d.scrapQty) > 0) {
        rows.push({
          id: e.id,
          rejectQty: Number(d.rejectQty),
          scrapQty: Number(d.scrapQty),
          reason: (d.failureReason as string) ?? 'Trial Run',
        });
      }
    }
    return rows;
  }

  async quantity() {
    const jobs = await this.jobs();
    const rows: Row[] = jobs.map((j) => {
      const losses = this.losses(j);
      return {
        ...this.common(j),
        id: j.id,
        record: `QTY-${pad(j.id)}`,
        plannedQty: this.planned(j),
        goodQty: this.output(j),
        completedQty: this.output(j),
        rejectQty: losses.reduce((n, l) => n + l.rejectQty, 0),
        scrapQty: losses.reduce((n, l) => n + l.scrapQty, 0),
        status: j.status === 'COMPLETED' ? 'COMPLETED' : 'IN PROGRESS',
      };
    });
    await this.corrected('quantity', rows);
    // Total follows its parts, unless it was corrected in its own right.
    for (const r of rows) r.totalOutput = r.goodQty + r.rejectQty + r.scrapQty;
    return this.corrected('quantity', rows);
  }

  async rejectScrap() {
    const jobs = await this.jobs();
    const rows = jobs.flatMap((j) =>
      this.losses(j).map((l) => ({
        ...this.common(j),
        ...l,
        record: `RJS-${pad(l.id)}`,
        disposition: 'PENDING',
      })),
    );
    return this.corrected('rejectScrap', rows);
  }

  // What was measured at inspection: nothing reads machine parameters yet.
  async parameters() {
    const jobs = await this.jobs();
    const rows = jobs.flatMap((j) =>
      j.events
        .filter((e) => e.eventType === 'INSPECTION')
        .flatMap((e) => {
          const list = ((e.details as Prisma.JsonObject)?.characteristics ?? []) as Row[];
          return list
            .filter((c) => c.actual !== '' && c.actual !== undefined)
            .map((c) => ({
              ...this.common(j),
              id: `${e.id}-${c.id}`,
              record: `PAR-${pad(e.id)}-${c.id}`,
              machine: j.machine?.equipmentCode ?? null,
              parameter: c.characteristic,
              target: c.specification,
              actual: c.actual,
              result: c.result ? String(c.result).toUpperCase() : null,
              recordedAt: e.createdAt,
            }));
        }),
    );
    return this.corrected('parameters', rows);
  }

  async labour() {
    const jobs = await this.jobs();
    const now = new Date();
    const rows = jobs.flatMap((j) =>
      j.sessions.map((s) => ({
        ...this.common(j),
        id: s.id,
        record: `LAB-${pad(s.id)}`,
        employee: s.workerName,
        start: s.scanIn,
        end: s.scanOut,
        hours: Math.round((seconds(s.scanIn, s.scanOut ?? now) / 3600) * 100) / 100,
      })),
    );
    return this.corrected('labour', rows);
  }

  async machine() {
    const jobs = await this.jobs();
    const now = new Date();
    const rows = jobs
      .filter((j) => j.machineId)
      .map((j) => {
        const running = this.worked(j);
        const downtime = j.events
          .filter((e) => e.eventType === 'DOWNTIME')
          .reduce((n, e) => n + seconds(e.createdAt, e.closedAt ?? now), 0);
        return {
          ...this.common(j),
          id: j.id,
          record: `MCH-${pad(j.id)}`,
          machine: j.machine?.equipmentCode ?? null,
          runningSeconds: running,
          idleSeconds: Math.max(0, seconds(j.startedAt, j.completedAt ?? now) - running - downtime),
          downtimeSeconds: downtime,
          // No machine counter yet: output stands in for cycles.
          cycleCount: this.output(j),
          start: j.startedAt,
          end: j.completedAt,
        };
      });
    return this.corrected('machine', rows);
  }

  async events() {
    const LABEL: Record<string, string> = {
      JOB_START: 'START',
      TRY_RUN_START: 'SETUP_START',
      TRY_RUN_END: 'RUN_START',
      JOB_COMPLETE: 'COMPLETE',
    };
    const events = await this.prisma.terminalEvent.findMany({
      orderBy: { id: 'desc' },
      take: 500,
      include: { workOrder: { select: { workOrderNo: true } }, job: { select: { operation: { select: { operationCode: true, operationName: true } } } } },
    });
    const resumes = events.filter((e) => e.eventType === 'RESUME');

    return events.map((e) => {
      const stopped = e.eventType === 'PAUSE' || e.eventType === 'HOLD';
      const resumed = stopped ? resumes.filter((r) => r.jobId === e.jobId && r.id > e.id).at(-1) : null;
      const end = stopped ? (resumed?.createdAt ?? null) : e.status === 'OPEN' ? null : (e.closedAt ?? e.createdAt);
      const op = e.job?.operation;
      return {
        id: e.id,
        time: e.createdAt,
        woNo: e.workOrder?.workOrderNo ?? null,
        operation: op ? `${op.operationCode} ${op.operationName}` : null,
        eventType: LABEL[e.eventType] ?? e.eventType,
        start: e.createdAt,
        end,
        durationSeconds: end ? seconds(e.createdAt, end) : null,
        reason: e.reason,
        status: stopped ? (resumed ? (e.eventType === 'HOLD' ? 'RELEASED' : 'COMPLETED') : 'OPEN') : e.status === 'OPEN' ? 'OPEN' : 'COMPLETED',
      };
    });
  }

  async completions() {
    const [jobs, quantities] = await Promise.all([this.jobs(), this.quantity()]);
    const qty = new Map(quantities.map((q) => [q.jobId, q]));
    return jobs
      .filter((j) => j.status === 'COMPLETED')
      .map((j) => {
        const completed = qty.get(j.id)?.completedQty ?? this.output(j);
        return {
          ...this.common(j),
          id: j.id,
          completionNo: `CMP-${pad(j.id)}`,
          completedQty: completed,
          result: completed < this.planned(j) ? 'PARTIALLY_COMPLETED' : 'COMPLETED',
          completedAt: j.completedAt,
          completedBy: j.events.find((e) => e.eventType === 'JOB_COMPLETE')?.createdBy ?? j.sessions[j.sessions.length - 1]?.workerName ?? null,
        };
      });
  }

  async statusHistory() {
    const rows = await this.prisma.terminalJobHistory.findMany({
      orderBy: { id: 'desc' },
      include: { job: { select: { jobNo: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      time: r.changedAt,
      executionNo: r.job.jobNo,
      previousStatus: r.previousStatus,
      newStatus: r.newStatus,
      reason: r.reason,
      changedBy: r.changedBy,
    }));
  }

  // ── Corrections ────────────────────────────────────────────

  // The dialog's lists: executions, then each entity's records for one of them.
  async correctionOptions(jobId: number | null) {
    const executions = await this.prisma.terminalJob.findMany({
      select: { id: true, jobNo: true, workOrder: { select: { workOrderNo: true } } },
      orderBy: { id: 'desc' },
    });
    const of = (rows: Row[], label: (r: Row) => string) =>
      rows.filter((r) => r.jobId === jobId).map((r) => ({ ...r, label: `${r.record} – ${label(r)}` }));

    return {
      executions: executions.map((e) => ({ id: e.id, label: `${e.jobNo} – ${e.workOrder.workOrderNo}` })),
      entities: Object.entries(CORRECTION_ENTITIES).map(([key, e]) => ({ key, ...e })),
      reasons: CORRECTION_REASONS,
      records: jobId
        ? {
            quantity: of(await this.quantity(), (r) => `${r.woNo} / ${r.operation}`),
            rejectScrap: of(await this.rejectScrap(), (r) => `${r.woNo} / ${r.reason}`),
            parameters: of(await this.parameters(), (r) => r.parameter),
            labour: of(await this.labour(), (r) => `${r.employee} / ${r.operation}`),
            machine: of(await this.machine(), (r) => r.machine),
          }
        : {},
    };
  }

  async corrections() {
    const rows = await this.prisma.executionCorrection.findMany({
      orderBy: { id: 'desc' },
      include: { job: { select: { jobNo: true } } },
    });
    return rows.map((c) => {
      const entity = CORRECTION_ENTITIES[c.entity];
      return {
        id: c.id,
        correctionNo: c.correctionNo,
        executionNo: c.job.jobNo,
        entity: entity?.label ?? c.entity,
        field: entity?.fields.find((f) => f.key === c.field)?.label ?? c.field,
        recordedValue: c.recordedValue,
        correctedValue: c.correctedValue,
        reason: c.reason,
        remarks: c.remarks,
        approvedBy: c.approvedBy,
        date: c.createdAt,
      };
    });
  }

  async createCorrection(d: any) {
    const entity = CORRECTION_ENTITIES[d.entity];
    if (!entity) throw new BadRequestException('Select an entity.');
    const field = entity.fields.find((f) => f.key === d.field);
    if (!field) throw new BadRequestException('Select a field.');
    if (!d.recordRef || !d.reason) throw new BadRequestException('Record and reason are required.');
    if (d.correctedValue === undefined || d.correctedValue === null || d.correctedValue === '') {
      throw new BadRequestException('Enter the corrected value.');
    }
    if (field.numeric && !Number.isFinite(Number(d.correctedValue))) throw new BadRequestException('The corrected value must be a number.');

    const job = await this.prisma.terminalJob.findUnique({ where: { id: Number(d.jobId) }, select: { id: true } });
    if (!job) throw new NotFoundException('Execution not found');

    const last = await this.prisma.executionCorrection.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    return this.prisma.executionCorrection.create({
      data: {
        correctionNo: `COR-${pad((last?.id ?? 0) + 1)}`,
        jobId: job.id,
        entity: d.entity,
        recordRef: d.recordRef,
        field: d.field,
        recordedValue: String(d.recordedValue ?? ''),
        correctedValue: String(d.correctedValue),
        reason: d.reason,
        remarks: d.remarks || null,
        approvedBy: d.by ?? null,
      },
    });
  }

  removeCorrection(id: number) {
    return this.prisma.executionCorrection.delete({ where: { id } });
  }
}
