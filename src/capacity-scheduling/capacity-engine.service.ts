import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CLOSED_WORK_ORDER, OPEN_OPERATION, WEEKDAYS, loadStatus } from './capacity.options';

// The capacity engine: what each resource can give on each day, what each
// open operation asks of it, and the two compared.
//
//   Gross Capacity = shift end − shift start
//   Net Available  = Gross − Break − Planned Maintenance − Planned Shutdown
//   Required       = setup + cycle × quantity, from the routing's standard time
//
// Times are plant-local wall-clock times, the same as the calendars.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const MINUTES: Record<string, number> = { SEC: 1 / 60, S: 1 / 60, MIN: 1, HR: 60, H: 60, HOUR: 60, DAY: 1440 };

export const hm = (s?: string | null) => {
  if (!s) return null;
  const [h, m] = s.split(':').map(Number);
  return Number.isNaN(h) ? null : h * 60 + (m || 0);
};
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const parseDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
export function* eachDay(from: Date, to: Date) {
  for (let d = startOfDay(from); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) yield d;
}

export interface DayCapacity {
  day: string;
  gross: number;
  breakHours: number;
  maintenance: number;
  shutdown: number;
  net: number;
  // Working intervals that day, epoch ms. Maintenance and shutdown come off
  // the end of the day.
  windows: [number, number][];
}

export interface OpenOperation {
  id: number;
  workOrderId: number;
  workOrderNo: string;
  workOrderPriority: string;
  customerPriority: string | null;
  productId: number;
  plantId: number;
  due: Date;
  createdAt: Date;
  sequence: number;
  operationCode: string;
  operationName: string;
  plannedQty: number;
  plannedStart: Date;
  plannedEnd: Date;
  status: string;
  setupHours: number;
  runHours: number;
  requiredHours: number;
  resourceId: number | null;
  resourceCode: string | null;
  material: 'READY' | 'PARTIAL' | 'NOT_READY';
}

