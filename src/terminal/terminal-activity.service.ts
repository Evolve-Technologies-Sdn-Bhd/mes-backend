import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { DispatchService } from '../dispatching/dispatch.service';
import { MaterialRequisitionsService } from '../material-requisitions/material-requisitions.service';
import { TerminalService } from './terminal.service';
import { QualityService } from '../quality/quality.service';
import { evaluate } from '../quality/quality.evaluate';
import { NotificationsService } from '../notifications/notifications.service';
import { MaintenanceRequestService } from '../maintenance-request/maintenance-request.service';
import {
  CHANGE_FIELDS,
  CLOSE_FIELDS,
  DAMAGED_TOOL_TYPES,
  LIVE_STATUSES,
  MACHINE_STATUS,
  SINGLE_OPEN,
  STOPPAGES,
  STOPPED_MACHINE_STATES,
  STOPPING_HOLD_SCOPES,
  SUBSTITUTION,
} from './terminal.options';

const filled = (v: unknown) => v !== undefined && v !== null && v !== '';

// How a floor report reads as a maintenance request.
const SYMPTOM_FOR: Record<string, string> = {
  Leakage: 'LEAKAGE',
  'Abnormal Noise': 'ABNORMAL_NOISE',
  'Abnormal Vibration': 'ABNORMAL_VIBRATION',
  'Machine Alarm / Error': 'ALARM_TRIGGERED',
  'Physical Damage': 'BREAKAGE',
  'Electrical Issue': 'NO_POWER',
};
const FAILURE_FOR: Record<string, string> = {
  'Mechanical Failure': 'MECHANICAL_FAILURE',
  'Electrical Failure': 'ELECTRICAL_FAILURE',
  'Electrical / Control Issue': 'CONTROL_SYSTEM_FAILURE',
  'Sensor Failure': 'SENSOR_FAILURE',
  'Motor Failure': 'MOTOR_FAILURE',
  'Hydraulic Failure': 'HYDRAULIC_FAILURE',
  'Pneumatic Failure': 'PNEUMATIC_FAILURE',
  'Lubrication Failure': 'LUBRICATION_FAILURE',
  'Cooling System Failure': 'COOLING_SYSTEM_FAILURE',
};
const CONDITION_FOR_STATE: Record<string, string> = {
  Stopped: 'STOPPED',
  'Running Abnormally': 'RUNNING_ABNORMALLY',
  'Reduced Speed': 'REDUCED_PERFORMANCE',
  Alarm: 'ALARM_ACTIVE',
  'Emergency Stop': 'STOPPED',
};
const CONDITION_FOR_STATUS: Record<string, string> = {
  AVAILABLE: 'RUNNING',
  'AVAILABLE WITH RESTRICTION': 'REDUCED_PERFORMANCE',
  BLOCKED: 'STOPPED',
  'UNDER MAINTENANCE': 'STOPPED',
  'OUT OF SERVICE': 'STOPPED',
};
const qcNo = (id: number) => `QC-${String(id).padStart(5, '0')}`;

// Everything done at a terminal besides running the job itself. Each one is a
// TerminalEvent; the ones another module cares about also write there, so a
// downtime shows on the Downtime List and a quality hold holds up dispatching.
@Injectable()
export class TerminalActivityService {
  constructor(
    private prisma: PrismaService,
    private jobs: TerminalService,
    private dispatch: DispatchService,
    private requisitions: MaterialRequisitionsService,
    private quality: QualityService,
    private notifications: NotificationsService,
    private maintenance: MaintenanceRequestService,
  ) {}

  // ── What the forms offer ───────────────────────────────────

