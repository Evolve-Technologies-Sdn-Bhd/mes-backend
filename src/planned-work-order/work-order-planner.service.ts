import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CLOSED_STATUSES } from './planned-work-order.options';

// Turns an engineering configuration, a quantity and a time window into a work
// order's plan: the operations from the routing, what each one needs from the
// routing resources, a first assignment of assets and work centres, and the
// material from the BOM with what can be reserved from stock.
//
// The wizard's Operation Plan and Resource & Material steps show exactly what
// this returns, and saving runs it again — so what was previewed is what gets
// stored.

type Tx = Prisma.TransactionClient | PrismaService;

const MINUTES: Record<string, number> = { SEC: 1 / 60, S: 1 / 60, MIN: 1, HR: 60, H: 60, HOUR: 60, DAY: 1440 };
const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export interface PlannedOperation {
  routingOperationId: number | null;
  sequence: number;
  operationCode: string;
  operationName: string;
  plannedQty: number;
  plannedStart: Date;
  plannedEnd: Date;
}

export interface PlannedResource {
  sequence: number; // the operation it belongs to
  operationName: string;
  resourceType: string;
  requiredResource: string;
  quantity: number;
  duration: number; // hours
  durationUom: 'HOUR';
  equipmentId: number | null;
  orgUnitId: number | null;
  assignedResource: string | null;
  status: 'Available' | 'Conflict' | 'Unassigned';
}

export interface PlannedAssignment {
  sequence: number;
  orgUnitId: number | null;
  equipmentId: number | null;
  employeeId: number | null;
  assignedFrom: Date;
  assignedTo: Date;
  status: string;
}

// One material requirement of the plan. requiredQty is the net (gross +
// scrap); reservedQty is what free stock could cover.
export interface PlannedMaterial {
  materialId: number;
  materialCode: string;
  materialName: string;
  bomComponentCode: string;
  sequence: number | null; // the operation that issues it
  grossQty: number;
  scrapQty: number;
  requiredQty: number;
  reservedQty: number;
  shortageQty: number;
  uomCode: string | null;
  readiness: 'Ready' | 'Shortage';
}

export interface Plan {
  operations: PlannedOperation[];
  resources: PlannedResource[];
  assignments: PlannedAssignment[];
  materials: PlannedMaterial[];
  // Said plainly when the standard times did not fit the window.
  note: string | null;
}

export const materialReadiness = (required: number, reserved: number): 'Ready' | 'Shortage' =>
  reserved + 1e-9 >= required ? 'Ready' : 'Shortage';

@Injectable()
export class WorkOrderPlannerService {
  constructor(private readonly prisma: PrismaService) {}

