import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CapacityEngineService, DayCapacity, OpenOperation, dayKey, eachDay, parseDay } from './capacity-engine.service';
import { METHODS, PRIORITY_RANK, RULE_SETTINGS, loadStatus } from './capacity.options';

// The scheduler. Given a horizon, a method and an ordered list of rules, it
// places each chosen operation on a resource's working time:
//
//   1. Material Availability decides who may be scheduled at all.
//   2. The other rules, in priority order, decide who goes first — but an
//      operation never starts before the one before it on the same work
//      order has finished.
//   3. FINITE places into free working time (around what is already booked
//      in confirmed schedules); INFINITE ignores other bookings. FORWARD
//      starts as early as it can; BACKWARD ends as late as it may — at the
//      work order's due date or the horizon end, whichever is sooner.
//   4. Resource Availability, when set, lets it pick among eligible resources
//      (same type, same plant) instead of the assigned one.
//
// The wizard's preview and the save run the same code, so what is previewed
// is what gets stored.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const SPILL_DAYS = 60;

export interface Rule {
  ruleType: string;
  setting: string;
  priority: number;
}

export interface PlacedItem {
  operationId: number;
  workOrderNo: string;
  operationCode: string;
  operationName: string;
  resourceId: number;
  resourceCode: string;
  start: Date;
  end: Date;
  requiredHours: number;
  quantity: number;
  material: string;
  due: Date;
}