  async formOptions() {
    const [uoms, equipment, workers, instructions, qcTerminals, plans] = await Promise.all([
      this.prisma.unitOfMeasure.findMany({ select: { uomCode: true }, orderBy: { uomCode: 'asc' } }),
      this.prisma.equipment.findMany({
        select: { id: true, equipmentCode: true, equipmentName: true },
        orderBy: { equipmentCode: 'asc' },
      }),
      this.jobs.workers(),
      this.prisma.workInstruction.findMany({
        where: { lifecycleStatus: 'Active' },
        select: { instructionCode: true, instructionName: true, instructionType: true },
        orderBy: { instructionCode: 'asc' },
      }),
      this.prisma.operatorTerminal.findMany({
        where: { terminalType: 'QC', isActive: true },
        select: { terminalCode: true, terminalName: true },
        orderBy: { terminalCode: 'asc' },
      }),
      this.quality.effectivePlans(),
    ]);
    const asInstruction = (i: (typeof instructions)[number]) => ({
      value: i.instructionCode,
      label: `${i.instructionCode} ${i.instructionName}`,
    });
    return {
      uoms,
      equipment: equipment.map((e) => ({ value: e.id, label: `${e.equipmentCode} / ${e.equipmentName}` })),
      workers: workers.map((w) => ({ value: w.fullName, label: w.fullName })),
      instructions: instructions.map(asInstruction),
      inspectionPlans: plans,
      qcDestinations: qcTerminals.map((t) => ({ value: t.terminalCode, label: `${t.terminalCode} ${t.terminalName}` })),
    };
  }

  // A scanned work order, as this terminal's operation of it.
  async lookup(woNo: string, operationCode: string, terminalId?: number) {
    const op = await this.prisma.plannedWorkOrderOperation.findFirst({
      where: { operationCode, workOrder: { workOrderNo: (woNo || '').trim() } },
      select: { id: true, workOrderId: true },
    });
    if (!op) throw new NotFoundException(`${woNo} has no ${operationCode} operation.`);

    const wo = await this.jobs.workOrder(op.id);
    const live = await this.prisma.terminalJob.findFirst({
      where: { operationId: op.id, status: { in: LIVE_STATUSES } },
      select: { id: true },
      orderBy: { id: 'desc' },
    });
    const job = live ? await this.jobs.job(live.id) : null;
    const terminal = terminalId ? await this.prisma.operatorTerminal.findUnique({ where: { id: terminalId }, select: { workCenterId: true } }) : null;

    return {
      ...wo,
      job,
      qualityPlan: await this.quality.applicable({ productId: wo.product.id, operationCode, workCenterId: terminal?.workCenterId ?? null }),
      // Product specifications, for work no quality plan covers yet.
      characteristics: await this.characteristics(wo.product.id),
      qcReferences: await this.qcReferences(op.workOrderId),
      lots: [...new Set((job?.usedMaterials ?? []).map((m) => m.lotNo))].map((lot) => ({ value: lot, label: lot })),
    };
  }

  // What an inspection measures: the product's specifications, read as a line
  // an inspector can check against.
  private async characteristics(productId: number) {
    const specs = await this.prisma.productSpecification.findMany({
      where: { productId },
      include: { uom: { select: { uomCode: true } } },
      orderBy: { sortOrder: 'asc' },
    });
    return specs.map((s) => {
      const uom = s.uom?.uomCode ?? '';
      const range =
        s.minimumLimit !== null && s.maximumLimit !== null ? `${Number(s.minimumLimit)} – ${Number(s.maximumLimit)} ${uom}`.trim() : null;
      return { id: s.id, characteristic: s.specification, specification: s.value ?? range ?? '-' };
    });
  }

  // Quality findings on this work order that rework can answer.
  private async qcReferences(workOrderId: number) {
    const events = await this.prisma.terminalEvent.findMany({
      where: { workOrderId, eventType: { in: ['INSPECTION', 'QUALITY_HOLD', 'TRIAL_RUN'] } },
      orderBy: { id: 'desc' },
    });
    const name: Record<string, string> = { INSPECTION: 'Inspection failed', QUALITY_HOLD: 'Quality hold', TRIAL_RUN: 'Trial run failed' };
    return events
      .filter((e) => {
        const d = e.details as Prisma.JsonObject;
        if (e.eventType === 'INSPECTION') return d.overallResult === 'Fail';
        if (e.eventType === 'TRIAL_RUN') return d.result === 'Failed';
        return true;
      })
      .map((e) => ({ value: qcNo(e.id), label: `${qcNo(e.id)} ${name[e.eventType]}` }));
  }

