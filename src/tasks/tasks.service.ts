import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { RequisitionStatus } from '@prisma/client';

// A normalized "thing the user needs to act on", aggregated from every module
// that assigns work to a user. Nothing is duplicated — this is a live read.
//
// The newer modules (Maintenance, Calibration, Planning) record people by full
// name rather than by user id, so those are matched on the user's full name.
export interface UserTask {
  key: string;
  source: 'maintenance' | 'calibration' | 'workorder' | 'requisition' | 'downtime';
  sourceId: number;
  title: string;
  subtitle: string;
  status: string;
  dueDate: string | null;
  overdue: boolean;
  link: string;
}

// IN_PROGRESS → In Progress
const words = (s: string) => s.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const find = (page: string, no: string) => `${page}?q=${encodeURIComponent(no)}`;

// Statuses that mean the work is no longer anyone's to do.
const REQUEST_CLOSED = ['RESOLVED', 'REJECTED', 'DUPLICATE'];
const MWO_DONE = ['COMPLETED', 'CLOSED', 'CANCELLED'];
const PWO_CLOSED = ['Completed', 'Cancelled'];
// Calibration that falls due within this many days shows up ahead of time.
const CAL_LOOKAHEAD_DAYS = 30;

@Injectable()
export class TasksService {
  constructor(private prisma: PrismaService) {}

