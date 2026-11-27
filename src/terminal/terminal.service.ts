import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { DispatchService } from '../dispatching/dispatch.service';
import { WipService } from './wip.service';
import { QualityService } from '../quality/quality.service';
import { ACTIVE_STATUSES, HOLD_REASONS, LIVE_STATUSES, PAUSE_REASONS, PRODUCING_STATUSES, RELEASED_ITEM_STATUSES } from './terminal.options';

// Work orders a floor can see: past planning's drafts, not yet closed.
const HIDDEN_WO = ['Draft', 'Rejected', 'Completed', 'Cancelled'];
const READY_MATERIAL = ['AVAILABLE', 'RESERVED', 'ALLOCATED'];

const jobInclude = {
  terminal: { select: { id: true, terminalCode: true } },
  workOrder: { select: { id: true, workOrderNo: true, uom: { select: { uomCode: true } } } },
  operation: { select: { id: true, operationCode: true, operationName: true, plannedQty: true } },
  machine: { select: { id: true, equipmentCode: true, equipmentName: true } },
  sessions: { orderBy: { scanIn: 'asc' as const } },
};

type JobRow = Prisma.TerminalJobGetPayload<{ include: typeof jobInclude }>;

@Injectable()
export class TerminalService {
  constructor(
    private prisma: PrismaService,
    private dispatch: DispatchService,
    private wip: WipService,
    private quality: QualityService,
  ) {}

  // ── Choosing a terminal ────────────────────────────────────

  terminals() {
    return this.prisma.operatorTerminal.findMany({
      where: { isActive: true },
      orderBy: { terminalCode: 'asc' },
      include: { workCenter: { select: { id: true, unitName: true } } },
    });
  }

  // What can run here: the operations assigned to the terminal's work centre
  // and the machines sitting in it. A work centre with neither set up yet
  // offers everything rather than a dead end.
  async options(terminalId: number) {
    const terminal = await this.terminal(terminalId);
    const wc = terminal.workCenterId;

    const assigned = wc
      ? await this.prisma.plannedWorkOrderOperation.findMany({
          where: { assignments: { some: { orgUnitId: wc } } },
          select: { operationCode: true, operationName: true },
          distinct: ['operationCode'],
          orderBy: { operationCode: 'asc' },
        })
      : [];
    const operations = assigned.length
      ? assigned
      : await this.prisma.plannedWorkOrderOperation.findMany({
          select: { operationCode: true, operationName: true },
          distinct: ['operationCode'],
          orderBy: { operationCode: 'asc' },
        });

    const select = { id: true, equipmentCode: true, equipmentName: true };
    const local = wc
      ? await this.prisma.equipment.findMany({ where: { assetType: 'Machine', organizationUnitId: wc }, select })
      : [];
    const machines = local.length
      ? local
      : await this.prisma.equipment.findMany({ where: { assetType: 'Machine' }, select, orderBy: { equipmentCode: 'asc' } });

    return { operations, machines };
  }

  async terminal(id: number) {
    const terminal = await this.prisma.operatorTerminal.findUnique({ where: { id } });
    if (!terminal) throw new NotFoundException('Terminal not found');
    return terminal;
  }

  // ── What the station is doing ──────────────────────────────

  async home(terminalId: number, operationCode: string, machineId: number | null) {
    const terminal = await this.terminal(terminalId);

    const rows = await this.prisma.terminalJob.findMany({
      where: { terminalId, status: { in: LIVE_STATUSES }, operation: { operationCode } },
      include: jobInclude,
      orderBy: { startedAt: 'desc' },
    });
    const jobs = rows.map((j) => this.summary(j));
    const active = jobs.find((j) => ACTIVE_STATUSES.includes(j.status)) ?? null;
    const stopped = jobs.filter((j) => !ACTIVE_STATUSES.includes(j.status));

    const queue = await this.queue(operationCode);
    const focusWorkOrderId = active?.workOrderId ?? stopped[0]?.workOrderId ?? queue[0]?.workOrderId ?? null;

    return {
      active,
      stopped,
      queue,
      station: await this.station(terminal, machineId, focusWorkOrderId, active, queue.length),
    };
  }