@Injectable()
export class SchedulerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: CapacityEngineService,
  ) {}

  validateRules(rules: Rule[]) {
    for (const r of rules) {
      if (!RULE_SETTINGS[r.ruleType]) throw new BadRequestException(`Unknown rule type ${r.ruleType}.`);
      if (!RULE_SETTINGS[r.ruleType].includes(r.setting)) {
        throw new BadRequestException(`${r.ruleType} doesn't take the setting ${r.setting}.`);
      }
    }
  }

  async run(input: {
    plantId: number;
    method: string;
    start: string;
    end: string;
    rules: Rule[];
    operationIds: number[];
    excludeScheduleId?: number;
  }) {
    if (!METHODS.includes(input.method as never)) throw new BadRequestException('Pick a scheduling method.');
    const hStart = parseDay(input.start);
    const hEnd = parseDay(input.end);
    if (hEnd < hStart) throw new BadRequestException('Schedule End is before Schedule Start.');
    if (!input.operationIds?.length) throw new BadRequestException('Select at least one operation to schedule.');
    const rules = [...(input.rules ?? [])].sort((a, b) => a.priority - b.priority);
    this.validateRules(rules);
    const setting = (type: string) => rules.find((r) => r.ruleType === type)?.setting ?? null;

    const finite = input.method.startsWith('FINITE');
    const backward = input.method.endsWith('BACKWARD');
    const horizonEnd = new Date(hEnd.getFullYear(), hEnd.getMonth(), hEnd.getDate() + 1).getTime(); // exclusive
    const spillFrom = new Date(hStart.getFullYear(), hStart.getMonth(), hStart.getDate() - SPILL_DAYS);
    const spillTo = new Date(hEnd.getFullYear(), hEnd.getMonth(), hEnd.getDate() + SPILL_DAYS);

    const ops = await this.engine.openOperations({ ids: input.operationIds });
    const resources = await this.engine.activeResources();
    const resById = new Map(resources.map((r) => [r.id, r]));
    const cap = await this.engine.capacityMap(resources.map((r) => r.id), spillFrom, spillTo);

    // What confirmed schedules (other than this one) already hold.
    // Busy time per resource, tagged with the operation that holds it (-1 for
    // confirmed schedules), so a backward retry can give its own time back.
    const busy = new Map<number, { a: number; b: number; op: number }[]>();
    const hoursOn = new Map<number, number>();
    if (finite || setting('Resource Availability') === 'Least Loaded First') {
      const taken = await this.prisma.productionScheduleItem.findMany({
        where: {
          schedule: { status: 'CONFIRMED', ...(input.excludeScheduleId ? { id: { not: input.excludeScheduleId } } : {}) },
          operationId: { notIn: input.operationIds },
          resourceId: { not: null },
        },
        select: { resourceId: true, startAt: true, endAt: true, requiredHours: true },
      });
      for (const t of taken) {
        busy.set(t.resourceId!, [...(busy.get(t.resourceId!) ?? []), { a: t.startAt.getTime(), b: t.endAt.getTime(), op: -1 }]);
        hoursOn.set(t.resourceId!, (hoursOn.get(t.resourceId!) ?? 0) + Number(t.requiredHours));
      }
    }

    // ── 1. Who may be scheduled ──────────────────────────────
    const unscheduled: { operationId: number; label: string; reason: string }[] = [];
    const mat = setting('Material Availability');
    const eligibleOps = ops.filter((o) => {
      const label = `${o.workOrderNo} / ${o.operationCode}`;
      if (mat === 'Fully Ready' && o.material !== 'READY') {
        unscheduled.push({ operationId: o.id, label, reason: `Material is ${o.material.replace('_', ' ').toLowerCase()} (rule: Fully Ready).` });
        return false;
      }
      if (mat === 'Allow Partial' && o.material === 'NOT_READY') {
        unscheduled.push({ operationId: o.id, label, reason: 'Material is not ready (rule: Allow Partial).' });
        return false;
      }
      if (!o.resourceId) {
        unscheduled.push({ operationId: o.id, label, reason: 'No capacity resource for its asset or work centre.' });
        return false;
      }
      return true;
    });
    const missing = input.operationIds.filter((id) => !ops.some((o) => o.id === id));
    for (const id of missing) unscheduled.push({ operationId: id, label: `#${id}`, reason: 'Not an open operation any more.' });

    // ── 2. Who goes first ────────────────────────────────────
    const now = Date.now();
    const compare = (a: OpenOperation, b: OpenOperation) => {
      for (const r of rules) {
        let d = 0;
        switch (r.ruleType) {
          case 'Due Date':
            d = a.due.getTime() - b.due.getTime();
            if (r.setting === 'Latest First') d = -d;
            break;
          case 'Customer Priority':
            d = (PRIORITY_RANK[a.customerPriority ?? 'Low'] ?? 9) - (PRIORITY_RANK[b.customerPriority ?? 'Low'] ?? 9);
            if (r.setting === 'Low First') d = -d;
            break;
          case 'Operation Priority':
            d = (PRIORITY_RANK[a.workOrderPriority] ?? 9) - (PRIORITY_RANK[b.workOrderPriority] ?? 9);
            if (r.setting === 'Low First') d = -d;
            break;
          case 'Production Quantity':
            d = b.plannedQty - a.plannedQty;
            if (r.setting === 'Smallest First') d = -d;
            break;
          case 'Due Date Risk': {
            const slack = (o: OpenOperation) => o.due.getTime() - Math.max(now, hStart.getTime()) - o.requiredHours * H;
            d = slack(a) - slack(b);
            if (r.setting === 'Lowest Risk First') d = -d;
            break;
          }
          case 'FIFO':
            if (r.setting === 'Enabled') d = a.createdAt.getTime() - b.createdAt.getTime();
            break;
          case 'Shortest Processing Time':
            if (r.setting === 'Enabled') d = a.requiredHours - b.requiredHours;
            break;
          case 'Minimum Changeover':
            // Same product side by side, so a resource changes over less.
            if (r.setting === 'Enabled') d = a.productId - b.productId;
            break;
        }
        if (d) return d;
      }
      return a.workOrderId - b.workOrderId || a.sequence - b.sequence;
    };
    const ranked = [...eligibleOps].sort(compare);

    // ── 3. Placement ─────────────────────────────────────────
    const placed = new Map<number, PlacedItem>();
    const failed = new Set<number>();
    const sameWo = (o: OpenOperation) => eligibleOps.filter((x) => x.workOrderId === o.workOrderId);
    const intervals = (rid: number) => (finite ? (busy.get(rid) ?? []).map((b) => [b.a, b.b] as [number, number]) : []);

    // Places operations in rank order. Forward, an operation waits for the one
    // before it on its work order; backward, for the one after it. If one of
    // those failed, so does this. Returns the work orders that backward could
    // not fit, for the forward retry.
    const pass = (list: OpenOperation[], dir: 'forward' | 'backward') => {
      const misfit = new Set<number>();
      const deps = (o: OpenOperation) =>
        sameWo(o).filter((x) => list.includes(x) && (dir === 'backward' ? x.sequence > o.sequence : x.sequence < o.sequence));
      const queue = [...list];
      let guard = queue.length * queue.length + 10;
      while (queue.length && guard-- > 0) {
        const idx = queue.findIndex((o) => deps(o).every((x) => placed.has(x.id) || failed.has(x.id) || misfit.has(x.workOrderId)));
        const o = queue.splice(idx < 0 ? 0 : idx, 1)[0];
        const label = `${o.workOrderNo} / ${o.operationCode}`;
        if (dir === 'backward' && misfit.has(o.workOrderId)) continue;
        const before = deps(o);
        const blocked = before.find((x) => failed.has(x.id));
        if (blocked) {
          failed.add(o.id);
          unscheduled.push({ operationId: o.id, label, reason: `Waits on ${blocked.operationCode}, which could not be scheduled.` });
          continue;
        }

        let best: { resourceId: number; start: number; end: number } | null = null;
        for (const rid of this.candidates(o, resources, setting('Resource Availability'))) {
          const days = cap.get(rid)!;
          const got =
            dir === 'backward'
              ? this.placeBackward(days, intervals(rid), o.requiredHours,
                  Math.min(horizonEnd, Math.max(o.due.getTime(), hStart.getTime() + H), ...before.map((x) => placed.get(x.id)!.start.getTime())),
                  hStart.getTime())
              : this.placeForward(days, intervals(rid), o.requiredHours,
                  Math.max(hStart.getTime(), ...before.map((x) => placed.get(x.id)!.end.getTime())));
          if (!got) continue;
          const better =
            !best ||
            (setting('Resource Availability') === 'Least Loaded First'
              ? (hoursOn.get(rid) ?? 0) < (hoursOn.get(best.resourceId) ?? 0)
              : dir === 'backward' ? got.start > best.start : got.end < best.end);
          if (better) best = { resourceId: rid, ...got };
        }

        if (!best) {
          // Backward that can't fit before its due date and inside the
          // horizon: the whole work order is planned forward instead.
          if (dir === 'backward') {
            misfit.add(o.workOrderId);
            continue;
          }
          failed.add(o.id);
          const res = o.resourceId ? resById.get(o.resourceId) : null;
          unscheduled.push({ operationId: o.id, label, reason: `${res?.resourceCode ?? 'Its resource'} has no working time in or around the horizon — check its capacity calendar.` });
          continue;
        }
        busy.set(best.resourceId, [...(busy.get(best.resourceId) ?? []), { a: best.start, b: best.end, op: o.id }]);
        hoursOn.set(best.resourceId, (hoursOn.get(best.resourceId) ?? 0) + o.requiredHours);
        placed.set(o.id, {
          operationId: o.id,
          workOrderNo: o.workOrderNo,
          operationCode: o.operationCode,
          operationName: o.operationName,
          resourceId: best.resourceId,
          resourceCode: resById.get(best.resourceId)!.resourceCode,
          start: new Date(best.start),
          end: new Date(best.end),
          requiredHours: o.requiredHours,
          quantity: o.plannedQty,
          material: o.material,
          due: o.due,
        });
      }
      return misfit;
    };

    if (backward) {
      const misfit = pass(ranked, 'backward');
      if (misfit.size) {
        // Take back whatever those work orders had placed, then plan them
        // forward from the horizon start, in sequence.
        for (const [opId, item] of [...placed]) {
          if (!misfit.has(eligibleOps.find((o) => o.id === opId)!.workOrderId)) continue;
          placed.delete(opId);
          busy.set(item.resourceId, (busy.get(item.resourceId) ?? []).filter((b) => b.op !== opId));
          hoursOn.set(item.resourceId, (hoursOn.get(item.resourceId) ?? 0) - item.requiredHours);
        }
        pass(ranked.filter((o) => misfit.has(o.workOrderId)), 'forward');
      }
    } else {
      pass(ranked, 'forward');
    }

    const items = [...placed.values()].sort((a, b) => a.start.getTime() - b.start.getTime());

    // ── 4. What it adds up to ────────────────────────────────
    const capacity = resources
      .filter((r) => items.some((i) => i.resourceId === r.id))
      .map((r) => {
        const days = cap.get(r.id)!;
        let available = 0;
        for (const d of eachDay(hStart, hEnd)) available += days.get(dayKey(d))?.net ?? 0;
        const required = items.filter((i) => i.resourceId === r.id).reduce((n, i) => n + i.requiredHours, 0);
        const pct = available > 0 ? r2((required / available) * 100) : null;
        const status = pct == null ? 'OVERLOAD' : loadStatus(pct);
        return {
          resourceId: r.id,
          resourceCode: r.resourceCode,
          required: r2(required),
          available: r2(available),
          loadPct: pct,
          result: status === 'NORMAL' ? 'OK' : status,
        };
      });
    const material = items.map((i) => ({
      operationId: i.operationId,
      workOrderNo: i.workOrderNo,
      operationCode: i.operationCode,
      readiness: i.material,
      result: i.material === 'READY' ? 'OK' : i.material === 'PARTIAL' ? 'WARNING' : 'BLOCKED',
    }));
    const late = items.filter((i) => i.end > i.due).length;
    const pastHorizon = items.filter((i) => i.end.getTime() > horizonEnd).length;
    return { items, unscheduled, capacity, material, late, pastHorizon };
  }

  // The resources an operation may go on.
  private candidates(o: OpenOperation, resources: any[], setting: string | null) {
    if (!setting || !o.resourceId) return [o.resourceId!];
    const own = resources.find((r) => r.id === o.resourceId);
    const plantOf = (r: any) => r.orgUnit?.parentId ?? r.orgUnitId;
    const peers = resources.filter((r) => r.resourceType === own?.resourceType && (r.orgUnitId === own?.orgUnitId || plantOf(r) === plantOf(own)));
    return [own.id, ...peers.map((r) => r.id).filter((id) => id !== own.id)];
  }

  // Work is placed in whole minutes, at least three.
  private minutes(hours: number) {
    return Math.max(3, Math.round(hours * 60)) * 60000;
  }

  // Free working intervals on a resource from `from` onwards, in time order.
  private freeForward(days: Map<string, DayCapacity>, busy: [number, number][], from: number) {
    const out: [number, number][] = [];
    for (const d of [...days.values()]) {
      for (const [a, b] of d.windows) {
        if (b <= from) continue;
        out.push(...this.minus([Math.max(a, from), b], busy));
      }
    }
    return out.sort((x, y) => x[0] - y[0]);
  }

  private minus([a, b]: [number, number], busy: [number, number][]) {
    let parts: [number, number][] = [[a, b]];
    for (const [x, y] of busy) {
      parts = parts.flatMap(([p, q]): [number, number][] =>
        y <= p || x >= q ? [[p, q]] : ([[p, Math.min(q, x)], [Math.max(p, y), q]] as [number, number][]).filter(([s, e]) => e > s),
      );
    }
    return parts;
  }

  // Work runs through nights and breaks but never around someone else's
  // booking: if the next free stretch lies past one, the fill starts again
  // from there.
  private placeForward(days: Map<string, DayCapacity>, busy: [number, number][], hours: number, from: number) {
    const full = this.minutes(hours);
    let need = full;
    let start: number | null = null;
    let prev: number | null = null;
    for (const [a, b] of this.freeForward(days, busy, from)) {
      if (prev != null && busy.some(([x, y]) => x < a && y > prev!)) {
        start = null;
        need = full;
      }
      if (start == null) start = a;
      const take = Math.min(need, b - a);
      need -= take;
      prev = b;
      if (need <= 0) return { start, end: a + take };
    }
    return null;
  }

  private placeBackward(days: Map<string, DayCapacity>, busy: [number, number][], hours: number, latest: number, earliest: number) {
    const full = this.minutes(hours);
    let need = full;
    let end: number | null = null;
    let prev: number | null = null;
    const free = this.freeForward(days, busy, earliest).filter(([a]) => a < latest).map(([a, b]): [number, number] => [a, Math.min(b, latest)]).reverse();
    for (const [a, b] of free) {
      if (b <= a) continue;
      if (prev != null && busy.some(([x, y]) => x < prev! && y > b)) {
        end = null;
        need = full;
      }
      if (end == null) end = b;
      const take = Math.min(need, b - a);
      need -= take;
      prev = a;
      if (need <= 0) return { start: b - take, end };
    }
    return null;
  }
}
