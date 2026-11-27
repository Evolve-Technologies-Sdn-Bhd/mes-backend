import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CapacityEngineService, dayKey, startOfDay } from '../capacity-scheduling/capacity-engine.service';
import { PlannedWorkOrderService } from '../planned-work-order/planned-work-order.service';
import { MaterialReadinessService } from '../material-planning/material-readiness.service';
import { DispatchReadinessService } from './dispatch-readiness.service';
import {
  CLOSED,
  HOLD_TYPES,
  ON_FLOOR,
  PRE_RELEASE,
  PRIORITIES,
  REASSIGN_REASONS,
  RESOLUTION_ACTIONS,
  SOURCES,
  canMove,
} from './dispatch.options';

// Dispatching — lists, items, release, the floor's status moves, reassignment,
// quality holds and exceptions.
//
// Two links hold it to the rest of planning. Items come from what was planned:
// a confirmed schedule's items at the work centre on the day (or operations
// picked by hand). And the floor's progress goes back: starting an item puts
// its operation In Progress, completing it completes the operation — and the
// work order and production order follow, as they do from the Work Order page.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

const itemInclude = {
  list: { select: { id: true, listNo: true, status: true, dispatchAt: true, workCenter: { select: { id: true, unitName: true } } } },
  resource: { select: { id: true, resourceCode: true, resourceType: true, orgUnitId: true, equipmentId: true } },
  operation: {
    select: {
      id: true,
      sequence: true,
      operationCode: true,
      operationName: true,
      status: true,
      workOrder: {
        select: {
          id: true,
          workOrderNo: true,
          priority: true,
          status: true,
          product: { select: { productCode: true, productName: true } },
          productionOrder: { select: { orderNo: true } },
        },
      },
    },
  },
} as const;