  // Released operations waiting for this operation code, soonest first. An
  // operation with a job has left the queue: it is live somewhere, or done.
  private async queue(operationCode: string) {
    const ops = await this.prisma.plannedWorkOrderOperation.findMany({
      where: {
        operationCode,
        status: { in: ['Planned', 'In Progress'] },
        terminalJobs: { none: { jobType: 'STANDARD' } },
        dispatchItems: { some: { status: { in: RELEASED_ITEM_STATUSES } } },
        workOrder: { isActive: true, status: { notIn: HIDDEN_WO } },
      },
      include: {
        workOrder: {
          select: {
            id: true,
            workOrderNo: true,
            product: { select: { id: true, productCode: true, productName: true } },
            uom: { select: { uomCode: true } },
          },
        },
        dispatchItems: { select: { status: true }, orderBy: { id: 'desc' }, take: 1 },
      },
      orderBy: { plannedStart: 'asc' },
    });
    return ops.map((o) => ({
      operationId: o.id,
      operationName: o.operationName,
      workOrderId: o.workOrderId,
      woNo: o.workOrder.workOrderNo,
      product: o.workOrder.product,
      plannedQty: Number(o.plannedQty),
      uom: o.workOrder.uom?.uomCode ?? null,
      plannedStart: o.plannedStart,
      dispatchStatus: o.dispatchItems[0]?.status ?? null,
    }));
  }

  private async station(
    terminal: { terminalType: string },
    machineId: number | null,
    workOrderId: number | null,
    active: { status: string } | null,
    waiting: number,
  ) {
    const machine = machineId
      ? await this.prisma.equipment.findUnique({
          where: { id: machineId },
          select: {
            equipmentCode: true,
            equipmentName: true,
            status: true,
            process: true,
            location: true,
            children: { where: { assetType: { in: ['Tool', 'Mould'] } }, select: { status: true } },
          },
        })
      : null;

    const requirements = workOrderId
      ? await this.prisma.materialRequirement.findMany({ where: { workOrderId }, select: { readiness: true } })
      : [];
    const materialsReady = requirements.length > 0 && requirements.every((r) => READY_MATERIAL.includes(r.readiness));
    const tools = machine?.children ?? [];

    return {
      type: terminal.terminalType,
      status: active && PRODUCING_STATUSES.includes(active.status) ? 'RUNNING' : machine?.status === 'Available' || !machine ? 'READY' : String(machine.status).toUpperCase(),
      machine: machine && { code: machine.equipmentCode, name: machine.equipmentName, status: machine.status, process: machine.process, location: machine.location },
      // No machine signal is wired in yet; the screen shows a dash, not a guess.
      temperature: null,
      load: null,
      materialsReady: requirements.length ? materialsReady : null,
      toolsReady: tools.length ? tools.every((t) => ['Available', 'InUse', 'Running'].includes(t.status)) : null,
      inspectionQueue: waiting,
    };
  }

  async workOrder(operationId: number) {
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({
      where: { id: operationId },
      include: {
        workOrder: {
          include: {
            product: { select: { id: true, productCode: true, productName: true } },
            uom: { select: { uomCode: true } },
            materialRequirements: {
              include: { material: { select: { id: true, materialCode: true, materialName: true } } },
              orderBy: { id: 'asc' },
            },
          },
        },
      },
    });
    if (!op) throw new NotFoundException('Operation not found');
    const wo = op.workOrder;
    return {
      operationId: op.id,
      operationCode: op.operationCode,
      operationName: op.operationName,
      workOrderId: wo.id,
      woNo: wo.workOrderNo,
      product: wo.product,
      workOrderType: wo.workOrderType,
      plannedQty: Number(op.plannedQty),
      uom: wo.uom?.uomCode ?? null,
      plannedStart: op.plannedStart,
      plannedEnd: op.plannedEnd,
      priority: wo.priority,
      configurationCode: wo.configurationCode,
      engineeringRevision: wo.engineeringRevision,
      bomRevision: wo.bomRevision,
      routingRevision: wo.routingRevision,
      materials: wo.materialRequirements.map((m) => ({
        materialId: m.material.id,
        materialCode: m.material.materialCode,
        materialName: m.material.materialName,
        requiredQty: Number(m.netQty),
        uom: m.uomCode,
      })),
    };
  }

