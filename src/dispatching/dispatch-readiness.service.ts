import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CapacityEngineService, dayKey, startOfDay } from '../capacity-scheduling/capacity-engine.service';
import { CLOSED, EXCEPTION_FOR, ON_FLOOR, PRE_RELEASE } from './dispatch.options';

// The ready check. Eight questions for each dispatch item, each answered from
// the record that owns the answer:
//
//   WORK_ORDER_RELEASED          the work order is Released or In Production
//   PREVIOUS_OPERATION_COMPLETED the operation before it is done (or on its way)
//   MATERIAL_AVAILABLE           Material Planning has its material reserved
//   RESOURCE_AVAILABLE           it has a resource, working that day, not in
//                                maintenance
//   TOOL_AVAILABLE               a tool the routing asks for has an asset
//   WORK_INSTRUCTION_RELEASED    the routing's work instruction is released
//   QUALITY_HOLD_CLEARED         no open quality hold on the work order
//   OPERATOR_QUALIFIED           someone is assigned to the operation
//
// Any FAIL makes the item NOT_READY; warnings don't block. Each FAIL raises an
// exception, and an exception whose check passes again is closed.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Result = { checkType: string; result: 'PASS' | 'FAIL' | 'WARNING' | 'NOT_CHECKED'; message: string; reason?: string; severity?: string };

const itemInclude = {
  resource: { select: { id: true, resourceCode: true, resourceType: true, equipmentId: true } },
  operation: {
    include: {
      workOrder: { select: { id: true, workOrderNo: true, status: true, isActive: true } },
      assignments: { select: { equipmentId: true, employeeId: true, employee: { select: { fullName: true, employeeNo: true } } } },
      resources: { select: { resourceType: true, requiredResource: true } },
      materialRequirements: {
        select: {
          id: true,
          requirementNo: true,
          netQty: true,
          readiness: true,
          material: { select: { materialCode: true } },
          reservations: { where: { status: 'RESERVED' }, select: { reservedQty: true } },
        },
      },
    },
  },
} as const;

