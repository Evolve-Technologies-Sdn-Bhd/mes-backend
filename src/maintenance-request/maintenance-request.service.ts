import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import * as V from './maintenance-request.options';
import { MwoService } from '../maintenance-work-order/mwo.service';

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const date = (v: unknown) => (v ? new Date(String(v)) : null);
const pad = (n: number, width = 5) => String(n).padStart(width, '0');
const list = (v: unknown) => (Array.isArray(v) ? v : text(v) ? [String(v)] : []);

function need(d: Record<string, any>, keys: string[]) {
  const missing = keys.filter((k) => text(d[k]) === null && !(Array.isArray(d[k]) && d[k].length));
  if (missing.length) throw new BadRequestException(`Missing: ${missing.join(', ')}.`);
}
function oneOf(value: unknown, options: string[], label: string) {
  if (!options.includes(String(value))) throw new BadRequestException(`Select a ${label}.`);
}

// The request a child record hangs off, read for its number in every list.
const withRequest = { request: { select: { requestNo: true, status: true } } };

@Injectable()
export class MaintenanceRequestService {
  constructor(
    private prisma: PrismaService,
    private workOrders: MwoService,
    private notifications: NotificationsService,
  ) {}

  // ── What the forms pick from ───────────────────────────────

  async options(kind: string) {
    if (kind === 'requests') {
      const rows = await this.prisma.maintenanceRequest.findMany({ select: { id: true, requestNo: true, title: true, status: true, sourceType: true, sourceReference: true }, orderBy: { id: 'desc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.requestNo} ${r.title}`, status: r.status, sourceType: r.sourceType, sourceReference: r.sourceReference }));
    }
    if (kind === 'assets') {
      const rows = await this.prisma.equipment.findMany({ select: { id: true, equipmentCode: true, equipmentName: true, organizationUnitId: true }, orderBy: { equipmentCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.equipmentCode} ${r.equipmentName}`, orgUnitId: r.organizationUnitId }));
    }
    if (kind === 'units') {
      const rows = await this.prisma.organizationUnit.findMany({ where: { status: 'Active' }, select: { id: true, unitCode: true, unitName: true }, orderBy: { unitCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.unitCode} ${r.unitName}` }));
    }
    if (kind === 'users') {
      const rows = await this.prisma.user.findMany({ where: { isActive: true }, select: { fullName: true }, orderBy: { fullName: 'asc' } });
      return rows.map((r) => ({ value: r.fullName, label: r.fullName }));
    }
    if (kind === 'escalate-to') {
      return Object.entries(V.ESCALATE_TO).map(([level, role]) => ({ value: role, label: `${role} (${level})`, level }));
    }
    if (kind === 'downtimes') {
      const rows = await this.prisma.downtimeEvent.findMany({ include: { machine: { select: { equipmentCode: true } } }, orderBy: { id: 'desc' }, take: 200 });
      return rows.map((r) => ({
        value: r.id,
        label: `DT-${pad(r.id, 6)} — ${r.machine.equipmentCode} — ${r.cause ?? r.category ?? 'Downtime'} — ${r.startTime.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`,
        machineId: r.machineId,
      }));
    }
    if (kind === 'executions') {
      const rows = await this.prisma.terminalJob.findMany({
        include: { workOrder: { select: { workOrderNo: true } }, operation: { select: { operationCode: true } }, machine: { select: { equipmentCode: true } } },
        orderBy: { id: 'desc' },
        take: 200,
      });
      return rows.map((j) => ({ value: j.id, label: `${j.jobNo} — ${j.workOrder.workOrderNo} — ${j.operation.operationCode} — ${j.machine?.equipmentCode ?? '-'}`, machineId: j.machineId }));
    }
    if (kind === 'operations') {
      const rows = await this.prisma.plannedWorkOrderOperation.findMany({
        where: { workOrder: { status: { notIn: ['Completed', 'Cancelled'] } } },
        include: { workOrder: { select: { workOrderNo: true } }, assignments: { select: { equipmentId: true } } },
        orderBy: [{ workOrderId: 'asc' }, { sequence: 'asc' }],
      });
      return rows.map((o) => ({ value: o.id, label: `${o.workOrder.workOrderNo} / ${o.operationCode} — ${o.operationName}`, machineIds: o.assignments.map((a) => a.equipmentId).filter(Boolean) }));
    }
    if (kind === 'sources') return this.sources();
    throw new NotFoundException();
  }

  // What a request can point back to, by source type. Manual needs nothing.
  private async sources() {
    const [events, downtimes, jobs, ops] = await Promise.all([
      this.prisma.terminalEvent.findMany({
        where: { eventType: { in: ['EQUIPMENT_CHECK', 'EQUIPMENT_ISSUE', 'PROBLEM', 'INSPECTION', 'QUALITY_HOLD', 'DOWNTIME'] } },
        select: { id: true, eventType: true, reason: true, createdAt: true, details: true },
        orderBy: { id: 'desc' },
        take: 300,
      }),
      this.options('downtimes'),
      this.prisma.terminalJob.findMany({ select: { jobNo: true }, orderBy: { id: 'desc' }, take: 100 }),
      this.options('operations'),
    ]);
    const evt = (e: (typeof events)[number]) => `EVT-${pad(e.id)}`;
    const failed = (e: (typeof events)[number]) => (e.details as Record<string, unknown>)?.overallResult === 'Fail';
    return [
      ...events
        .filter((e) => ['EQUIPMENT_ISSUE', 'PROBLEM', 'DOWNTIME'].includes(e.eventType))
        .map((e) => ({ value: evt(e), label: `${evt(e)} — ${e.eventType} — ${e.reason ?? ''}`.trim(), sourceType: 'OPERATOR_TERMINAL' })),
      ...events
        .filter((e) => e.eventType === 'EQUIPMENT_CHECK')
        .map((e) => ({ value: evt(e), label: `${evt(e)} — Equipment check ${(e.details as Record<string, unknown>)?.overallResult ?? ''}`.trim(), sourceType: 'EQUIPMENT_CHECK' })),
      ...(downtimes as { value: number; label: string }[]).map((d) => ({ value: `DT-${pad(d.value, 6)}`, label: d.label, sourceType: 'DOWNTIME' })),
      ...events
        .filter((e) => e.eventType === 'QUALITY_HOLD' || (e.eventType === 'INSPECTION' && failed(e)))
        .map((e) => ({ value: `QC-${pad(e.id)}`, label: `QC-${pad(e.id)} — ${e.eventType === 'QUALITY_HOLD' ? 'Quality hold' : 'Inspection failed'}`, sourceType: 'QUALITY' })),
      ...(ops as { label: string }[]).map((o) => ({ value: o.label.split(' — ')[0], label: o.label, sourceType: 'PRODUCTION' })),
      ...jobs.map((j) => ({ value: j.jobNo, label: `${j.jobNo} — execution`, sourceType: 'PRODUCTION' })),
    ];
  }

  // ── Requests ───────────────────────────────────────────────

  private async move(r: { id: number; status: string }, next: string, reason: string, by?: string | null) {
    if (r.status === next) return;
    await this.prisma.maintenanceRequestHistory.create({ data: { requestId: r.id, previousStatus: r.status, newStatus: next, reason: reason.slice(0, 150), changedBy: by ?? null } });
    await this.prisma.maintenanceRequest.update({ where: { id: r.id }, data: { status: next } });
  }

  async requests() {
    const rows = await this.prisma.maintenanceRequest.findMany({ orderBy: { id: 'desc' } });
    const woIds = rows.map((r) => r.workOrderId).filter(Boolean) as number[];
    const woNo = new Map((await this.prisma.maintenanceWorkOrder.findMany({ where: { id: { in: woIds } }, select: { id: true, woNo: true } })).map((w) => [w.id, w.woNo]));
    const assetIds = [...new Set(rows.map((r) => r.assetId).filter(Boolean))] as number[];
    const unitIds = [...new Set(rows.map((r) => r.orgUnitId).filter(Boolean))] as number[];
    const [assets, units] = await Promise.all([
      this.prisma.equipment.findMany({ where: { id: { in: assetIds } }, select: { id: true, equipmentCode: true, location: true } }),
      this.prisma.organizationUnit.findMany({ where: { id: { in: unitIds } }, select: { id: true, unitName: true } }),
    ]);
    const asset = new Map(assets.map((a) => [a.id, a]));
    const unit = new Map(units.map((u) => [u.id, u]));
    return rows.map((r) => ({
      ...r,
      asset: r.assetId ? asset.get(r.assetId)?.equipmentCode ?? null : null,
      location: r.assetId ? asset.get(r.assetId)?.location ?? null : null,
      organization: r.orgUnitId ? unit.get(r.orgUnitId)?.unitName ?? null : null,
      observedConditionLabel: list(r.observedCondition).join(', '),
      workOrderNo: r.workOrderId ? woNo.get(r.workOrderId) ?? null : null,
    }));
  }

  private requestData(d: any) {
    need(d, ['title', 'requestType', 'sourceType', 'assetId', 'orgUnitId', 'symptomCode', 'observedCondition']);
    oneOf(d.requestType, V.REQUEST_TYPES, 'request type');
    oneOf(d.sourceType, V.SOURCE_TYPES, 'source type');
    if (d.sourceType !== 'MANUAL' && !text(d.sourceReference)) throw new BadRequestException('Select the source reference.');
    // A breakdown says which stoppage it was, and when it began.
    const breakdown = d.requestType === 'BREAKDOWN';
    if (breakdown) need(d, ['breakdownStartedAt']);
    return {
      title: String(d.title).trim(),
      requestType: d.requestType,
      sourceType: d.sourceType,
      sourceReference: d.sourceType === 'MANUAL' ? null : text(d.sourceReference),
      requestedBy: text(d.requestedBy),
      requestedAt: date(d.requestedAt) ?? new Date(),
      assetId: Number(d.assetId),
      component: text(d.component),
      orgUnitId: Number(d.orgUnitId),
      symptomCode: d.symptomCode,
      failureCode: text(d.failureCode),
      alarmCode: text(d.alarmCode),
      observedCondition: list(d.observedCondition),
      description: text(d.description),
      downtimeEventId: breakdown ? num(d.downtimeEventId) : null,
      executionJobId: breakdown ? num(d.executionJobId) : null,
      operationId: breakdown ? num(d.operationId) : null,
      breakdownStartedAt: breakdown ? date(d.breakdownStartedAt) : null,
    };
  }

  private async nextNo() {
    const year = new Date().getFullYear();
    const last = await this.prisma.maintenanceRequest.findFirst({ where: { requestNo: { startsWith: `MR-${year}-` } }, orderBy: { requestNo: 'desc' }, select: { requestNo: true } });
    return `MR-${year}-${pad(last ? Number(last.requestNo.split('-')[2]) + 1 : 1)}`;
  }

  async createRequest(d: any) {
    return this.prisma.maintenanceRequest.create({ data: { ...this.requestData(d), requestNo: await this.nextNo() } });
  }

  // For the floor: a terminal report becomes a request, already filled in.
  async raise(d: {
    title: string; requestType: string; sourceType: string; sourceReference?: string | null; requestedBy?: string | null; assetId: number;
    symptomCode: string; failureCode?: string | null; observedCondition: string[]; description?: string | null; downtimeEventId?: number | null;
    executionJobId?: number | null; operationId?: number | null; breakdownStartedAt?: Date | null;
  }) {
    const asset = await this.prisma.equipment.findUnique({ where: { id: d.assetId }, select: { organizationUnitId: true } });
    return this.prisma.maintenanceRequest.create({
      data: { ...d, orgUnitId: asset?.organizationUnitId ?? null, requestNo: await this.nextNo(), observedCondition: d.observedCondition },
    });
  }

  private async request(id: number) {
    const r = await this.prisma.maintenanceRequest.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Maintenance request not found');
    return r;
  }

  async updateRequest(id: number, d: any) {
    const r = await this.request(id);
    if (!V.EDITABLE.includes(r.status)) throw new BadRequestException(`${r.requestNo} is ${r.status}; only an open request can be edited.`);
    return this.prisma.maintenanceRequest.update({ where: { id }, data: this.requestData({ ...r, ...d }) });
  }

  async removeRequest(id: number) {
    const r = await this.request(id);
    if (!V.EDITABLE.includes(r.status)) throw new BadRequestException(`${r.requestNo} is ${r.status}; only an open request can be deleted.`);
    return this.prisma.maintenanceRequest.delete({ where: { id } });
  }

  async history() {
    const rows = await this.prisma.maintenanceRequestHistory.findMany({ include: withRequest, orderBy: { id: 'desc' } });
    return rows.map((r) => ({ ...r, requestNo: r.request.requestNo }));
  }

  // ── Records under a request ────────────────────────────────

  private async liveRequest(id: unknown) {
    const r = await this.request(Number(id));
    return r;
  }

  private flat<T extends { request: { requestNo: string } }>(rows: T[]) {
    return rows.map((r) => ({ ...r, requestNo: r.request.requestNo, request: undefined }));
  }

  async assessments() {
    const rows = await this.prisma.maintenanceAssessment.findMany({ include: withRequest, orderBy: { id: 'desc' } });
    return this.flat(rows).map((a) => ({
      ...a,
      requiredSkillsLabel: list(a.requiredSkills).join(', '),
      durationLabel: a.duration !== null ? `${Number(a.duration)} ${a.durationUom ?? ''}`.trim() : null,
      lostCapacityLabel: a.lostCapacity !== null ? `${Number(a.lostCapacity)} ${a.lostCapacityUom ?? ''}`.trim() : null,
      productionStopped: a.productionStatus === 'Stopped' ? 'Yes' : 'No',
      lostCapacity: num(a.lostCapacity),
      duration: num(a.duration),
    }));
  }

  private assessmentData(d: any) {
    need(d, ['requestId', 'priority', 'assetCriticality', 'productionStatus', 'safetyImpact', 'qualityImpact', 'suspectedCause', 'requiredSkills', 'shutdownRequired', 'vendorRequired']);
    oneOf(d.priority, V.PRIORITIES, 'priority');
    return {
      requestId: Number(d.requestId),
      priority: d.priority,
      assetCriticality: d.assetCriticality,
      productionStatus: d.productionStatus,
      safetyImpact: d.safetyImpact,
      qualityImpact: d.qualityImpact,
      lostCapacity: num(d.lostCapacity),
      lostCapacityUom: text(d.lostCapacityUom),
      suspectedCause: d.suspectedCause,
      requiredSkills: list(d.requiredSkills),
      duration: num(d.duration),
      durationUom: text(d.durationUom),
      shutdownRequired: d.shutdownRequired,
      vendorRequired: d.vendorRequired,
      notes: text(d.notes),
      assessedBy: text(d.assessedBy),
      assessedAt: date(d.assessedAt) ?? new Date(),
    };
  }

  async createAssessment(d: any) {
    const r = await this.liveRequest(d.requestId);
    if (V.CLOSED.includes(r.status)) throw new BadRequestException(`${r.requestNo} is ${r.status}.`);
    const row = await this.prisma.maintenanceAssessment.create({ data: this.assessmentData(d) });
    if (r.status === 'OPEN') await this.move(r, 'TRIAGED', 'Assessment completed', row.assessedBy);
    return row;
  }

  async triages() {
    return this.flat(await this.prisma.maintenanceTriage.findMany({ include: withRequest, orderBy: { id: 'desc' } }));
  }

  // The decision sets where the request goes; a work order decision opens the
  // maintenance work order for its asset.
  async createTriage(d: any) {
    need(d, ['requestId', 'priority', 'decision']);
    oneOf(d.decision, V.TRIAGE_DECISIONS, 'triage decision');
    const r = await this.liveRequest(d.requestId);
    if (V.CLOSED.includes(r.status)) throw new BadRequestException(`${r.requestNo} is already ${r.status}.`);
    const row = await this.prisma.maintenanceTriage.create({
      data: {
        requestId: r.id,
        priority: d.priority,
        assessmentResults: text(d.assessmentResults),
        decision: d.decision,
        notes: text(d.notes),
        decidedBy: text(d.decidedBy),
        decidedAt: date(d.decidedAt) ?? new Date(),
      },
    });
    if (d.decision === 'CREATE_WORK_ORDER') {
      // A maintenance work order, for planners to fill in. If it can't be
      // raised, the decision isn't kept either.
      let wo;
      try {
        wo = await this.workOrders.fromRequest(r.id, row);
      } catch (e) {
        await this.prisma.maintenanceTriage.delete({ where: { id: row.id } });
        throw e;
      }
      await this.move(r, 'TRIAGED', 'Triaged', row.decidedBy);
      await this.move({ ...r, status: 'TRIAGED' }, 'WO_CREATED', `Work order ${wo.woNo} generated`, 'System');
    } else {
      await this.move(r, V.DECISION_STATUS[d.decision], row.notes ?? d.decision, row.decidedBy);
    }
    return row;
  }

  async duplicates() {
    const rows = await this.prisma.maintenanceDuplicate.findMany({ include: withRequest, orderBy: { id: 'desc' } });
    const ids = [...new Set(rows.map((r) => r.duplicateOfId))];
    const of = new Map((await this.prisma.maintenanceRequest.findMany({ where: { id: { in: ids } }, select: { id: true, requestNo: true } })).map((r) => [r.id, r.requestNo]));
    return this.flat(rows).map((r) => ({ ...r, duplicateOfNo: of.get(r.duplicateOfId) ?? null }));
  }

  async createDuplicate(d: any) {
    need(d, ['requestId', 'duplicateOfId', 'reason']);
    oneOf(d.reason, V.DUPLICATE_REASONS, 'duplicate reason');
    if (Number(d.requestId) === Number(d.duplicateOfId)) throw new BadRequestException("A request can't duplicate itself.");
    const r = await this.liveRequest(d.requestId);
    const of = await this.request(Number(d.duplicateOfId));
    const row = await this.prisma.maintenanceDuplicate.create({
      data: { requestId: r.id, duplicateOfId: of.id, reason: d.reason, remarks: text(d.remarks), checkedBy: text(d.checkedBy) },
    });
    await this.prisma.maintenanceRequest.update({ where: { id: r.id }, data: { duplicateOfId: of.id } });
    await this.move(r, 'DUPLICATE', `Linked to ${of.requestNo}`, row.checkedBy);
    return row;
  }

  async troubleshooting() {
    return this.flat(await this.prisma.maintenanceTroubleshooting.findMany({ include: withRequest, orderBy: { id: 'desc' } }));
  }

  async createTroubleshooting(d: any) {
    need(d, ['requestId', 'checkPerformed', 'result', 'resolved']);
    await this.liveRequest(d.requestId);
    return this.prisma.maintenanceTroubleshooting.create({
      data: {
        requestId: Number(d.requestId),
        checkPerformed: String(d.checkPerformed).trim(),
        result: String(d.result).trim(),
        temporaryFix: text(d.temporaryFix),
        resolved: d.resolved,
        attachments: Array.isArray(d.attachments) && d.attachments.length ? d.attachments : Prisma.JsonNull,
        performedBy: text(d.performedBy),
        performedAt: date(d.performedAt) ?? new Date(),
      },
    });
  }

  // Files arrive on troubleshooting records; this lists them on their own.
  async attachments() {
    const rows = await this.prisma.maintenanceTroubleshooting.findMany({ where: { attachments: { not: Prisma.JsonNull } }, include: withRequest, orderBy: { id: 'desc' } });
    const kind = (name: string) => (/\.(png|jpe?g|gif|webp)$/i.test(name) ? 'PHOTO' : /\.(mp4|mov|avi)$/i.test(name) ? 'VIDEO' : /\.(csv|xlsx?)$/i.test(name) ? 'DATA' : 'DOCUMENT');
    return rows.flatMap((t) =>
      ((t.attachments as { name: string; dataUrl: string }[]) ?? []).map((a, i) => ({
        id: `${t.id}-${i}`,
        requestNo: t.request.requestNo,
        file: a.name,
        type: kind(a.name),
        description: t.checkPerformed,
        uploadedBy: t.performedBy,
        date: t.performedAt,
        dataUrl: a.dataUrl,
      })),
    );
  }

  async containments() {
    return this.flat(await this.prisma.maintenanceContainment.findMany({ include: withRequest, orderBy: { id: 'desc' } }));
  }

  private containmentData(d: any) {
    need(d, ['requestId', 'actionType', 'actionDescription', 'personInCharge', 'status']);
    oneOf(d.actionType, V.CONTAINMENT_TYPES, 'action type');
    oneOf(d.status, V.CONTAINMENT_STATUSES, 'status');
    return {
      requestId: Number(d.requestId),
      actionType: d.actionType,
      actionDescription: String(d.actionDescription).trim(),
      personInCharge: d.personInCharge,
      status: d.status,
      performedBy: text(d.performedBy),
      performedAt: date(d.performedAt) ?? new Date(),
      completedAt: d.status === 'COMPLETED' ? (date(d.completedAt) ?? new Date()) : null,
    };
  }

  async createContainment(d: any) {
    await this.liveRequest(d.requestId);
    return this.prisma.maintenanceContainment.create({ data: this.containmentData(d) });
  }

  async updateContainment(id: number, d: any) {
    const c = await this.prisma.maintenanceContainment.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Containment not found');
    return this.prisma.maintenanceContainment.update({ where: { id }, data: this.containmentData({ ...c, ...d }) });
  }

  async assignments() {
    return this.flat(await this.prisma.maintenanceAssignment.findMany({ include: withRequest, orderBy: { id: 'desc' } }));
  }

  async createAssignment(d: any) {
    need(d, ['requestId', 'team', 'employee', 'responseTarget', 'resolutionTarget']);
    oneOf(d.team, V.TEAMS, 'maintenance team');
    if (new Date(d.resolutionTarget) < new Date(d.responseTarget)) throw new BadRequestException('Resolution target is before the response target.');
    const r = await this.liveRequest(d.requestId);
    if (V.CLOSED.includes(r.status)) throw new BadRequestException(`${r.requestNo} is ${r.status}.`);
    const row = await this.prisma.maintenanceAssignment.create({
      data: { requestId: r.id, team: d.team, employee: d.employee, responseTarget: date(d.responseTarget)!, resolutionTarget: date(d.resolutionTarget)! },
    });
    // The technician hears about it in their inbox.
    const due = row.resolutionTarget.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    await this.notifications.notifyNames([row.employee], {
      type: 'maintenance',
      title: `${r.requestNo} assigned to you`,
      body: `${r.title}. Resolve by ${due} (${row.team}).`,
      link: `/maintenance/requests?q=${encodeURIComponent(r.requestNo)}`,
    }, d.by);
    return row;
  }

  // Starting the work puts the request in progress; finishing it resolves it.
  async progressAssignment(id: number, step: 'start' | 'complete', by?: string) {
    const a = await this.prisma.maintenanceAssignment.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Assignment not found');
    const next = step === 'start' ? 'IN_PROGRESS' : 'COMPLETED';
    if (step === 'start' && a.status !== 'ASSIGNED') throw new BadRequestException('Only an assigned job can be started.');
    if (step === 'complete' && a.status === 'COMPLETED') throw new BadRequestException('This is already complete.');
    const row = await this.prisma.maintenanceAssignment.update({ where: { id }, data: { status: next } });
    const r = await this.request(a.requestId);
    if (step === 'start') await this.move(r, 'IN_PROGRESS', 'Technician started work', by ?? a.employee);
    else await this.move(r, 'RESOLVED', 'Repair completed', by ?? a.employee);
    return row;
  }

  async escalations() {
    return this.flat(await this.prisma.maintenanceEscalation.findMany({ include: withRequest, orderBy: { id: 'desc' } }));
  }

  async createEscalation(d: any) {
    need(d, ['requestId', 'level', 'escalatedTo', 'reason']);
    oneOf(d.level, V.ESCALATION_LEVELS, 'escalation level');
    if (V.ESCALATE_TO[d.level] !== d.escalatedTo) throw new BadRequestException(`${d.level} escalates to ${V.ESCALATE_TO[d.level]}.`);
    await this.liveRequest(d.requestId);
    return this.prisma.maintenanceEscalation.create({
      data: { requestId: Number(d.requestId), level: d.level, escalatedTo: d.escalatedTo, reason: String(d.reason).trim(), escalatedBy: text(d.escalatedBy), escalatedAt: date(d.escalatedAt) ?? new Date() },
    });
  }

  async resolveEscalation(id: number) {
    const e = await this.prisma.maintenanceEscalation.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Escalation not found');
    if (e.status === 'RESOLVED') throw new BadRequestException('This escalation is already resolved.');
    return this.prisma.maintenanceEscalation.update({ where: { id }, data: { status: 'RESOLVED' } });
  }

  // Deleting a record under a request leaves the request's history as it was.
  remove(kind: string, id: number) {
    const table = {
      assessments: this.prisma.maintenanceAssessment,
      triages: this.prisma.maintenanceTriage,
      duplicates: this.prisma.maintenanceDuplicate,
      troubleshooting: this.prisma.maintenanceTroubleshooting,
      containments: this.prisma.maintenanceContainment,
      assignments: this.prisma.maintenanceAssignment,
      escalations: this.prisma.maintenanceEscalation,
    }[kind] as unknown as { delete: (a: { where: { id: number } }) => Promise<unknown> };
    if (!table) throw new NotFoundException();
    return table.delete({ where: { id } });
  }
}