  async plan(
    input: { configurationId: number; qty: number; start: Date; end: Date; excludeWorkOrderId?: number },
    tx: Tx = this.prisma,
  ): Promise<Plan> {
    const { qty, start, end } = input;
    if (!(qty > 0)) throw new BadRequestException('Planned Quantity must be more than zero.');
    if (!(end > start)) throw new BadRequestException('Planned End has to be after Planned Start.');

    const cfg = await tx.productConfiguration.findUnique({
      where: { id: input.configurationId },
      select: {
        bomRevisionId: true,
        routingRevision: { select: { routingId: true } },
      },
    });
    if (!cfg) throw new BadRequestException('That engineering configuration no longer exists.');

    const ops = cfg.routingRevision
      ? await tx.routingOperation.findMany({
          where: { routingId: cfg.routingRevision.routingId },
          orderBy: { sequence: 'asc' },
          include: {
            standardTime: { include: { timeUom: { select: { uomCode: true } } } },
            resources: {
              orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
              include: {
                equipment: { select: { id: true, equipmentCode: true, organizationUnitId: true } },
                orgUnit: { select: { id: true, unitName: true } },
              },
            },
          },
        })
      : [];

    // ── Schedule ─────────────────────────────────────────────
    // Each operation takes setup + cycle × quantity from its standard time,
    // one after another from the planned start. One with no standard time gets
    // an even share of what the window has left. If the standard times need
    // more than the window, they are compressed to fit and the note says so.
    const minutesOf = (o: (typeof ops)[number]) => {
      const t = o.standardTime;
      if (!t || (t.setupTime == null && t.cycleTime == null)) return null;
      const f = MINUTES[(t.timeUom?.uomCode ?? 'MIN').toUpperCase()] ?? 1;
      return (Number(t.setupTime ?? 0) + Number(t.cycleTime ?? 0) * qty) * f;
    };
    const window = (end.getTime() - start.getTime()) / 60000;
    const std = ops.map(minutesOf);
    const known = std.reduce<number>((n, m) => n + (m ?? 0), 0);
    const unknown = std.filter((m) => m == null).length;
    const share = unknown ? Math.max((window - known) / unknown, 60) : 0;
    let mins = std.map((m) => m ?? share);
    const total = mins.reduce((n, m) => n + m, 0);
    let note: string | null = null;
    if (total > window && total > 0) {
      const f = window / total;
      mins = mins.map((m) => m * f);
      note = `Standard times need ${r2(total / 60)} h but the window is ${r2(window / 60)} h — operations were compressed to fit. Widen the window or split the order further.`;
    }

    // Boundaries land on whole minutes; the last operation ends exactly at the
    // planned end when the plan was compressed to fit.
    const toMinute = (t: number) => Math.round(t / 60000) * 60000;
    let cursor = start.getTime();
    const operations: PlannedOperation[] = ops.map((o, i) => {
      const from = new Date(toMinute(cursor));
      cursor += mins[i] * 60000;
      const last = i === ops.length - 1 && note;
      return {
        routingOperationId: o.id,
        sequence: o.sequence,
        operationCode: o.operationCode,
        operationName: o.operationName,
        plannedQty: qty,
        plannedStart: from,
        plannedEnd: last ? end : new Date(toMinute(cursor)),
      };
    });

    // ── Resources & assignments ──────────────────────────────
    const busy = await this.bookedAssets(tx, input.excludeWorkOrderId);
    const clashes = (equipmentId: number, from: Date, to: Date) =>
      busy.some((b) => b.equipmentId === equipmentId && b.assignedFrom < to && from < b.assignedTo);

    const resources: PlannedResource[] = [];
    const assignments: PlannedAssignment[] = [];
    ops.forEach((o, i) => {
      const op = operations[i];
      const hours = r2(mins[i] / 60);
      for (const r of o.resources) {
        const asset = r.equipment;
        const unit = r.orgUnit;
        const assigned = asset?.equipmentCode ?? unit?.unitName ?? null;
        resources.push({
          sequence: o.sequence,
          operationName: o.operationName,
          resourceType: r.resourceType,
          requiredResource: r.resourceName,
          quantity: Number(r.requiredQuantity ?? 1),
          duration: hours,
          durationUom: 'HOUR',
          equipmentId: asset?.id ?? null,
          orgUnitId: unit?.id ?? null,
          assignedResource: assigned,
          status: asset && clashes(asset.id, op.plannedStart, op.plannedEnd) ? 'Conflict' : assigned ? 'Available' : 'Unassigned',
        });
      }
      // One assignment per operation: the first asset the routing names and
      // the work centre it runs in. People are assigned by the planner later.
      const asset = o.resources.find((r) => r.equipment)?.equipment ?? null;
      const unitId = o.resources.find((r) => r.orgUnit)?.orgUnit?.id ?? asset?.organizationUnitId ?? null;
      assignments.push({
        sequence: o.sequence,
        orgUnitId: unitId,
        equipmentId: asset?.id ?? null,
        employeeId: null,
        assignedFrom: op.plannedStart,
        assignedTo: op.plannedEnd,
        status: asset ? 'Assigned' : 'Planned',
      });
    });

    const materials = cfg.bomRevisionId
      ? await this.materials(tx, cfg.bomRevisionId, qty, ops.map((o) => o.id), input.excludeWorkOrderId)
      : [];

    return { operations, resources, assignments, materials, note };
  }

