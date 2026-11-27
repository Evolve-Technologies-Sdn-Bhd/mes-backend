import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { unique } from '../common/unique';
import { CODES, PlannedWorkOrderService } from './planned-work-order.service';
import { WorkOrderPlannerService } from './work-order-planner.service';
import { CLOSED_STATUSES, OPERATION_STATUSES } from './planned-work-order.options';

// Per-tab writes for Work Order: custom operations, the floor's progress on
// operations, and resource assignments.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
const STARTED_WO = ['Released', 'In Production'];

@Injectable()
export class PlannedWorkOrderDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: PlannedWorkOrderService,
    private readonly planner: WorkOrderPlannerService,
    private readonly notifications: NotificationsService,
  ) {}

  // People newly put on an operation hear about it in their inbox.
  private async tellAssigned(wo: { workOrderNo: string }, rows: { employeeId: number | null; operationId: number; assignedFrom: Date }[], before: Set<string> = new Set()) {
    const fresh = rows.filter((r) => r.employeeId && !before.has(`${r.employeeId}:${r.operationId}`));
    if (!fresh.length) return;
    const ops = await this.prisma.plannedWorkOrderOperation.findMany({ where: { id: { in: fresh.map((r) => r.operationId) } }, select: { id: true, operationName: true } });
    const name = new Map(ops.map((o) => [o.id, o.operationName]));
    for (const r of fresh) {
      await this.notifications.notifyUsers([r.employeeId], {
        type: 'workorder',
        title: `${wo.workOrderNo}: you are on ${name.get(r.operationId) ?? 'an operation'}`,
        body: `Assigned from ${r.assignedFrom.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`,
        link: `/workorder?q=${encodeURIComponent(wo.workOrderNo)}`,
      });
    }
  }

  private async openWorkOrder(id: any) {
    const wo = await this.prisma.plannedWorkOrder.findUnique({ where: { id: Number(id) || 0 } });
    if (!wo) throw new BadRequestException('Pick the work order.');
    if (CLOSED_STATUSES.includes(wo.status)) throw new BadRequestException(`${wo.workOrderNo} is ${wo.status}.`);
    return wo;
  }

  // ── Operations ─────────────────────────────────────────────
  // A custom operation is work the routing does not cover — a rework step, an
  // extra inspection. It is added to the plan like any other.
  async createOperation(d: any) {
    const wo = await this.openWorkOrder(d.workOrderId);
    const data = this.operationData(d, wo);
    return unique('operation', CODES, () =>
      this.prisma.plannedWorkOrderOperation.create({ data: { ...data, workOrderId: wo.id, isCustom: true, status: 'Planned' } as never }),
    );
  }

  async updateOperation(id: number, d: any) {
    const op = await this.prisma.plannedWorkOrderOperation.findUniqueOrThrow({ where: { id } });
    const wo = await this.openWorkOrder(op.workOrderId);
    const status = d.status ?? op.status;
    if (!OPERATION_STATUSES.includes(status)) throw new BadRequestException(`Unknown operation status ${status}.`);
    // Progress is only reported on work that has been handed to the floor.
    if (status !== op.status && ['In Progress', 'Completed'].includes(status) && !STARTED_WO.includes(wo.status)) {
      throw new BadRequestException(`${wo.workOrderNo} is ${wo.status} — release it before reporting progress.`);
    }
    const data = this.operationData({ ...op, ...d }, wo);
    const updated = await unique('operation', CODES, () =>
      this.prisma.plannedWorkOrderOperation.update({ where: { id }, data: { ...data, status } as never }),
    );
    if (status !== op.status) await this.orders.syncFromOperations(wo.id, d.changedBy);
    return updated;
  }

  async removeOperation(id: number) {
    const op = await this.prisma.plannedWorkOrderOperation.findUniqueOrThrow({ where: { id } });
    const wo = await this.openWorkOrder(op.workOrderId);
    if (op.status !== 'Planned') throw new BadRequestException(`${op.operationName} is ${op.status} — mark it Skipped instead.`);
    if (!op.isCustom && STARTED_WO.includes(wo.status)) {
      throw new BadRequestException(`${wo.workOrderNo} is ${wo.status} — routing operations stay; mark it Skipped instead.`);
    }
    return this.prisma.plannedWorkOrderOperation.delete({ where: { id } });
  }

  private operationData(d: any, wo: { plannedQty: any }) {
    if (!d.sequence) throw new BadRequestException('Sequence is required.');
    if (!trim(d.operationCode)) throw new BadRequestException('Operation Code is required.');
    if (!trim(d.operationName)) throw new BadRequestException('Operation Name is required.');
    if (!d.plannedStart || !d.plannedEnd) throw new BadRequestException('Planned Start and Planned End are required.');
    const start = new Date(d.plannedStart);
    const end = new Date(d.plannedEnd);
    if (!(end > start)) throw new BadRequestException('Planned End has to be after Planned Start.');
    const qty = d.plannedQty == null || d.plannedQty === '' ? Number(wo.plannedQty) : Number(d.plannedQty);
    if (!(qty > 0)) throw new BadRequestException('Planned Qty must be more than zero.');
    return {
      sequence: Number(d.sequence),
      operationCode: trim(d.operationCode),
      operationName: trim(d.operationName),
      plannedQty: qty,
      plannedStart: start,
      plannedEnd: end,
    };
  }

  // ── Resource assignments ───────────────────────────────────
  // The Add Resource Assignment dialog sends the whole list for one work
  // order: rows that came back are updated, new ones added, missing ones
  // removed.
  async replaceAssignments(workOrderId: number, rows: any[] = []) {
    const wo = await this.openWorkOrder(workOrderId);
    const data = await Promise.all(rows.map((r) => this.assignmentData(wo.id, r)));
    const keep = rows.filter((r) => r.id).map((r) => Number(r.id));
    const before = new Set((await this.prisma.plannedWorkOrderAssignment.findMany({ where: { workOrderId: wo.id }, select: { employeeId: true, operationId: true } })).map((r) => `${r.employeeId}:${r.operationId}`));
    await this.prisma.$transaction(async (tx) => {
      await tx.plannedWorkOrderAssignment.deleteMany({ where: { workOrderId: wo.id, id: { notIn: keep } } });
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].id) await tx.plannedWorkOrderAssignment.update({ where: { id: Number(rows[i].id) }, data: data[i] });
        else await tx.plannedWorkOrderAssignment.create({ data: { ...data[i], workOrderId: wo.id } });
      }
    });
    await this.tellAssigned(wo, data, before);
    return this.orders.assignments(wo.id);
  }

  async createAssignment(d: any) {
    const wo = await this.openWorkOrder(d.workOrderId);
    const row = await this.prisma.plannedWorkOrderAssignment.create({ data: { ...(await this.assignmentData(wo.id, d)), workOrderId: wo.id } });
    await this.tellAssigned(wo, [row]);
    return row;
  }

  async updateAssignment(id: number, d: any) {
    const row = await this.prisma.plannedWorkOrderAssignment.findUniqueOrThrow({ where: { id } });
    const wo = await this.openWorkOrder(row.workOrderId);
    const saved = await this.prisma.plannedWorkOrderAssignment.update({
      where: { id },
      data: await this.assignmentData(row.workOrderId, { ...row, ...d, id }),
    });
    await this.tellAssigned(wo, [saved], new Set([`${row.employeeId}:${row.operationId}`]));
    return saved;
  }

  async removeAssignment(id: number) {
    const row = await this.prisma.plannedWorkOrderAssignment.findUniqueOrThrow({ where: { id } });
    await this.openWorkOrder(row.workOrderId);
    return this.prisma.plannedWorkOrderAssignment.delete({ where: { id } });
  }

  private async assignmentData(workOrderId: number, r: any) {
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({ where: { id: Number(r.operationId) || 0 } });
    if (!op || op.workOrderId !== workOrderId) throw new BadRequestException('Every assignment needs an operation of this work order.');
    const from = toDate(r.assignedFrom) ?? op.plannedStart;
    const to = toDate(r.assignedTo) ?? op.plannedEnd;
    if (!(to > from)) throw new BadRequestException(`${op.operationName}: Assigned To has to be after Assigned From.`);
    const equipmentId = r.equipmentId ? Number(r.equipmentId) : null;
    const employeeId = r.employeeId ? Number(r.employeeId) : null;

    // A machine can only be in one place at a time.
    if (equipmentId) {
      const busy = await this.planner.bookedAssets(this.prisma, workOrderId);
      const clash = busy.find((b) => b.equipmentId === equipmentId && b.assignedFrom < to && from < b.assignedTo);
      if (clash) {
        throw new BadRequestException(`${op.operationName}: that asset is already booked by ${clash.workOrder.workOrderNo} at that time.`);
      }
    }
    return {
      operationId: op.id,
      orgUnitId: r.orgUnitId ? Number(r.orgUnitId) : null,
      equipmentId,
      employeeId,
      assignedFrom: from,
      assignedTo: to,
      status: r.status && r.status !== 'Planned' ? r.status : equipmentId || employeeId ? 'Assigned' : 'Planned',
    };
  }
}