@Injectable()
export class DispatchReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: CapacityEngineService,
  ) {}

  async nextNo(model: 'dispatchItem' | 'dispatchHold' | 'dispatchException', field: string, prefix: string, tx: any = this.prisma) {
    const start = `${prefix}-`;
    const last = await tx[model].findFirst({ where: { [field]: { startsWith: start } }, orderBy: { [field]: 'desc' }, select: { [field]: true } });
    const n = last ? parseInt(String(last[field]).slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  // ── The checks ─────────────────────────────────────────────
  async evaluate(itemId: number): Promise<Result[]> {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id: itemId }, include: itemInclude });
    const op = item.operation;
    const wo = op.workOrder;
    const out: Result[] = [];

    // 1. Work order released.
    const released = ['Released', 'In Production'].includes(wo.status) && wo.isActive;
    out.push({
      checkType: 'WORK_ORDER_RELEASED',
      result: released ? 'PASS' : 'FAIL',
      message: released ? `${wo.workOrderNo} is ${wo.status}.` : `${wo.workOrderNo} is ${wo.isActive ? wo.status : 'on hold'}.`,
    });

    // 2. The operation before it.
    const prev = await this.prisma.plannedWorkOrderOperation.findFirst({
      where: { workOrderId: wo.id, sequence: { lt: op.sequence } },
      orderBy: { sequence: 'desc' },
      include: { dispatchItems: { where: { status: { notIn: ['CANCELLED'] } }, select: { status: true, listId: true, sequence: true } } },
    });
    if (!prev) out.push({ checkType: 'PREVIOUS_OPERATION_COMPLETED', result: 'PASS', message: 'First operation of the work order.' });
    else if (['Completed', 'Skipped'].includes(prev.status)) out.push({ checkType: 'PREVIOUS_OPERATION_COMPLETED', result: 'PASS', message: `${prev.operationCode} is ${prev.status}.` });
    else {
      // Already on the floor, or earlier in this same list: it will be done
      // first, so this can go — with a warning.
      const onItsWay = prev.dispatchItems.some((d) => ON_FLOOR.includes(d.status) || (d.listId === item.listId && d.sequence < item.sequence));
      out.push({
        checkType: 'PREVIOUS_OPERATION_COMPLETED',
        result: onItsWay ? 'WARNING' : 'FAIL',
        message: onItsWay ? `Runs after ${prev.operationCode}, which is dispatched ahead of it.` : `${prev.operationCode} is ${prev.status} and not dispatched.`,
      });
    }

    // 3. Material, from Material Planning.
    const reqs = op.materialRequirements;
    if (!reqs.length) out.push({ checkType: 'MATERIAL_AVAILABLE', result: 'PASS', message: 'No material needed at this operation.' });
    else {
      const short = reqs.filter((r) => r.reservations.reduce((n, x) => n + Number(x.reservedQty), 0) + 1e-9 < Number(r.netQty));
      const freeOnly = short.filter((r) => r.readiness === 'AVAILABLE');
      out.push({
        checkType: 'MATERIAL_AVAILABLE',
        result: !short.length ? 'PASS' : short.length === freeOnly.length ? 'WARNING' : 'FAIL',
        message: !short.length
          ? `${reqs.length} material(s) reserved.`
          : short.length === freeOnly.length
            ? `${freeOnly.map((r) => r.material.materialCode).join(', ')} in stock but not reserved.`
            : `Short: ${short.map((r) => `${r.material.materialCode} (${r.requirementNo})`).join(', ')}.`,
      });
    }

    // 4. Resource.
    out.push(await this.resourceCheck(item));

    // 5. Tool.
    const tools = op.resources.filter((r) => r.resourceType === 'TOOL');
    const hasAsset = op.assignments.some((a) => a.equipmentId);
    out.push({
      checkType: 'TOOL_AVAILABLE',
      result: !tools.length || hasAsset ? 'PASS' : 'FAIL',
      message: !tools.length ? 'No tool needed.' : hasAsset ? `${tools.map((t) => t.requiredResource).join(', ')} assigned.` : `${tools.map((t) => t.requiredResource).join(', ')} not assigned.`,
    });

    // 6. Work instruction, from the routing operation.
    const wis = op.routingOperationId
      ? await this.prisma.routingInstruction.findMany({
          where: { operationId: op.routingOperationId },
          select: { workInstruction: { select: { instructionCode: true, revisionStatus: true } } },
        })
      : [];
    const releasedWi = wis.find((w) => w.workInstruction.revisionStatus === 'Released');
    out.push({
      checkType: 'WORK_INSTRUCTION_RELEASED',
      result: !wis.length ? 'WARNING' : releasedWi ? 'PASS' : 'FAIL',
      message: !wis.length
        ? 'No work instruction is linked to this routing operation.'
        : releasedWi
          ? `${releasedWi.workInstruction.instructionCode} released.`
          : `${wis.map((w) => `${w.workInstruction.instructionCode} (${w.workInstruction.revisionStatus ?? 'no revision'})`).join(', ')} not released.`,
    });

    // 7. Quality holds.
    const holds = await this.prisma.dispatchHold.findMany({
      where: { workOrderId: wo.id, status: 'OPEN', OR: [{ operationId: null }, { operationId: op.id }] },
      select: { holdNo: true, holdType: true },
    });
    out.push({
      checkType: 'QUALITY_HOLD_CLEARED',
      result: holds.length ? 'FAIL' : 'PASS',
      message: holds.length ? `${holds.map((x) => `${x.holdNo} (${x.holdType})`).join(', ')} open.` : 'No open quality hold.',
      reason: holds.some((x) => x.holdType === 'NCR_HOLD') ? 'NCR_OPEN' : undefined,
    });

    // 8. Operator — assignment is what the system knows; training records are
    // not linked to operations, so an assigned person counts as qualified.
    const person = op.assignments.find((a) => a.employee);
    out.push({
      checkType: 'OPERATOR_QUALIFIED',
      result: person ? 'PASS' : 'WARNING',
      message: person ? `${person.employee!.employeeNo ?? person.employee!.fullName} assigned.` : 'No operator assigned to this operation.',
    });
    return out;
  }

  private async resourceCheck(item: any): Promise<Result> {
    const r = item.resource;
    if (!r) return { checkType: 'RESOURCE_AVAILABLE', result: 'FAIL', message: 'No capacity resource for this operation.' };
    const day = startOfDay(item.plannedStart);
    if (r.equipmentId) {
      const mx = await this.prisma.maintenance.findFirst({
        where: { machineId: r.equipmentId, status: { notIn: ['Completed', 'Cancelled'] }, scheduledDate: { gte: day, lt: new Date(day.getTime() + 24 * H) } },
      });
      if (mx) return { checkType: 'RESOURCE_AVAILABLE', result: 'FAIL', message: `${r.resourceCode} has ${mx.maintenanceType} maintenance that day.`, reason: 'MAINTENANCE', severity: 'CRITICAL' };
    }
    const cap = (await this.engine.capacityMap([r.id], day, day)).get(r.id)!.get(dayKey(day))!;
    if (!cap.windows.length) return { checkType: 'RESOURCE_AVAILABLE', result: 'WARNING', message: `${r.resourceCode} has no shift that day.` };
    const busy = await this.prisma.dispatchItem.findFirst({
      where: {
        id: { not: item.id },
        resourceId: r.id,
        status: 'STARTED',
        plannedStart: { lt: item.plannedEnd },
        plannedEnd: { gt: item.plannedStart },
      },
      select: { itemNo: true },
    });
    if (busy) return { checkType: 'RESOURCE_AVAILABLE', result: 'WARNING', message: `${r.resourceCode} is running ${busy.itemNo} at that time.` };
    return { checkType: 'RESOURCE_AVAILABLE', result: 'PASS', message: `${r.resourceCode} available (${cap.net}h that day).` };
  }

  // ── Run and record ─────────────────────────────────────────
  // Replaces the item's check results, sets its readiness (and its status, if
  // it hasn't been released), and keeps its exceptions in step.
  async run(itemId: number, by?: string | null) {
    const item = await this.prisma.dispatchItem.findUniqueOrThrow({ where: { id: itemId } });
    if (CLOSED.includes(item.status)) return item;
    const results = await this.evaluate(itemId);
    const ready = results.every((r) => r.result !== 'FAIL');
    const readiness = ready ? 'READY' : 'NOT_READY';

    await this.prisma.$transaction(async (tx) => {
      await tx.dispatchCheck.deleteMany({ where: { itemId } });
      await tx.dispatchCheck.createMany({
        data: results.map((r) => ({ itemId, checkType: r.checkType, result: r.result, message: r.message.slice(0, 300) })),
      });
      const status = PRE_RELEASE.includes(item.status) ? readiness : item.status;
      await tx.dispatchItem.update({ where: { id: itemId }, data: { readiness, status } });
      if (status !== item.status) {
        await tx.dispatchStatusHistory.create({
          data: { itemId, previousStatus: item.status, newStatus: status, changedBy: 'System', reason: ready ? 'Ready check passed' : 'Ready check failed' },
        });
      }

      // One open exception per failed check type.
      const open = await tx.dispatchException.findMany({ where: { itemId, status: 'OPEN' } });
      for (const r of results) {
        const map = EXCEPTION_FOR[r.checkType];
        const existing = open.find((e) => e.exceptionType === map.type);
        if (r.result === 'FAIL') {
          const data = { severity: r.severity ?? map.severity, reason: r.reason ?? map.reason, message: r.message.slice(0, 300) };
          if (existing) await tx.dispatchException.update({ where: { id: existing.id }, data });
          else await tx.dispatchException.create({ data: { ...data, itemId, exceptionType: map.type, exceptionNo: await this.nextNo('dispatchException', 'exceptionNo', 'EX', tx) } });
        } else if (existing) {
          await tx.dispatchException.update({
            where: { id: existing.id },
            data: { status: 'RESOLVED', resolutionAction: 'CHECK_PASSED', resolvedBy: by || 'System', resolvedAt: new Date() },
          });
        }
      }
    });
    return this.prisma.dispatchItem.findUnique({ where: { id: itemId } });
  }

  // ── Live views for the Readiness sub-tabs ──────────────────
  private openItems() {
    return this.prisma.dispatchItem.findMany({
      where: { status: { notIn: CLOSED } },
      orderBy: [{ listId: 'desc' }, { sequence: 'asc' }],
      include: itemInclude,
    });
  }

  async materialView() {
    const items = await this.openItems();
    const rows: any[] = [];
    const shortages = await this.prisma.materialShortage.findMany({ where: { status: 'OPEN' }, select: { shortageNo: true, requirementId: true } });
    for (const i of items) {
      for (const r of i.operation.materialRequirements) {
        const reserved = r2(r.reservations.reduce((n, x) => n + Number(x.reservedQty), 0));
        const req = Number(r.netQty);
        rows.push({
          id: rows.length + 1,
          itemId: i.id,
          itemNo: i.itemNo,
          requirementId: r.id,
          requirementNo: r.requirementNo,
          materialCode: r.material.materialCode,
          requiredQty: req,
          availableQty: reserved,
          result: reserved + 1e-9 >= req ? 'PASS' : 'FAIL',
          shortageNo: shortages.find((s) => s.requirementId === r.id)?.shortageNo ?? null,
        });
      }
    }
    return rows;
  }

  async resourceView() {
    const items = await this.openItems();
    const rows: any[] = [];
    for (const i of items) {
      const c = await this.resourceCheck(i);
      rows.push({
        id: i.id,
        itemNo: i.itemNo,
        resourceType: i.resource?.resourceType ?? '—',
        resourceCode: i.resource?.resourceCode ?? null,
        availability: !i.resource ? 'UNASSIGNED' : c.reason === 'MAINTENANCE' ? 'MAINTENANCE' : c.message.includes('running') ? 'BUSY' : c.message.includes('no shift') ? 'NO_SHIFT' : 'AVAILABLE',
        result: c.result,
        message: c.message,
      });
    }
    return rows;
  }

  async qualityView() {
    const items = await this.openItems();
    const holds = await this.prisma.dispatchHold.findMany({
      where: { workOrderId: { in: [...new Set(items.map((i) => i.operation.workOrder.id))] } },
      orderBy: { id: 'desc' },
    });
    const rows: any[] = [];
    for (const i of items) {
      const mine = holds.filter((h) => h.workOrderId === i.operation.workOrder.id && (h.operationId == null || h.operationId === i.operation.id));
      if (!mine.length) {
        rows.push({ id: `${i.id}-none`, itemNo: i.itemNo, holdId: null, holdType: '—', reference: '—', holdStatus: 'NONE', result: 'PASS' });
      }
      for (const h of mine) {
        rows.push({
          id: `${i.id}-${h.id}`,
          itemNo: i.itemNo,
          holdId: h.id,
          holdNo: h.holdNo,
          holdType: h.holdType,
          reference: h.reference ?? h.holdNo,
          holdStatus: h.status,
          result: h.status === 'OPEN' ? 'FAIL' : 'PASS',
        });
      }
    }
    return rows;
  }
}