  async verifyMaterial(d: any) {
    const problems: string[] = [];
    const materialId = Number(d.materialId);
    const wo = await this.jobs.workOrder(Number(d.operationId));

    if (!wo.materials.some((m) => m.materialId === materialId)) {
      const substitutes = (await Promise.all(wo.materials.map((m) => this.jobs.substitutes(m.materialId)))).flat();
      if (!substitutes.some((s) => s.materialId === materialId)) problems.push(`This material is not on ${wo.woNo}.`);
    }

    const lot = await this.prisma.materialBatch.findFirst({ where: { batchNo: (d.lotNo || '').trim() } });
    if (!lot) problems.push('This lot is not in stock.');
    else if (lot.materialId !== materialId) problems.push('This lot belongs to a different material.');
    else {
      if (lot.expiryDate && lot.expiryDate < new Date()) problems.push('This lot has expired.');
      if (Number(d.qty) > Number(lot.qtyAvailable)) problems.push(`Only ${Number(lot.qtyAvailable)} is available in this lot.`);
    }
    if (d.terminalId) {
      await this.jobs.event({
        terminalId: Number(d.terminalId),
        jobId: d.jobId ?? null,
        workOrderId: wo.workOrderId,
        eventType: 'MATERIAL_VERIFY',
        details: {
          lotNo: (d.lotNo || '').trim(),
          materialId,
          operationId: Number(d.operationId),
          qty: Number(d.qty),
          uomCode: d.uomCode ?? null,
          result: problems.length ? 'FAIL' : 'PASS',
          problems,
        },
        createdBy: d.by ?? null,
      });
    }
    return { ok: !problems.length, problems };
  }

  // Requests from this terminal, with the status the operator can see. The store
  // side only tells us as far as approved; delivery has no record to read yet.
  async replenishments(terminalId: number) {
    const events = await this.prisma.terminalEvent.findMany({
      where: { terminalId, eventType: 'REPLENISHMENT' },
      orderBy: { id: 'desc' },
      take: 10,
    });
    const numbers = events.map((e) => (e.details as Prisma.JsonObject).requisitionNo as string);
    const requisitions = await this.prisma.materialRequisition.findMany({
      where: { requisitionNo: { in: numbers } },
      select: { requisitionNo: true, status: true },
    });
    const status = new Map(requisitions.map((r) => [r.requisitionNo, r.status]));

    return Promise.all(
      events.map(async (e) => {
        const d = e.details as Prisma.JsonObject;
        const loaded = await this.prisma.terminalEvent.count({
          where: { eventType: 'MATERIAL_LOAD', workOrderId: e.workOrderId, id: { gt: e.id }, details: { path: '$.materialId', equals: d.materialId } },
        });
        const st = status.get(d.requisitionNo as string);
        return {
          id: e.id,
          requisitionNo: d.requisitionNo,
          woNo: d.woNo,
          materialName: d.materialName,
          qty: d.qty,
          status: loaded ? 'LOADED' : st === 'Approved' ? 'FULFILLING' : st === 'Rejected' || st === 'Cancelled' ? st.toUpperCase() : 'REQUESTED',
        };
      }),
    );
  }

  openEvent(terminalId: number, eventType: string) {
    return this.prisma.terminalEvent.findFirst({
      where: { terminalId, eventType, status: 'OPEN' },
      orderBy: { id: 'desc' },
    });
  }

  // ── Recording ──────────────────────────────────────────────

  private requireFields(fields: string[], d: Record<string, any>) {
    const missing = fields.filter((f) => !filled(d[f]));
    if (missing.length) throw new BadRequestException(`Missing: ${missing.join(', ')}.`);
  }

  private requireDetails(type: string, d: Record<string, any>) {
    const fields = CHANGE_FIELDS[type];
    if (!fields) throw new BadRequestException(`Unknown change "${type}".`);
    this.requireFields(fields, d);

    if (type === 'TOOL_CHANGE' && DAMAGED_TOOL_TYPES.includes(d.changeType) && !d.damageDescription?.trim()) {
      throw new BadRequestException('Describe the damage.');
    }
    if (type === 'MATERIAL_CHANGE') {
      if (d.changeType === SUBSTITUTION && (!d.requiredMaterialId || !d.approvalReference?.trim())) {
        throw new BadRequestException('A substitution needs the required material and an approval reference.');
      }
      if (d.disposition === 'Quarantine' && !d.quarantineReason?.trim()) throw new BadRequestException('Enter the quarantine reason.');
      if (d.disposition === 'Scrap' && (!d.scrapReason?.trim() || !(Number(d.scrapQty) > 0))) {
        throw new BadRequestException('Enter the scrap reason and quantity.');
      }
    }
    if (type === 'EQUIPMENT_ISSUE' && d.furtherAction && !d.requiredAction) {
      throw new BadRequestException('Further action needs the required action.');
    }
    if (type === 'CALIBRATION' && !d.readings.length) throw new BadRequestException('Add at least one measurement point.');
  }