@Injectable()
export class CapacityEngineService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Calendars ──────────────────────────────────────────────
  dayCapacity(cal: any | null, day: Date): DayCapacity {
    const empty: DayCapacity = { day: dayKey(day), gross: 0, breakHours: 0, maintenance: 0, shutdown: 0, net: 0, windows: [] };
    if (!cal) return empty;
    const weekday = WEEKDAYS[day.getDay()];
    if (!String(cal.workingDays ?? '').split(',').includes(weekday)) return empty;
    const s = hm(cal.shiftStart);
    const e = hm(cal.shiftEnd);
    if (s == null || e == null || e <= s) return empty;
    const at = (min: number) => day.getTime() + min * 60000;

    let segments: [number, number][] = [[s, e]];
    let breakMin = 0;
    const bs = hm(cal.breakStart);
    const be = hm(cal.breakEnd);
    if (bs != null && be != null && be > bs) {
      const a = Math.max(bs, s);
      const b = Math.min(be, e);
      if (b > a) {
        breakMin = b - a;
        segments = [[s, a], [b, e]].filter(([x, y]) => y > x) as [number, number][];
      }
    }
    // Maintenance and shutdown are hours, not times: they come off the end.
    const maint = Number(cal.maintenanceHours ?? 0);
    const shut = Number(cal.shutdownHours ?? 0);
    let cut = (maint + shut) * 60;
    for (let i = segments.length - 1; i >= 0 && cut > 0; i--) {
      const len = segments[i][1] - segments[i][0];
      const take = Math.min(len, cut);
      segments[i] = [segments[i][0], segments[i][1] - take];
      cut -= take;
    }
    segments = segments.filter(([x, y]) => y > x);
    const gross = (e - s) / 60;
    const brk = breakMin / 60;
    return {
      day: dayKey(day),
      gross: r2(gross),
      breakHours: r2(brk),
      maintenance: r2(maint),
      shutdown: r2(shut),
      net: r2(Math.max(0, gross - brk - maint - shut)),
      windows: segments.map(([x, y]) => [at(x), at(y)]),
    };
  }

  // The calendar in force for a resource on a day: the newest one covering it.
  calendarOn(cals: any[], day: Date) {
    return (
      cals
        .filter((c) => startOfDay(c.availableFrom) <= day && day <= startOfDay(c.availableTo))
        .sort((a, b) => b.id - a.id)[0] ?? null
    );
  }

  async capacityMap(resourceIds: number[], from: Date, to: Date) {
    const cals = await this.prisma.capacityCalendar.findMany({ where: { resourceId: { in: resourceIds } } });
    const map = new Map<number, Map<string, DayCapacity>>();
    for (const id of resourceIds) {
      const mine = cals.filter((c) => c.resourceId === id);
      const days = new Map<string, DayCapacity>();
      for (const d of eachDay(from, to)) days.set(dayKey(d), this.dayCapacity(this.calendarOn(mine, d), d));
      map.set(id, days);
    }
    return map;
  }

  // Working hours a resource has inside [a, b].
  workingHours(cap: Map<string, DayCapacity> | undefined, a: number, b: number) {
    if (!cap) return 0;
    let ms = 0;
    for (const d of eachDay(new Date(a), new Date(b))) {
      for (const [x, y] of cap.get(dayKey(d))?.windows ?? []) ms += Math.max(0, Math.min(y, b) - Math.max(x, a));
    }
    return ms / H;
  }

  activeResources() {
    return this.prisma.capacityResource.findMany({
      where: { status: 'Active' },
      orderBy: [{ displaySequence: 'asc' }, { resourceCode: 'asc' }],
      include: { orgUnit: { select: { id: true, unitName: true, parentId: true } }, equipment: { select: { id: true, equipmentCode: true, equipmentName: true } } },
    });
  }

  // ── Operations ─────────────────────────────────────────────
  // Every open operation with the resource it runs on and the hours it needs.
  // The resource comes from its assignment: the asset where one is assigned,
  // else the work centre's capacity resource.
  async openOperations(where: { ids?: number[]; plantId?: number } = {}): Promise<OpenOperation[]> {
    const [ops, resources] = await Promise.all([
      this.prisma.plannedWorkOrderOperation.findMany({
        where: {
          ...(where.ids ? { id: { in: where.ids } } : {}),
          status: { in: OPEN_OPERATION },
          workOrder: { status: { notIn: CLOSED_WORK_ORDER }, ...(where.plantId ? { plantId: where.plantId } : {}) },
        },
        orderBy: [{ workOrderId: 'asc' }, { sequence: 'asc' }],
        include: {
          workOrder: {
            select: {
              id: true,
              workOrderNo: true,
              priority: true,
              productId: true,
              plantId: true,
              plannedEnd: true,
              createdAt: true,
              productionOrder: { select: { priority: true } },
            },
          },
          assignments: { select: { equipmentId: true, orgUnitId: true } },
          materialRequirements: { select: { readiness: true } },
        },
      }),
      this.prisma.capacityResource.findMany({ where: { status: 'Active' }, orderBy: { displaySequence: 'asc' } }),
    ]);

    const routingIds = ops.map((o) => o.routingOperationId).filter((x): x is number => x != null);
    const times = await this.prisma.routingStandardTime.findMany({
      where: { operationId: { in: routingIds } },
      include: { timeUom: { select: { uomCode: true } } },
    });
    const timeOf = new Map(times.map((t) => [t.operationId, t]));

    return ops.map((o) => {
      const t = o.routingOperationId ? timeOf.get(o.routingOperationId) : undefined;
      const qty = Number(o.plannedQty);
      let setup = 0;
      let run = 0;
      if (t && (t.setupTime != null || t.cycleTime != null)) {
        const f = (MINUTES[(t.timeUom?.uomCode ?? 'MIN').toUpperCase()] ?? 1) / 60;
        setup = Number(t.setupTime ?? 0) * f;
        run = Number(t.cycleTime ?? 0) * qty * f;
      } else {
        // A custom operation has no standard time; its planned window is it.
        run = (o.plannedEnd.getTime() - o.plannedStart.getTime()) / H;
      }
      const resource = this.resourceFor(o.assignments, resources);
      const ready = o.materialRequirements.map((r) => ['AVAILABLE', 'RESERVED', 'ALLOCATED'].includes(r.readiness));
      const material = !ready.length || ready.every(Boolean) ? 'READY' : ready.some(Boolean) || o.materialRequirements.some((r) => r.readiness === 'PARTIALLY_AVAILABLE') ? 'PARTIAL' : 'NOT_READY';
      return {
        id: o.id,
        workOrderId: o.workOrder.id,
        workOrderNo: o.workOrder.workOrderNo,
        workOrderPriority: o.workOrder.priority,
        customerPriority: o.workOrder.productionOrder?.priority ?? null,
        productId: o.workOrder.productId,
        plantId: o.workOrder.plantId,
        due: o.workOrder.plannedEnd,
        createdAt: o.workOrder.createdAt,
        sequence: o.sequence,
        operationCode: o.operationCode,
        operationName: o.operationName,
        plannedQty: qty,
        plannedStart: o.plannedStart,
        plannedEnd: o.plannedEnd,
        status: o.status,
        setupHours: r2(setup),
        runHours: r2(run),
        requiredHours: r2(setup + run),
        resourceId: resource?.id ?? null,
        resourceCode: resource?.resourceCode ?? null,
        material,
      };
    });
  }

  resourceFor(assignments: { equipmentId: number | null; orgUnitId: number | null }[], resources: any[]) {
    for (const a of assignments) {
      if (a.equipmentId) {
        const r = resources.find((x) => x.equipmentId === a.equipmentId);
        if (r) return r;
      }
    }
    for (const a of assignments) {
      if (a.orgUnitId) {
        const r = resources.find((x) => x.orgUnitId === a.orgUnitId && !x.equipmentId);
        if (r) return r;
      }
    }
    return null;
  }

  // ── Load ───────────────────────────────────────────────────
  // Where each open operation's hours fall: its confirmed schedule items if it
  // has any, else its planned window on its assigned resource.
  async bookings(excludeScheduleId?: number) {
    const ops = await this.openOperations();
    const items = await this.prisma.productionScheduleItem.findMany({
      where: {
        schedule: { status: 'CONFIRMED', ...(excludeScheduleId ? { id: { not: excludeScheduleId } } : {}) },
        operation: { status: { in: OPEN_OPERATION }, workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      },
      include: { schedule: { select: { scheduleNo: true } } },
    });
    const scheduled = new Set(items.map((i) => i.operationId));
    const opById = new Map(ops.map((o) => [o.id, o]));
    const out: { operationId: number; label: string; resourceId: number | null; start: number; end: number; hours: number; scheduled: boolean }[] = [];
    for (const i of items) {
      const op = opById.get(i.operationId);
      out.push({
        operationId: i.operationId,
        label: op ? `${op.workOrderNo} / ${op.operationCode}` : i.itemNo,
        resourceId: i.resourceId,
        start: i.startAt.getTime(),
        end: i.endAt.getTime(),
        hours: Number(i.requiredHours),
        scheduled: true,
      });
    }
    for (const o of ops) {
      if (scheduled.has(o.id)) continue;
      out.push({
        operationId: o.id,
        label: `${o.workOrderNo} / ${o.operationCode}`,
        resourceId: o.resourceId,
        start: o.plannedStart.getTime(),
        end: o.plannedEnd.getTime(),
        hours: o.requiredHours,
        scheduled: false,
      });
    }
    return out;
  }

  // Spreads a booking's hours over the days it touches, in proportion to the
  // time it spends in each.
  spread(b: { start: number; end: number; hours: number }) {
    const out = new Map<string, number>();
    const span = Math.max(b.end - b.start, 1);
    for (const d of eachDay(new Date(b.start), new Date(b.end))) {
      const a = Math.max(b.start, d.getTime());
      const z = Math.min(b.end, d.getTime() + 24 * H);
      if (z > a) out.set(dayKey(d), (out.get(dayKey(d)) ?? 0) + (b.hours * (z - a)) / span);
    }
    if (!out.size) out.set(dayKey(new Date(b.start)), b.hours);
    return out;
  }

  async load(from: Date, to: Date) {
    const resources = await this.activeResources();
    const cap = await this.capacityMap(resources.map((r) => r.id), from, to);
    const bookings = await this.bookings();
    const required = new Map<string, number>(); // `${resourceId}|${day}`
    for (const b of bookings) {
      if (!b.resourceId) continue;
      for (const [day, h] of this.spread(b)) {
        const k = `${b.resourceId}|${day}`;
        required.set(k, (required.get(k) ?? 0) + h);
      }
    }
    const rows: any[] = [];
    for (const r of resources) {
      for (const d of eachDay(from, to)) {
        const day = dayKey(d);
        const c = cap.get(r.id)?.get(day);
        const req = r2(required.get(`${r.id}|${day}`) ?? 0);
        const avail = c?.net ?? 0;
        if (!req && !avail) continue;
        const pct = avail > 0 ? r2((req / avail) * 100) : req > 0 ? Infinity : 0;
        rows.push({
          id: rows.length + 1,
          resourceId: r.id,
          resourceCode: r.resourceCode,
          period: day,
          required: req,
          available: avail,
          loadPct: Number.isFinite(pct) ? pct : null,
          remaining: r2(avail - req),
          status: Number.isFinite(pct) ? loadStatus(pct) : 'OVERLOAD',
        });
      }
    }
    return rows;
  }

  // The window the load tabs show when none is asked for: the span of the
  // open operations, capped at five weeks; or the next two weeks.
  async suggestedWindow() {
    const ops = await this.prisma.plannedWorkOrderOperation.aggregate({
      where: { status: { in: OPEN_OPERATION }, workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      _min: { plannedStart: true },
      _max: { plannedEnd: true },
    });
    const from = ops._min.plannedStart ? startOfDay(ops._min.plannedStart) : startOfDay(new Date());
    let to = ops._max.plannedEnd ? startOfDay(ops._max.plannedEnd) : new Date(from.getFullYear(), from.getMonth(), from.getDate() + 13);
    const cap = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 34);
    if (to > cap) to = cap;
    if (to < from) to = from;
    return { from: dayKey(from), to: dayKey(to) };
  }
}
