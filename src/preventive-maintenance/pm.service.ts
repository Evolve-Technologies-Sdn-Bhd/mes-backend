import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import * as V from './pm.options';

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const bool = (v: unknown) => v === true || v === 'Yes' || v === 'true' || v === 1;
const date = (v: unknown) => (v ? new Date(String(v).slice(0, 10)) : null);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const code = (prefix: string, id: number) => `${prefix}-${String(id).padStart(3, '0')}`;
const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function need(d: Record<string, any>, keys: string[], where = '') {
  const missing = keys.filter((k) => text(d[k]) === null);
  if (missing.length) throw new BadRequestException(`${where}Missing: ${missing.join(', ')}.`);
}
function oneOf(value: unknown, options: string[], label: string) {
  if (!options.includes(String(value))) throw new BadRequestException(`Select a ${label}.`);
}
function positive(value: unknown, label: string, allowZero = false) {
  const n = num(value);
  if (n === null || n < 0 || (!allowZero && n === 0)) throw new BadRequestException(`${label} must be ${allowZero ? 'zero or more' : 'more than zero'}.`);
  return n;
}
const whole = (value: unknown, label: string, allowZero = false) => {
  const n = positive(value, label, allowZero);
  if (!Number.isInteger(n)) throw new BadRequestException(`${label} must be a whole number.`);
  return n;
};

// A plan's rules, triggers and assignments are in force only while it is.
const ruleStatus = (planStatus: string) => (planStatus === 'ACTIVE' ? 'ACTIVE' : planStatus === 'INACTIVE' ? 'INACTIVE' : 'PENDING');

// ── When a schedule next falls due ───────────────────────────
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const daysIn = (y: number, m: number) => utc(y, m + 1, 0).getUTCDate();
const jsDay = (weekday: string | null) => (weekday ? (V.WEEKDAYS.indexOf(weekday) + 1) % 7 : null);
function nthWeekday(y: number, m: number, week: string, weekday: string) {
  const want = jsDay(weekday)!;
  if (week === 'LAST') {
    const last = utc(y, m, daysIn(y, m));
    return utc(y, m, last.getUTCDate() - ((last.getUTCDay() - want + 7) % 7));
  }
  const first = utc(y, m, 1);
  return utc(y, m, 1 + ((want - first.getUTCDay() + 7) % 7) + 7 * V.WEEKS.indexOf(week));
}
export function nextDue(s: { scheduleType: string; recurrence: string | null; interval: number | null; dayRule: string | null; dayOfMonth: number | null; weekOfMonth: string | null; weekday: string | null; startDate: Date; endDate: Date | null }, from: Date) {
  const start = s.startDate;
  if (s.scheduleType === 'ONE_TIME') return start >= from ? start : null;
  const step = Math.max(1, s.interval ?? 1);
  const y0 = start.getUTCFullYear();
  const m0 = start.getUTCMonth();
  let weekBase = start;
  if (s.recurrence === 'WEEKLY' && s.weekday) weekBase = utc(y0, m0, start.getUTCDate() + ((jsDay(s.weekday)! - start.getUTCDay() + 7) % 7));
  for (let k = 0; k < 5000; k++) {
    let d: Date;
    if (s.recurrence === 'DAILY') d = utc(y0, m0, start.getUTCDate() + k * step);
    else if (s.recurrence === 'WEEKLY') d = utc(y0, m0, weekBase.getUTCDate() + 7 * k * step);
    else if (s.recurrence === 'YEARLY') {
      const y = y0 + k * step;
      d = utc(y, m0, Math.min(start.getUTCDate(), daysIn(y, m0)));
    } else {
      const month = utc(y0, m0 + k * step, 1);
      const y = month.getUTCFullYear();
      const m = month.getUTCMonth();
      d = s.dayRule === 'LAST_DAY' ? utc(y, m, daysIn(y, m))
        : s.dayRule === 'NTH_WEEKDAY' ? nthWeekday(y, m, s.weekOfMonth!, s.weekday!)
        : utc(y, m, Math.min(s.dayOfMonth ?? start.getUTCDate(), daysIn(y, m)));
      if (d < start) continue;
    }
    if (s.endDate && d > s.endDate) return null;
    if (d >= from) return d;
  }
  return null;
}
const today = () => {
  const n = new Date();
  return utc(n.getFullYear(), n.getMonth(), n.getDate());
};

const SHORT_UOM: Record<string, string> = { MINUTES: 'min', HOURS: 'hr', DAYS: 'days' };
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

@Injectable()
export class PmService {
  constructor(private prisma: PrismaService) {}

  // ── What the forms pick from ───────────────────────────────

