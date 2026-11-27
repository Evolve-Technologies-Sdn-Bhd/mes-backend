import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CapacityEngineService, dayKey, eachDay, startOfDay } from './capacity-engine.service';
import { IGNORE_REASONS, RESCHEDULE_REASONS } from './capacity.options';

// Conflict detection and resolution for production schedules.
//
// Detection looks at each item of a schedule against the resource's
// calendar, the other items on that resource (in the same schedule and in
// confirmed ones), the work order's material and due date, and open
// maintenance on the asset. A conflict that is no longer found is cleared;
// one that has been ignored stays ignored.
//
// The four resolutions — reschedule, assign a different resource, split, or
// ignore — each record what they did, move the item if they move it, and run
// detection again.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtDay = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

interface Found {
  itemId: number;
  type: string;
  severity: string;
  message: string;
  requiredHours?: number | null;
  availableHours?: number | null;
}

@Injectable()
export class ScheduleConflictService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: CapacityEngineService,
  ) {}

  async nextNo(model: 'scheduleConflict' | 'productionScheduleItem' | 'productionSchedule', field: string, prefix: string, tx: any = this.prisma) {
    const start = `${prefix}-`;
    const last = await tx[model].findFirst({ where: { [field]: { startsWith: start } }, orderBy: { [field]: 'desc' }, select: { [field]: true } });
    const n = last ? parseInt(String(last[field]).slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  // ── Detection ──────────────────────────────────────────────
  async detect(scheduleId: number) {
    const schedule = await this.prisma.productionSchedule.findUniqueOrThrow({
      where: { id: scheduleId },
      include: {
        items: {
          include: {
            resource: { select: { id: true, resourceCode: true, equipmentId: true } },
            operation: {
              select: {
                operationCode: true,
                workOrder: { select: { workOrderNo: true, plannedEnd: true } },
                materialRequirements: {
                  select: {
                    readiness: true,
                    shortages: { where: { status: 'OPEN' }, select: { expectedAvailable: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (schedule.status === 'CANCELLED') return [];
    const items = schedule.items;
    if (!items.length) return [];

    const others = await this.prisma.productionScheduleItem.findMany({
      where: { schedule: { status: 'CONFIRMED', id: { not: scheduleId } }, resourceId: { in: items.map((i) => i.resourceId).filter((x): x is number => x != null) } },
      include: { schedule: { select: { scheduleNo: true } } },
    });
    const from = startOfDay(new Date(Math.min(...items.map((i) => i.startAt.getTime()))));
    const to = startOfDay(new Date(Math.max(...items.map((i) => i.endAt.getTime()))));
    const resourceIds = [...new Set(items.map((i) => i.resourceId).filter((x): x is number => x != null))];
    const cap = await this.engine.capacityMap(resourceIds, from, to);
    const maintenance = await this.prisma.maintenance.findMany({
      where: {
        machineId: { in: items.map((i) => i.resource?.equipmentId).filter((x): x is number => x != null) },
        status: { notIn: ['Completed', 'Cancelled'] },
        scheduledDate: { gte: from, lt: new Date(to.getTime() + 24 * H) },
      },
      select: { machineId: true, scheduledDate: true, maintenanceType: true },
    });

    const found: Found[] = [];
    for (const i of items) {
      if (!i.resourceId) continue;
      const a = i.startAt.getTime();
      const b = i.endAt.getTime();
      const days = cap.get(i.resourceId);

      // Two things on one resource at once.
      const clash =
        items.find((x) => x.id !== i.id && x.resourceId === i.resourceId && x.startAt.getTime() < b && a < x.endAt.getTime()) ??
        others.find((x) => x.resourceId === i.resourceId && x.startAt.getTime() < b && a < x.endAt.getTime());
      if (clash) {
        const where = 'schedule' in clash ? ` (${(clash as any).schedule.scheduleNo})` : '';
        found.push({ itemId: i.id, type: 'RESOURCE_OVERLAP', severity: 'HIGH', message: `Resource already scheduled — ${clash.itemNo}${where}` });
      }

      // Runs where the resource isn't working.
      const inside = this.engine.workingHours(days, a, b);
      const req = Number(i.requiredHours);
      if (inside + 0.05 < req) {
        found.push({
          itemId: i.id,
          type: 'SHIFT_CONFLICT',
          severity: inside <= 0 ? 'HIGH' : 'MEDIUM',
          message: `Only ${r2(inside)}h of its ${r2(req)}h fall inside working hours`,
          requiredHours: req,
          availableHours: r2(inside),
        });
      }

      // Material that won't be there in time.
      const reqs = i.operation.materialRequirements;
      const short = reqs.filter((r) => !['AVAILABLE', 'RESERVED', 'ALLOCATED'].includes(r.readiness));
      if (short.length) {
        const late = short.some((r) => r.shortages.some((s) => !s.expectedAvailable || s.expectedAvailable.getTime() > a));
        const none = short.some((r) => r.readiness === 'NOT_AVAILABLE');
        if (late || none) {
          found.push({
            itemId: i.id,
            type: 'MATERIAL_DELAY',
            severity: none ? 'HIGH' : 'MEDIUM',
            message: none ? 'Material unavailable before start' : 'Material only partly available before start',
          });
        }
      }

      // Open maintenance on the asset that day.
      const mx = maintenance.find(
        (m) => m.machineId === i.resource?.equipmentId && startOfDay(m.scheduledDate).getTime() <= startOfDay(i.endAt).getTime() && startOfDay(m.scheduledDate).getTime() >= startOfDay(i.startAt).getTime(),
      );
      if (mx) {
        found.push({ itemId: i.id, type: 'MAINTENANCE_CONFLICT', severity: 'HIGH', message: `${mx.maintenanceType} maintenance on ${fmtDay(mx.scheduledDate)}` });
      }

      // Finishing after the work order is due.
      const due = i.operation.workOrder.plannedEnd.getTime();
      if (b > due) {
        const lateH = (b - due) / H;
        found.push({
          itemId: i.id,
          type: 'DUE_DATE_VIOLATION',
          severity: lateH > 24 ? 'HIGH' : 'MEDIUM',
          message: `Ends ${r2(lateH)}h after ${i.operation.workOrder.workOrderNo} is due`,
        });
      }
    }

    // More booked on a resource-day than it can give: raised on the last
    // item of this schedule that touches that day.
    for (const rid of resourceIds) {
      const days = cap.get(rid)!;
      for (const d of eachDay(from, to)) {
        const c = days.get(dayKey(d));
        if (!c) continue;
        const dayA = d.getTime();
        const dayB = dayA + 24 * H;
        const mine = items.filter((x) => x.resourceId === rid && x.startAt.getTime() < dayB && x.endAt.getTime() > dayA);
        if (!mine.length) continue;
        const theirs = others.filter((x) => x.resourceId === rid && x.startAt.getTime() < dayB && x.endAt.getTime() > dayA);
        const booked = [...mine, ...theirs].reduce((n, x) => n + this.dayShare(days, x, dayA, dayB), 0);
        if (booked > c.net + 0.05) {
          const over = booked - c.net;
          const last = [...mine].sort((x, y) => y.startAt.getTime() - x.startAt.getTime())[0];
          found.push({
            itemId: last.id,
            type: 'CAPACITY_OVERLOAD',
            severity: c.net > 0 && over / c.net <= 0.2 ? 'HIGH' : 'CRITICAL',
            message: `Capacity exceeded by ${r2(over)}h on ${fmtDay(d)}`,
            requiredHours: r2(booked),
            availableHours: c.net,
          });
        }
      }
    }

    return this.sync(items.map((i) => i.id), found);
  }

  // How many of an item's hours fall on one day: its working time that day,
  // scaled so the item's days add up to its required hours.
  private dayShare(days: any, x: { startAt: Date; endAt: Date; requiredHours: any }, dayA: number, dayB: number) {
    const a = x.startAt.getTime();
    const b = x.endAt.getTime();
    const total = this.engine.workingHours(days, a, b);
    const req = Number(x.requiredHours);
    if (total <= 0) return (req * Math.max(0, Math.min(b, dayB) - Math.max(a, dayA))) / Math.max(b - a, 1);
    return (this.engine.workingHours(days, Math.max(a, dayA), Math.min(b, dayB)) / total) * req;
  }

  // One conflict per item and type. Found again: kept up to date (an ignored
  // one stays ignored). Not found: cleared.
  private async sync(itemIds: number[], found: Found[]) {
    const existing = await this.prisma.scheduleConflict.findMany({
      where: { scheduleItemId: { in: itemIds }, status: { in: ['OPEN', 'IGNORED'] } },
    });
    const key = (x: { itemId?: number; scheduleItemId?: number; type?: string; conflictType?: string }) =>
      `${x.itemId ?? x.scheduleItemId}|${x.type ?? x.conflictType}`;
    const byKey = new Map(existing.map((e) => [key(e), e]));
    const seen = new Set<string>();
    for (const f of found) {
      const k = key(f);
      if (seen.has(k)) continue;
      seen.add(k);
      const e = byKey.get(k);
      const data = { severity: f.severity, message: f.message.slice(0, 300), requiredHours: f.requiredHours ?? null, availableHours: f.availableHours ?? null };
      if (e) await this.prisma.scheduleConflict.update({ where: { id: e.id }, data });
      else {
        await this.prisma.scheduleConflict.create({
          data: { ...data, conflictNo: await this.nextNo('scheduleConflict', 'conflictNo', 'SC'), scheduleItemId: f.itemId, conflictType: f.type },
        });
      }
    }
    for (const e of existing) {
      if (!seen.has(key(e)) && e.status === 'OPEN') {
        await this.prisma.scheduleConflict.update({
          where: { id: e.id },
          data: { status: 'RESOLVED', resolution: 'CLEARED', resolvedAt: new Date() },
        });
      }
    }
    return found;
  }

  // ── Resolutions ────────────────────────────────────────────
  private async openConflict(id: number) {
    const c = await this.prisma.scheduleConflict.findUniqueOrThrow({
      where: { id },
      include: {
        item: {
          include: {
            schedule: true,
            resource: true,
            operation: { select: { operationCode: true, workOrder: { select: { workOrderNo: true } } } },
          },
        },
      },
    });
    if (c.status !== 'OPEN') throw new BadRequestException(`${c.conflictNo} is already ${c.status}.`);
    if (c.item.schedule.status === 'CANCELLED') throw new BadRequestException(`${c.item.schedule.scheduleNo} is cancelled.`);
    return c;
  }

  // Everything else booked on a resource: confirmed schedules and the other
  // items of this schedule.
  private async busyOn(resourceId: number, scheduleId: number, exceptItemId: number) {
    const rows = await this.prisma.productionScheduleItem.findMany({
      where: {
        resourceId,
        id: { not: exceptItemId },
        OR: [{ scheduleId }, { schedule: { status: 'CONFIRMED' } }],
      },
      select: { startAt: true, endAt: true, requiredHours: true },
    });
    return rows;
  }

  // Places `hours` of work on a resource from `from`, around what is booked.
  private async placeFrom(resourceId: number, scheduleId: number, exceptItemId: number, hours: number, from: Date) {
    const to = new Date(from.getTime() + 60 * 24 * H);
    const cap = (await this.engine.capacityMap([resourceId], startOfDay(from), to)).get(resourceId)!;
    const busy = (await this.busyOn(resourceId, scheduleId, exceptItemId)).map((b) => [b.startAt.getTime(), b.endAt.getTime()] as [number, number]);
    const full = Math.max(3, Math.round(hours * 60)) * 60000; // whole minutes, like the scheduler
    let need = full;
    let start: number | null = null;
    let prevEnd: number | null = null;
    const windows = [...cap.values()].flatMap((d) => d.windows).filter(([, b]) => b > from.getTime()).sort((x, y) => x[0] - y[0]);
    for (const [wa, wb] of windows) {
      let parts: [number, number][] = [[Math.max(wa, from.getTime()), wb]];
      for (const [x, y] of busy) {
        parts = parts.flatMap(([p, q]): [number, number][] =>
          y <= p || x >= q ? [[p, q]] : ([[p, Math.min(q, x)], [Math.max(p, y), q]] as [number, number][]).filter(([s, e]) => e > s),
        );
      }
      for (const [a, b] of parts) {
        // Never around another booking: past one, the fill starts again.
        if (start != null && prevEnd != null && busy.some(([x, y]) => x < a && y > prevEnd!)) {
          start = null;
          need = full;
        }
        prevEnd = b;
        if (start == null) start = a;
        const take = Math.min(need, b - a);
        need -= take;
        if (need <= 0) return { start: new Date(start), end: new Date(a + take) };
      }
    }
    return null;
  }

  private label(c: { item: { operation: { operationCode: string; workOrder: { workOrderNo: string } } } }) {
    return `${c.item.operation.workOrder.workOrderNo} / ${c.item.operation.operationCode}`;
  }

  private async finish(conflictId: number, resolution: string, d: any, scheduleId: number) {
    await this.prisma.scheduleConflict.update({
      where: { id: conflictId },
      data: { status: 'RESOLVED', resolution, reason: d.reason ?? null, remarks: d.remarks ?? null, resolvedBy: d.changedBy ?? null, resolvedAt: new Date() },
    });
    await this.detect(scheduleId);
  }

  // Moves the operation to start no earlier than the new time, on the same
  // resource, in its next free working time.
  async reschedule(id: number, d: any) {
    const c = await this.openConflict(id);
    if (!d.newStart) throw new BadRequestException('Pick the new start.');
    this.reason(d.reason);
    const item = c.item;
    const from = new Date(Math.max(new Date(d.newStart).getTime(), (await this.neighbours(item)).after));
    const slot = await this.placeFrom(item.resourceId!, item.scheduleId, item.id, Number(item.requiredHours), from);
    if (!slot) throw new BadRequestException(`${item.resource?.resourceCode} has no free working time after that.`);
    await this.assertBeforeNext(item, slot.end);
    await this.move(item, slot.start, slot.end, item.resourceId, d, this.label(c));
    await this.finish(id, 'RESCHEDULED', d, item.scheduleId);
    return this.prisma.productionScheduleItem.findUnique({ where: { id: item.id } });
  }

  // The resources the operation could move to, with what each has left on
  // the days it runs.
  async eligible(id: number) {
    const c = await this.openConflict(id);
    const item = c.item;
    const own = item.resource!;
    const resources = await this.prisma.capacityResource.findMany({
      where: { status: 'Active', resourceType: own.resourceType, id: { not: own.id } },
      orderBy: { displaySequence: 'asc' },
    });
    const from = startOfDay(item.startAt);
    const to = startOfDay(item.endAt);
    const cap = await this.engine.capacityMap(resources.map((r) => r.id), from, to);
    const out = [];
    for (const r of resources) {
      const days = cap.get(r.id)!;
      let capacity = 0;
      for (const day of eachDay(from, to)) capacity += days.get(dayKey(day))?.net ?? 0;
      const booked = (await this.busyOn(r.id, item.scheduleId, item.id))
        .filter((b) => b.startAt < new Date(to.getTime() + 24 * H) && b.endAt > from)
        .reduce((n, b) => n + Number(b.requiredHours), 0);
      const remaining = r2(capacity - booked - Number(item.requiredHours));
      out.push({ id: r.id, resourceCode: r.resourceCode, capacity: r2(capacity), booked: r2(booked), remaining, fits: remaining >= 0 });
    }
    return { requiredHours: Number(item.requiredHours), current: own.resourceCode, resources: out };
  }

  async reassign(id: number, d: any) {
    const c = await this.openConflict(id);
    this.reason(d.reason);
    const options = await this.eligible(id);
    const target = options.resources.find((r) => r.id === Number(d.resourceId));
    if (!target) throw new BadRequestException('Pick one of the eligible resources.');
    if (!target.fits) {
      throw new BadRequestException(`${target.resourceCode} can't take it — ${Math.abs(target.remaining)}h short on those days.`);
    }
    const item = c.item;
    const from = new Date(Math.max(item.startAt.getTime(), (await this.neighbours(item)).after));
    const slot = await this.placeFrom(target.id, item.scheduleId, item.id, Number(item.requiredHours), from);
    if (!slot) throw new BadRequestException(`${target.resourceCode} has no free working time from that start.`);
    await this.assertBeforeNext(item, slot.end);
    await this.move(item, slot.start, slot.end, target.id, d, this.label(c));
    await this.finish(id, 'REASSIGNED', d, item.scheduleId);
    return this.prisma.productionScheduleItem.findUnique({ where: { id: item.id } });
  }

  // Splits the operation into segments. The first segment keeps the item (and
  // its conflicts' record); the rest become new items.
  async split(id: number, d: any) {
    const c = await this.openConflict(id);
    const item = c.item;
    const segments: any[] = d.segments ?? [];
    if (segments.length < 2) throw new BadRequestException('A split needs at least two segments.');
    const qty = Number(item.quantity);
    const sum = segments.reduce((n, s) => n + Number(s.quantity || 0), 0);
    if (Math.abs(sum - qty) > 1e-6) throw new BadRequestException(`The segments add up to ${sum}, not the operation's ${qty}.`);
    for (const [i, s] of segments.entries()) {
      if (!s.resourceId) throw new BadRequestException(`Segment ${i + 1} needs a resource.`);
      if (!(Number(s.quantity) > 0)) throw new BadRequestException(`Segment ${i + 1} needs a quantity.`);
      if (!s.start || !s.end || new Date(s.end) <= new Date(s.start)) throw new BadRequestException(`Segment ${i + 1}: End has to be after Start.`);
    }
    const resources = await this.prisma.capacityResource.findMany({ where: { id: { in: segments.map((s) => Number(s.resourceId)) } } });
    const codeOf = (rid: number) => resources.find((r) => r.id === rid)?.resourceCode ?? null;
    const label = this.label(c);
    const req = Number(item.requiredHours);

    await this.prisma.$transaction(async (tx) => {
      for (const [i, s] of segments.entries()) {
        const share = Number(s.quantity) / qty;
        const data = {
          resourceId: Number(s.resourceId),
          startAt: new Date(s.start),
          endAt: new Date(s.end),
          requiredHours: r2(req * share),
          quantity: Number(s.quantity),
          segment: i + 1,
        };
        if (i === 0) await tx.productionScheduleItem.update({ where: { id: item.id }, data });
        else {
          await tx.productionScheduleItem.create({
            data: { ...data, itemNo: await this.nextNo('productionScheduleItem', 'itemNo', 'SI', tx), scheduleId: item.scheduleId, operationId: item.operationId, sequence: item.sequence },
          });
        }
        await tx.scheduleRescheduleHistory.create({
          data: {
            scheduleItemId: i === 0 ? item.id : null,
            itemLabel: `${label} (${i + 1}/${segments.length})`,
            oldStart: item.startAt,
            oldEnd: item.endAt,
            newStart: data.startAt,
            newEnd: data.endAt,
            oldResource: item.resource?.resourceCode ?? null,
            newResource: codeOf(data.resourceId),
            reason: d.reason || 'RESOURCE_OVERLOAD',
            remarks: d.remarks ?? null,
            changedBy: d.changedBy ?? null,
          },
        });
      }
    });
    await this.writeBackIfConfirmed(item.scheduleId);
    await this.finish(id, 'SPLIT', d, item.scheduleId);
    return { segments: segments.length };
  }

  async ignore(id: number, d: any) {
    const c = await this.openConflict(id);
    if (!d.reason || !IGNORE_REASONS.includes(d.reason)) throw new BadRequestException('Pick a reason for ignoring it.');
    if (!d.acknowledged) throw new BadRequestException('Tick the acknowledgement to ignore the conflict.');
    return this.prisma.scheduleConflict.update({
      where: { id: c.id },
      data: { status: 'IGNORED', resolution: 'IGNORED', reason: d.reason, remarks: d.remarks ?? null, resolvedBy: d.changedBy ?? null, resolvedAt: new Date() },
    });
  }

  // The operation's place on its work order: it can't start before the one
  // before it ends, nor run into the one after it.
  private async neighbours(item: { scheduleId: number; operationId: number }) {
    const op = await this.prisma.plannedWorkOrderOperation.findUniqueOrThrow({
      where: { id: item.operationId },
      select: { workOrderId: true, sequence: true },
    });
    const siblings = await this.prisma.productionScheduleItem.findMany({
      where: { scheduleId: item.scheduleId, operation: { workOrderId: op.workOrderId } },
      include: { operation: { select: { sequence: true, operationCode: true } } },
    });
    const before = siblings.filter((s) => s.operation.sequence < op.sequence);
    const after = siblings.filter((s) => s.operation.sequence > op.sequence).sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    return {
      after: before.length ? Math.max(...before.map((s) => s.endAt.getTime())) : 0,
      nextStart: after.length ? after[0].startAt.getTime() : Infinity,
      nextCode: after[0]?.operation.operationCode,
    };
  }

  private async assertBeforeNext(item: { scheduleId: number; operationId: number }, end: Date) {
    const n = await this.neighbours(item);
    if (end.getTime() > n.nextStart) {
      throw new BadRequestException(`It would then end after ${n.nextCode} starts — move ${n.nextCode} later first.`);
    }
  }

  private reason(r?: string) {
    if (!r || !RESCHEDULE_REASONS.includes(r as never)) throw new BadRequestException('Pick a reason.');
  }

  private async move(item: any, start: Date, end: Date, resourceId: number | null, d: any, label: string) {
    const newRes = resourceId && resourceId !== item.resourceId ? await this.prisma.capacityResource.findUnique({ where: { id: resourceId } }) : null;
    await this.prisma.$transaction([
      this.prisma.productionScheduleItem.update({ where: { id: item.id }, data: { startAt: start, endAt: end, resourceId } }),
      this.prisma.scheduleRescheduleHistory.create({
        data: {
          scheduleItemId: item.id,
          itemLabel: label,
          oldStart: item.startAt,
          oldEnd: item.endAt,
          newStart: start,
          newEnd: end,
          oldResource: item.resource?.resourceCode ?? null,
          newResource: newRes?.resourceCode ?? item.resource?.resourceCode ?? null,
          reason: d.reason,
          remarks: d.remarks ?? null,
          changedBy: d.changedBy ?? null,
        },
      }),
    ]);
    await this.writeBackIfConfirmed(item.scheduleId);
  }

  // A confirmed schedule is the plan: its times go onto the work order's
  // operations and their assignments, and an asset it runs on becomes the
  // assignment's asset.
  async writeBackIfConfirmed(scheduleId: number) {
    const s = await this.prisma.productionSchedule.findUniqueOrThrow({
      where: { id: scheduleId },
      include: { items: { include: { resource: { select: { equipmentId: true, orgUnitId: true } } } } },
    });
    if (s.status !== 'CONFIRMED') return;
    const byOp = new Map<number, typeof s.items>();
    for (const i of s.items) byOp.set(i.operationId, [...(byOp.get(i.operationId) ?? []), i]);
    await this.prisma.$transaction(async (tx) => {
      for (const [opId, list] of byOp) {
        const start = new Date(Math.min(...list.map((i) => i.startAt.getTime())));
        const end = new Date(Math.max(...list.map((i) => i.endAt.getTime())));
        const op = await tx.plannedWorkOrderOperation.update({ where: { id: opId }, data: { plannedStart: start, plannedEnd: end } });
        const main = list.sort((a, b) => Number(b.requiredHours) - Number(a.requiredHours))[0];
        const assignments = await tx.plannedWorkOrderAssignment.findMany({ where: { operationId: opId }, orderBy: { id: 'asc' } });
        if (assignments.length) {
          await tx.plannedWorkOrderAssignment.updateMany({ where: { operationId: opId }, data: { assignedFrom: start, assignedTo: end } });
          if (main.resource?.equipmentId) {
            await tx.plannedWorkOrderAssignment.update({ where: { id: assignments[0].id }, data: { equipmentId: main.resource.equipmentId, status: 'Assigned' } });
          }
        } else if (main.resource) {
          await tx.plannedWorkOrderAssignment.create({
            data: {
              workOrderId: op.workOrderId,
              operationId: opId,
              orgUnitId: main.resource.orgUnitId,
              equipmentId: main.resource.equipmentId,
              assignedFrom: start,
              assignedTo: end,
              status: main.resource.equipmentId ? 'Assigned' : 'Planned',
            },
          });
        }
      }
    });
  }
}