  async mine(userId: number): Promise<UserTask[]> {
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
    if (!me) return [];
    const name = me.fullName;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // A date-only due date is late once its day is over; a timed one once it passes.
    const late = (d: Date | null, dateOnly = false) => !!d && (dateOnly ? d < today : d < now);
    const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

    const myPlans = await this.prisma.pmPlan.findMany({ where: { owner: name }, select: { id: true, planCode: true, planName: true, status: true } });
    const planIds = myPlans.map((p) => p.id);

    const [requestJobs, crewJobs, unassignedPm, calDue, operations, draftOrders, requisitions, downtimes] = await Promise.all([
      // Repair requests handed to me that I have not finished.
      this.prisma.maintenanceAssignment.findMany({
        where: { employee: name, status: { not: 'COMPLETED' }, request: { status: { notIn: REQUEST_CLOSED } } },
        include: { request: { select: { id: true, requestNo: true, title: true, assetId: true } } },
      }),
      // Maintenance work orders I am on the crew of, until the work is done.
      this.prisma.mwoAssignment.findMany({
        where: { employee: name, workOrder: { status: { notIn: MWO_DONE } } },
        include: { workOrder: true },
      }),
      // Work orders from my PM plans that nobody has been put on yet.
      planIds.length
        ? this.prisma.maintenanceWorkOrder.findMany({ where: { pmPlanId: { in: planIds }, status: { in: ['CREATED', 'SCHEDULED'] }, assignments: { none: {} } } })
        : Promise.resolve([]),
      // Calibration falling due on plans I set up.
      this.prisma.calSchedule.findMany({
        where: {
          completionDate: null,
          recordId: null,
          dueDate: { lte: new Date(today.getTime() + CAL_LOOKAHEAD_DAYS * 86400000) },
          plan: { createdBy: name, status: 'ACTIVE' },
        },
        include: { plan: { select: { planCode: true, planName: true } } },
      }),
      // Operations I have been put on in Planning's work orders.
      this.prisma.plannedWorkOrderAssignment.findMany({
        where: { employeeId: userId, status: { not: 'Completed' }, workOrder: { status: { notIn: PWO_CLOSED }, isActive: true } },
        include: {
          operation: { select: { operationName: true, status: true } },
          workOrder: { select: { workOrderNo: true, status: true, product: { select: { productName: true } } } },
        },
      }),
      // Work orders I started planning but have not sent on, or that came back.
      this.prisma.plannedWorkOrder.findMany({
        where: { createdBy: name, status: { in: ['Draft', 'Rejected'] } },
        include: { product: { select: { productName: true } } },
      }),
      // My requisitions still in progress.
      this.prisma.materialRequisition.findMany({
        where: { requestedById: userId, status: { in: [RequisitionStatus.Draft, RequisitionStatus.Pending] } },
      }),
      // Downtime I reported that hasn't been resolved.
      this.prisma.downtimeEvent.findMany({
        where: { reportedBy: userId, endTime: null },
        include: { machine: true },
      }),
    ]);

    // Asset names for the maintenance rows, in one read.
    const assetIds = [
      ...requestJobs.map((a) => a.request.assetId),
      ...crewJobs.map((a) => a.workOrder.assetId),
      ...unassignedPm.map((w) => w.assetId),
      ...calDue.map((s) => s.assetId),
    ].filter((id): id is number => !!id);
    const assets = new Map(
      (await this.prisma.equipment.findMany({ where: { id: { in: [...new Set(assetIds)] } }, select: { id: true, equipmentCode: true, equipmentName: true } }))
        .map((e) => [e.id, `${e.equipmentCode} ${e.equipmentName}`]),
    );
    const asset = (id: number | null | undefined) => (id ? assets.get(id) : undefined) ?? 'an asset';
    const planCode = new Map(myPlans.map((p) => [p.id, p.planCode]));

    const tasks: UserTask[] = [];

    for (const a of requestJobs) {
      const r = a.request;
      tasks.push({
        key: `request-${a.id}`,
        source: 'maintenance',
        sourceId: r.id,
        title: r.title,
        subtitle: `Repair request ${r.requestNo}, ${asset(r.assetId)}`,
        status: words(a.status),
        dueDate: iso(a.resolutionTarget),
        overdue: late(a.resolutionTarget),
        link: find('/maintenance/requests', r.requestNo),
      });
    }

    // One row per work order, even if I hold two roles on its crew.
    const seenWo = new Set<number>();
    for (const a of crewJobs) {
      const w = a.workOrder;
      if (seenWo.has(w.id)) continue;
      seenWo.add(w.id);
      const due = w.pmDueDate ?? w.plannedEnd ?? w.plannedStart;
      tasks.push({
        key: `mwo-${w.id}`,
        source: 'maintenance',
        sourceId: w.id,
        title: `${words(w.woType)} work on ${asset(w.assetId)}`,
        subtitle: `${w.woNo}${w.pmPlanId ? `, from PM plan ${planCode.get(w.pmPlanId) ?? ''}`.trimEnd() : ''}${w.component ? `, ${w.component}` : ''}`,
        status: words(w.status),
        dueDate: iso(due),
        overdue: late(due, !!w.pmDueDate),
        link: find('/maintenance/work-orders', w.woNo),
      });
    }

    for (const w of unassignedPm) {
      const due = w.pmDueDate ?? w.plannedStart;
      tasks.push({
        key: `pm-crew-${w.id}`,
        source: 'maintenance',
        sourceId: w.id,
        title: `Put a crew on ${w.woNo}`,
        subtitle: `Preventive work on ${asset(w.assetId)}, from your plan ${planCode.get(w.pmPlanId!) ?? ''}`.trimEnd(),
        status: 'Needs Crew',
        dueDate: iso(due),
        overdue: late(due, !!w.pmDueDate),
        link: find('/maintenance/work-orders', w.woNo),
      });
    }

    for (const p of myPlans.filter((x) => x.status === 'REJECTED')) {
      tasks.push({
        key: `pm-plan-${p.id}`,
        source: 'maintenance',
        sourceId: p.id,
        title: `Revise PM plan ${p.planName}`,
        subtitle: `${p.planCode} was sent back for changes`,
        status: 'Rejected',
        dueDate: null,
        overdue: false,
        link: find('/maintenance/preventive', p.planCode),
      });
    }

    for (const s of calDue) {
      tasks.push({
        key: `cal-${s.id}`,
        source: 'calibration',
        sourceId: s.id,
        title: `Calibrate ${asset(s.assetId)}`,
        subtitle: `${s.plan.planCode} ${s.plan.planName}`,
        status: late(s.dueDate) ? 'Overdue' : 'Due',
        dueDate: iso(s.dueDate),
        overdue: late(s.dueDate),
        link: find('/maintenance/calibration', s.plan.planCode),
      });
    }

    for (const a of operations) {
      const wo = a.workOrder;
      tasks.push({
        key: `pwo-op-${a.id}`,
        source: 'workorder',
        sourceId: a.workOrderId,
        title: `${a.operation.operationName} on ${wo.workOrderNo}`,
        subtitle: wo.product?.productName ?? 'Work order',
        status: a.operation.status === 'In Progress' ? 'In Progress' : wo.status,
        dueDate: iso(a.assignedTo),
        overdue: late(a.assignedTo),
        link: find('/workorder', wo.workOrderNo),
      });
    }

    for (const w of draftOrders) {
      tasks.push({
        key: `pwo-${w.id}`,
        source: 'workorder',
        sourceId: w.id,
        title: w.status === 'Rejected' ? `Rework the plan for ${w.workOrderNo}` : `Finish planning ${w.workOrderNo}`,
        subtitle: w.product?.productName ?? 'Work order',
        status: w.status,
        // It has to be planned before it is meant to start.
        dueDate: iso(w.plannedStart),
        overdue: late(w.plannedStart),
        link: find('/workorder', w.workOrderNo),
      });
    }

    for (const r of requisitions) {
      tasks.push({
        key: `requisition-${r.id}`,
        source: 'requisition',
        sourceId: r.id,
        title: `Requisition ${r.requisitionNo}`,
        subtitle: 'Material requisition',
        status: r.status,
        dueDate: iso(r.requestedDate),
        overdue: false,
        link: '/materialmgt/materialRequisition',
      });
    }

    for (const d of downtimes) {
      tasks.push({
        key: `downtime-${d.id}`,
        source: 'downtime',
        sourceId: d.id,
        title: `${d.machine?.equipmentName ?? 'Machine'} is down`,
        subtitle: d.category ?? 'Downtime you reported',
        status: 'Ongoing',
        dueDate: iso(d.startTime),
        overdue: true, // an unresolved downtime is always something to act on
        link: '/execution/operator-terminal',
      });
    }

    // Overdue first, then soonest due date, then undated last.
    return tasks.sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
  }

  // Every active team member with their current workload and the task they're
  // most immediately working on (the top of their sorted list).
  async team() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        fullName: true,
        username: true,
        avatar: true,
        avatarBg: true,
        role: { select: { roleName: true } },
        department: { select: { departmentName: true } },
      },
      orderBy: { fullName: 'asc' },
    });

    const rows = await Promise.all(
      users.map(async (u) => {
        const tasks = await this.mine(u.id);
        return {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          avatar: u.avatar,
          avatarBg: u.avatarBg,
          role: u.role?.roleName ?? null,
          department: u.department?.departmentName ?? null,
          taskCount: tasks.length,
          overdueCount: tasks.filter((t) => t.overdue).length,
          latest: tasks[0] ?? null,
        };
      }),
    );

    // Busiest members first, then alphabetical.
    return rows.sort(
      (a, b) => b.taskCount - a.taskCount || a.fullName.localeCompare(b.fullName),
    );
  }
}