  // The BOM's stocked materials scaled to the quantity: gross from the BOM,
  // scrap from the BOM's scrap rule, net the two together. Each is tied to the
  // routing operation that issues it, and shows what free stock — on hand
  // less every other active reservation — could cover. Components that are
  // not stocked materials (sub-assemblies, bought-in parts) are left out.
  async materials(
    tx: Tx,
    bomRevisionId: number,
    qty: number,
    routingOperationIds: number[] = [],
    excludeWorkOrderId?: number,
  ): Promise<PlannedMaterial[]> {
    const rev = await tx.productBomRevision.findUnique({
      where: { id: bomRevisionId },
      select: {
        baseQuantity: true,
        bom: { select: { bomCode: true } },
        components: {
          where: { materialId: { not: null } },
          orderBy: { sequence: 'asc' },
          include: {
            material: { select: { id: true, materialCode: true, materialName: true, quantity: true } },
            uom: { select: { uomCode: true } },
            scrap: true,
          },
        },
      },
    });
    if (!rev) return [];
    const base = Number(rev.baseQuantity) || 1;

    // Which operation issues which material, from the routing.
    const issued = routingOperationIds.length
      ? await tx.routingMaterial.findMany({
          where: { operationId: { in: routingOperationIds } },
          select: { materialId: true, operation: { select: { sequence: true } } },
        })
      : [];
    const issuedAt = new Map(issued.map((m) => [m.materialId, m.operation.sequence]));

    // Stock already held by others. A replan gives this work order's own holds
    // back first, so they don't count against it.
    const held = await tx.materialReservation.groupBy({
      by: ['materialId'],
      where: {
        status: 'RESERVED',
        ...(excludeWorkOrderId ? { NOT: { requirement: { workOrderId: excludeWorkOrderId } } } : {}),
      },
      _sum: { reservedQty: true },
    });
    const taken = new Map(held.map((h) => [h.materialId, Number(h._sum.reservedQty ?? 0)]));

    return rev.components.map((c) => {
      const m = c.material!;
      const gross = r4((Number(c.requiredQuantity) * qty) / base);
      const s = c.scrap;
      const scrap = !s
        ? 0
        : s.scrapMethod === 'FIXED_QUANTITY'
          ? r4((Number(s.fixedScrapQuantity ?? 0) * qty) / base)
          : r4((gross * Number(s.scrapPercentage ?? 0)) / 100);
      const net = r4(gross + scrap);
      const free = Math.max(0, Number(m.quantity ?? 0) - (taken.get(m.id) ?? 0));
      const reserved = r4(Math.min(net, free));
      // Later lines of the same material draw from what is left.
      taken.set(m.id, (taken.get(m.id) ?? 0) + reserved);
      return {
        materialId: m.id,
        materialCode: m.materialCode,
        materialName: m.materialName,
        bomComponentCode: `${rev.bom.bomCode}/${c.sequence}`,
        sequence: issuedAt.get(m.id) ?? null,
        grossQty: gross,
        scrapQty: scrap,
        requiredQty: net,
        reservedQty: reserved,
        shortageQty: r4(net - reserved),
        uomCode: c.uom?.uomCode ?? null,
        readiness: materialReadiness(net, reserved),
      };
    });
  }

  // Assets already booked by other open work orders.
  async bookedAssets(tx: Tx, excludeWorkOrderId?: number) {
    return tx.plannedWorkOrderAssignment.findMany({
      where: {
        equipmentId: { not: null },
        status: { not: 'Completed' },
        workOrder: { status: { notIn: CLOSED_STATUSES } },
        ...(excludeWorkOrderId ? { workOrderId: { not: excludeWorkOrderId } } : {}),
      },
      select: { equipmentId: true, assignedFrom: true, assignedTo: true, workOrder: { select: { workOrderNo: true } } },
    });
  }
}