@Injectable()
export class DispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: CapacityEngineService,
    private readonly readiness: DispatchReadinessService,
    private readonly workOrders: PlannedWorkOrderService,
    private readonly materials: MaterialReadinessService,
  ) {}

  // ── Lists ──────────────────────────────────────────────────
  async lists() {
    const rows = await this.prisma.dispatchList.findMany({
      orderBy: [{ dispatchAt: 'desc' }, { listNo: 'desc' }],
      include: {
        plant: { select: { id: true, unitCode: true, unitName: true } },
        workCenter: { select: { id: true, unitCode: true, unitName: true } },
        items: { select: { status: true, readiness: true } },
      },
    });
    return rows.map(({ items, ...l }) => ({
      ...l,
      itemCount: items.length,
      readyCount: items.filter((i) => i.status === 'READY').length,
      dispatchedCount: items.filter((i) => [...ON_FLOOR, 'COMPLETED'].includes(i.status)).length,
    }));
  }

  // Work centres are where capacity resources live.
  async workCenters() {
    const units = await this.prisma.organizationUnit.findMany({
      where: { capacityResources: { some: { status: 'Active' } } },
      select: { id: true, unitCode: true, unitName: true, parentId: true, parent: { select: { parentId: true } } },
    });
    return units.map((u) => ({ ...u, plantId: u.parent?.parentId ?? u.parentId }));
  }

  // Open operations of a production order, by work order — the manual
  // selection tree.
  async manualOptions(productionOrderId: number) {
    const ops = await this.engine.openOperations();
    const active = await this.activeOperationIds();
    const wos = await this.prisma.plannedWorkOrder.findMany({
      where: { productionOrderId },
      orderBy: { workOrderNo: 'asc' },
      select: { id: true, workOrderNo: true, status: true },
    });
    return wos.map((w) => ({
      ...w,
      operations: ops
        .filter((o) => o.workOrderId === w.id)
        .map((o) => ({ id: o.id, operationCode: o.operationCode, operationName: o.operationName, resourceCode: o.resourceCode, requiredHours: o.requiredHours, dispatched: active.has(o.id) })),
    }));
  }

  private async activeOperationIds() {
    const rows = await this.prisma.dispatchItem.findMany({ where: { status: { notIn: CLOSED } }, select: { operationId: true } });
    return new Set(rows.map((r) => r.operationId));
  }

  private async nextListNo(day: Date) {
    const stamp = `DL-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}-`;
    const last = await this.prisma.dispatchList.findFirst({ where: { listNo: { startsWith: stamp } }, orderBy: { listNo: 'desc' } });
    const n = last ? parseInt(last.listNo.slice(stamp.length), 10) || 0 : 0;
    return `${stamp}${String(n + 1).padStart(2, '0')}`;
  }

  // From a confirmed schedule: its items on the work centre's resources that
  // run on the dispatch day. By hand: the ticked operations. Either way an
  // operation already on an open dispatch item is left out.
  async createList(d: any) {
    if (!d.plantId) throw new BadRequestException('Plant is required.');
    if (!d.workCenterId) throw new BadRequestException('Work Center is required.');
    if (!d.dispatchAt) throw new BadRequestException('Dispatch Date / Time is required.');
    if (!SOURCES.includes(d.source)) throw new BadRequestException('Dispatch Source is required.');
    const at = new Date(d.dispatchAt);
    const day = startOfDay(at);
    const active = await this.activeOperationIds();

    let drafts: { operationId: number; scheduleItemId: number | null; resourceId: number | null; start: Date; end: Date; hours: number }[] = [];
    if (d.source === 'CONFIRMED_SCHEDULE') {
      const items = await this.prisma.productionScheduleItem.findMany({
        where: {
          schedule: { status: 'CONFIRMED' },
          resource: { orgUnitId: Number(d.workCenterId) },
          startAt: { lt: new Date(day.getTime() + 24 * H) },
          endAt: { gt: day },
          operation: { status: { in: ['Planned', 'In Progress'] }, workOrder: { status: { notIn: ['Completed', 'Cancelled'] } } },
        },
        orderBy: { startAt: 'asc' },
      });
      drafts = items
        .filter((i) => !active.has(i.operationId))
        .map((i) => ({ operationId: i.operationId, scheduleItemId: i.id, resourceId: i.resourceId, start: i.startAt, end: i.endAt, hours: Number(i.requiredHours) }));
      if (!drafts.length) throw new BadRequestException('No confirmed schedule items at that work centre on that day still need dispatching.');
    } else {
      const ids: number[] = (d.operationIds ?? []).map(Number);
      if (!ids.length) throw new BadRequestException('Tick at least one operation.');
      const taken = ids.filter((id) => active.has(id));
      if (taken.length) throw new BadRequestException(`${taken.length} of those operations are already on an open dispatch list.`);
      const ops = await this.engine.openOperations({ ids });
      if (!ops.length) throw new BadRequestException('None of those operations is open any more.');
      drafts = ops.map((o) => ({ operationId: o.id, scheduleItemId: null, resourceId: o.resourceId, start: o.plannedStart, end: o.plannedEnd, hours: o.requiredHours }));
    }

    const opInfo = await this.prisma.plannedWorkOrderOperation.findMany({
      where: { id: { in: drafts.map((x) => x.operationId) } },
      select: { id: true, workOrder: { select: { priority: true } } },
    });
    const priorityOf = new Map(opInfo.map((o) => [o.id, o.workOrder.priority]));
    drafts.sort((a, b) => a.start.getTime() - b.start.getTime());

    const list = await this.prisma.$transaction(async (tx) => {
      const l = await tx.dispatchList.create({
        data: {
          listNo: await this.nextListNo(day),
          plantId: Number(d.plantId),
          workCenterId: Number(d.workCenterId),
          dispatchAt: at,
          source: d.source,
          status: 'PLANNED',
          createdBy: d.createdBy ?? null,
        },
      });
      for (const [i, x] of drafts.entries()) {
        const item = await tx.dispatchItem.create({
          data: {
            itemNo: await this.readiness.nextNo('dispatchItem', 'itemNo', 'DI', tx),
            listId: l.id,
            operationId: x.operationId,
            scheduleItemId: x.scheduleItemId,
            resourceId: x.resourceId,
            sequence: i + 1,
            plannedStart: x.start,
            plannedEnd: x.end,
            requiredHours: r2(x.hours),
            // The work order's priority, until the dispatcher says otherwise.
            priority: priorityOf.get(x.operationId) ?? 'Medium',
            status: 'WAITING',
          },
        });
        await tx.dispatchStatusHistory.create({ data: { itemId: item.id, previousStatus: null, newStatus: 'WAITING', changedBy: d.createdBy ?? null, reason: 'Added to dispatch list' } });
      }
      return l;
    });
    await this.checkList(list.id, d.createdBy);
    return this.prisma.dispatchList.findUnique({ where: { id: list.id } });
  }

  async checkList(listId: number, by?: string | null) {
    const items = await this.prisma.dispatchItem.findMany({ where: { listId }, orderBy: { sequence: 'asc' }, select: { id: true } });
    for (const i of items) await this.readiness.run(i.id, by);
    await this.syncList(listId);
    return { checked: items.length };
  }

  async checkAll(by?: string | null) {
    const items = await this.prisma.dispatchItem.findMany({ where: { status: { notIn: CLOSED } }, orderBy: [{ listId: 'asc' }, { sequence: 'asc' }], select: { id: true, listId: true } });
    for (const i of items) await this.readiness.run(i.id, by);
    for (const l of new Set(items.map((i) => i.listId))) await this.syncList(l);
    return { checked: items.length };
  }

  // A list's status follows its items.
  async syncList(listId: number) {
    const l = await this.prisma.dispatchList.findUniqueOrThrow({ where: { id: listId }, include: { items: { select: { status: true, readiness: true } } } });
    if (l.status === 'CANCELLED') return;
    const live = l.items.filter((i) => i.status !== 'CANCELLED');
    const status = !live.length
      ? 'CANCELLED'
      : live.every((i) => i.status === 'COMPLETED')
        ? 'CLOSED'
        : live.every((i) => [...ON_FLOOR, 'COMPLETED'].includes(i.status))
          ? 'RELEASED'
          : live.some((i) => i.readiness !== 'NOT_CHECKED' || ON_FLOOR.includes(i.status))
            ? 'OPEN'
            : 'PLANNED';
    if (status !== l.status) await this.prisma.dispatchList.update({ where: { id: listId }, data: { status } });
  }

  async cancelList(id: number, by?: string) {
    const l = await this.prisma.dispatchList.findUniqueOrThrow({ where: { id }, include: { items: true } });
    const started = l.items.filter((i) => ['STARTED', 'COMPLETED'].includes(i.status));
    if (started.length) throw new BadRequestException(`${started.length} item(s) already started — those stay; cancel the others one by one.`);
    await this.prisma.$transaction(async (tx) => {
      for (const i of l.items.filter((x) => !CLOSED.includes(x.status))) {
        await tx.dispatchItem.update({ where: { id: i.id }, data: { status: 'CANCELLED' } });
        await tx.dispatchStatusHistory.create({ data: { itemId: i.id, previousStatus: i.status, newStatus: 'CANCELLED', changedBy: by ?? null, reason: `${l.listNo} cancelled` } });
      }
      await tx.dispatchList.update({ where: { id }, data: { status: 'CANCELLED' } });
    });
    return { cancelled: true };
  }

  async removeList(id: number) {
    const l = await this.prisma.dispatchList.findUniqueOrThrow({ where: { id }, include: { items: { select: { status: true } } } });
    if (l.items.some((i) => ![...PRE_RELEASE, 'CANCELLED'].includes(i.status))) {
      throw new BadRequestException(`${l.listNo} has items on the floor — cancel it instead.`);
    }
    return this.prisma.dispatchList.delete({ where: { id } });
  }

  // ── Items ──────────────────────────────────────────────────
  // `group` narrows to a Shop Floor Dispatch sub-tab: ready to release, or
  // released and on (or through) the floor.
  async items(listId?: number, group?: string) {
    const status =
      group === 'ready' ? { in: ['READY'] } : group === 'released' ? { in: [...ON_FLOOR, 'COMPLETED'] } : undefined;
    const rows = await this.prisma.dispatchItem.findMany({
      where: { ...(listId ? { listId } : {}), ...(status ? { status } : {}) },
      orderBy: [{ listId: 'desc' }, { sequence: 'asc' }],
      include: itemInclude,
    });
    return rows.map((i) => this.decorate(i));
  }

  private decorate(i: any) {
    const hm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return {
      ...i,
      workOrderNo: i.operation.workOrder.workOrderNo,
      productionOrderNo: i.operation.workOrder.productionOrder?.orderNo ?? null,
      operationLabel: `${i.operation.operationCode} ${i.operation.operationName}`,
      productCode: i.operation.workOrder.product.productCode,
      scheduleLabel: dayKey(i.plannedStart) === dayKey(i.plannedEnd) ? `${hm(i.plannedStart)}–${hm(i.plannedEnd)}` : `${hm(i.plannedStart)} → ${dayKey(i.plannedEnd).slice(5)} ${hm(i.plannedEnd)}`,
    };
  }

  // The dispatcher may override the work order's priority; setting it back to
  // the work order's clears the override.
  async updateItem(id: number, d: any) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id }, include: { operation: { select: { workOrder: { select: { priority: true } } } } } });
    if (CLOSED.includes(item.status)) throw new BadRequestException(`${item.itemNo} is ${item.status}.`);
    if (d.priority && !PRIORITIES.includes(d.priority)) throw new BadRequestException('Unknown priority.');
    const priority = d.priority ?? item.priority;
    return this.prisma.dispatchItem.update({
      where: { id },
      data: { priority, priorityOverridden: priority !== item.operation.workOrder.priority, remarks: d.remarks ?? item.remarks },
    });
  }

  // Reserves whatever free stock can now cover for the item's operation, then
  // checks the work order's items again.
  async recheckMaterial(id: number, by?: string) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id }, include: { operation: { select: { id: true, workOrderId: true } } } });
    const reqs = await this.prisma.materialRequirement.findMany({ where: { operationId: item.operation.id }, orderBy: { requirementDate: 'asc' }, select: { id: true } });
    await this.prisma.$transaction(async (tx) => {
      for (const r of reqs) {
        await this.materials.reserveShortfall(tx, r.id, by);
        await this.materials.refresh(tx, r.id, by);
      }
    });
    await this.recheckWorkOrder(item.operation.workOrderId);
    return this.prisma.dispatchItem.findUnique({ where: { id } });
  }

  async checkItem(id: number, by?: string) {
    const item = await this.readiness.run(id, by);
    await this.syncList(item!.listId);
    return item;
  }

  // ── Release ────────────────────────────────────────────────
  // Checks every chosen item again and releases the ones still ready. Those
  // that no longer are come back with the reason.
  async release(d: any) {
    const ids: number[] = (d.itemIds ?? []).map(Number);
    if (!ids.length) throw new BadRequestException('Select at least one ready item.');
    const released: string[] = [];
    const refused: { itemNo: string; reason: string }[] = [];
    for (const id of ids) {
      const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id } });
      if (item.status !== 'READY') {
        refused.push({ itemNo: item.itemNo, reason: `It is ${item.status}.` });
        continue;
      }
      const after = await this.readiness.run(id, d.releasedBy);
      if (after!.readiness !== 'READY') {
        const failed = await this.prisma.dispatchCheck.findMany({ where: { itemId: id, result: 'FAIL' } });
        refused.push({ itemNo: item.itemNo, reason: failed.map((f) => f.message).join(' ') });
        continue;
      }
      await this.prisma.$transaction([
        this.prisma.dispatchItem.update({
          where: { id },
          data: { status: 'DISPATCHED', releasedAt: new Date(), releasedBy: d.releasedBy ?? null, remarks: d.remarks ?? item.remarks },
        }),
        this.prisma.dispatchStatusHistory.create({
          data: { itemId: id, previousStatus: 'READY', newStatus: 'DISPATCHED', changedBy: d.releasedBy ?? null, reason: d.remarks || 'Released to shop floor' },
        }),
      ]);
      released.push(item.itemNo);
      await this.syncList(item.listId);
    }
    if (!released.length) {
      throw new BadRequestException({ message: `Nothing released — ${refused.map((r) => `${r.itemNo}: ${r.reason}`).join(' ')}`, refused });
    }
    return { released, refused };
  }

  // ── Floor status ───────────────────────────────────────────
  async move(id: number, next: string, by?: string, reason?: string) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({
      where: { id },
      include: { operation: { select: { id: true, status: true, workOrderId: true } } },
    });
    if (!canMove(item.status, next)) throw new BadRequestException(`A ${item.status} item can't go to ${next}.`);
    // Resuming returns to where it was: running if its operation had started.
    const to = next === 'RESUME' ? (item.operation.status === 'In Progress' ? 'STARTED' : 'DISPATCHED') : next;

    await this.prisma.$transaction([
      this.prisma.dispatchItem.update({ where: { id }, data: { status: to } }),
      this.prisma.dispatchStatusHistory.create({ data: { itemId: id, previousStatus: item.status, newStatus: to, changedBy: by ?? null, reason: reason ?? null } }),
    ]);

    // The operation follows; the work order and production order follow it.
    const opStatus = to === 'STARTED' ? 'In Progress' : to === 'COMPLETED' ? 'Completed' : null;
    if (opStatus && item.operation.status !== opStatus && !(opStatus === 'In Progress' && item.operation.status === 'Completed')) {
      await this.prisma.plannedWorkOrderOperation.update({ where: { id: item.operation.id }, data: { status: opStatus } });
      await this.workOrders.syncFromOperations(item.operation.workOrderId, by);
    }
    await this.syncList(item.listId);
    // What waits on this operation may be ready now.
    if (to === 'COMPLETED') {
      const next = await this.prisma.dispatchItem.findMany({
        where: { status: { in: PRE_RELEASE }, operation: { workOrderId: item.operation.workOrderId } },
        select: { id: true },
      });
      for (const n of next) await this.readiness.run(n.id, 'System');
    }
    return this.prisma.dispatchItem.findUnique({ where: { id } });
  }

  // ── Reassignment ───────────────────────────────────────────
  // The resource for a work centre (and asset, if one is chosen), with what it
  // has that day against what the item needs.
  async reassignPreview(id: number, workCenterId: number, equipmentId?: number) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id } });
    const resource = await this.resourceFor(workCenterId, equipmentId);
    if (!resource) return { resource: null, result: 'NO_RESOURCE', message: 'No capacity resource for that work centre / asset.' };
    const day = startOfDay(item.plannedStart);
    const cap = (await this.engine.capacityMap([resource.id], day, day)).get(resource.id)!.get(dayKey(day))!;
    const booked = (
      await this.prisma.dispatchItem.findMany({
        where: { id: { not: id }, resourceId: resource.id, status: { notIn: CLOSED }, plannedStart: { lt: new Date(day.getTime() + 24 * H) }, plannedEnd: { gt: day } },
        select: { requiredHours: true },
      })
    ).reduce((n, x) => n + Number(x.requiredHours), 0);
    const window = cap.windows.length
      ? `${new Date(cap.windows[0][0]).toTimeString().slice(0, 5)}–${new Date(cap.windows[cap.windows.length - 1][1]).toTimeString().slice(0, 5)}`
      : 'No shift';
    const left = r2(cap.net - booked);
    const need = Number(item.requiredHours);
    const ok = cap.net > 0 && left >= Math.min(need, cap.net);
    return {
      resource: { id: resource.id, resourceCode: resource.resourceCode },
      window,
      net: cap.net,
      booked: r2(booked),
      left,
      required: need,
      result: ok ? 'AVAILABLE' : cap.net > 0 ? 'INSUFFICIENT' : 'NO_SHIFT',
      message: ok ? 'Available' : cap.net > 0 ? `Only ${left}h left that day` : 'No working time that day',
    };
  }

  private resourceFor(workCenterId: number, equipmentId?: number) {
    return equipmentId
      ? this.prisma.capacityResource.findFirst({ where: { status: 'Active', equipmentId } })
      : this.prisma.capacityResource.findFirst({ where: { status: 'Active', orgUnitId: workCenterId, equipmentId: null }, orderBy: { displaySequence: 'asc' } });
  }

  // Moves the item to another work centre or asset. It counts as a reschedule:
  // the schedule item it came from moves too, and the move is written to the
  // reschedule history as well as the reassignment list.
  async reassign(id: number, d: any) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({
      where: { id },
      include: {
        resource: { include: { orgUnit: { select: { unitName: true } }, equipment: { select: { equipmentCode: true } } } },
        operation: { select: { id: true, operationCode: true, workOrderId: true, workOrder: { select: { workOrderNo: true } } } },
      },
    });
    if (['STARTED', 'COMPLETED', 'CANCELLED'].includes(item.status)) throw new BadRequestException(`${item.itemNo} is ${item.status} — it can't be moved now.`);
    if (!d.workCenterId) throw new BadRequestException('New Work Center is required.');
    if (!REASSIGN_REASONS.includes(d.reason)) throw new BadRequestException('Pick a reason code.');
    const preview = await this.reassignPreview(id, Number(d.workCenterId), d.equipmentId ? Number(d.equipmentId) : undefined);
    if (!preview.resource) throw new BadRequestException(preview.message);
    if (preview.resource.id === item.resourceId) throw new BadRequestException('That is the resource it is already on.');
    if (preview.result !== 'AVAILABLE') throw new BadRequestException(`Can't assign — ${preview.message}.`);

    const target = await this.prisma.capacityResource.findUniqueOrThrow({
      where: { id: preview.resource.id },
      include: { orgUnit: { select: { id: true, unitName: true } }, equipment: { select: { id: true, equipmentCode: true } } },
    });
    const label = `${item.operation.workOrder.workOrderNo} / ${item.operation.operationCode}`;
    await this.prisma.$transaction(async (tx) => {
      await tx.dispatchItem.update({ where: { id }, data: { resourceId: target.id } });
      await tx.dispatchReassignment.create({
        data: {
          itemId: id,
          previousWorkCenter: item.resource?.orgUnit.unitName ?? null,
          newWorkCenter: target.orgUnit.unitName,
          previousAsset: item.resource?.equipment?.equipmentCode ?? item.resource?.resourceCode ?? null,
          newAsset: target.equipment?.equipmentCode ?? target.resourceCode,
          reason: d.reason,
          remarks: d.remarks ?? null,
          reassignedBy: d.changedBy ?? null,
        },
      });
      // The schedule item moves with it, and the move is a reschedule.
      if (item.scheduleItemId) await tx.productionScheduleItem.update({ where: { id: item.scheduleItemId }, data: { resourceId: target.id } });
      await tx.scheduleRescheduleHistory.create({
        data: {
          scheduleItemId: item.scheduleItemId,
          itemLabel: label,
          oldStart: item.plannedStart,
          oldEnd: item.plannedEnd,
          newStart: item.plannedStart,
          newEnd: item.plannedEnd,
          oldResource: item.resource?.resourceCode ?? null,
          newResource: target.resourceCode,
          reason: d.reason,
          remarks: `Reassigned from dispatch ${item.itemNo}${d.remarks ? ` — ${d.remarks}` : ''}`,
          changedBy: d.changedBy ?? null,
        },
      });
      // The work order's assignment follows, so the Work Order page agrees.
      const a = await tx.plannedWorkOrderAssignment.findFirst({ where: { operationId: item.operation.id }, orderBy: { id: 'asc' } });
      if (a) await tx.plannedWorkOrderAssignment.update({ where: { id: a.id }, data: { orgUnitId: target.orgUnitId, equipmentId: target.equipmentId } });
    });
    await this.readiness.run(id, d.changedBy);
    await this.syncList(item.listId);
    return this.prisma.dispatchItem.findUnique({ where: { id } });
  }

  reassignments() {
    return this.prisma.dispatchReassignment.findMany({
      orderBy: { reassignedAt: 'desc' },
      include: { item: { select: { id: true, itemNo: true } } },
    });
  }

  // ── Quality holds ──────────────────────────────────────────
  holds() {
    return this.prisma.dispatchHold.findMany({
      orderBy: { holdNo: 'desc' },
      include: { workOrder: { select: { id: true, workOrderNo: true } }, operation: { select: { id: true, operationCode: true } } },
    });
  }

  async createHold(d: any) {
    if (!d.workOrderId) throw new BadRequestException('Work Order is required.');
    if (!HOLD_TYPES.includes(d.holdType)) throw new BadRequestException('Hold Type is required.');
    if (d.operationId) {
      const op = await this.prisma.plannedWorkOrderOperation.findUnique({ where: { id: Number(d.operationId) } });
      if (!op || op.workOrderId !== Number(d.workOrderId)) throw new BadRequestException('That operation is not on that work order.');
    }
    const hold = await this.prisma.dispatchHold.create({
      data: {
        holdNo: await this.readiness.nextNo('dispatchHold', 'holdNo', 'QH'),
        workOrderId: Number(d.workOrderId),
        operationId: d.operationId ? Number(d.operationId) : null,
        holdType: d.holdType,
        reference: (trim(d.reference) as string) || null,
        reason: d.reason || null,
        status: 'OPEN',
        createdBy: d.createdBy ?? null,
      },
    });
    await this.recheckWorkOrder(hold.workOrderId);
    return hold;
  }

  async clearHold(id: number, by?: string) {
    const hold = await this.prisma.dispatchHold.findUniqueOrThrow({ where: { id } });
    if (hold.status !== 'OPEN') throw new BadRequestException(`${hold.holdNo} is already ${hold.status}.`);
    const updated = await this.prisma.dispatchHold.update({ where: { id }, data: { status: 'CLEARED', clearedBy: by ?? null, clearedAt: new Date() } });
    await this.recheckWorkOrder(hold.workOrderId);
    return updated;
  }

  async removeHold(id: number) {
    const hold = await this.prisma.dispatchHold.findUniqueOrThrow({ where: { id } });
    if (hold.status === 'OPEN') throw new BadRequestException(`${hold.holdNo} is open — clear it instead.`);
    return this.prisma.dispatchHold.delete({ where: { id } });
  }

  private async recheckWorkOrder(workOrderId: number) {
    const items = await this.prisma.dispatchItem.findMany({ where: { status: { notIn: CLOSED }, operation: { workOrderId } }, select: { id: true, listId: true } });
    for (const i of items) await this.readiness.run(i.id, 'System');
    for (const l of new Set(items.map((i) => i.listId))) await this.syncList(l);
  }

  // ── Exceptions ─────────────────────────────────────────────
  async exceptions() {
    return this.prisma.dispatchException.findMany({
      orderBy: [{ status: 'asc' }, { exceptionNo: 'desc' }],
      include: {
        item: {
          select: {
            id: true,
            itemNo: true,
            status: true,
            plannedStart: true,
            requiredHours: true,
            resource: { select: { orgUnitId: true, equipmentId: true } },
            operation: { select: { operationCode: true, workOrder: { select: { workOrderNo: true } } } },
          },
        },
      },
    });
  }

  // Each action does what it says, then the item is checked again — which
  // closes this exception if the action fixed it.
  async resolve(id: number, d: any) {
    const ex = await this.prisma.dispatchException.findUniqueOrThrow({
      where: { id },
      include: { item: { include: { operation: { select: { id: true, workOrderId: true } } } } },
    });
    if (ex.status !== 'OPEN') throw new BadRequestException(`${ex.exceptionNo} is already ${ex.status}.`);
    if (!RESOLUTION_ACTIONS.includes(d.action)) throw new BadRequestException('Pick a resolution action.');
    const item = ex.item;
    const by = d.changedBy ?? null;

    switch (d.action) {
      case 'RECHECK_MATERIAL': {
        // Reserve whatever free stock can now cover, then look again.
        const reqs = await this.prisma.materialRequirement.findMany({ where: { operationId: item.operation.id }, orderBy: { requirementDate: 'asc' }, select: { id: true } });
        await this.prisma.$transaction(async (tx) => {
          for (const r of reqs) {
            await this.materials.reserveShortfall(tx, r.id, by);
            await this.materials.refresh(tx, r.id, by);
          }
        });
        break;
      }
      case 'REASSIGN_RESOURCE':
        await this.reassign(item.id, { workCenterId: d.workCenterId, equipmentId: d.equipmentId, reason: d.reason ?? 'OTHER', remarks: d.comments, changedBy: by });
        break;
      case 'RESCHEDULE': {
        if (!d.newStart) throw new BadRequestException('Pick the new start.');
        if (ON_FLOOR.includes(item.status) && item.status !== 'DISPATCHED') throw new BadRequestException(`${item.itemNo} is ${item.status} — too late to move it.`);
        const start = new Date(d.newStart);
        const end = new Date(start.getTime() + (item.plannedEnd.getTime() - item.plannedStart.getTime()));
        const op = await this.prisma.plannedWorkOrderOperation.findUniqueOrThrow({ where: { id: item.operation.id }, select: { operationCode: true, workOrder: { select: { workOrderNo: true } } } });
        await this.prisma.$transaction([
          this.prisma.dispatchItem.update({ where: { id: item.id }, data: { plannedStart: start, plannedEnd: end } }),
          this.prisma.scheduleRescheduleHistory.create({
            data: {
              scheduleItemId: item.scheduleItemId,
              itemLabel: `${op.workOrder.workOrderNo} / ${op.operationCode}`,
              oldStart: item.plannedStart,
              oldEnd: item.plannedEnd,
              newStart: start,
              newEnd: end,
              reason: ex.exceptionType === 'MATERIAL_SHORTAGE' ? 'MATERIAL_DELAY' : 'OTHER',
              remarks: `Rescheduled from dispatch exception ${ex.exceptionNo}${d.comments ? ` — ${d.comments}` : ''}`,
              changedBy: by,
            },
          }),
        ]);
        break;
      }
      case 'RELEASE_QUALITY_HOLD':
        await this.prisma.dispatchHold.updateMany({
          where: { workOrderId: item.operation.workOrderId, status: 'OPEN', OR: [{ operationId: null }, { operationId: item.operation.id }] },
          data: { status: 'CLEARED', clearedBy: by, clearedAt: new Date() },
        });
        break;
      case 'ASSIGN_OPERATOR': {
        if (!d.employeeId) throw new BadRequestException('Pick the operator.');
        const a = await this.prisma.plannedWorkOrderAssignment.findFirst({ where: { operationId: item.operation.id }, orderBy: { id: 'asc' } });
        if (a) await this.prisma.plannedWorkOrderAssignment.update({ where: { id: a.id }, data: { employeeId: Number(d.employeeId), status: 'Assigned' } });
        else {
          await this.prisma.plannedWorkOrderAssignment.create({
            data: { workOrderId: item.operation.workOrderId, operationId: item.operation.id, employeeId: Number(d.employeeId), assignedFrom: item.plannedStart, assignedTo: item.plannedEnd, status: 'Assigned' },
          });
        }
        break;
      }
      case 'CANCEL_DISPATCH':
        await this.move(item.id, 'CANCELLED', by, `Cancelled for exception ${ex.exceptionNo}`);
        break;
      case 'IGNORE_EXCEPTION':
        return this.prisma.dispatchException.update({
          where: { id },
          data: { status: 'IGNORED', resolutionAction: d.action, comments: d.comments ?? null, resolvedBy: by, resolvedAt: new Date() },
        });
    }

    await this.prisma.dispatchException.update({
      where: { id },
      data: { status: 'RESOLVED', resolutionAction: d.action, comments: d.comments ?? null, resolvedBy: by, resolvedAt: new Date() },
    });
    // A hold released, material reserved or operator assigned is true for the
    // whole work order, so every open item on it is checked again.
    if (d.action !== 'CANCEL_DISPATCH') await this.recheckWorkOrder(item.operation.workOrderId);
    return this.prisma.dispatchException.findUnique({ where: { id } });
  }

  history() {
    return this.prisma.dispatchStatusHistory.findMany({
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      take: 500,
      include: { item: { select: { id: true, itemNo: true } } },
    });
  }

  checks() {
    return this.prisma.dispatchCheck.findMany({
      where: { item: { status: { notIn: CLOSED } } },
      orderBy: [{ itemId: 'desc' }, { id: 'asc' }],
      include: { item: { select: { id: true, itemNo: true } } },
    });
  }
}