  // A tool or mould hangs off the machine it is mounted on, so a change moves
  // that link: the old one comes off, the new one goes on.
  private remount(machineId: number, assetType: 'Tool' | 'Mould', newId: number) {
    return this.prisma.$transaction([
      this.prisma.equipment.updateMany({ where: { parentId: machineId, assetType }, data: { parentId: null } }),
      this.prisma.equipment.update({ where: { id: newId }, data: { parentId: machineId } }),
    ]);
  }

  private async applyMachineStatus(machineId: number | null | undefined, label: string) {
    const status = MACHINE_STATUS[label];
    if (machineId && status) await this.prisma.equipment.update({ where: { id: machineId }, data: { status } });
  }

  private async nextTrialRunNo() {
    const year = new Date().getFullYear();
    const count = await this.prisma.terminalEvent.count({
      where: { eventType: 'TRIAL_RUN', createdAt: { gte: new Date(year, 0, 1) } },
    });
    return `TR-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  private async startRework(b: any, terminalId: number, d: Record<string, any>) {
    if (!b.operationId) throw new BadRequestException('Scan a work order first.');
    const worker = await this.jobs.worker(b.byId);
    await this.jobs.assertFree(terminalId);
    const job = await this.prisma.terminalJob.create({
      data: {
        jobNo: await this.jobs.nextJobNo(),
        jobType: 'REWORK',
        status: 'REWORK',
        reworkQty: Number(d.qty),
        terminalId,
        workOrderId: Number(b.workOrderId),
        operationId: Number(b.operationId),
        machineId: b.machineId ?? null,
        productionStartedAt: new Date(),
        sessions: { create: { workerId: worker.id, workerName: worker.fullName } },
      },
    });
    await this.jobs.recordStatus(job.id, 'CREATED', 'REWORK', 'Rework', worker.fullName);
    return job.id;
  }

  private async startDowntime(b: any, d: Record<string, any>) {
    if (!b.machineId) throw new BadRequestException('This terminal has no machine.');
    const reporter = await this.jobs.worker(b.byId);
    const machineId = Number(b.machineId);
    const machine = await this.prisma.equipment.findUnique({ where: { id: machineId }, select: { status: true } });
    const stopped = STOPPED_MACHINE_STATES.includes(d.machineState);

    const downtime = await this.prisma.downtimeEvent.create({
      data: { machineId, startTime: new Date(), category: d.category, cause: d.reason, reportedBy: reporter.id },
    });
    if (stopped) await this.prisma.equipment.update({ where: { id: machineId }, data: { status: 'Breakdown' } });
    return { downtimeId: downtime.id, previousMachineStatus: stopped ? machine?.status : null };
  }

  private async raiseIssue(b: any, d: Record<string, any>) {
    const machineId = b.machineId ? Number(b.machineId) : null;
    await this.applyMachineStatus(machineId, d.machineStatus);
    return {};
  }

  // What the floor reports becomes a maintenance request, to be triaged like
  // any other. The event keeps the request number it raised.
  private async raiseRequest(eventId: number, b: any, d: Record<string, any>) {
    const assetId = Number(d.equipmentId ?? b.machineId);
    if (!assetId) return;
    const ref = `EVT-${String(eventId).padStart(5, '0')}`;
    const by = b.by ?? null;
    let req;
    if (b.eventType === 'EQUIPMENT_ISSUE') {
      req = await this.maintenance.raise({
        title: `${d.category}${d.description ? `: ${d.description}` : ''}`.slice(0, 150),
        requestType: 'CORRECTIVE',
        sourceType: 'OPERATOR_TERMINAL',
        sourceReference: ref,
        requestedBy: by,
        assetId,
        symptomCode: SYMPTOM_FOR[d.category] ?? 'OTHER',
        observedCondition: [CONDITION_FOR_STATUS[d.machineStatus] ?? 'UNKNOWN'],
        description: [d.requiredAction && `Required: ${d.requiredAction}`, d.assignedTo && `Suggested: ${d.assignedTo}`, d.actionRemarks].filter(Boolean).join('. ') || null,
      });
    } else if (b.eventType === 'DOWNTIME') {
      req = await this.maintenance.raise({
        title: `${d.category}: ${d.reason}`.slice(0, 150),
        requestType: 'BREAKDOWN',
        sourceType: 'DOWNTIME',
        sourceReference: `DT-${String(d.downtimeId).padStart(6, '0')}`,
        requestedBy: by,
        assetId,
        symptomCode: 'OTHER',
        failureCode: FAILURE_FOR[d.reason] ?? null,
        observedCondition: [CONDITION_FOR_STATE[d.machineState] ?? 'UNKNOWN'],
        description: d.description || null,
        downtimeEventId: Number(d.downtimeId),
        executionJobId: b.jobId ?? null,
        operationId: b.operationId ?? null,
        breakdownStartedAt: new Date(),
      });
    } else {
      req = await this.maintenance.raise({
        title: `Equipment check failed: ${d.failureCategory}`,
        requestType: 'CORRECTIVE',
        sourceType: 'EQUIPMENT_CHECK',
        sourceReference: ref,
        requestedBy: by,
        assetId,
        symptomCode: 'OTHER',
        observedCondition: [CONDITION_FOR_STATUS[d.machineStatus] ?? 'UNKNOWN'],
        description: d.failureDescription || null,
      });
    }
    return req.requestNo;
  }

  async change(b: any) {
    const type = b.eventType as string;
    const d: Record<string, any> = { ...(b.details ?? {}) };
    const terminal = await this.jobs.terminal(Number(b.terminalId));
    this.requireDetails(type, d);

    if (SINGLE_OPEN.includes(type) && (await this.openEvent(terminal.id, type))) {
      throw new BadRequestException('One of these is already open at this terminal.');
    }

    const needsMachine = type === 'TOOL_CHANGE' || type === 'MOULD_CHANGE';
    if (needsMachine && !b.machineId) throw new BadRequestException('This terminal has no machine.');

    // Steps still to do keep the event open: a setup until it is confirmed, a
    // stoppage until it ends, a failed check until the failure is reported.
    const failed = (type === 'EQUIPMENT_CHECK' && d.overallResult === 'Fail') || (type === 'CALIBRATION' && d.result === 'Fail');
    const open =
      type === 'SETUP' ||
      type === 'TRIAL_RUN' ||
      !!STOPPAGES[type] ||
      failed ||
      (type === 'MOULD_CHANGE' && !!d.trialRunRequired) ||
      (type === 'PRODUCT_CHANGEOVER' && !!d.firstPieceInspection);

    let jobId: number | null = b.jobId ?? null;

    if (type === 'TOOL_CHANGE') await this.remount(Number(b.machineId), 'Tool', Number(d.newToolId));
    if (type === 'MOULD_CHANGE') await this.remount(Number(b.machineId), 'Mould', Number(d.newMouldId));
    if (type === 'MATERIAL_CHANGE' && jobId) {
      await this.jobs.addMaterial(jobId, { materialId: d.materialId, lotNo: d.lotNo, qty: d.qty, uomCode: d.uomCode, by: b.by });
    }
    if (type === 'MATERIAL_LOAD') {
      if (!jobId) throw new BadRequestException('Start this work order before loading material.');
      const check = await this.verifyMaterial({ ...d, operationId: b.operationId });
      if (!check.ok) throw new BadRequestException(check.problems.join(' '));
      await this.jobs.addMaterial(jobId, { materialId: d.materialId, lotNo: d.lotNo, qty: d.qty, uomCode: d.uomCode, by: b.by });
    }
    if (type === 'REPLENISHMENT') {
      const requester = await this.jobs.worker(b.byId);
      const material = await this.prisma.material.findUnique({
        where: { id: Number(d.materialId) },
        select: { materialCode: true, materialName: true },
      });
      if (!material) throw new NotFoundException('Material not found');
      const requisition = await this.requisitions.create({
        status: 'Pending',
        requestedById: requester.id,
        jobOrderId: d.woNo ?? null,
        requestedDate: new Date().toISOString(),
        items: [{ materialId: Number(d.materialId), materialName: material.materialName, materialCode: material.materialCode, quantity: d.qty, uom: d.uomCode ?? null }],
      } as any);
      d.requisitionNo = requisition.requisitionNo;
      d.materialName = material.materialName;
    }
    if (type === 'INSPECTION') await this.judgeInspection(b, d);
    if (type === 'REWORK') jobId = await this.startRework(b, terminal.id, d);
    if (type === 'TRIAL_RUN') d.trialRunNo = await this.nextTrialRunNo();
    if (type === 'DOWNTIME') Object.assign(d, await this.startDowntime(b, d));
    if (type === 'EQUIPMENT_ISSUE') Object.assign(d, await this.raiseIssue(b, d));

    if (STOPPAGES[type] && jobId) {
      const { status, reason } = STOPPAGES[type];
      d.jobStopped = await this.jobs.halt(jobId, status, reason, b.by);
    }

    const saved = await this.jobs.event({
      terminalId: terminal.id,
      jobId,
      workOrderId: b.workOrderId ?? null,
      eventType: type,
      status: open ? 'OPEN' : 'CLOSED',
      reason: d.reason ?? d.setupReason ?? null,
      details: d,
      createdBy: b.by ?? null,
    });

    // The screen hears what the failure set off.
    if (type === 'INSPECTION' && d.overallResult === 'Fail') return (await this.react(saved.id, b, d, jobId)) ?? saved;

    // An issue needing more than a quick fix, or a stoppage needing maintenance,
    // goes to the maintenance team as a request.
    if ((type === 'EQUIPMENT_ISSUE' && d.furtherAction) || (type === 'DOWNTIME' && d.maintenanceRequired !== false)) {
      const requestNo = await this.raiseRequest(saved.id, { ...b, eventType: type }, d);
      if (requestNo) return this.prisma.terminalEvent.update({ where: { id: saved.id }, data: { details: { ...d, maintenanceRequestNo: requestNo } } });
    }

    if (type === 'QUALITY_HOLD' && b.workOrderId) {
      await this.dispatch.createHold({
        workOrderId: b.workOrderId,
        operationId: b.operationId ?? null,
        holdType: 'QUALITY_HOLD',
        reference: qcNo(saved.id),
        reason: `${d.reason}: ${d.description}`,
        createdBy: b.by ?? null,
      });
      if (jobId && STOPPING_HOLD_SCOPES.includes(d.scope)) await this.jobs.halt(jobId, 'ON_HOLD', 'QUALITY_HOLD', b.by);
    }
    return saved;
  }

  // Each reading is judged by the plan's criteria, whatever the screen said, and
  // the overall result follows from them: a failed characteristic fails it.
  private async judgeInspection(b: any, d: Record<string, any>) {
    if (!b.operationId) return;
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({
      where: { id: Number(b.operationId) },
      select: { operationCode: true, workOrder: { select: { productId: true } } },
    });
    const terminal = await this.prisma.operatorTerminal.findUnique({ where: { id: Number(b.terminalId) }, select: { workCenterId: true } });
    const plan = op ? await this.quality.applicable({ productId: op.workOrder.productId, operationCode: op.operationCode, workCenterId: terminal?.workCenterId ?? null }) : null;
    if (!plan) return;

    const stage = plan.stages.find((st) => st.id === Number(d.stageId));
    if (!stage) throw new BadRequestException(`Select the ${plan.planCode} stage being inspected.`);
    const given = new Map(((d.characteristics ?? []) as Record<string, any>[]).map((r) => [Number(r.id), r]));
    const missing = stage.characteristics.filter((c) => c.mandatory && !filled(given.get(c.id)?.actual));
    if (missing.length) throw new BadRequestException(`Enter results for: ${missing.map((c) => c.code).join(', ')}.`);

    d.characteristics = stage.characteristics.map((c) => {
      const row = given.get(c.id) ?? {};
      const judged = evaluate(c, row.actual);
      return { ...c, actual: row.actual ?? '', result: judged ?? row.result ?? null };
    });
    // A text reading has no rule to judge it by, so a person must.
    const unjudged = d.characteristics.filter((c: any) => c.mandatory && !c.result);
    if (unjudged.length) throw new BadRequestException(`Mark Pass or Fail for: ${unjudged.map((c: any) => c.code).join(', ')}.`);
    const failed = d.characteristics.filter((c: any) => c.result === 'Fail');
    d.planCode = plan.planCode;
    d.revisionNo = plan.revisionNo;
    d.stageName = stage.stageName;
    d.stopOnFailure = stage.stopOnFailure;
    d.failedCharacteristics = failed.map((c: any) => c.code);
    // A failed reading fails it; so does an inspector who saw a reason to.
    d.overallResult = failed.length || d.overallResult === 'Fail' ? 'Fail' : 'Pass';
  }

  // What a failed inspection sets off, from its stage and the characteristics
  // that failed: stop the job, hold the order, tell QA / QC.
  private async react(eventId: number, b: any, d: Record<string, any>, jobId: number | null) {
    const failed = ((d.characteristics ?? []) as Record<string, any>[]).filter((c) => c.result === 'Fail');
    const any = (flag: string) => failed.some((c) => c[flag]);
    const actions: string[] = [];

    if (jobId && (d.stopOnFailure || any('stopOperation'))) {
      if (await this.jobs.halt(jobId, 'ON_HOLD', 'QUALITY_FAIL', b.by)) actions.push('Job stopped');
    }
    if (b.workOrderId && any('createHold')) {
      await this.dispatch.createHold({
        workOrderId: b.workOrderId,
        operationId: b.operationId ?? null,
        holdType: 'INSPECTION_HOLD',
        reference: qcNo(eventId),
        reason: `${d.planCode ?? 'Inspection'} failed: ${(d.failedCharacteristics ?? []).join(', ')}`,
        createdBy: b.by ?? null,
      });
      actions.push('Inspection hold placed');
    }
    // No NCR register yet: the request is kept on the record for when there is.
    if (any('createNcr')) actions.push('NCR requested');
    if (any('notificationRequired')) {
      const people = await this.prisma.user.findMany({ where: { isActive: true, role: { roleName: { in: ['QA', 'QC'] } } }, select: { id: true } });
      for (const p of people) {
        await this.notifications.create({
          userId: p.id,
          type: 'quality',
          title: `Inspection failed: ${d.woNo ?? ''}`.trim(),
          body: `${d.planCode ?? ''} ${d.stageName ?? ''} — ${(d.failedCharacteristics ?? []).join(', ')} failed.`.trim(),
          link: '/execution/production',
        });
      }
      actions.push(`QA / QC notified (${people.length})`);
    }
    if (!actions.length) return null;
    return this.prisma.terminalEvent.update({ where: { id: eventId }, data: { details: { ...d, reactions: actions } } });
  }

  private async closeDowntime(previous: Record<string, any>, d: Record<string, any>) {
    await this.prisma.downtimeEvent.update({
      where: { id: Number(previous.downtimeId) },
      data: { endTime: new Date(), cause: `${previous.reason} — root cause: ${d.rootCause}` },
    });
    // Not Ready stays down until maintenance says otherwise.
    if (previous.previousMachineStatus && d.machineCondition !== 'Not Ready') {
      const downtime = await this.prisma.downtimeEvent.findUnique({ where: { id: Number(previous.downtimeId) }, select: { machineId: true } });
      await this.prisma.equipment.update({ where: { id: downtime!.machineId }, data: { status: previous.previousMachineStatus } });
    }
  }

  // The next step of an open event: its fields merge into the details, and
  // `close` finishes it.
  async advance(id: number, b: any) {
    const event = await this.prisma.terminalEvent.findUnique({ where: { id } });
    if (!event) throw new NotFoundException('Event not found');
    if (event.status !== 'OPEN') throw new BadRequestException('This has already been closed.');

    const previous = (event.details ?? {}) as Record<string, any>;
    const d: Record<string, any> = { ...(b.details ?? {}) };

    if (b.close) {
      this.requireFields(CLOSE_FIELDS[event.eventType] ?? [], d);
      if (event.eventType === 'TRIAL_RUN' && d.result === 'Failed') this.requireFields(['failureCategory', 'failureReason'], d);
      if (event.eventType === 'DOWNTIME') await this.closeDowntime(previous, d);
      if (event.eventType === 'EQUIPMENT_CHECK') {
        await this.applyMachineStatus(previous.equipmentId, d.machineStatus);
        d.maintenanceRequestNo = await this.raiseRequest(id, { eventType: 'EQUIPMENT_CHECK', by: b.by }, { ...previous, ...d });
      }

      if (STOPPAGES[event.eventType]) {
        const from = previous.startTime ? new Date(previous.startTime) : event.createdAt;
        d.endedAt = new Date().toISOString();
        d.durationSeconds = Math.max(0, Math.round((Date.now() - from.getTime()) / 1000));
        if (previous.jobStopped && event.jobId) await this.jobs.autoResume(event.jobId);
      }
    }

    return this.prisma.terminalEvent.update({
      where: { id },
      data: {
        details: { ...previous, ...d },
        ...(b.close && { status: 'CLOSED', closedAt: new Date() }),
      },
    });
  }
}