  async options(kind: string) {
    if (kind === 'plans') {
      const rows = await this.prisma.pmPlan.findMany({ select: { id: true, planCode: true, planName: true, status: true }, orderBy: { planCode: 'asc' } });
      return rows.map((p) => ({ value: p.id, label: `${p.planCode} ${p.planName}`, status: p.status }));
    }
    if (kind === 'assets') {
      const rows = await this.prisma.equipment.findMany({ where: { assetType: { not: 'Tool' } }, select: { id: true, equipmentCode: true, equipmentName: true }, orderBy: { equipmentCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.equipmentCode} ${r.equipmentName}`, code: r.equipmentCode }));
    }
    // The parts an asset is known to have: its sub-assets, and components named
    // on earlier plans and requests. Anything else can be keyed in.
    if (kind === 'components') {
      const [children, planned, requested] = await Promise.all([
        this.prisma.equipment.findMany({ where: { parentId: { not: null } }, select: { parentId: true, equipmentName: true } }),
        this.prisma.pmPlanAsset.findMany({ select: { assetId: true, component: true }, distinct: ['assetId', 'component'] }),
        this.prisma.maintenanceRequest.findMany({ where: { component: { not: null } }, select: { assetId: true, component: true }, distinct: ['assetId', 'component'] }),
      ]);
      const seen = new Set<string>();
      return [
        ...children.map((c) => ({ assetId: c.parentId!, value: c.equipmentName })),
        ...planned.map((c) => ({ assetId: c.assetId, value: c.component })),
        ...requested.map((c) => ({ assetId: c.assetId!, value: c.component! })),
      ]
        .filter((c) => c.value && !seen.has(`${c.assetId}|${c.value}`) && seen.add(`${c.assetId}|${c.value}`))
        .map((c) => ({ ...c, label: c.value }));
    }
    if (kind === 'users') {
      const rows = await this.prisma.user.findMany({ where: { isActive: true }, select: { fullName: true }, orderBy: { fullName: 'asc' } });
      return rows.map((r) => ({ value: r.fullName, label: r.fullName }));
    }
    if (kind === 'materials') {
      const rows = await this.prisma.material.findMany({
        where: { status: 'Active' },
        select: { id: true, materialCode: true, materialName: true, unitOfMeasure: true, type: { select: { typeName: true } } },
        orderBy: { materialCode: 'asc' },
      });
      return rows.map((m) => ({ value: m.id, label: `${m.materialCode} ${m.materialName}`, uom: m.unitOfMeasure, type: m.type?.typeName ?? null }));
    }
    if (kind === 'uoms') {
      const rows = await this.prisma.unitOfMeasure.findMany({ where: { status: 'Active' }, select: { uomCode: true }, orderBy: { uomCode: 'asc' } });
      return rows.map((u) => ({ value: u.uomCode, label: u.uomCode }));
    }
    if (kind === 'suppliers') {
      const rows = await this.prisma.businessPartner.findMany({
        where: { status: 'Active', classes: { some: { classType: { in: ['Supplier', 'ServiceProvider', 'Subcontractor'] } } } },
        select: { id: true, partnerName: true },
        orderBy: { partnerName: 'asc' },
      });
      return rows.map((p) => ({ value: p.id, label: p.partnerName }));
    }
    if (kind === 'tools') {
      const rows = await this.prisma.equipment.findMany({ where: { assetType: 'Tool' }, select: { id: true, equipmentCode: true, equipmentName: true, status: true }, orderBy: { equipmentName: 'asc' } });
      return rows.map((t) => ({ value: t.id, label: `${t.equipmentName} (${t.equipmentCode})`, name: t.equipmentName, status: t.status }));
    }
    throw new NotFoundException();
  }

  // ── Plans ──────────────────────────────────────────────────

  private async plan(id: number) {
    const p = await this.prisma.pmPlan.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Preventive maintenance plan not found');
    return p;
  }

  async plans() {
    const rows = await this.prisma.pmPlan.findMany({ include: { schedule: true, _count: { select: { assets: true, tasks: true } } }, orderBy: { planCode: 'asc' } });
    const from = today();
    return rows.map(({ schedule, _count, ...p }) => ({
      ...p,
      generateBefore: num(p.generateBefore),
      assetCount: _count.assets,
      taskCount: _count.tasks,
      nextDue: schedule && p.status === 'ACTIVE' ? nextDue(schedule, from) : null,
    }));
  }

  // Everything the wizard shows, keyed so tasks and spare parts can point at
  // the plan's assets, and checklist items at their task.
  async detail(id: number) {
    const p = await this.prisma.pmPlan.findUnique({
      where: { id },
      include: {
        assets: { orderBy: { id: 'asc' } },
        tasks: { include: { checklist: { orderBy: { seq: 'asc' } } }, orderBy: { seq: 'asc' } },
        triggers: { orderBy: { id: 'asc' } },
        schedule: true,
        resources: { orderBy: { id: 'asc' } },
        spareParts: { orderBy: { id: 'asc' } },
        tools: { orderBy: { id: 'asc' } },
        safety: { orderBy: { id: 'asc' } },
        overdueActions: { orderBy: { id: 'asc' } },
      },
    });
    if (!p) throw new NotFoundException('Preventive maintenance plan not found');
    const a = (id: number | null) => (id ? `a${id}` : null);
    const { assets, tasks, triggers, schedule, resources, spareParts, tools, safety, overdueActions, ...plan } = p;
    return {
      ...plan,
      effectiveFrom: ymd(plan.effectiveFrom),
      effectiveTo: ymd(plan.effectiveTo),
      generateBefore: num(plan.generateBefore),
      assets: assets.map((x) => ({ key: a(x.id), assetId: x.assetId, component: x.component })),
      tasks: tasks.map((t) => ({ key: `t${t.id}`, assetKey: a(t.planAssetId), seq: t.seq, instruction: t.instruction, expectedResult: t.expectedResult, duration: Number(t.duration), durationUom: t.durationUom, mandatory: t.mandatory, measurementRequired: t.measurementRequired })),
      checklist: tasks.flatMap((t) => t.checklist.map((c) => ({ key: `c${c.id}`, taskKey: `t${t.id}`, item: c.item, responseType: c.responseType, unit: c.unit, minValue: num(c.minValue), maxValue: num(c.maxValue), options: c.options, evidenceRequired: c.evidenceRequired }))),
      triggers: triggers.map((t) => ({ key: `g${t.id}`, triggerType: t.triggerType, triggerValue: num(t.triggerValue), uom: t.uom, meter: t.meter, conditionOperator: t.conditionOperator, conditionValue: num(t.conditionValue) })),
      schedule: schedule ? { ...schedule, startDate: ymd(schedule.startDate), endDate: ymd(schedule.endDate), plannedDuration: Number(schedule.plannedDuration) } : null,
      resources: resources.map(({ planId: _, ...r }) => ({ ...r, key: `r${r.id}` })),
      spareParts: spareParts.map((s) => ({ key: `s${s.id}`, assetKey: a(s.planAssetId), materialId: s.materialId, plannedQty: Number(s.plannedQty), uomCode: s.uomCode, mandatory: s.mandatory, substituteAllowed: s.substituteAllowed })),
      tools: tools.map(({ planId: _, ...t }) => ({ ...t, key: `o${t.id}` })),
      safety: safety.map(({ planId: _, ...s }) => ({ ...s, key: `y${s.id}` })),
      overdueActions: overdueActions.map(({ planId: _, ...o }) => ({ ...o, key: `v${o.id}` })),
    };
  }

  // The whole plan, checked as one: each part, and that the parts agree.
  private parse(d: any) {
    need(d, ['planName', 'strategy', 'maintenanceType', 'owner', 'effectiveFrom']);
    oneOf(d.strategy, V.STRATEGIES, 'maintenance strategy');
    oneOf(d.maintenanceType, V.PM_TYPES, 'maintenance type');
    const effectiveFrom = date(d.effectiveFrom)!;
    const effectiveTo = date(d.effectiveTo);
    if (effectiveTo && effectiveTo < effectiveFrom) throw new BadRequestException('Effective To is before Effective From.');

    const assets = arr(d.assets).map((x, i) => {
      need(x, ['key', 'assetId', 'component'], `Asset ${i + 1}: `);
      return { key: String(x.key), assetId: Number(x.assetId), component: String(x.component).trim() };
    });
    if (!assets.length) throw new BadRequestException('Add at least one asset and component.');
    const pairs = new Set(assets.map((x) => `${x.assetId}|${x.component.toLowerCase()}`));
    if (pairs.size !== assets.length) throw new BadRequestException('An asset and component is listed twice.');
    const assetKeys = new Set(assets.map((x) => x.key));

    const tasks = arr(d.tasks).map((t, i) => {
      need(t, ['key', 'seq', 'assetKey', 'instruction', 'expectedResult', 'duration', 'durationUom'], `Task ${i + 1}: `);
      if (!assetKeys.has(String(t.assetKey))) throw new BadRequestException(`Task ${i + 1}: pick one of the plan's assets.`);
      oneOf(t.durationUom, V.DURATION_UOMS, 'duration unit');
      return {
        key: String(t.key),
        assetKey: String(t.assetKey),
        seq: whole(t.seq, 'Sequence'),
        instruction: String(t.instruction).trim(),
        expectedResult: String(t.expectedResult).trim(),
        duration: positive(t.duration, 'Duration'),
        durationUom: t.durationUom,
        mandatory: bool(t.mandatory),
        measurementRequired: bool(t.measurementRequired),
      };
    });
    if (!tasks.length) throw new BadRequestException('Add at least one task.');
    if (new Set(tasks.map((t) => t.seq)).size !== tasks.length) throw new BadRequestException('Two tasks share a sequence number.');
    const taskKeys = new Set(tasks.map((t) => t.key));

    const checklist = arr(d.checklist).map((c, i) => {
      need(c, ['taskKey', 'item', 'responseType'], `Checklist item ${i + 1}: `);
      if (!taskKeys.has(String(c.taskKey))) throw new BadRequestException(`Checklist item ${i + 1}: pick one of the plan's tasks.`);
      oneOf(c.responseType, V.RESPONSE_TYPES, 'response type');
      const isNumber = c.responseType === 'NUMBER';
      const min = isNumber ? num(c.minValue) : null;
      const max = isNumber ? num(c.maxValue) : null;
      if (isNumber && !text(c.unit)) throw new BadRequestException(`Checklist item ${i + 1}: a number needs its unit.`);
      if (isNumber && min === null && max === null) throw new BadRequestException(`Checklist item ${i + 1}: give a minimum, a maximum or both.`);
      if (min !== null && max !== null && min > max) throw new BadRequestException(`Checklist item ${i + 1}: the minimum is above the maximum.`);
      const options = c.responseType === 'LIST' ? String(c.options ?? '').split(',').map((o: string) => o.trim()).filter(Boolean) : [];
      if (c.responseType === 'LIST' && options.length < 2) throw new BadRequestException(`Checklist item ${i + 1}: a list needs at least two options.`);
      return {
        taskKey: String(c.taskKey),
        item: String(c.item).trim(),
        responseType: c.responseType,
        unit: isNumber ? text(c.unit) : null,
        minValue: min,
        maxValue: max,
        options: options.length ? options.join(', ') : null,
        evidenceRequired: bool(c.evidenceRequired),
      };
    });

    const triggers = arr(d.triggers).map((t, i) => {
      oneOf(t.triggerType, V.TRIGGER_TYPES, 'trigger type');
      const at = `Trigger ${i + 1}: `;
      if (t.triggerType === 'TIME') {
        oneOf(t.uom, V.TIME_UOMS, 'time unit');
        return { triggerType: 'TIME', triggerValue: whole(t.triggerValue, `${at}Trigger value`), uom: t.uom, meter: null, conditionOperator: null, conditionValue: null };
      }
      if (t.triggerType === 'METER') {
        const meter = V.METERS.find((m) => m.code === t.meter);
        if (!meter) throw new BadRequestException(`${at}select the meter.`);
        return { triggerType: 'METER', triggerValue: positive(t.triggerValue, `${at}Trigger value`), uom: meter.uom, meter: meter.code, conditionOperator: null, conditionValue: null };
      }
      if (t.triggerType === 'CONDITION') {
        const parameter = V.CONDITION_PARAMETERS.find((m) => m.code === t.meter);
        if (!parameter) throw new BadRequestException(`${at}select what the condition watches.`);
        oneOf(t.conditionOperator, V.CONDITION_OPERATORS, 'condition operator');
        if (num(t.conditionValue) === null) throw new BadRequestException(`${at}enter the condition value.`);
        return { triggerType: 'CONDITION', triggerValue: null, uom: parameter.uom, meter: parameter.code, conditionOperator: t.conditionOperator, conditionValue: num(t.conditionValue) };
      }
      return { triggerType: 'MANUAL', triggerValue: null, uom: null, meter: null, conditionOperator: null, conditionValue: null };
    });
    if (!triggers.length) throw new BadRequestException('Add at least one trigger.');
    const has = (type: string) => triggers.some((t) => t.triggerType === type);

    const schedule = d.schedule && text(d.schedule.scheduleType) ? this.scheduleData(d.schedule) : null;
    if (has('TIME') && !schedule) throw new BadRequestException('A time trigger needs a schedule.');

    const resources = arr(d.resources).map((r, i) => {
      oneOf(r.resourceType, V.RESOURCE_TYPES, 'resource type');
      const outside = V.SUPPLIER_TYPES.includes(r.resourceType);
      if (r.resourceType === 'CONTRACTOR' && !num(r.supplierId)) throw new BadRequestException(`Resource ${i + 1}: a contractor needs its supplier.`);
      if (!outside && !text(r.skill)) throw new BadRequestException(`Resource ${i + 1}: select the skill.`);
      if (text(r.skill)) oneOf(r.skill, V.SKILLS, 'skill');
      if (text(r.team)) oneOf(r.team, V.TEAMS, 'team');
      return { resourceType: r.resourceType, skill: text(r.skill), team: text(r.team), supplierId: outside ? num(r.supplierId) : null, qty: whole(r.qty ?? 1, 'Resource quantity'), required: bool(r.required) };
    });

    const spareParts = arr(d.spareParts).map((s, i) => {
      need(s, ['materialId', 'plannedQty', 'uomCode'], `Spare part ${i + 1}: `);
      if (text(s.assetKey) && !assetKeys.has(String(s.assetKey))) throw new BadRequestException(`Spare part ${i + 1}: pick one of the plan's assets.`);
      return { assetKey: text(s.assetKey), materialId: Number(s.materialId), plannedQty: positive(s.plannedQty, 'Planned quantity'), uomCode: String(s.uomCode), mandatory: bool(s.mandatory), substituteAllowed: bool(s.substituteAllowed) };
    });

    const tools = arr(d.tools).map((t, i) => {
      need(t, ['toolName', 'toolType'], `Tool ${i + 1}: `);
      oneOf(t.toolType, V.TOOL_TYPES, 'tool type');
      return { toolName: String(t.toolName).trim(), equipmentId: num(t.equipmentId), toolType: t.toolType, qty: whole(t.qty ?? 1, 'Tool quantity'), calibrationRequired: bool(t.calibrationRequired) };
    });

    const safety = arr(d.safety).map((s, i) => {
      need(s, ['requirement'], `Safety ${i + 1}: `);
      if (bool(s.ppeRequired) && !text(s.ppe)) throw new BadRequestException(`Safety ${i + 1}: name the PPE required.`);
      return { requirement: String(s.requirement).trim(), description: text(s.description), permitRequired: bool(s.permitRequired), isolationRequired: bool(s.isolationRequired), ppeRequired: bool(s.ppeRequired), ppe: bool(s.ppeRequired) ? text(s.ppe) : null, mandatory: bool(s.mandatory) };
    });

    need(d, ['generationMethod', 'woType'], 'Generation rule: ');
    oneOf(d.generationMethod, V.GENERATION_METHODS, 'generation method');
    oneOf(d.woType, V.WO_TYPES, 'work order type');
    const manual = d.generationMethod === 'MANUAL';
    if (!manual) oneOf(d.generateBeforeUom, V.GENERATE_BEFORE_UOMS, 'generate-before unit');
    // A rule can only fire on something the plan watches.
    if (d.generationMethod === 'METER_THRESHOLD' && !has('METER')) throw new BadRequestException('Meter threshold generation needs a meter trigger.');
    if (d.generationMethod === 'CONDITION_TRIGGER' && !has('CONDITION')) throw new BadRequestException('Condition generation needs a condition trigger.');
    if (d.generationMethod === 'NEXT_DUE' && !schedule) throw new BadRequestException('Next-due generation needs a schedule.');

    const overdueActions = arr(d.overdueActions).map((o, i) => {
      oneOf(o.action, V.OVERDUE_ACTIONS, 'overdue action');
      return { action: o.action, escalateAfter: o.action === 'ESCALATE' ? whole(o.escalateAfter, `Overdue action ${i + 1}: Escalate after`) : null, assetBlock: bool(o.assetBlock), notification: bool(o.notification) };
    });
    if (new Set(overdueActions.map((o) => o.action)).size !== overdueActions.length) throw new BadRequestException('An overdue action is listed twice.');

    return {
      plan: {
        planName: String(d.planName).trim(),
        strategy: d.strategy,
        maintenanceType: d.maintenanceType,
        owner: String(d.owner),
        effectiveFrom,
        effectiveTo,
        generationMethod: d.generationMethod,
        generateBefore: manual ? null : positive(d.generateBefore, 'Generate before', true),
        generateBeforeUom: manual ? null : d.generateBeforeUom,
        autoGenerate: bool(d.autoGenerate),
        woType: d.woType,
        approvalRequired: bool(d.approvalRequired),
        earlyTolerance: whole(d.earlyTolerance, 'Early tolerance', true),
        lateTolerance: whole(d.lateTolerance, 'Late tolerance', true),
        gracePeriod: whole(d.gracePeriod, 'Grace period', true),
        warningPeriod: whole(d.warningPeriod, 'Warning period', true),
      },
      assets, tasks, checklist, triggers, schedule, resources, spareParts, tools, safety, overdueActions,
    };
  }

  private async nextCode(tx: Prisma.TransactionClient) {
    const codes = await tx.pmPlan.findMany({ where: { planCode: { startsWith: 'PM-' } }, select: { planCode: true } });
    const n = Math.max(0, ...codes.map((c) => Number(c.planCode.slice(3)) || 0)) + 1;
    return code('PM', n);
  }

  async save(d: any, id?: number, by?: string | null) {
    const p = this.parse(d);
    if (id) {
      const existing = await this.plan(id);
      if (!V.EDITABLE.includes(existing.status)) throw new BadRequestException(`${existing.planCode} is ${existing.status}; only a draft or rejected plan can be changed.`);
    }
    // Ids that must exist, checked before anything is written.
    const assetIds = [...new Set(p.assets.map((a) => a.assetId))];
    if ((await this.prisma.equipment.count({ where: { id: { in: assetIds } } })) !== assetIds.length) throw new BadRequestException('An asset no longer exists.');
    const materialIds = [...new Set(p.spareParts.map((s) => s.materialId))];
    if ((await this.prisma.material.count({ where: { id: { in: materialIds } } })) !== materialIds.length) throw new BadRequestException('A spare part material no longer exists.');

    return this.prisma.$transaction(async (tx) => {
      let plan;
      if (id) {
        // Replaced whole: a draft has no history in its parts worth keeping.
        await Promise.all([
          tx.pmTask.deleteMany({ where: { planId: id } }),
          tx.pmSparePart.deleteMany({ where: { planId: id } }),
          tx.pmTrigger.deleteMany({ where: { planId: id } }),
          tx.pmSchedule.deleteMany({ where: { planId: id } }),
          tx.pmResource.deleteMany({ where: { planId: id } }),
          tx.pmTool.deleteMany({ where: { planId: id } }),
          tx.pmSafety.deleteMany({ where: { planId: id } }),
          tx.pmOverdueAction.deleteMany({ where: { planId: id } }),
        ]);
        await tx.pmPlanAsset.deleteMany({ where: { planId: id } });
        plan = await tx.pmPlan.update({ where: { id }, data: p.plan });
      } else {
        plan = await tx.pmPlan.create({ data: { ...p.plan, planCode: await this.nextCode(tx), createdBy: by ?? null } });
      }
      const planId = plan.id;
      const assetId = new Map<string, number>();
      for (const a of p.assets) assetId.set(a.key, (await tx.pmPlanAsset.create({ data: { planId, assetId: a.assetId, component: a.component } })).id);
      const taskId = new Map<string, number>();
      for (const t of p.tasks) {
        const { key, assetKey, ...rest } = t;
        taskId.set(key, (await tx.pmTask.create({ data: { ...rest, planId, planAssetId: assetId.get(assetKey)! } })).id);
      }
      const seq = new Map<string, number>();
      for (const { taskKey, ...c } of p.checklist) {
        seq.set(taskKey, (seq.get(taskKey) ?? 0) + 1);
        await tx.pmChecklistItem.create({ data: { ...c, taskId: taskId.get(taskKey)!, seq: seq.get(taskKey)! } });
      }
      await tx.pmTrigger.createMany({ data: p.triggers.map((t) => ({ ...t, planId })) });
      if (p.schedule) await tx.pmSchedule.create({ data: { ...p.schedule, planId } });
      await tx.pmResource.createMany({ data: p.resources.map((r) => ({ ...r, planId })) });
      await tx.pmSparePart.createMany({ data: p.spareParts.map(({ assetKey, ...s }) => ({ ...s, planId, planAssetId: assetKey ? assetId.get(assetKey)! : null })) });
      await tx.pmTool.createMany({ data: p.tools.map((t) => ({ ...t, planId })) });
      await tx.pmSafety.createMany({ data: p.safety.map((s) => ({ ...s, planId })) });
      await tx.pmOverdueAction.createMany({ data: p.overdueActions.map((o) => ({ ...o, planId })) });
      return plan;
    });
  }

  async remove(id: number) {
    const p = await this.plan(id);
    if (!V.EDITABLE.includes(p.status)) throw new BadRequestException(`${p.planCode} is ${p.status}; only a draft or rejected plan can be deleted.`);
    return this.prisma.pmPlan.delete({ where: { id } });
  }

  // ── Workflow ───────────────────────────────────────────────

  private static FLOW: Record<string, { from: string[]; to: string; reason?: string }> = {
    submit: { from: ['DRAFT', 'REJECTED'], to: 'SUBMITTED', reason: 'Configuration completed' },
    review: { from: ['SUBMITTED'], to: 'UNDER_REVIEW', reason: 'Review started' },
    approve: { from: ['SUBMITTED', 'UNDER_REVIEW'], to: 'APPROVED', reason: 'Approval completed' },
    reject: { from: ['SUBMITTED', 'UNDER_REVIEW'], to: 'REJECTED' },
    activate: { from: ['APPROVED', 'INACTIVE'], to: 'ACTIVE', reason: 'PM Plan activated' },
    deactivate: { from: ['ACTIVE'], to: 'INACTIVE' },
  };

  async act(id: number, action: string, b: { by?: string; reason?: string }) {
    const step = PmService.FLOW[action];
    if (!step) throw new NotFoundException();
    const p = await this.plan(id);
    if (!step.from.includes(p.status)) throw new BadRequestException(`${p.planCode} is ${p.status}; it can't be ${action === 'review' ? 'reviewed' : `${action}d`} now.`);
    const reason = text(b.reason) ?? step.reason;
    if (!reason) throw new BadRequestException('Give the reason.');
    // Checked again on the way out of draft: the schedule is kept apart and
    // may have been removed since the plan was saved.
    if (action === 'submit') this.parse(await this.detail(id));
    if (action === 'activate' && p.effectiveTo && p.effectiveTo < today()) throw new BadRequestException(`${p.planCode} ended on ${ymd(p.effectiveTo)}.`);
    await this.prisma.pmPlanHistory.create({ data: { planId: id, previousStatus: p.status, newStatus: step.to, reason: reason.slice(0, 150), changedBy: text(b.by) } });
    return this.prisma.pmPlan.update({ where: { id }, data: { status: step.to } });
  }

  async history(planId?: number) {
    const rows = await this.prisma.pmPlanHistory.findMany({ where: planId ? { planId } : {}, include: { plan: { select: { planCode: true } } }, orderBy: { id: 'desc' } });
    return rows.map(({ plan, ...h }) => ({ ...h, historyNo: code('HST', h.id), planCode: plan.planCode }));
  }

  // ── What the plan is made of, listed across plans ──────────

  private async labels() {
    const [equipment, materials, partners] = await Promise.all([
      this.prisma.equipment.findMany({ select: { id: true, equipmentCode: true, status: true } }),
      this.prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true, type: { select: { typeName: true } } } }),
      this.prisma.businessPartner.findMany({ select: { id: true, partnerName: true } }),
    ]);
    return {
      equipment: new Map(equipment.map((e) => [e.id, e])),
      material: new Map(materials.map((m) => [m.id, m])),
      partner: new Map(partners.map((p) => [p.id, p.partnerName])),
    };
  }
  private where = (planId?: number) => (planId ? { planId } : {});
  private withPlan = { plan: { select: { planCode: true, status: true, effectiveFrom: true, effectiveTo: true } } } as const;

  async assetAssignments(planId?: number) {
    const [rows, l] = await Promise.all([this.prisma.pmPlanAsset.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } }), this.labels()]);
    return rows.map(({ plan, ...a }) => ({
      ...a,
      assignmentNo: code('PAA', a.id),
      planCode: plan.planCode,
      asset: l.equipment.get(a.assetId)?.equipmentCode ?? null,
      effectiveFrom: plan.effectiveFrom,
      effectiveTo: plan.effectiveTo,
      status: ruleStatus(plan.status),
    }));
  }

  async tasks(planId?: number) {
    const [rows, l] = await Promise.all([this.prisma.pmTask.findMany({ where: this.where(planId), include: { ...this.withPlan, planAsset: true }, orderBy: [{ planId: 'asc' }, { seq: 'asc' }] }), this.labels()]);
    return rows.map(({ plan, planAsset, ...t }) => ({
      ...t,
      duration: Number(t.duration),
      durationLabel: `${Number(t.duration)} ${SHORT_UOM[t.durationUom] ?? t.durationUom}`,
      planCode: plan.planCode,
      asset: planAsset ? l.equipment.get(planAsset.assetId)?.equipmentCode ?? null : null,
      component: planAsset?.component ?? null,
    }));
  }

  async checklist(planId?: number) {
    const rows = await this.prisma.pmChecklistItem.findMany({
      where: planId ? { task: { planId } } : {},
      include: { task: { select: { seq: true, instruction: true, plan: { select: { planCode: true } } } } },
      orderBy: [{ task: { planId: 'asc' } }, { task: { seq: 'asc' } }, { seq: 'asc' }],
    });
    return rows.map(({ task, ...c }) => ({
      ...c,
      checklistNo: code('CHK', c.id),
      planCode: task.plan.planCode,
      task: task.instruction,
      taskSeq: task.seq,
      minValue: num(c.minValue),
      maxValue: num(c.maxValue),
    }));
  }

  async triggers(planId?: number) {
    const rows = await this.prisma.pmTrigger.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } });
    return rows.map(({ plan, ...t }) => {
      const meter = V.METERS.find((m) => m.code === t.meter) ?? V.CONDITION_PARAMETERS.find((m) => m.code === t.meter);
      const value = num(t.triggerValue);
      const condition =
        t.triggerType === 'TIME' || t.triggerType === 'METER' ? `Every ${value?.toLocaleString('en-US')} ${t.uom?.toLowerCase()}`
        : t.triggerType === 'CONDITION' ? `${meter?.name} ${V.OPERATOR_SIGN[t.conditionOperator!]} ${num(t.conditionValue)} ${t.uom}`
        : 'On demand';
      return { ...t, triggerNo: code('TRG', t.id), planCode: plan.planCode, triggerValue: value, conditionValue: num(t.conditionValue), meterName: meter?.name ?? null, condition, status: ruleStatus(plan.status) };
    });
  }

  // Configured schedules, and plans that fall due only by meter or condition
  // (listed so every plan shows how it is scheduled; nothing to configure).
  async schedules(planId?: number) {
    const plans = await this.prisma.pmPlan.findMany({ where: planId ? { id: planId } : {}, include: { schedule: true, triggers: { select: { triggerType: true } } }, orderBy: { planCode: 'asc' } });
    const from = today();
    return plans.flatMap((p): Record<string, unknown>[] => {
      const s = p.schedule;
      if (!s) {
        const type = p.triggers.some((t) => t.triggerType === 'METER') ? 'METER_TRIGGERED' : p.triggers.some((t) => t.triggerType === 'CONDITION') ? 'CONDITION_TRIGGERED' : null;
        return type ? [{ id: `p${p.id}`, planId: p.id, planCode: p.planCode, scheduleType: type, schedulingMode: p.generationMethod, status: ruleStatus(p.status), derived: true }] : [];
      }
      const preferredDay =
        s.scheduleType === 'ONE_TIME' ? null
        : s.recurrence === 'WEEKLY' ? s.weekday
        : s.recurrence === 'MONTHLY' ? (s.dayRule === 'NTH_WEEKDAY' ? `${s.weekOfMonth} ${s.weekday}` : s.dayRule === 'LAST_DAY' ? 'LAST DAY' : String(s.dayOfMonth))
        : s.recurrence === 'YEARLY' ? s.startDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })
        : null;
      return [{
        ...s,
        scheduleNo: code('SCH', s.id),
        planCode: p.planCode,
        startDate: ymd(s.startDate),
        endDate: ymd(s.endDate),
        plannedDuration: Number(s.plannedDuration),
        durationLabel: `${Number(s.plannedDuration)} ${SHORT_UOM[s.durationUom] ?? s.durationUom}`,
        frequency: s.scheduleType === 'ONE_TIME' ? 'ONE_TIME' : s.recurrence,
        intervalLabel: s.scheduleType === 'ONE_TIME' ? null : `${s.interval} ${V.INTERVAL_UOM[s.recurrence!]}`,
        preferredDay,
        schedulingMode: p.generationMethod,
        nextDue: p.status === 'INACTIVE' ? null : nextDue(s, from),
        status: ruleStatus(p.status),
      }];
    });
  }

  private scheduleData(d: any) {
    need(d, ['scheduleType', 'startDate', 'plannedStartTime', 'plannedDuration', 'durationUom'], 'Schedule: ');
    oneOf(d.scheduleType, V.SCHEDULE_TYPES, 'schedule type');
    oneOf(d.durationUom, V.DURATION_UOMS, 'duration unit');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.plannedStartTime))) throw new BadRequestException('Planned start time must be HH:mm.');
    if (text(d.calendar)) oneOf(d.calendar, V.CALENDARS, 'calendar');
    if (text(d.shift)) oneOf(d.shift, V.SHIFTS, 'shift');
    const startDate = date(d.startDate)!;
    const recurring = d.scheduleType === 'RECURRING';
    const endDate = recurring ? date(d.endDate) : null;
    if (endDate && endDate < startDate) throw new BadRequestException('The end date is before the start date.');
    const base = {
      calendar: text(d.calendar),
      shift: text(d.shift),
      scheduleType: d.scheduleType,
      startDate,
      endDate,
      plannedStartTime: String(d.plannedStartTime),
      plannedDuration: positive(d.plannedDuration, 'Planned duration'),
      durationUom: d.durationUom,
      recurrence: null as string | null,
      interval: null as number | null,
      dayRule: null as string | null,
      dayOfMonth: null as number | null,
      weekOfMonth: null as string | null,
      weekday: null as string | null,
    };
    if (!recurring) return base;
    oneOf(d.recurrence, V.RECURRENCES, 'recurrence');
    base.recurrence = d.recurrence;
    base.interval = whole(d.interval, 'Interval');
    if (d.recurrence === 'WEEKLY') {
      oneOf(d.weekday, V.WEEKDAYS, 'weekday');
      base.weekday = d.weekday;
    }
    if (d.recurrence === 'MONTHLY') {
      oneOf(d.dayRule, V.DAY_RULES, 'day rule');
      base.dayRule = d.dayRule;
      if (d.dayRule === 'DAY_OF_MONTH') {
        const day = whole(d.dayOfMonth, 'Preferred day');
        if (day > 31) throw new BadRequestException('Preferred day is a day of the month, 1 to 31.');
        base.dayOfMonth = day;
      }
      if (d.dayRule === 'NTH_WEEKDAY') {
        oneOf(d.weekOfMonth, V.WEEKS, 'week');
        oneOf(d.weekday, V.WEEKDAYS, 'weekday');
        base.weekOfMonth = d.weekOfMonth;
        base.weekday = d.weekday;
      }
    }
    return base;
  }

  // The schedule is the planners' to keep, so it can change after approval;
  // an inactive plan is left alone.
  private async schedulable(planId: number) {
    const p = await this.plan(planId);
    if (p.status === 'INACTIVE') throw new BadRequestException(`${p.planCode} is inactive.`);
    return p;
  }

  async createSchedule(d: any) {
    need(d, ['planId']);
    const p = await this.schedulable(Number(d.planId));
    if (await this.prisma.pmSchedule.findUnique({ where: { planId: p.id } })) throw new BadRequestException(`${p.planCode} already has a schedule; edit that one.`);
    return this.prisma.pmSchedule.create({ data: { ...this.scheduleData(d), planId: p.id } });
  }

  async updateSchedule(id: number, d: any) {
    const s = await this.prisma.pmSchedule.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Schedule not found');
    await this.schedulable(s.planId);
    const current = { ...s, startDate: ymd(s.startDate), endDate: ymd(s.endDate) };
    return this.prisma.pmSchedule.update({ where: { id }, data: this.scheduleData({ ...current, ...d }) });
  }

  async removeSchedule(id: number) {
    const s = await this.prisma.pmSchedule.findUnique({ where: { id }, include: { plan: { include: { triggers: true } } } });
    if (!s) throw new NotFoundException('Schedule not found');
    const p = s.plan;
    const needed = p.generationMethod === 'NEXT_DUE' || p.triggers.some((t) => t.triggerType === 'TIME');
    if (needed && !V.EDITABLE.includes(p.status)) throw new BadRequestException(`${p.planCode} falls due by this schedule; it can't be removed while the plan is ${p.status}.`);
    return this.prisma.pmSchedule.delete({ where: { id } });
  }

  async resources(planId?: number) {
    const [rows, l] = await Promise.all([this.prisma.pmResource.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } }), this.labels()]);
    return rows.map(({ plan, ...r }) => ({ ...r, planCode: plan.planCode, supplier: r.supplierId ? l.partner.get(r.supplierId) ?? null : null }));
  }

  async spareParts(planId?: number) {
    const [rows, l] = await Promise.all([this.prisma.pmSparePart.findMany({ where: this.where(planId), include: { ...this.withPlan, planAsset: true }, orderBy: { id: 'asc' } }), this.labels()]);
    return rows.map(({ plan, planAsset, ...s }) => {
      const m = l.material.get(s.materialId);
      return {
        ...s,
        planCode: plan.planCode,
        plannedQty: Number(s.plannedQty),
        material: m ? m.materialName : null,
        materialCode: m?.materialCode ?? null,
        materialType: m?.type?.typeName ?? null,
        asset: planAsset ? l.equipment.get(planAsset.assetId)?.equipmentCode ?? null : null,
        component: planAsset?.component ?? null,
      };
    });
  }

  async tools(planId?: number) {
    const [rows, l] = await Promise.all([this.prisma.pmTool.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } }), this.labels()]);
    // Availability is known only for tools kept in the asset registry.
    return rows.map(({ plan, ...t }) => ({ ...t, planCode: plan.planCode, status: t.equipmentId ? l.equipment.get(t.equipmentId)?.status ?? null : null }));
  }

  async safety(planId?: number) {
    const rows = await this.prisma.pmSafety.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } });
    return rows.map(({ plan, ...s }) => ({ ...s, planCode: plan.planCode }));
  }

  // ── Control rules ──────────────────────────────────────────

  async generationRules(planId?: number) {
    const rows = await this.prisma.pmPlan.findMany({ where: { ...(planId ? { id: planId } : {}), generationMethod: { not: null } }, orderBy: { planCode: 'asc' } });
    return rows.map((p) => ({
      id: p.id,
      ruleNo: code('GEN', p.id),
      planCode: p.planCode,
      generationMethod: p.generationMethod,
      generateBefore: num(p.generateBefore),
      generateBeforeUom: p.generateBeforeUom,
      generateBeforeLabel: p.generateBefore !== null ? `${num(p.generateBefore)} ${cap(p.generateBeforeUom ?? '')}` : null,
      autoGenerate: p.autoGenerate,
      woType: p.woType,
      approvalRequired: p.approvalRequired,
      status: ruleStatus(p.status),
    }));
  }

  async toleranceRules(planId?: number) {
    const rows = await this.prisma.pmPlan.findMany({ where: { ...(planId ? { id: planId } : {}), earlyTolerance: { not: null } }, orderBy: { planCode: 'asc' } });
    const days = (n: number | null) => (n === null ? null : `${n} ${n === 1 ? 'Day' : 'Days'}`);
    return rows.map((p) => ({
      id: p.id,
      ruleNo: code('TOL', p.id),
      planCode: p.planCode,
      earlyTolerance: days(p.earlyTolerance),
      lateTolerance: days(p.lateTolerance),
      gracePeriod: days(p.gracePeriod),
      warningPeriod: days(p.warningPeriod),
      status: ruleStatus(p.status),
    }));
  }

  async overdueActions(planId?: number) {
    const rows = await this.prisma.pmOverdueAction.findMany({ where: this.where(planId), include: this.withPlan, orderBy: { id: 'asc' } });
    return rows.map(({ plan, ...o }) => ({
      ...o,
      ruleNo: code('OVR', o.id),
      planCode: plan.planCode,
      escalateAfterLabel: o.escalateAfter === null ? null : `${o.escalateAfter} ${o.escalateAfter === 1 ? 'Day' : 'Days'}`,
      status: ruleStatus(plan.status),
    }));
  }
}
