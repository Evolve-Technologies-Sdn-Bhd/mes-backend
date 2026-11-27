import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PmService, nextDue } from '../preventive-maintenance/pm.service';
import * as V from './mwo.options';

type Db = Prisma.TransactionClient | PrismaService;

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const bool = (v: unknown) => v === true || v === 'Yes' || v === 'true' || v === 1;
const when = (v: unknown) => (v ? new Date(String(v)) : null);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const code = (prefix: string, id: number, width = 3) => `${prefix}-${String(id).padStart(width, '0')}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function need(d: Record<string, any>, keys: string[], where = '') {
  const missing = keys.filter((k) => text(d[k]) === null);
  if (missing.length) throw new BadRequestException(`${where}Missing: ${missing.join(', ')}.`);
}
function oneOf(value: unknown, options: string[], label: string) {
  if (!options.includes(String(value))) throw new BadRequestException(`Select ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}.`);
}
function amount(value: unknown, label: string, allowZero = true) {
  const n = num(value);
  if (n === null || n < 0 || (!allowZero && n === 0)) throw new BadRequestException(`${label} must be ${allowZero ? 'zero or more' : 'more than zero'}.`);
  return n;
}
function period(start: unknown, end: unknown, label = '') {
  const s = when(start);
  const e = when(end);
  if (!s || !e) throw new BadRequestException(`${label}Give the start and end time.`);
  if (e < s) throw new BadRequestException(`${label}The end is before the start.`);
  return { startTime: s, endTime: e, hours: Math.round(((e.getTime() - s.getTime()) / 3_600_000) * 100) / 100 };
}

// Work can be recorded against an order in these states.
const WORKING = ['SCHEDULED', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_TEST'];
const withWo = { workOrder: { select: { woNo: true, status: true } } } as const;

@Injectable()
export class MwoService implements OnModuleInit, OnModuleDestroy {
  constructor(
    private prisma: PrismaService,
    private pm: PmService,
    private notifications: NotificationsService,
  ) {}

  // Whoever is newly on the crew hears about it in their inbox.
  private async tellCrew(w: { woNo: string; woType: string; assetId: number; plannedStart: Date } | null, names: (string | null | undefined)[], by?: string | null) {
    if (!w || !names.length) return;
    const asset = await this.prisma.equipment.findUnique({ where: { id: w.assetId }, select: { equipmentCode: true, equipmentName: true } });
    const when = w.plannedStart.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    await this.notifications.notifyNames(names, {
      type: 'maintenance',
      title: `${w.woNo} assigned to you`,
      body: `${w.woType.toLowerCase().replace(/_/g, ' ')} work on ${asset ? `${asset.equipmentCode} ${asset.equipmentName}` : 'an asset'}, planned to start ${when}.`.replace(/^./, (c) => c.toUpperCase()),
      link: `/maintenance/work-orders?q=${encodeURIComponent(w.woNo)}`,
    }, by);
  }

  // Preventive plans fall due on their own: checked hourly, and on demand.
  private timer?: NodeJS.Timeout;
  onModuleInit() {
    const run = () => this.generatePm().catch(() => undefined);
    setTimeout(run, 30_000).unref();
    this.timer = setInterval(run, 3_600_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ── What the forms pick from ───────────────────────────────

  async options(kind: string) {
    if (['components', 'users', 'materials', 'uoms', 'suppliers', 'tools'].includes(kind)) return this.pm.options(kind);
    if (kind === 'assets') {
      const rows = await this.prisma.equipment.findMany({ where: { assetType: { not: 'Tool' } }, select: { id: true, equipmentCode: true, equipmentName: true, location: true }, orderBy: { equipmentCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.equipmentCode} ${r.equipmentName}`, code: r.equipmentCode, location: r.location }));
    }
    if (kind === 'locations') {
      const rows = await this.prisma.equipment.findMany({ where: { location: { not: null } }, select: { location: true }, distinct: ['location'], orderBy: { location: 'asc' } });
      return rows.map((r) => ({ value: r.location, label: r.location }));
    }
    if (kind === 'work-orders') {
      const [rows, open] = await Promise.all([
        this.prisma.maintenanceWorkOrder.findMany({ select: { id: true, woNo: true, status: true, assetId: true }, orderBy: { id: 'desc' } }),
        this.prisma.mwoException.groupBy({ by: ['workOrderId'], where: { status: { in: V.EXCEPTION_OPEN } }, _count: true }),
      ]);
      const count = new Map(open.map((o) => [o.workOrderId, o._count]));
      const asset = await this.assetCodes();
      // The label carries what closing needs to know at a glance.
      return rows.map((w) => {
        const n = count.get(w.id) ?? 0;
        return { value: w.id, label: `${w.woNo} · ${asset.get(w.assetId) ?? ''} · ${w.status}${n ? ` · ${n} open exception${n > 1 ? 's' : ''}` : ''}`, status: w.status, assetId: w.assetId, openExceptions: n };
      });
    }
    if (kind === 'tasks') {
      const rows = await this.prisma.mwoTask.findMany({ orderBy: [{ workOrderId: 'asc' }, { seq: 'asc' }] });
      return rows.map((t) => ({ value: t.id, label: `${code('WOT', t.id)} · ${t.seq}. ${t.task}`, workOrderId: t.workOrderId, status: t.status, mandatory: t.mandatory }));
    }
    if (kind === 'diagnoses') {
      const rows = await this.prisma.mwoDiagnosis.findMany({ orderBy: { id: 'asc' } });
      return rows.map((d) => ({ value: d.id, label: `${code('DIA', d.id)} · ${d.failureMode}`, workOrderId: d.workOrderId }));
    }
    if (kind === 'sources') return this.sources();
    if (kind === 'fields') return Object.entries(V.CORRECTABLE).flatMap(([entityType, fields]) => Object.entries(fields).map(([value, f]) => ({ entityType, value, label: f.label })));
    if (kind === 'records') return this.records();
    throw new NotFoundException();
  }

  private async assetCodes() {
    const rows = await this.prisma.equipment.findMany({ select: { id: true, equipmentCode: true } });
    return new Map(rows.map((e) => [e.id, e.equipmentCode]));
  }

  // What a work order can point back to, by source type.
  private async sources() {
    const [requests, plans, events] = await Promise.all([
      this.prisma.maintenanceRequest.findMany({ where: { status: { notIn: ['RESOLVED', 'REJECTED', 'DUPLICATE'] } }, select: { requestNo: true, title: true }, orderBy: { id: 'desc' } }),
      this.prisma.pmPlan.findMany({ where: { status: 'ACTIVE' }, select: { planCode: true, planName: true }, orderBy: { planCode: 'asc' } }),
      this.prisma.terminalEvent.findMany({ where: { eventType: { in: ['EQUIPMENT_ISSUE', 'PROBLEM', 'EQUIPMENT_CHECK', 'INSPECTION', 'QUALITY_HOLD'] } }, select: { id: true, eventType: true, reason: true, details: true }, orderBy: { id: 'desc' }, take: 300 }),
    ]);
    const failed = (d: unknown) => (d as Record<string, unknown>)?.overallResult === 'Fail';
    return [
      ...requests.map((r) => ({ value: r.requestNo, label: `${r.requestNo} — ${r.title}`, sourceType: 'MAINTENANCE_REQUEST' })),
      ...plans.map((p) => ({ value: p.planCode, label: `${p.planCode} — ${p.planName}`, sourceType: 'PM_SCHEDULE' })),
      ...events
        .filter((e) => ['EQUIPMENT_ISSUE', 'PROBLEM'].includes(e.eventType) || (e.eventType === 'EQUIPMENT_CHECK' && failed(e.details)))
        .map((e) => ({ value: code('EVT', e.id, 5), label: `${code('EVT', e.id, 5)} — ${e.eventType}${e.reason ? ` — ${e.reason}` : ''}`, sourceType: 'OPERATOR_REPORT' })),
      ...events
        .filter((e) => e.eventType === 'QUALITY_HOLD' || (e.eventType === 'INSPECTION' && failed(e.details)))
        .map((e) => ({ value: code('QC', e.id, 5), label: `${code('QC', e.id, 5)} — ${e.eventType === 'QUALITY_HOLD' ? 'Quality hold' : 'Inspection failed'}`, sourceType: 'INSPECTION' })),
    ];
  }

  // ── Work orders ────────────────────────────────────────────

  private async wo(id: number) {
    const w = await this.prisma.maintenanceWorkOrder.findUnique({ where: { id } });
    if (!w) throw new NotFoundException('Maintenance work order not found');
    return w;
  }

  private async working(id: unknown, allowed = WORKING, what = "work can't be recorded now") {
    const w = await this.wo(Number(id));
    if (!allowed.includes(w.status)) throw new BadRequestException(`${w.woNo} is ${w.status}; ${what}.`);
    return w;
  }

  private async move(db: Db, w: { id: number; status: string }, next: string, reason: string, by?: string | null) {
    if (w.status === next) return;
    await db.mwoHistory.create({ data: { workOrderId: w.id, previousStatus: w.status, newStatus: next, reason: reason.slice(0, 150), changedBy: by ?? null } });
    await db.maintenanceWorkOrder.update({ where: { id: w.id }, data: { status: next } });
    w.status = next;
  }

  // A request follows its work order, with the move in its own history.
  private async moveRequest(db: Db, requestId: number | null, next: string, reason: string, by?: string | null) {
    if (!requestId) return;
    const r = await db.maintenanceRequest.findUnique({ where: { id: requestId } });
    if (!r || r.status === next) return;
    await db.maintenanceRequestHistory.create({ data: { requestId, previousStatus: r.status, newStatus: next, reason: reason.slice(0, 150), changedBy: by ?? null } });
    await db.maintenanceRequest.update({ where: { id: requestId }, data: { status: next } });
  }

  async workOrders() {
    const [rows, asset] = await Promise.all([
      this.prisma.maintenanceWorkOrder.findMany({
        include: { assignments: { orderBy: { id: 'asc' }, take: 1 }, _count: { select: { tasks: true, exceptions: { where: { status: { in: V.EXCEPTION_OPEN } } } } } },
        orderBy: { id: 'desc' },
      }),
      this.assetCodes(),
    ]);
    return rows.map(({ assignments, _count, ...w }) => ({ ...w, asset: asset.get(w.assetId) ?? null, team: assignments[0]?.team ?? null, taskCount: _count.tasks, openExceptions: _count.exceptions }));
  }

  async detail(id: number) {
    const w = await this.prisma.maintenanceWorkOrder.findUnique({
      where: { id },
      include: { tasks: { orderBy: { seq: 'asc' } }, assignments: { orderBy: { id: 'asc' } }, resources: { orderBy: { id: 'asc' } }, spareParts: { orderBy: { id: 'asc' } }, permits: { orderBy: { id: 'asc' } }, isolations: { orderBy: { id: 'asc' } } },
    });
    if (!w) throw new NotFoundException('Maintenance work order not found');
    const keyed = <T extends { id: number }>(p: string, rows: T[]) => rows.map((r) => ({ ...r, key: `${p}${r.id}` }));
    return {
      ...w,
      tasks: keyed('t', w.tasks.map((t) => ({ ...t, duration: num(t.duration) }))),
      assignments: keyed('a', w.assignments),
      resources: keyed('r', w.resources.map((r) => ({ ...r, qty: Number(r.qty) }))),
      spareParts: keyed('s', w.spareParts.map((s) => ({ ...s, plannedQty: Number(s.plannedQty) }))),
      permits: keyed('p', w.permits),
      isolations: keyed('i', w.isolations),
    };
  }

  // The plan of the work, checked whole.
  private async parse(d: any, current?: { requestId: number | null; id: number }) {
    need(d, ['woType', 'priority', 'sourceType', 'assetId', 'plannedStart']);
    oneOf(d.woType, V.WO_TYPES, 'work order type');
    oneOf(d.priority, V.PRIORITIES, 'priority');
    oneOf(d.sourceType, V.SOURCE_TYPES, 'source type');
    const free = V.FREE_SOURCES.includes(d.sourceType);
    if (!free && !text(d.sourceReference)) throw new BadRequestException('Select the source reference.');
    let requestId: number | null = null;
    let pmPlanId: number | null = null;
    if (d.sourceType === 'MAINTENANCE_REQUEST') {
      const r = await this.prisma.maintenanceRequest.findUnique({ where: { requestNo: String(d.sourceReference) } });
      if (!r) throw new BadRequestException(`No maintenance request ${d.sourceReference}.`);
      if (r.workOrderId && r.workOrderId !== current?.id) {
        const other = await this.prisma.maintenanceWorkOrder.findUnique({ where: { id: r.workOrderId } });
        if (other && !V.FINISHED.includes(other.status)) throw new BadRequestException(`${r.requestNo} already has ${other.woNo}.`);
      }
      requestId = r.id;
    }
    if (d.sourceType === 'PM_SCHEDULE') {
      const p = await this.prisma.pmPlan.findUnique({ where: { planCode: String(d.sourceReference) } });
      if (!p) throw new BadRequestException(`No preventive maintenance plan ${d.sourceReference}.`);
      pmPlanId = p.id;
    }
    if (!(await this.prisma.equipment.findUnique({ where: { id: Number(d.assetId) } }))) throw new BadRequestException('The asset no longer exists.');
    const plannedStart = when(d.plannedStart)!;
    const plannedEnd = when(d.plannedEnd);
    if (plannedEnd && plannedEnd < plannedStart) throw new BadRequestException('Planned end is before planned start.');

    const tasks = arr(d.tasks).map((t, i) => {
      need(t, ['seq', 'task', 'expectedResult'], `Task ${i + 1}: `);
      const duration = num(t.duration);
      if (duration !== null) oneOf(t.durationUom, V.DURATION_UOMS, 'duration unit');
      return { seq: amount(t.seq, 'Sequence', false), task: String(t.task).trim(), expectedResult: String(t.expectedResult).trim(), duration, durationUom: duration !== null ? t.durationUom : null, mandatory: bool(t.mandatory) };
    });
    if (!tasks.length) throw new BadRequestException('Add at least one job task.');
    if (new Set(tasks.map((t) => t.seq)).size !== tasks.length) throw new BadRequestException('Two tasks share a sequence number.');

    const assignments = arr(d.assignments).map((a, i) => {
      oneOf(a.role, V.ROLES, 'role');
      if (!text(a.employee) && !num(a.supplierId)) throw new BadRequestException(`Assignment ${i + 1}: name the employee or the supplier.`);
      if (text(a.team)) oneOf(a.team, V.TEAMS, 'team');
      return { employee: text(a.employee), team: text(a.team), supplierId: num(a.supplierId), role: a.role };
    });

    const resources = arr(d.resources).map((r, i) => {
      oneOf(r.resourceType, V.RESOURCE_TYPES, 'resource type');
      need(r, ['resource'], `Resource ${i + 1}: `);
      if (r.resourceType === 'EXTERNAL_SERVICE' && !num(r.supplierId)) throw new BadRequestException(`Resource ${i + 1}: an external service needs its supplier.`);
      return { resourceType: r.resourceType, resource: String(r.resource).trim(), skill: r.resourceType === 'LABOUR' ? text(r.skill) : null, supplierId: num(r.supplierId), qty: amount(r.qty ?? 1, 'Quantity', false), uom: text(r.uom), required: bool(r.required) };
    });

    const spareParts = arr(d.spareParts).map((s, i) => {
      need(s, ['materialId', 'plannedQty', 'uomCode'], `Spare part ${i + 1}: `);
      return { materialId: Number(s.materialId), component: text(s.component), plannedQty: amount(s.plannedQty, 'Planned quantity', false), uomCode: String(s.uomCode), mandatory: bool(s.mandatory), substituteAllowed: bool(s.substituteAllowed) };
    });
    const materialIds = [...new Set(spareParts.map((s) => s.materialId))];
    if ((await this.prisma.material.count({ where: { id: { in: materialIds } } })) !== materialIds.length) throw new BadRequestException('A spare part material no longer exists.');

    const permits = arr(d.permits).map((p) => {
      oneOf(p.permitType, V.PERMIT_TYPES, 'permit type');
      return { permitType: p.permitType, required: bool(p.required), description: text(p.description) };
    });
    const isolations = arr(d.isolations).map((x, i) => {
      oneOf(x.isolationType, V.ISOLATION_TYPES, 'isolation type');
      need(x, ['isolationPoint'], `Isolation ${i + 1}: `);
      return { isolationType: x.isolationType, isolationPoint: String(x.isolationPoint).trim(), required: bool(x.required), description: text(x.description) };
    });

    return {
      order: {
        woType: d.woType,
        priority: d.priority,
        sourceType: d.sourceType,
        sourceReference: text(d.sourceReference),
        requestId,
        pmPlanId,
        assetId: Number(d.assetId),
        component: text(d.component),
        location: text(d.location),
        plannedStart,
        plannedEnd,
        testRequired: d.testRequired === undefined ? V.TEST_BY_DEFAULT.includes(d.woType) : bool(d.testRequired),
        handoverRequired: d.handoverRequired === undefined ? V.HANDOVER_BY_DEFAULT.includes(d.woType) : bool(d.handoverRequired),
      },
      tasks, assignments, resources, spareParts, permits, isolations,
    };
  }

  private async nextNo(db: Db) {
    const nos = await db.maintenanceWorkOrder.findMany({ where: { woNo: { startsWith: 'MWO-' } }, select: { woNo: true } });
    return code('MWO', Math.max(0, ...nos.map((w) => Number(w.woNo.slice(4)) || 0)) + 1);
  }

  private async writeParts(db: Db, workOrderId: number, p: Awaited<ReturnType<MwoService['parse']>>) {
    const add = (rows: object[]) => rows.map((r) => ({ ...r, workOrderId }));
    await db.mwoTask.createMany({ data: add(p.tasks) as Prisma.MwoTaskCreateManyInput[] });
    await db.mwoAssignment.createMany({ data: add(p.assignments) as Prisma.MwoAssignmentCreateManyInput[] });
    await db.mwoResource.createMany({ data: add(p.resources) as Prisma.MwoResourceCreateManyInput[] });
    await db.mwoSparePart.createMany({ data: add(p.spareParts) as Prisma.MwoSparePartCreateManyInput[] });
    await db.mwoPermit.createMany({ data: add(p.permits) as Prisma.MwoPermitCreateManyInput[] });
    await db.mwoIsolation.createMany({ data: add(p.isolations) as Prisma.MwoIsolationCreateManyInput[] });
  }

  // Created, then scheduled (it has its start); assigned once someone has it.
  // A plan that wants its orders approved leaves them CREATED until released.
  async create(d: any, by?: string | null, hold = false) {
    const p = await this.parse(d);
    const made = await this.prisma.$transaction(async (tx) => {
      const w = await tx.maintenanceWorkOrder.create({ data: { ...p.order, pmDueDate: d.pmDueDate ? new Date(d.pmDueDate) : null, woNo: await this.nextNo(tx), createdBy: by ?? null } });
      await this.writeParts(tx, w.id, p);
      if (!hold) await this.schedule(tx, w, p.assignments.length > 0, by);
      if (p.order.requestId) {
        await tx.maintenanceRequest.update({ where: { id: p.order.requestId }, data: { workOrderId: w.id } });
        await this.moveRequest(tx, p.order.requestId, 'WO_CREATED', `Work order ${w.woNo} created`, by);
      }
      return tx.maintenanceWorkOrder.findUnique({ where: { id: w.id } });
    });
    await this.tellCrew(made, p.assignments.map((a) => a.employee), by);
    return made;
  }

  private async schedule(db: Db, w: { id: number; status: string }, assigned: boolean, by?: string | null) {
    if (w.status === 'CREATED') await this.move(db, w, 'SCHEDULED', 'WO scheduled', 'SYSTEM');
    if (assigned && w.status === 'SCHEDULED') await this.move(db, w, 'ASSIGNED', 'Technician assigned', by);
    if (!assigned && w.status === 'ASSIGNED') await this.move(db, w, 'SCHEDULED', 'Assignment removed', by);
  }

  async release(id: number, by?: string) {
    const w = await this.working(id, ['CREATED'], 'only a created order is released');
    const assigned = (await this.prisma.mwoAssignment.count({ where: { workOrderId: id } })) > 0;
    await this.schedule(this.prisma, w, assigned, by);
    return this.wo(id);
  }

  async update(id: number, d: any, by?: string | null) {
    const w = await this.working(id, V.PLANNING, 'its plan can no longer change');
    const p = await this.parse(d, w);
    const before = new Set((await this.prisma.mwoAssignment.findMany({ where: { workOrderId: id }, select: { employee: true } })).map((a) => a.employee));
    const saved = await this.prisma.$transaction(async (tx) => {
      for (const t of ['mwoTask', 'mwoAssignment', 'mwoResource', 'mwoSparePart', 'mwoPermit', 'mwoIsolation'] as const) await (tx[t] as any).deleteMany({ where: { workOrderId: id } });
      if (w.requestId && w.requestId !== p.order.requestId) await tx.maintenanceRequest.update({ where: { id: w.requestId }, data: { workOrderId: null } });
      await tx.maintenanceWorkOrder.update({ where: { id }, data: p.order });
      await this.writeParts(tx, id, p);
      if (w.status !== 'CREATED') await this.schedule(tx, w, p.assignments.length > 0, by);
      if (p.order.requestId) await tx.maintenanceRequest.update({ where: { id: p.order.requestId }, data: { workOrderId: id } });
      return tx.maintenanceWorkOrder.findUnique({ where: { id } });
    });
    await this.tellCrew(saved, p.assignments.map((a) => a.employee).filter((n) => !before.has(n)), by);
    return saved;
  }

  async remove(id: number) {
    const w = await this.working(id, V.PLANNING, 'only one not yet started can be deleted');
    if (await this.prisma.mwoEvent.count({ where: { workOrderId: id } })) throw new BadRequestException(`${w.woNo} has work recorded.`);
    return this.prisma.$transaction(async (tx) => {
      if (w.requestId) {
        await tx.maintenanceRequest.update({ where: { id: w.requestId }, data: { workOrderId: null } });
        await this.moveRequest(tx, w.requestId, 'TRIAGED', `Work order ${w.woNo} deleted`, null);
      }
      return tx.maintenanceWorkOrder.delete({ where: { id } });
    });
  }

  // From a triaged request: the asset and the problem, one task to start
  // from. Planners fill in the rest before work starts.
  async fromRequest(requestId: number, triage: { priority: string; decidedBy: string | null; notes: string | null }) {
    const r = await this.prisma.maintenanceRequest.findUnique({ where: { id: requestId } });
    if (!r?.assetId) throw new BadRequestException('The request names no asset to work on.');
    const asset = await this.prisma.equipment.findUnique({ where: { id: r.assetId }, select: { location: true } });
    const type = V.WO_TYPES.includes(r.requestType) ? r.requestType : r.requestType === 'UTILITY' ? 'CORRECTIVE' : 'OTHER';
    const p = await this.parse({
      woType: type,
      priority: V.PRIORITIES.includes(triage.priority) ? triage.priority : 'MEDIUM',
      sourceType: 'MAINTENANCE_REQUEST',
      sourceReference: r.requestNo,
      assetId: r.assetId,
      component: r.component,
      location: asset?.location,
      plannedStart: new Date().toISOString(),
      tasks: [{ seq: 1, task: `Investigate and rectify: ${r.title}`.slice(0, 200), expectedResult: 'Asset back in normal operation', mandatory: true }],
    });
    return this.prisma.$transaction(async (tx) => {
      const w = await tx.maintenanceWorkOrder.create({ data: { ...p.order, woNo: await this.nextNo(tx), createdBy: triage.decidedBy } });
      await this.writeParts(tx, w.id, p);
      await this.schedule(tx, w, false, triage.decidedBy);
      await tx.maintenanceRequest.update({ where: { id: requestId }, data: { workOrderId: w.id } });
      return w;
    });
  }

  // ── Preventive plans falling due ───────────────────────────

  // One order per asset of each active plan whose next date is within its
  // lead time, once per date. Meter and condition plans wait for telemetry.
  async generatePm(on = new Date()) {
    const today = new Date(Date.UTC(on.getFullYear(), on.getMonth(), on.getDate()));
    const plans = await this.prisma.pmPlan.findMany({
      where: { status: 'ACTIVE', generationMethod: 'NEXT_DUE', autoGenerate: true, schedule: { isNot: null } },
      include: { schedule: true, assets: true, tasks: { orderBy: { seq: 'asc' } }, spareParts: true, resources: true, tools: true, safety: true },
    });
    const made: string[] = [];
    for (const plan of plans) {
      const s = plan.schedule!;
      const due = nextDue(s, today);
      if (!due || (plan.effectiveTo && due > plan.effectiveTo)) continue;
      const lead = plan.generateBeforeUom === 'HOURS' ? Number(plan.generateBefore ?? 0) / 24 : plan.generateBeforeUom === 'DAYS' ? Number(plan.generateBefore ?? 0) : 0;
      if (due.getTime() - lead * 86_400_000 > today.getTime()) continue;
      for (const assetId of [...new Set(plan.assets.map((a) => a.assetId))]) {
        if (await this.prisma.maintenanceWorkOrder.count({ where: { pmPlanId: plan.id, pmDueDate: due, assetId } })) continue;
        const parts = plan.assets.filter((a) => a.assetId === assetId);
        const keys = new Set(parts.map((a) => a.id));
        const [h, m] = s.plannedStartTime.split(':').map(Number);
        const start = new Date(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate(), h, m);
        const hours = Number(s.plannedDuration) * (s.durationUom === 'MINUTES' ? 1 / 60 : s.durationUom === 'DAYS' ? 24 : 1);
        const code = (await this.prisma.equipment.findUnique({ where: { id: assetId }, select: { equipmentCode: true, location: true } }))!;
        const tasks = plan.tasks.filter((t) => t.planAssetId && keys.has(t.planAssetId));
        if (!tasks.length) continue;
        const w = await this.create(
          {
            woType: V.WO_TYPES.includes(plan.woType ?? '') ? plan.woType : 'PREVENTIVE',
            priority: 'MEDIUM',
            sourceType: 'PM_SCHEDULE',
            sourceReference: plan.planCode,
            assetId,
            component: parts.length === 1 ? parts[0].component : null,
            location: code.location,
            plannedStart: start.toISOString(),
            plannedEnd: new Date(start.getTime() + hours * 3_600_000).toISOString(),
            pmDueDate: due.toISOString(),
            tasks: tasks.map((t, i) => ({ seq: i + 1, task: `${t.instruction}${parts.length > 1 ? ` (${parts.find((a) => a.id === t.planAssetId)?.component})` : ''}`.slice(0, 200), expectedResult: t.expectedResult, duration: Number(t.duration), durationUom: t.durationUom, mandatory: t.mandatory })),
            resources: [
              ...plan.resources.map((r) => ({ resourceType: V.RESOURCE_TYPES.includes(r.resourceType) ? r.resourceType : r.supplierId ? 'EXTERNAL_SERVICE' : 'LABOUR', resource: `${r.resourceType}${r.skill ? ` (${r.skill})` : ''}`, skill: r.skill, supplierId: r.supplierId, qty: r.qty, required: r.required })),
              ...plan.tools.map((t) => ({ resourceType: 'TOOL', resource: t.toolName, qty: t.qty, required: true })),
            ].map((r: any) => (r.resourceType === 'EXTERNAL_SERVICE' && !r.supplierId ? { ...r, resourceType: 'LABOUR' } : r)),
            spareParts: plan.spareParts.filter((sp) => !sp.planAssetId || keys.has(sp.planAssetId)).map((sp) => ({ materialId: sp.materialId, component: parts.find((a) => a.id === sp.planAssetId)?.component, plannedQty: Number(sp.plannedQty), uomCode: sp.uomCode, mandatory: sp.mandatory, substituteAllowed: sp.substituteAllowed })),
            permits: plan.safety.filter((x) => x.permitRequired).map((x) => ({ permitType: permitFor(x.requirement), required: x.mandatory, description: [x.requirement, x.description].filter(Boolean).join(': ') })),
            isolations: plan.safety.filter((x) => x.isolationRequired).map((x) => ({ isolationType: isolationFor(x.requirement), isolationPoint: code.equipmentCode, required: x.mandatory, description: [x.requirement, x.description].filter(Boolean).join(': ') })),
          },
          'SYSTEM',
          plan.approvalRequired,
        );
        made.push(w!.woNo);
      }
    }
    return { created: made };
  }

  // ── Planning & safety ──────────────────────────────────────

  private where = (workOrderId?: number) => (workOrderId ? { workOrderId } : {});
  private flat<T extends { workOrder: { woNo: string; status: string } }>(rows: T[]) {
    return rows.map(({ workOrder, ...r }) => ({ ...r, woNo: workOrder.woNo, woStatus: workOrder.status }));
  }
  private async partners() {
    return new Map((await this.prisma.businessPartner.findMany({ select: { id: true, partnerName: true } })).map((p) => [p.id, p.partnerName]));
  }
  private async materials() {
    return new Map((await this.prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true } })).map((m) => [m.id, m]));
  }

  async tasks(workOrderId?: number) {
    const rows = this.flat(await this.prisma.mwoTask.findMany({ where: this.where(workOrderId), include: withWo, orderBy: [{ workOrderId: 'desc' }, { seq: 'asc' }] }));
    const short: Record<string, string> = { MINUTES: 'min', HOURS: 'hr', DAYS: 'days' };
    return rows.map((t) => ({ ...t, taskNo: code('WOT', t.id), duration: num(t.duration), durationLabel: t.duration !== null ? `${Number(t.duration)} ${short[t.durationUom!] ?? t.durationUom}` : null }));
  }

  async assignments(workOrderId?: number) {
    const [rows, partner] = await Promise.all([this.prisma.mwoAssignment.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }), this.partners()]);
    return this.flat(rows).map((a) => ({ ...a, supplier: a.supplierId ? partner.get(a.supplierId) ?? null : null }));
  }

  async resources(workOrderId?: number) {
    const [rows, partner] = await Promise.all([this.prisma.mwoResource.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }), this.partners()]);
    return this.flat(rows).map((r) => ({ ...r, qty: Number(r.qty), supplier: r.supplierId ? partner.get(r.supplierId) ?? null : null }));
  }

  // Reserved: what has been issued against the order so far. There is no
  // stock reservation behind it yet.
  async spareParts(workOrderId?: number) {
    const [rows, mat, issued] = await Promise.all([
      this.prisma.mwoSparePart.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }),
      this.materials(),
      this.prisma.mwoMaterialUsage.groupBy({ by: ['workOrderId', 'materialId'], where: this.where(workOrderId), _sum: { issuedQty: true } }),
    ]);
    const got = new Map(issued.map((i) => [`${i.workOrderId}|${i.materialId}`, Number(i._sum.issuedQty ?? 0)]));
    return this.flat(rows).map((s) => ({ ...s, plannedQty: Number(s.plannedQty), material: mat.get(s.materialId)?.materialName ?? null, reservedQty: got.get(`${s.workOrderId}|${s.materialId}`) ?? 0 }));
  }

  async permits(workOrderId?: number) {
    return this.flat(await this.prisma.mwoPermit.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }));
  }

  // Issuing a permit gives it its number and validity; issuing again moves the validity.
  async issuePermit(id: number, d: any) {
    const p = await this.prisma.mwoPermit.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Permit not found');
    await this.working(p.workOrderId, [...V.PLANNING, ...WORKING, 'AWAITING_HANDOVER'], 'permits are no longer issued');
    if (p.status === 'CLOSED') throw new BadRequestException('This permit is closed.');
    const { startTime, endTime } = period(d.validFrom, d.validTo, 'Validity: ');
    return this.prisma.mwoPermit.update({ where: { id }, data: { permitNo: p.permitNo ?? code('PT', id, 5), validFrom: startTime, validTo: endTime, issuedBy: text(d.by) ?? p.issuedBy, status: 'VALID' } });
  }

  async closePermit(id: number) {
    const p = await this.prisma.mwoPermit.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Permit not found');
    if (p.status !== 'VALID') throw new BadRequestException('Only a valid permit can be closed.');
    return this.prisma.mwoPermit.update({ where: { id }, data: { status: 'CLOSED' } });
  }

  async isolations(workOrderId?: number) {
    return this.flat(await this.prisma.mwoIsolation.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }));
  }

  async isolate(id: number, step: 'isolate' | 'restore', by?: string) {
    const x = await this.prisma.mwoIsolation.findUnique({ where: { id } });
    if (!x) throw new NotFoundException('Isolation not found');
    await this.working(x.workOrderId, [...V.PLANNING, ...WORKING, 'AWAITING_HANDOVER'], 'isolation no longer changes');
    if (step === 'isolate') {
      if (x.status === 'ISOLATED') throw new BadRequestException('Already isolated.');
      return this.prisma.mwoIsolation.update({ where: { id }, data: { status: 'ISOLATED', isolatedBy: text(by), isolatedAt: new Date(), restoredBy: null, restoredAt: null } });
    }
    if (x.status !== 'ISOLATED') throw new BadRequestException('Only an isolated point can be restored.');
    return this.prisma.mwoIsolation.update({ where: { id }, data: { status: 'RESTORED', restoredBy: text(by), restoredAt: new Date() } });
  }

  // ── Execution ──────────────────────────────────────────────

  private async task(taskId: unknown, workOrderId: number, required = true) {
    if (!num(taskId)) {
      if (required) throw new BadRequestException('Select the task.');
      return null;
    }
    const t = await this.prisma.mwoTask.findUnique({ where: { id: Number(taskId) } });
    if (!t || t.workOrderId !== workOrderId) throw new BadRequestException('That task is not on this work order.');
    return t;
  }

  // Work doesn't start on a machine until its permits are live and its
  // energy is isolated.
  private async safeToWork(w: { id: number; woNo: string }) {
    const [permits, isolations] = await Promise.all([
      this.prisma.mwoPermit.findMany({ where: { workOrderId: w.id, required: true, status: { not: 'VALID' } } }),
      this.prisma.mwoIsolation.findMany({ where: { workOrderId: w.id, required: true, status: { not: 'ISOLATED' } } }),
    ]);
    if (permits.length) throw new BadRequestException(`${w.woNo}: issue the ${permits.map((p) => p.permitType).join(', ')} permit first.`);
    if (isolations.length) throw new BadRequestException(`${w.woNo}: isolate ${isolations.map((x) => x.isolationPoint).join(', ')} first.`);
  }

  private async start(db: Db, w: { id: number; status: string; actualStart: Date | null; assetId: number; handoverRequired: boolean }, by: string | null) {
    if (!['SCHEDULED', 'ASSIGNED'].includes(w.status)) return;
    await this.move(db, w, 'IN_PROGRESS', 'Maintenance started', by);
    if (!w.actualStart) await db.maintenanceWorkOrder.update({ where: { id: w.id }, data: { actualStart: new Date() } });
    // The machine is out of production while it is worked on.
    if (w.handoverRequired) await db.equipment.update({ where: { id: w.assetId }, data: { status: 'Maintenance' } });
  }

  async events(workOrderId?: number) {
    const rows = this.flat(await this.prisma.mwoEvent.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { startTime: 'desc' } }));
    return rows.map((e) => ({ ...e, recordNo: code('EXR', e.id), taskNo: e.taskId ? code('WOT', e.taskId) : null }));
  }

  // One execution record: the activity, and the people, tools, parts and
  // readings that went into it.
  async createEvent(d: any) {
    need(d, ['workOrderId', 'taskId', 'activityType', 'description', 'performedBy', 'labourRole']);
    const w = await this.working(d.workOrderId);
    const task = (await this.task(d.taskId, w.id))!;
    oneOf(d.activityType, V.ACTIVITY_TYPES, 'activity type');
    oneOf(d.labourRole, V.ROLES, 'labour role');
    const span = period(d.startTime, d.endTime);
    await this.safeToWork(w);

    const labour = arr(d.labour).map((l, i) => {
      need(l, ['employee', 'role'], `Labour ${i + 1}: `);
      oneOf(l.role, V.ROLES, 'labour role');
      return { employee: String(l.employee), role: l.role, ...period(l.startTime, l.endTime, `Labour ${i + 1}: `) };
    });
    // Whoever did the work is on the labour list, whether or not listed.
    if (!labour.length) labour.push({ employee: String(d.performedBy), role: d.labourRole, ...span });
    const tools = await this.pm.options('tools');
    const toolUsage = arr(d.tools).map((t, i) => {
      need(t, ['tool'], `Tool ${i + 1}: `);
      oneOf(t.conditionBefore, V.TOOL_CONDITIONS, 'condition before');
      oneOf(t.conditionAfter, V.TOOL_CONDITIONS, 'condition after');
      const { startTime, endTime } = period(t.startTime, t.endTime, `Tool ${i + 1}: `);
      return { tool: String(t.tool), equipmentId: (tools as unknown as { value: number; name: string }[]).find((x) => x.name === t.tool)?.value ?? null, startTime, endTime, conditionBefore: t.conditionBefore, conditionAfter: t.conditionAfter };
    });
    const materialUsage = arr(d.materials).map((m, i) => {
      need(m, ['materialId', 'uomCode'], `Material ${i + 1}: `);
      oneOf(m.category, V.MATERIAL_CATEGORIES, 'material category');
      oneOf(m.reason, V.USAGE_REASONS, 'usage reason');
      const q = (k: string, label: string) => amount(m[k] ?? 0, `Material ${i + 1}: ${label}`);
      const row = { materialId: Number(m.materialId), category: m.category, lotRef: text(m.lotRef), plannedQty: q('plannedQty', 'Planned'), issuedQty: q('issuedQty', 'Issued'), usedQty: q('usedQty', 'Used'), returnedQty: q('returnedQty', 'Returned'), scrapQty: q('scrapQty', 'Scrap'), uomCode: String(m.uomCode), reason: m.reason, remarks: text(m.remarks) };
      // Everything issued is accounted for: used, returned or scrapped.
      if (Math.abs(row.usedQty + row.returnedQty + row.scrapQty - row.issuedQty) > 1e-6) throw new BadRequestException(`Material ${i + 1}: used, returned and scrap must add up to the issued quantity.`);
      return row;
    });
    const measurements = arr(d.measurements).map((x, i) => {
      need(x, ['measurement', 'uom'], `Measurement ${i + 1}: `);
      const after = num(x.afterValue);
      const lower = num(x.lowerLimit);
      const upper = num(x.upperLimit);
      if (after === null || lower === null || upper === null) throw new BadRequestException(`Measurement ${i + 1}: give the after value and both limits.`);
      if (lower > upper) throw new BadRequestException(`Measurement ${i + 1}: the lower limit is above the upper.`);
      return { measurement: String(x.measurement), beforeValue: num(x.beforeValue), afterValue: after, lowerLimit: lower, upperLimit: upper, uom: String(x.uom), result: after >= lower && after <= upper ? 'PASS' : 'FAIL', remarks: text(x.remarks) };
    });

    return this.prisma.$transaction(async (tx) => {
      const e = await tx.mwoEvent.create({
        data: { workOrderId: w.id, taskId: task.id, activityType: d.activityType, description: String(d.description).trim(), startTime: span.startTime, endTime: span.endTime, performedBy: String(d.performedBy), labourRole: d.labourRole, remarks: text(d.remarks) },
      });
      const add = (rows: object[]) => rows.map((r) => ({ ...r, workOrderId: w.id, eventId: e.id }));
      await tx.mwoLabour.createMany({ data: add(labour) as Prisma.MwoLabourCreateManyInput[] });
      await tx.mwoToolUsage.createMany({ data: add(toolUsage) as Prisma.MwoToolUsageCreateManyInput[] });
      await tx.mwoMaterialUsage.createMany({ data: add(materialUsage) as Prisma.MwoMaterialUsageCreateManyInput[] });
      await tx.mwoMeasurement.createMany({ data: add(measurements) as Prisma.MwoMeasurementCreateManyInput[] });
      if (task.status === 'PENDING') await tx.mwoTask.update({ where: { id: task.id }, data: { status: 'IN_PROGRESS' } });
      await this.start(tx, w, String(d.performedBy));
      return e;
    });
  }

  async removeEvent(id: number) {
    const e = await this.prisma.mwoEvent.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Execution record not found');
    await this.working(e.workOrderId, WORKING, 'its records stand (correct them instead)');
    return this.prisma.$transaction(async (tx) => {
      for (const t of ['mwoLabour', 'mwoToolUsage', 'mwoMaterialUsage', 'mwoMeasurement'] as const) await (tx[t] as any).deleteMany({ where: { eventId: id } });
      return tx.mwoEvent.delete({ where: { id } });
    });
  }

  async labour(workOrderId?: number) {
    return this.flat(await this.prisma.mwoLabour.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { startTime: 'desc' } })).map((l) => ({ ...l, hours: Number(l.hours) }));
  }
  async toolUsage(workOrderId?: number) {
    return this.flat(await this.prisma.mwoToolUsage.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { startTime: 'desc' } }));
  }
  async materialUsage(workOrderId?: number) {
    const [rows, mat] = await Promise.all([this.prisma.mwoMaterialUsage.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }), this.materials()]);
    return this.flat(rows).map((m) => ({
      ...m,
      material: mat.get(m.materialId)?.materialName ?? null,
      plannedQty: Number(m.plannedQty), issuedQty: Number(m.issuedQty), usedQty: Number(m.usedQty), returnedQty: Number(m.returnedQty), scrapQty: Number(m.scrapQty),
    }));
  }
  async measurements(workOrderId?: number) {
    return this.flat(await this.prisma.mwoMeasurement.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((m) => ({
      ...m, beforeValue: num(m.beforeValue), afterValue: Number(m.afterValue), lowerLimit: Number(m.lowerLimit), upperLimit: Number(m.upperLimit),
    }));
  }

  // ── Task completion, and what follows the last one ─────────

  async completions(workOrderId?: number) {
    return this.flat(await this.prisma.mwoTaskCompletion.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { completedAt: 'desc' } })).map((c) => ({ ...c, taskNo: code('WOT', c.taskId) }));
  }

  async createCompletion(d: any) {
    need(d, ['workOrderId', 'taskId', 'status', 'completedBy', 'completedAt']);
    const w = await this.working(d.workOrderId, WORKING.filter((s) => s !== 'AWAITING_TEST'));
    const t = (await this.task(d.taskId, w.id))!;
    oneOf(d.status, V.COMPLETION_STATUSES, 'completion status');
    if (d.status === 'SKIPPED' && t.mandatory && !text(d.notes)) throw new BadRequestException('A mandatory task is skipped only with a reason in the notes.');
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.mwoTaskCompletion.create({ data: { workOrderId: w.id, taskId: t.id, status: d.status, notes: text(d.notes), completedBy: String(d.completedBy), completedAt: when(d.completedAt)! } });
      await tx.mwoTask.update({ where: { id: t.id }, data: { status: d.status } });
      await this.start(tx, w, String(d.completedBy));
      await this.afterTasks(tx, w, String(d.completedBy));
      return c;
    });
  }

  // When every mandatory task is done the work moves on: to its test, its
  // handover, or straight to completed.
  private async afterTasks(db: Db, w: { id: number; status: string; testRequired: boolean; handoverRequired: boolean; assetId: number }, by: string) {
    if (!['IN_PROGRESS', 'AWAITING_PARTS'].includes(w.status)) return;
    const open = await db.mwoTask.count({ where: { workOrderId: w.id, mandatory: true, status: { notIn: V.TASK_DONE } } });
    if (open) return;
    if (w.testRequired) return this.move(db, w, 'AWAITING_TEST', 'Repair completed', by);
    if (w.handoverRequired) return this.move(db, w, 'AWAITING_HANDOVER', 'Repair completed', by);
    return this.complete(db, w, 'Work completed', by);
  }

  private async complete(db: Db, w: { id: number; status: string; assetId: number; handoverRequired: boolean }, reason: string, by: string) {
    await this.move(db, w, 'COMPLETED', reason, by);
    await db.mwoApproval.create({ data: { workOrderId: w.id, approvalType: 'COMPLETION', approver: V.APPROVER.COMPLETION } });
  }

  async removeCompletion(id: number) {
    const c = await this.prisma.mwoTaskCompletion.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Task completion not found');
    await this.working(c.workOrderId, ['IN_PROGRESS', 'AWAITING_PARTS'], 'its completions stand (correct them instead)');
    return this.prisma.$transaction(async (tx) => {
      await tx.mwoTaskCompletion.delete({ where: { id } });
      const last = await tx.mwoTaskCompletion.findFirst({ where: { taskId: c.taskId }, orderBy: { completedAt: 'desc' } });
      const worked = await tx.mwoEvent.count({ where: { taskId: c.taskId } });
      await tx.mwoTask.update({ where: { id: c.taskId }, data: { status: last?.status ?? (worked ? 'IN_PROGRESS' : 'PENDING') } });
      return c;
    });
  }

  // ── Diagnosis, repair, test, handover ──────────────────────

  async diagnoses(workOrderId?: number) {
    return this.flat(await this.prisma.mwoDiagnosis.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((x) => ({ ...x, diagnosisNo: code('DIA', x.id), taskNo: x.taskId ? code('WOT', x.taskId) : null }));
  }

  async createDiagnosis(d: any) {
    need(d, ['workOrderId', 'taskId', 'failureMode', 'immediateCause', 'rootCause', 'method', 'diagnosedBy', 'diagnosedAt']);
    const w = await this.working(d.workOrderId, [...WORKING, 'AWAITING_HANDOVER', 'COMPLETED'], 'it can no longer be diagnosed');
    const t = await this.task(d.taskId, w.id);
    return this.prisma.mwoDiagnosis.create({
      data: {
        workOrderId: w.id, taskId: t!.id, failureMode: String(d.failureMode), immediateCause: String(d.immediateCause), rootCause: String(d.rootCause), method: String(d.method),
        evidence: arr(d.evidence).length ? arr(d.evidence) : Prisma.JsonNull, notes: text(d.notes), diagnosedBy: String(d.diagnosedBy), diagnosedAt: when(d.diagnosedAt)!,
      },
    });
  }

  async removeDiagnosis(id: number) {
    const x = await this.prisma.mwoDiagnosis.findUnique({ where: { id } });
    if (!x) throw new NotFoundException('Diagnosis not found');
    await this.working(x.workOrderId, WORKING, 'its diagnosis stands');
    if (await this.prisma.mwoRepairAction.count({ where: { diagnosisId: id } })) throw new BadRequestException('Repair actions refer to this diagnosis.');
    return this.prisma.mwoDiagnosis.delete({ where: { id } });
  }

  async repairs(workOrderId?: number) {
    const [rows, mat] = await Promise.all([this.prisma.mwoRepairAction.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }), this.materials()]);
    return this.flat(rows).map((r) => ({ ...r, diagnosisNo: r.diagnosisId ? code('DIA', r.diagnosisId) : null, taskNo: r.taskId ? code('WOT', r.taskId) : null, replacement: r.materialId ? mat.get(r.materialId)?.materialName ?? null : null, completed: r.status === 'COMPLETED' ? 'YES' : 'NO' }));
  }

  async createRepair(d: any) {
    need(d, ['workOrderId', 'diagnosisId', 'taskId', 'actionType', 'component', 'status', 'completedBy']);
    const w = await this.working(d.workOrderId, WORKING, 'repairs are no longer recorded');
    const dia = await this.prisma.mwoDiagnosis.findUnique({ where: { id: Number(d.diagnosisId) } });
    if (!dia || dia.workOrderId !== w.id) throw new BadRequestException('That diagnosis is not on this work order.');
    const t = await this.task(d.taskId, w.id);
    oneOf(d.actionType, V.REPAIR_ACTIONS, 'action type');
    oneOf(d.status, V.REPAIR_STATUSES, 'completion status');
    if (V.REPAIR_NEEDS_MATERIAL.includes(d.actionType) && !num(d.materialId)) throw new BadRequestException(`${d.actionType} names the part or material put in.`);
    return this.prisma.mwoRepairAction.create({
      data: {
        workOrderId: w.id, diagnosisId: dia.id, taskId: t!.id, actionType: d.actionType, component: String(d.component), materialId: num(d.materialId), description: text(d.description),
        status: d.status, completedBy: String(d.completedBy), completedAt: d.status === 'COMPLETED' ? (when(d.completedAt) ?? new Date()) : when(d.completedAt),
      },
    });
  }

  async removeRepair(id: number) {
    const r = await this.prisma.mwoRepairAction.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Repair action not found');
    await this.working(r.workOrderId, WORKING, 'its repairs stand');
    return this.prisma.mwoRepairAction.delete({ where: { id } });
  }

  async tests(workOrderId?: number) {
    return this.flat(await this.prisma.mwoFunctionalTest.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((x) => ({ ...x, testNo: code('FTS', x.id), taskNo: x.taskId ? code('WOT', x.taskId) : null }));
  }

  // A pass while the order waits for its test moves it on; a fail sends it back.
  async createTest(d: any) {
    need(d, ['workOrderId', 'taskId', 'testType', 'result', 'testedBy']);
    const w = await this.working(d.workOrderId, ['IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_TEST'], 'it is not being tested');
    const t = await this.task(d.taskId, w.id);
    oneOf(d.testType, V.TEST_TYPES, 'test type');
    oneOf(d.result, V.TEST_RESULTS, 'test result');
    if (d.result === 'PASS_WITH_RESTRICTION' && !text(d.notes)) throw new BadRequestException('Say what the restriction is in the test notes.');
    const by = String(d.testedBy);
    return this.prisma.$transaction(async (tx) => {
      const x = await tx.mwoFunctionalTest.create({
        data: { workOrderId: w.id, taskId: t!.id, testType: d.testType, result: d.result, notes: text(d.notes), evidence: arr(d.evidence).length ? arr(d.evidence) : Prisma.JsonNull, testedBy: by, testedAt: when(d.testedAt) ?? new Date() },
      });
      if (w.status === 'AWAITING_TEST' && V.TEST_PASSED.includes(d.result)) {
        if (w.handoverRequired) await this.move(tx, w, 'AWAITING_HANDOVER', 'Test passed', by);
        else await this.complete(tx, w, 'Test passed', by);
      }
      if (w.status === 'AWAITING_TEST' && d.result === 'FAIL') await this.move(tx, w, 'IN_PROGRESS', `Test failed: ${d.testType}`, by);
      return x;
    });
  }

  async handovers(workOrderId?: number) {
    const [rows, asset] = await Promise.all([this.prisma.mwoHandover.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }), this.assetCodes()]);
    return this.flat(rows).map((h) => ({ ...h, handoverNo: code('HDO', h.id), asset: asset.get(h.assetId) ?? null }));
  }

  // Production takes the machine back, or doesn't. Isolation is undone first.
  async createHandover(d: any) {
    need(d, ['workOrderId', 'handedOverBy', 'acceptedBy', 'status']);
    const w = await this.working(d.workOrderId, ['AWAITING_HANDOVER'], 'it is not awaiting handover');
    if (num(d.assetId) && Number(d.assetId) !== w.assetId) throw new BadRequestException(`${w.woNo} is for another asset.`);
    oneOf(d.status, V.ACCEPTANCE_STATUSES, 'acceptance status');
    if (d.status === 'ACCEPTED_WITH_RESTRICTION' && !text(d.restrictionNotes)) throw new BadRequestException('Say what the restriction is.');
    const isolated = await this.prisma.mwoIsolation.findMany({ where: { workOrderId: w.id, status: 'ISOLATED' } });
    if (V.ACCEPTED.includes(d.status) && isolated.length) throw new BadRequestException(`Restore ${isolated.map((x) => x.isolationPoint).join(', ')} before handing over.`);
    const by = String(d.acceptedBy);
    return this.prisma.$transaction(async (tx) => {
      const h = await tx.mwoHandover.create({
        data: { workOrderId: w.id, assetId: w.assetId, handedOverBy: String(d.handedOverBy), acceptedBy: by, handoverAt: when(d.handoverAt) ?? new Date(), status: d.status, restrictionNotes: text(d.restrictionNotes), remarks: text(d.remarks) },
      });
      const accepted = V.ACCEPTED.includes(d.status);
      await tx.mwoApproval.create({ data: { workOrderId: w.id, approvalType: 'HANDOVER', approver: by, decision: accepted ? 'APPROVED' : 'REJECTED', decidedBy: by, decidedAt: new Date(), remarks: text(d.restrictionNotes) } });
      if (accepted) {
        await this.complete(tx, w, 'Production accepted', by);
        await tx.equipment.update({ where: { id: w.assetId }, data: { status: 'Available' } });
      } else {
        await this.move(tx, w, 'IN_PROGRESS', `Handover ${d.status === 'REJECTED' ? 'rejected' : 'not ready'}${text(d.remarks) ? `: ${d.remarks}` : ''}`, by);
      }
      return h;
    });
  }

  // ── Exceptions ─────────────────────────────────────────────

  async exceptions(workOrderId?: number) {
    return this.flat(await this.prisma.mwoException.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((x) => ({ ...x, exceptionNo: code('EXC', x.id), taskNo: x.taskId ? code('WOT', x.taskId) : null }));
  }

  private exceptionData(d: any) {
    need(d, ['exceptionType', 'severity', 'reportedBy', 'status']);
    oneOf(d.exceptionType, V.EXCEPTION_TYPES, 'exception type');
    oneOf(d.severity, V.SEVERITIES, 'severity');
    oneOf(d.status, V.EXCEPTION_STATUSES, 'status');
    const resolved = ['RESOLVED', 'CLOSED'].includes(d.status);
    if (resolved && !text(d.resolvedBy)) throw new BadRequestException('Say who resolved it.');
    return {
      exceptionType: d.exceptionType, severity: d.severity, description: text(d.description), reportedBy: String(d.reportedBy), reportedAt: when(d.reportedAt) ?? new Date(),
      resolution: text(d.resolution), status: d.status, resolvedBy: resolved ? text(d.resolvedBy) : null, resolvedAt: resolved ? (when(d.resolvedAt) ?? new Date()) : null,
    };
  }

  // Work waits for parts while a parts exception is open, and resumes after.
  private async partsWait(w: { id: number; status: string }, by: string | null) {
    const open = await this.prisma.mwoException.findFirst({ where: { workOrderId: w.id, status: { in: V.EXCEPTION_OPEN }, exceptionType: { in: V.PARTS_EXCEPTIONS } } });
    if (open && w.status === 'IN_PROGRESS') await this.move(this.prisma, w, 'AWAITING_PARTS', `Waiting for parts: ${open.exceptionType}`, by);
    if (!open && w.status === 'AWAITING_PARTS') await this.move(this.prisma, w, 'IN_PROGRESS', 'Parts available', by);
  }

  async createException(d: any) {
    need(d, ['workOrderId', 'taskId']);
    const w = await this.working(d.workOrderId, [...V.PLANNING, ...WORKING, 'AWAITING_HANDOVER', 'COMPLETED'], 'exceptions are no longer raised');
    const t = await this.task(d.taskId, w.id);
    const x = await this.prisma.mwoException.create({ data: { ...this.exceptionData(d), workOrderId: w.id, taskId: t!.id } });
    await this.partsWait(w, x.reportedBy);
    return x;
  }

  async updateException(id: number, d: any) {
    const x = await this.prisma.mwoException.findUnique({ where: { id } });
    if (!x) throw new NotFoundException('Exception not found');
    const w = await this.working(x.workOrderId, [...V.PLANNING, ...WORKING, 'AWAITING_HANDOVER', 'COMPLETED'], 'its exceptions are settled');
    const row = await this.prisma.mwoException.update({ where: { id }, data: this.exceptionData({ ...x, ...d }) });
    await this.partsWait(w, row.resolvedBy ?? row.reportedBy);
    return row;
  }

  async removeException(id: number) {
    const x = await this.prisma.mwoException.findUnique({ where: { id } });
    if (!x) throw new NotFoundException('Exception not found');
    const w = await this.working(x.workOrderId, [...V.PLANNING, ...WORKING], 'its exceptions stand');
    await this.prisma.mwoException.delete({ where: { id } });
    await this.partsWait(w, null);
    return x;
  }

  // ── Corrections, through approval ──────────────────────────

  private static TABLE: Record<string, string> = {
    EVENT: 'mwoEvent', LABOUR: 'mwoLabour', MATERIAL_USAGE: 'mwoMaterialUsage', TOOL_USAGE: 'mwoToolUsage', MEASUREMENT: 'mwoMeasurement',
    TASK_COMPLETION: 'mwoTaskCompletion', DIAGNOSIS: 'mwoDiagnosis', REPAIR_ACTION: 'mwoRepairAction', FUNCTIONAL_TEST: 'mwoFunctionalTest', HANDOVER: 'mwoHandover',
  };
  private table(entity: string) {
    return (this.prisma as any)[MwoService.TABLE[entity]] as { findUnique: (a: object) => Promise<any>; findMany: (a: object) => Promise<any[]>; update: (a: object) => Promise<any> };
  }

  // Every record a correction can point at, labelled so it can be told apart.
  private async records() {
    const prefix: Record<string, string> = { EVENT: 'EXR', LABOUR: 'LAB', MATERIAL_USAGE: 'MAT', TOOL_USAGE: 'TLU', MEASUREMENT: 'MEA', TASK_COMPLETION: 'TCP', DIAGNOSIS: 'DIA', REPAIR_ACTION: 'REP', FUNCTIONAL_TEST: 'FTS', HANDOVER: 'HDO' };
    const describe = (entity: string, r: any) =>
      ({ EVENT: `${r.activityType} ${r.description}`, LABOUR: `${r.employee} ${Number(r.hours)} h`, MATERIAL_USAGE: `material ${r.materialId}, used ${Number(r.usedQty)}`, TOOL_USAGE: r.tool, MEASUREMENT: `${r.measurement} ${Number(r.afterValue)}`, TASK_COMPLETION: `WOT-${String(r.taskId).padStart(3, '0')} ${r.status}`, DIAGNOSIS: r.failureMode, REPAIR_ACTION: `${r.actionType} ${r.component}`, FUNCTIONAL_TEST: `${r.testType} ${r.result}`, HANDOVER: r.status })[entity];
    const all = await Promise.all(V.ENTITY_TYPES.map(async (entity) => (await this.table(entity).findMany({ orderBy: { id: 'asc' } })).map((r) => ({ entityType: entity, workOrderId: r.workOrderId, value: r.id, label: `${code(prefix[entity], r.id)} · ${describe(entity, r)}` }))));
    return all.flat();
  }

  async corrections(workOrderId?: number) {
    return this.flat(await this.prisma.mwoCorrection.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((c) => ({ ...c, correctionNo: code('COR', c.id), fieldLabel: V.CORRECTABLE[c.entityType]?.[c.field]?.label ?? c.field }));
  }

  private shown(v: unknown) {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) return v.toISOString();
    return String(v);
  }

  private read(kind: unknown, raw: unknown) {
    if (kind === 'number') {
      const n = num(raw);
      if (n === null) throw new BadRequestException('The new value must be a number.');
      return n;
    }
    if (kind === 'datetime') {
      const d = when(raw);
      if (!d || Number.isNaN(d.getTime())) throw new BadRequestException('The new value must be a date and time, e.g. 2026-11-13 10:30.');
      return d;
    }
    if (Array.isArray(kind)) {
      oneOf(raw, kind, 'value');
      return String(raw);
    }
    return String(raw);
  }

  async createCorrection(d: any) {
    need(d, ['workOrderId', 'entityType', 'recordId', 'field', 'newValue', 'reason', 'requestedBy']);
    const w = await this.wo(Number(d.workOrderId));
    oneOf(d.entityType, V.ENTITY_TYPES, 'entity type');
    const spec = V.CORRECTABLE[d.entityType][d.field];
    if (!spec) throw new BadRequestException('That field cannot be corrected.');
    oneOf(d.reason, V.CORRECTION_REASONS, 'correction reason');
    const record = await this.table(d.entityType).findUnique({ where: { id: Number(d.recordId) } });
    if (!record || record.workOrderId !== w.id) throw new BadRequestException('That record is not on this work order.');
    this.read(spec.kind, d.newValue);
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.mwoCorrection.create({
        data: {
          workOrderId: w.id, entityType: d.entityType, recordId: record.id, field: d.field, oldValue: this.shown(record[d.field]), newValue: String(d.newValue),
          reason: d.reason, reasonDescription: text(d.reasonDescription), requestedBy: String(d.requestedBy), requestedAt: when(d.requestedAt) ?? new Date(),
        },
      });
      await tx.mwoApproval.create({ data: { workOrderId: w.id, approvalType: 'CORRECTION', approver: V.APPROVER.CORRECTION, correctionId: c.id } });
      return c;
    });
  }

  async removeCorrection(id: number) {
    const c = await this.prisma.mwoCorrection.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Correction not found');
    if (c.status !== 'PENDING') throw new BadRequestException(`This correction is ${c.status}.`);
    await this.prisma.mwoApproval.deleteMany({ where: { correctionId: id } });
    return this.prisma.mwoCorrection.delete({ where: { id } });
  }

  // An approved correction is written into its record, and anything worked
  // out from that field follows.
  private async applyCorrection(c: { entityType: string; recordId: number; field: string; newValue: string }) {
    const value = this.read(V.CORRECTABLE[c.entityType][c.field].kind, c.newValue);
    const t = this.table(c.entityType);
    const r = await t.update({ where: { id: c.recordId }, data: { [c.field]: value } });
    if (c.entityType === 'LABOUR' && c.field !== 'hours') await t.update({ where: { id: r.id }, data: { hours: period(r.startTime, r.endTime).hours } });
    if (c.entityType === 'MEASUREMENT') {
      const after = Number(r.afterValue);
      await t.update({ where: { id: r.id }, data: { result: after >= Number(r.lowerLimit) && after <= Number(r.upperLimit) ? 'PASS' : 'FAIL' } });
    }
    if (c.entityType === 'TASK_COMPLETION' && c.field === 'status') await this.prisma.mwoTask.update({ where: { id: r.taskId }, data: { status: value as string } });
  }

  // ── Approvals ──────────────────────────────────────────────

  async approvals(workOrderId?: number) {
    return this.flat(await this.prisma.mwoApproval.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((a) => ({ ...a, approvalNo: code('APR', a.id), date: a.decidedAt ?? a.createdAt }));
  }

  async decide(id: number, decision: 'approve' | 'reject', b: { by?: string; remarks?: string }) {
    const a = await this.prisma.mwoApproval.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Approval not found');
    if (a.decision !== 'PENDING') throw new BadRequestException(`Already ${a.decision}.`);
    const by = text(b.by);
    if (decision === 'reject' && !text(b.remarks)) throw new BadRequestException('Give the reason for rejecting.');
    const approved = decision === 'approve';
    if (a.correctionId) {
      const c = (await this.prisma.mwoCorrection.findUnique({ where: { id: a.correctionId } }))!;
      if (approved) await this.applyCorrection(c);
      await this.prisma.mwoCorrection.update({ where: { id: c.id }, data: { status: approved ? 'APPROVED' : 'REJECTED', approvedBy: by, approvedAt: new Date() } });
    }
    // Completion turned down: the work is reopened.
    if (a.approvalType === 'COMPLETION' && !approved) {
      const w = await this.wo(a.workOrderId);
      if (w.status === 'COMPLETED') await this.move(this.prisma, w, 'IN_PROGRESS', `Completion rejected: ${b.remarks}`, by);
    }
    return this.prisma.mwoApproval.update({ where: { id }, data: { decision: approved ? 'APPROVED' : 'REJECTED', decidedBy: by, decidedAt: new Date(), remarks: text(b.remarks) } });
  }

  // ── Closure ────────────────────────────────────────────────

  async closures(workOrderId?: number) {
    return this.flat(await this.prisma.mwoClosure.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } })).map((c) => ({ ...c, closureNo: code('CLS', c.id) }));
  }

  // What still stands between an order and closing, in words.
  async blockers(w: { id: number; testRequired: boolean; handoverRequired: boolean; status: string }) {
    const [tasks, test, handover, approval, exceptions, corrections] = await Promise.all([
      this.prisma.mwoTask.findMany({ where: { workOrderId: w.id, mandatory: true, status: { notIn: V.TASK_DONE } } }),
      this.prisma.mwoFunctionalTest.count({ where: { workOrderId: w.id, result: { in: V.TEST_PASSED } } }),
      this.prisma.mwoHandover.count({ where: { workOrderId: w.id, status: { in: V.ACCEPTED } } }),
      this.prisma.mwoApproval.findFirst({ where: { workOrderId: w.id, approvalType: 'COMPLETION' }, orderBy: { id: 'desc' } }),
      this.prisma.mwoException.count({ where: { workOrderId: w.id, status: { in: V.EXCEPTION_OPEN }, severity: { in: V.BLOCKING_SEVERITIES } } }),
      this.prisma.mwoCorrection.count({ where: { workOrderId: w.id, status: 'PENDING' } }),
    ]);
    return [
      w.status !== 'COMPLETED' && `the work is ${w.status}, not COMPLETED`,
      tasks.length && `${tasks.length} mandatory task${tasks.length > 1 ? 's' : ''} not done`,
      w.testRequired && !test && 'no functional test has passed',
      w.handoverRequired && !handover && 'production has not accepted the handover',
      approval?.decision !== 'APPROVED' && 'completion is not approved',
      exceptions && `${exceptions} high or critical exception${exceptions > 1 ? 's' : ''} still open`,
      corrections && `${corrections} correction${corrections > 1 ? 's' : ''} awaiting approval`,
    ].filter(Boolean) as string[];
  }

  async createClosure(d: any) {
    need(d, ['workOrderId', 'result', 'closedBy']);
    oneOf(d.result, V.CLOSURE_RESULTS, 'closure result');
    const w = await this.working(d.workOrderId, V.STATUSES.filter((s) => !V.FINISHED.includes(s)), 'it is already closed');
    const successful = d.result.startsWith('SUCCESSFUL');
    const said = text(d.summary) ?? text(d.remarks);
    if (!successful && !said) throw new BadRequestException('Say why, in the summary or remarks.');
    if (d.result === 'SUCCESSFUL_WITH_RESTRICTIONS' && !said) throw new BadRequestException('Record the restrictions in the summary or remarks.');
    if (d.result === 'UNSUCCESSFUL' && V.PLANNING.includes(w.status)) throw new BadRequestException('Work has not started; cancel it instead.');
    if (successful) {
      const left = await this.blockers(w);
      if (left.length) throw new BadRequestException(`${w.woNo} can't close: ${left.join('; ')}.`);
    }
    const by = String(d.closedBy);
    const closedAt = when(d.closedAt) ?? new Date();
    const outstanding = await this.prisma.mwoException.count({ where: { workOrderId: w.id, status: { in: V.EXCEPTION_OPEN } } });
    return this.prisma.$transaction(async (tx) => {
      const c = await tx.mwoClosure.create({ data: { workOrderId: w.id, summary: text(d.summary), result: d.result, outstandingExceptions: outstanding, remarks: text(d.remarks), closedBy: by, closedAt } });
      await tx.mwoApproval.create({ data: { workOrderId: w.id, approvalType: 'CLOSURE', approver: V.APPROVER.CLOSURE, decision: 'APPROVED', decidedBy: by, decidedAt: closedAt, remarks: d.result } });
      await tx.mwoPermit.updateMany({ where: { workOrderId: w.id, status: 'VALID' }, data: { status: 'CLOSED' } });
      const cancelled = d.result === 'CANCELLED';
      await this.move(tx, w, cancelled ? 'CANCELLED' : 'CLOSED', cancelled ? 'WO cancelled' : 'WO closed', by);
      await tx.maintenanceWorkOrder.update({ where: { id: w.id }, data: { closedAt } });
      // The request it came from is resolved, or goes back to be triaged again.
      if (successful) await this.moveRequest(tx, w.requestId, 'RESOLVED', `Work order ${w.woNo} closed`, by);
      else await this.moveRequest(tx, w.requestId, 'TRIAGED', `Work order ${w.woNo} ${cancelled ? 'cancelled' : 'unsuccessful'}`, by);
      return c;
    });
  }

  async history(workOrderId?: number) {
    return this.flat(await this.prisma.mwoHistory.findMany({ where: this.where(workOrderId), include: withWo, orderBy: { id: 'desc' } }));
  }
}

// A plan's safety requirement, read as the permit or isolation it calls for.
function permitFor(requirement: string) {
  const r = requirement.toLowerCase();
  return r.includes('electric') ? 'ELECTRICAL_WORK' : r.includes('height') ? 'WORKING_AT_HEIGHT' : r.includes('hot') ? 'HOT_WORK' : r.includes('confined') ? 'CONFINED_SPACE' : r.includes('isolation') ? 'LOTO' : 'SAFETY';
}
function isolationFor(requirement: string) {
  const r = requirement.toLowerCase();
  return V.ISOLATION_TYPES.find((t) => r.includes(t.toLowerCase())) ?? 'MECHANICAL';
}