  // The instruction the routing gives this operation. Custom operations have no
  // routing behind them, so none.
  async workInstruction(operationId: number) {
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({
      where: { id: operationId },
      select: { routingOperationId: true },
    });
    if (!op) throw new NotFoundException('Operation not found');
    if (!op.routingOperationId) return null;

    const link = await this.prisma.routingInstruction.findFirst({
      where: { operationId: op.routingOperationId },
      orderBy: { displaySequence: 'asc' },
      include: {
        workInstruction: {
          select: {
            id: true,
            instructionCode: true,
            instructionName: true,
            currentRevision: true,
            steps: { orderBy: { sequence: 'asc' }, select: { id: true, sequence: true, stepTitle: true, instruction: true } },
          },
        },
      },
    });
    return link?.workInstruction ?? null;
  }

  workers() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, fullName: true, employeeNo: true, username: true },
      orderBy: { fullName: 'asc' },
    });
  }

  // What is mounted on the machine now, and what could replace it.
  async assets(machineId: number) {
    const select = { id: true, equipmentCode: true, equipmentName: true, assetType: true, status: true, parentId: true };
    const all = await this.prisma.equipment.findMany({
      where: { assetType: { in: ['Tool', 'Mould'] } },
      select,
      orderBy: { equipmentCode: 'asc' },
    });
    const of = (type: string) => all.filter((a) => a.assetType === type);
    const mounted = (type: string) => of(type).find((a) => a.parentId === machineId) ?? null;
    const spare = (type: string) => of(type).filter((a) => a.parentId !== machineId);
    return {
      currentTool: mounted('Tool'),
      currentMould: mounted('Mould'),
      tools: spare('Tool'),
      moulds: spare('Mould'),
    };
  }

  lots(materialId: number) {
    return this.prisma.materialBatch.findMany({
      where: { materialId, qtyAvailable: { gt: 0 } },
      select: { id: true, batchNo: true, qtyAvailable: true, expiryDate: true },
      orderBy: { receivedDate: 'asc' },
    });
  }

  // Only what the material master or a BOM has approved, never the whole list.
  async substitutes(materialId: number) {
    const today = new Date();
    const fromMaster = await this.prisma.materialSubstitute.findMany({
      where: {
        materialId,
        AND: [
          { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: today } }] },
          { OR: [{ effectiveTo: null }, { effectiveTo: { gte: today } }] },
        ],
      },
      include: { substitute: { select: { id: true, materialCode: true, materialName: true } } },
      orderBy: { priority: 'asc' },
    });
    const fromBom = await this.prisma.productBomSubstitute.findMany({
      where: { status: 'Active', substituteMaterialId: { not: null }, component: { materialId } },
      include: { substituteMaterial: { select: { id: true, materialCode: true, materialName: true } } },
      orderBy: { priority: 'asc' },
    });

    const seen = new Map<number, { materialId: number; materialCode: string; materialName: string; approvalRequired: boolean }>();
    for (const s of fromMaster) {
      seen.set(s.substitute.id, {
        materialId: s.substitute.id,
        materialCode: s.substitute.materialCode,
        materialName: s.substitute.materialName,
        approvalRequired: s.approvalRequired,
      });
    }
    for (const s of fromBom) {
      const m = s.substituteMaterial!;
      if (!seen.has(m.id)) {
        seen.set(m.id, { materialId: m.id, materialCode: m.materialCode, materialName: m.materialName, approvalRequired: s.approvalRequired });
      }
    }
    return [...seen.values()];
  }

  // ── Jobs ───────────────────────────────────────────────────

  summary(j: JobRow) {
    const open = j.sessions.find((s) => !s.scanOut) ?? null;
    const last = j.sessions[j.sessions.length - 1] ?? null;
    const output = j.sessions.reduce((n, s) => n + Number(s.outputQty), 0);
    const plannedQty = Number(j.reworkQty ?? j.operation.plannedQty);
    return {
      id: j.id,
      jobNo: j.jobNo,
      jobType: j.jobType,
      status: j.status,
      pauseReason: j.pauseReason,
      terminalId: j.terminalId,
      terminalCode: j.terminal.terminalCode,
      workOrderId: j.workOrderId,
      woNo: j.workOrder.workOrderNo,
      operationId: j.operationId,
      operationName: j.operation.operationName,
      machineId: j.machineId,
      machine: j.machine,
      plannedQty,
      output,
      progress: plannedQty > 0 ? Math.min(100, Math.round((output / plannedQty) * 100)) : 0,
      uom: j.workOrder.uom?.uomCode ?? null,
      // Worked time only: closed sessions, plus the open one counted by the
      // client from `openSince` so the clock can tick.
      workedSeconds: j.sessions.reduce(
        (n, s) => n + (s.scanOut ? Math.round((s.scanOut.getTime() - s.scanIn.getTime()) / 1000) : 0),
        0,
      ),
      openSince: open?.scanIn ?? null,
      worker: (open ?? last)?.workerName ?? null,
      startedAt: j.startedAt,
    };
  }

  async job(id: number) {
    const job = await this.prisma.terminalJob.findUnique({
      where: { id },
      include: {
        ...jobInclude,
        materials: { include: { material: { select: { materialCode: true, materialName: true } } }, orderBy: { id: 'asc' } },
      },
    });
    if (!job) throw new NotFoundException('Job not found');
    return {
      ...this.summary(job),
      tryRunIn: job.tryRunIn === null ? null : Number(job.tryRunIn),
      tryRunOk: job.tryRunOk === null ? null : Number(job.tryRunOk),
      tryRunNg: job.tryRunNg === null ? null : Number(job.tryRunNg),
      sessions: job.sessions.map((s) => ({
        id: s.id,
        workerName: s.workerName,
        scanIn: s.scanIn,
        scanOut: s.scanOut,
        outputQty: Number(s.outputQty),
      })),
      usedMaterials: job.materials.map((m) => ({
        id: m.id,
        materialId: m.materialId,
        materialCode: m.material.materialCode,
        materialName: m.material.materialName,
        lotNo: m.lotNo,
        recordedQty: Number(m.recordedQty),
        balanceQty: Number(m.balanceQty),
        uom: m.uomCode,
      })),
      workOrder: await this.workOrder(job.operationId),
    };
  }

  private async liveJob(id: number, allowed: string[]) {
    const job = await this.prisma.terminalJob.findUnique({ where: { id }, include: { operation: { select: { id: true } } } });
    if (!job) throw new NotFoundException('Job not found');
    if (!allowed.includes(job.status)) throw new BadRequestException(`A job in ${job.status} can't do that.`);
    return job;
  }

  async worker(workerId: unknown) {
    const worker = workerId ? await this.prisma.user.findUnique({ where: { id: Number(workerId) } }) : null;
    if (!worker) throw new BadRequestException('Scan a worker ID first.');
    return worker;
  }

  async assertFree(terminalId: number, except?: number) {
    const busy = await this.prisma.terminalJob.findFirst({
      where: { terminalId, status: { in: ACTIVE_STATUSES }, ...(except ? { id: { not: except } } : {}) },
      select: { workOrder: { select: { workOrderNo: true } } },
    });
    if (busy) throw new BadRequestException(`${busy.workOrder.workOrderNo} is still running here. Pause or complete it first.`);
  }

  async nextJobNo() {
    const last = await this.prisma.terminalJob.findFirst({
      where: { jobNo: { startsWith: 'EXE-' } },
      orderBy: { jobNo: 'desc' },
      select: { jobNo: true },
    });
    const n = last ? Number(last.jobNo.split('-')[1]) + 1 : 1;
    return `EXE-${String(n).padStart(6, '0')}`;
  }

  recordStatus(jobId: number, previousStatus: string, newStatus: string, reason: string, changedBy?: string | null) {
    return this.prisma.terminalJobHistory.create({
      data: { jobId, previousStatus, newStatus, reason, changedBy: changedBy ?? null },
    });
  }

  // Moves the operation's dispatch item if it came through Dispatching. Work the
  // floor picked up before release has no item to move, and planning's statuses
  // stay as they are: nothing is forced from here.
  private async followDispatch(operationId: number, target: 'STARTED' | 'ON_HOLD' | 'COMPLETED', by?: string) {
    const item = await this.prisma.dispatchItem.findFirst({
      where: { operationId, status: { in: ['DISPATCHED', 'ACKNOWLEDGED', 'STARTED', 'ON_HOLD'] } },
      orderBy: { id: 'desc' },
    });
    if (!item || item.status === target) return;

    const path: Record<string, Record<string, string[]>> = {
      STARTED: { DISPATCHED: ['ACKNOWLEDGED', 'STARTED'], ACKNOWLEDGED: ['STARTED'], ON_HOLD: ['RESUME'] },
      ON_HOLD: { DISPATCHED: ['ON_HOLD'], ACKNOWLEDGED: ['ON_HOLD'], STARTED: ['ON_HOLD'] },
      COMPLETED: { STARTED: ['COMPLETED'], ON_HOLD: ['RESUME', 'COMPLETED'], ACKNOWLEDGED: ['STARTED', 'COMPLETED'], DISPATCHED: ['ACKNOWLEDGED', 'STARTED', 'COMPLETED'] },
    };
    for (const step of path[target][item.status] ?? []) {
      await this.dispatch.move(item.id, step, by, 'Operator terminal');
    }
  }

  event(data: {
    terminalId: number;
    jobId?: number | null;
    workOrderId?: number | null;
    eventType: string;
    status?: string;
    reason?: string | null;
    details?: Prisma.InputJsonValue;
    createdBy?: string | null;
  }) {
    return this.prisma.terminalEvent.create({ data });
  }

  async start(d: any) {
    const terminal = await this.terminal(Number(d.terminalId));
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({
      where: { id: Number(d.operationId) },
      include: { terminalJobs: { where: { jobType: 'STANDARD' }, select: { id: true } } },
    });
    if (!op) throw new NotFoundException('Operation not found');
    if (op.terminalJobs.length) throw new BadRequestException('This work order has already been started.');
    const released = await this.prisma.dispatchItem.count({ where: { operationId: op.id, status: { in: RELEASED_ITEM_STATUSES } } });
    if (!released) throw new BadRequestException('This work order has not been released through Dispatching.');
    const worker = await this.worker(d.workerId);
    await this.assertFree(terminal.id);

    const job = await this.prisma.terminalJob.create({
      data: {
        jobNo: await this.nextJobNo(),
        terminalId: terminal.id,
        workOrderId: op.workOrderId,
        operationId: op.id,
        machineId: d.machineId ?? null,
        sessions: { create: { workerId: worker.id, workerName: worker.fullName } },
      },
    });
    await this.recordStatus(job.id, 'CREATED', 'READY', 'Dispatch Ready', 'System');
    await this.recordStatus(job.id, 'READY', 'SETUP', 'Start Setup', worker.fullName);
    await this.event({ terminalId: terminal.id, jobId: job.id, workOrderId: op.workOrderId, eventType: 'JOB_START', createdBy: worker.fullName });
    await this.followDispatch(op.id, 'STARTED', worker.fullName);
    return this.job(job.id);
  }

  async resume(id: number, d: any) {
    const job = await this.liveJob(id, ['PAUSED', 'ON_HOLD']);
    const worker = await this.worker(d.workerId);
    await this.assertFree(job.terminalId, id);

    const status = job.jobType === 'REWORK' ? 'REWORK' : job.productionStartedAt ? 'RUNNING' : 'SETUP';
    await this.prisma.terminalJob.update({
      where: { id },
      data: {
        status,
        pauseReason: null,
        sessions: { create: { workerId: worker.id, workerName: worker.fullName } },
      },
    });
    await this.recordStatus(id, job.status, status, 'Resume', worker.fullName);
    await this.event({ terminalId: job.terminalId, jobId: id, workOrderId: job.workOrderId, eventType: 'RESUME', createdBy: worker.fullName });
    if (job.status === 'ON_HOLD' && job.jobType === 'STANDARD') await this.followDispatch(job.operationId, 'STARTED', worker.fullName);
    return this.job(id);
  }

  async startTryRun(id: number, by?: string) {
    const job = await this.liveJob(id, ['SETUP']);
    await this.prisma.terminalJob.update({ where: { id }, data: { status: 'TRY_RUN' } });
    await this.recordStatus(id, 'SETUP', 'TRY_RUN', 'Start Try Run', by);
    await this.event({ terminalId: job.terminalId, jobId: id, workOrderId: job.workOrderId, eventType: 'TRY_RUN_START', createdBy: by ?? null });
    return this.job(id);
  }

  // The plan's stages that must pass on this job before it can move on: the
  // first piece before production, the final check before completion.
  async qualityGate(jobId: number, gate: 'requiredBeforeProduction' | 'requiredBeforeCompletion') {
    const job = await this.prisma.terminalJob.findUniqueOrThrow({
      where: { id: jobId },
      select: { jobType: true, terminal: { select: { workCenterId: true } }, workOrder: { select: { productId: true } }, operation: { select: { operationCode: true } } },
    });
    // Rework answers its own source finding; the plan's gates are for the run.
    if (job.jobType !== 'STANDARD') return;
    const plan = await this.quality.applicable({
      productId: job.workOrder.productId,
      operationCode: job.operation.operationCode,
      workCenterId: job.terminal.workCenterId,
    });
    const stages = (plan?.stages ?? []).filter((st) => st.mandatory && st[gate]);
    if (!stages.length) return;

    const passed = await this.prisma.terminalEvent.findMany({ where: { jobId, eventType: 'INSPECTION' }, select: { details: true } });
    const done = new Set(
      passed.map((e) => e.details as Record<string, unknown>).filter((d) => d.overallResult === 'Pass').map((d) => Number(d.stageId)),
    );
    const missing = stages.filter((st) => !done.has(st.id));
    if (missing.length) {
      const when = gate === 'requiredBeforeProduction' ? 'before production starts' : 'before this job can be completed';
      throw new BadRequestException(`${plan!.planCode} needs ${missing.map((m) => m.stageName).join(', ')} to pass ${when}.`);
    }
  }

  async endTryRun(id: number, d: any) {
    const job = await this.liveJob(id, ['TRY_RUN']);
    await this.qualityGate(id, 'requiredBeforeProduction');
    const qtyIn = Number(d.qtyIn);
    const qtyOk = Number(d.qtyOk);
    const qtyNg = Number(d.qtyNg);
    if (![qtyIn, qtyOk, qtyNg].every((n) => Number.isFinite(n) && n >= 0)) throw new BadRequestException('Enter the try run quantities.');
    if (qtyOk + qtyNg !== qtyIn) throw new BadRequestException('OK and NG must add up to the quantity in.');

    await this.prisma.terminalJob.update({
      where: { id },
      data: { status: 'RUNNING', tryRunIn: qtyIn, tryRunOk: qtyOk, tryRunNg: qtyNg, productionStartedAt: new Date() },
    });
    await this.recordStatus(id, 'TRY_RUN', 'RUNNING', 'Setup Complete', d.by);
    await this.event({
      terminalId: job.terminalId,
      jobId: id,
      workOrderId: job.workOrderId,
      eventType: 'TRY_RUN_END',
      details: { qtyIn, qtyOk, qtyNg },
      createdBy: d.by ?? null,
    });
    return this.job(id);
  }

  // What a session made becomes an output and a WIP unit.
  private async closeSession(jobId: number, qty: unknown) {
    const open = await this.prisma.terminalJobSession.findFirst({ where: { jobId, scanOut: null } });
    if (!open) return;
    const outputQty = Math.max(0, Number(qty) || 0);
    await this.prisma.terminalJobSession.update({ where: { id: open.id }, data: { scanOut: new Date(), outputQty } });
    if (outputQty > 0) await this.wip.recordOutput(open.id);
  }

  // Pause or hold. Either way the operator scans out with what they made.
  async stop(id: number, d: any) {
    const hold = d.type === 'HOLD';
    const job = await this.liveJob(id, PRODUCING_STATUSES);
    if (!(hold ? HOLD_REASONS : PAUSE_REASONS).includes(d.reason)) throw new BadRequestException('Select a reason.');

    await this.closeSession(id, d.qtySession);
    await this.prisma.terminalJob.update({
      where: { id },
      data: { status: hold ? 'ON_HOLD' : 'PAUSED', pauseReason: d.reason },
    });
    await this.recordStatus(id, job.status, hold ? 'ON_HOLD' : 'PAUSED', d.reason, d.by);
    await this.event({
      terminalId: job.terminalId,
      jobId: id,
      workOrderId: job.workOrderId,
      eventType: hold ? 'HOLD' : 'PAUSE',
      reason: d.reason,
      details: { qtySession: Number(d.qtySession) || 0 },
      createdBy: d.by ?? null,
    });
    if (hold && job.jobType === 'STANDARD') await this.followDispatch(job.operationId, 'ON_HOLD', d.by);
    return this.job(id);
  }

  // A stoppage scans the job out if it was producing; it reports whether it did,
  // so the end of the stoppage knows to pick the job back up.
  async halt(id: number, status: 'PAUSED' | 'ON_HOLD', reason: string, by?: string) {
    const job = await this.prisma.terminalJob.findUnique({ where: { id } });
    if (!job || !PRODUCING_STATUSES.includes(job.status)) return false;
    await this.closeSession(id, 0);
    await this.prisma.terminalJob.update({ where: { id }, data: { status, pauseReason: reason } });
    await this.recordStatus(id, job.status, status, reason, by);
    if (status === 'ON_HOLD' && job.jobType === 'STANDARD') await this.followDispatch(job.operationId, 'ON_HOLD', by);
    return true;
  }

  // Back to work with whoever was on it. Left alone if the operator already
  // resumed, or moved it on, while the stoppage was open.
  async autoResume(id: number) {
    const job = await this.prisma.terminalJob.findUnique({
      where: { id },
      include: { sessions: { orderBy: { scanIn: 'desc' }, take: 1 } },
    });
    const last = job?.sessions[0];
    if (!job || !last || !['PAUSED', 'ON_HOLD'].includes(job.status)) return;

    const status = job.jobType === 'REWORK' ? 'REWORK' : 'RUNNING';
    await this.prisma.terminalJob.update({
      where: { id },
      data: {
        status,
        pauseReason: null,
        sessions: { create: { workerId: last.workerId, workerName: last.workerName } },
      },
    });
    await this.recordStatus(id, job.status, status, 'Resume', last.workerName);
    if (job.status === 'ON_HOLD' && job.jobType === 'STANDARD') await this.followDispatch(job.operationId, 'STARTED', last.workerName);
  }

  async complete(id: number, d: any) {
    const job = await this.liveJob(id, PRODUCING_STATUSES);
    await this.qualityGate(id, 'requiredBeforeCompletion');
    await this.closeSession(id, d.qtySession);
    await this.prisma.terminalJob.update({ where: { id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await this.recordStatus(id, job.status, 'COMPLETED', 'Completed', d.by);
    await this.event({
      terminalId: job.terminalId,
      jobId: id,
      workOrderId: job.workOrderId,
      eventType: 'JOB_COMPLETE',
      details: { qtySession: Number(d.qtySession) || 0 },
      createdBy: d.by ?? null,
    });
    if (job.jobType === 'STANDARD') await this.followDispatch(job.operationId, 'COMPLETED', d.by);
    return this.job(id);
  }

  async addMaterial(id: number, d: any) {
    await this.liveJob(id, LIVE_STATUSES);
    const qty = Number(d.qty);
    if (!d.materialId || !d.lotNo?.trim() || !(qty > 0)) throw new BadRequestException('Material, lot and quantity are required.');
    await this.prisma.terminalJobMaterial.create({
      data: {
        jobId: id,
        materialId: Number(d.materialId),
        lotNo: d.lotNo.trim(),
        recordedQty: qty,
        balanceQty: 0,
        uomCode: d.uomCode ?? null,
        createdBy: d.by ?? null,
      },
    });
    return this.job(id);
  }

  async saveBalances(id: number, rows: { id: number; balanceQty: number }[]) {
    await this.liveJob(id, LIVE_STATUSES);
    const existing = await this.prisma.terminalJobMaterial.findMany({ where: { jobId: id } });
    const byId = new Map(existing.map((m) => [m.id, m]));
    await this.prisma.$transaction(
      rows
        .filter((r) => byId.has(r.id))
        .map((r) => {
          // Clamped: a typo can't leave more on the machine than was loaded.
          const recorded = Number(byId.get(r.id)!.recordedQty);
          const balanceQty = Math.max(0, Math.min(Number(r.balanceQty) || 0, recorded));
          return this.prisma.terminalJobMaterial.update({ where: { id: r.id }, data: { balanceQty } });
        }),
    );
    return this.job(id);
  }
}
