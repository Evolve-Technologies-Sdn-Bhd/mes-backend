import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { WorkOrderPlannerService, materialReadiness, type Plan } from './work-order-planner.service';
import { MaterialReadinessService } from '../material-planning/material-readiness.service';
import {
  ASSET_RESOURCE_TYPES,
  canTransition,
  CLOSED_STATUSES,
  EDITABLE_STATUSES,
  ORDERABLE_PO_STATUSES,
  typeFromOrderType,
  type ValidationIssue,
} from './planned-work-order.options';

// Work Order — the planning-side work order, cut from an approved production
// order.
//
// Two rules hold it together. RELEASE CHECKS: before anyone approves a work
// order the system confirms it is active, has an operation plan, has its
// machines assigned without clashes, and has its material reserved — and
// refuses with the list of what is missing. ROLL-UP: the floor reports on
// operations, and the work order and its production order follow — the first
// operation started puts both into production, the last one finished
// completes them.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

export const CODES: Record<string, string> = {
  planned_work_orders_work_order_no_key: 'that Work Order No',
  planned_work_orders_production_order_id_split_seq_key: 'that split sequence',
  planned_work_order_operations_work_order_id_sequence_key: 'that operation sequence on this work order',
};

const unitPick = { select: { id: true, unitCode: true, unitName: true } };
const woPick = { select: { id: true, workOrderNo: true, status: true } };

type Tx = Prisma.TransactionClient | PrismaService;
export const SYSTEM = 'System';

@Injectable()
export class PlannedWorkOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planner: WorkOrderPlannerService,
    // Material requirements, reservations and readiness belong to Material
    // Planning; the work order asks it rather than keeping its own copy.
    private readonly readiness: MaterialReadinessService,
  ) {}

  // ── Numbering ──────────────────────────────────────────────
  async nextNumber(tx: Tx = this.prisma): Promise<string> {
    const start = `WO-${new Date().getFullYear()}-`;
    const last = await tx.plannedWorkOrder.findFirst({
      where: { workOrderNo: { startsWith: start } },
      orderBy: { workOrderNo: 'desc' },
    });
    const n = last ? parseInt(last.workOrderNo.slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  // ── Reads ──────────────────────────────────────────────────
  async workOrders(productionOrderId?: number) {
    const rows = await this.prisma.plannedWorkOrder.findMany({
      where: productionOrderId ? { productionOrderId } : undefined,
      orderBy: { workOrderNo: 'desc' },
      include: {
        productionOrder: { select: { id: true, orderNo: true, status: true } },
        product: { select: { id: true, productCode: true, productName: true } },
        plant: unitPick,
        line: unitPick,
        uom: { select: { id: true, uomCode: true } },
        _count: { select: { operations: true } },
      },
    });
    return rows.map((w) => ({
      ...w,
      productLabel: `${w.product.productCode} ${w.product.productName}`,
      qtyLabel: `${Number(w.plannedQty).toLocaleString('en-US')} ${w.uom.uomCode}`,
    }));
  }

  workOrder(id: number) {
    return this.prisma.plannedWorkOrder.findUniqueOrThrow({
      where: { id },
      include: {
        productionOrder: { select: { id: true, orderNo: true, status: true } },
        operations: { orderBy: { sequence: 'asc' } },
      },
    });
  }

  async operations(workOrderId?: number) {
    return this.prisma.plannedWorkOrderOperation.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: [{ workOrderId: 'desc' }, { sequence: 'asc' }],
      include: { workOrder: woPick },
    });
  }

  resources(workOrderId?: number) {
    return this.prisma.plannedWorkOrderResource.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: [{ workOrderId: 'desc' }, { operation: { sequence: 'asc' } }, { id: 'asc' }],
      include: { workOrder: woPick, operation: { select: { id: true, sequence: true, operationName: true } } },
    });
  }

  async assignments(workOrderId?: number) {
    const rows = await this.prisma.plannedWorkOrderAssignment.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: [{ workOrderId: 'desc' }, { operation: { sequence: 'asc' } }, { id: 'asc' }],
      include: {
        workOrder: woPick,
        operation: { select: { id: true, sequence: true, operationName: true } },
        orgUnit: unitPick,
        equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
        employee: { select: { id: true, fullName: true, employeeNo: true } },
      },
    });
    // People are shown by employee number where they have one, by name where
    // they don't.
    return rows.map((a) => ({ ...a, employeeLabel: a.employee ? (a.employee.employeeNo ?? a.employee.fullName) : null }));
  }

  // The work order's material requirements, with what is reserved for each.
  // Ready means its own reservations cover the net requirement.
  async materials(workOrderId?: number) {
    const rows = await this.prisma.materialRequirement.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: [{ workOrderId: 'desc' }, { id: 'asc' }],
      include: {
        workOrder: woPick,
        material: { select: { id: true, materialCode: true, materialName: true } },
        reservations: { where: { status: 'RESERVED' }, select: { reservedQty: true } },
      },
    });
    return rows.map((m) => {
      const required = Number(m.netQty);
      const reserved = Math.round(m.reservations.reduce((n, r) => n + Number(r.reservedQty), 0) * 10000) / 10000;
      return {
        id: m.id,
        workOrderId: m.workOrderId,
        workOrder: m.workOrder,
        requirementNo: m.requirementNo,
        materialId: m.materialId,
        materialCode: m.material.materialCode,
        materialName: m.material.materialName,
        requiredQty: required,
        reservedQty: reserved,
        shortageQty: Math.max(0, Math.round((required - reserved) * 10000) / 10000),
        uomCode: m.uomCode,
        readiness: materialReadiness(required, reserved),
        planningReadiness: m.readiness,
      };
    });
  }

  history(workOrderId?: number) {
    return this.prisma.plannedWorkOrderHistory.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      take: 500,
      include: { workOrder: woPick },
    });
  }

  // ── Plan preview ───────────────────────────────────────────
  // What the wizard's Operation Plan and Resource & Material steps show.
  preview(d: any) {
    if (!d.configurationId) throw new BadRequestException('Pick the engineering configuration first.');
    return this.planner.plan({
      configurationId: Number(d.configurationId),
      qty: Number(d.plannedQty),
      start: new Date(d.plannedStart),
      end: new Date(d.plannedEnd),
      excludeWorkOrderId: d.workOrderId ? Number(d.workOrderId) : undefined,
    });
  }

  // ── Create ─────────────────────────────────────────────────
  async create(d: any) {
    const header = await this.headerData(d);
    const po = await this.orderablePo(d.productionOrderId);
    await this.assertWithinPo(po, header.plannedQty);
    const plan = await this.planner.plan({
      configurationId: header.configurationId!,
      qty: header.plannedQty,
      start: header.plannedStart,
      end: header.plannedEnd,
    });

    return unique('work order', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const last = await tx.plannedWorkOrder.findFirst({ where: { productionOrderId: po.id }, orderBy: { splitSeq: 'desc' } });
        const wo = await tx.plannedWorkOrder.create({
          data: {
            workOrderNo: trim(d.workOrderNo) || (await this.nextNumber(tx)),
            productionOrderId: po.id,
            splitSeq: (last?.splitSeq ?? 0) + 1,
            splitReason: trim(d.splitReason) || 'Capacity',
            ...header,
            status: 'Planned',
            createdBy: d.createdBy ?? null,
          } as never,
        });
        await this.storePlan(tx, wo.id, plan);
        // Saving the plan is what makes it Planned, the way the history reads.
        await tx.plannedWorkOrderHistory.create({
          data: { workOrderId: wo.id, previousStatus: 'Draft', newStatus: 'Planned', reason: 'Work Order created', changedBy: d.createdBy ?? null },
        });
        return wo;
      }),
    );
  }

  // A work order straight from a production order — its split tab and its
  // release both come through here. Everything not given comes from the order.
  async createFromProductionOrder(productionOrderId: number, qty: number, reason: string, by?: string | null, tx?: Tx) {
    const po = await this.prisma.productionOrder.findUniqueOrThrow({
      where: { id: productionOrderId },
      include: { locations: { orderBy: [{ isPreferred: 'desc' }, { id: 'asc' }], take: 1 } },
    });
    const loc = po.locations[0];
    if (!loc) throw new BadRequestException(`${po.orderNo} has no production location to plan on.`);
    if (!po.configurationId) throw new BadRequestException(`${po.orderNo} has no engineering configuration.`);
    const body = {
      productionOrderId,
      splitReason: reason,
      workOrderType: typeFromOrderType(po.orderType),
      priority: po.priority,
      isActive: true,
      productId: po.productId,
      plantId: loc.plantId,
      lineId: loc.lineId,
      configurationId: po.configurationId,
      plannedQty: qty,
      uomId: po.uomId,
      plannedStart: po.requestedStart,
      plannedEnd: po.requestedEnd,
      createdBy: by ?? null,
    };
    if (!tx) return this.create(body);
    // Inside a caller's transaction (a release): same steps, same client.
    const header = await this.headerData(body, tx);
    const plan = await this.planner.plan(
      { configurationId: header.configurationId!, qty: header.plannedQty, start: header.plannedStart, end: header.plannedEnd },
      tx,
    );
    const last = await tx.plannedWorkOrder.findFirst({ where: { productionOrderId }, orderBy: { splitSeq: 'desc' } });
    const wo = await tx.plannedWorkOrder.create({
      data: {
        workOrderNo: await this.nextNumber(tx),
        productionOrderId,
        splitSeq: (last?.splitSeq ?? 0) + 1,
        splitReason: reason,
        ...header,
        status: 'Planned',
        createdBy: by ?? null,
      } as never,
    });
    await this.storePlan(tx, wo.id, plan);
    await tx.plannedWorkOrderHistory.create({
      data: { workOrderId: wo.id, previousStatus: 'Draft', newStatus: 'Planned', reason: 'Work Order created', changedBy: by ?? null },
    });
    return wo;
  }

  // ── Edit ───────────────────────────────────────────────────
  // Changing what is made, how many, or when, means a new plan: operations,
  // requirements, assignments and reservations are generated again.
  async update(id: number, d: any) {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({ where: { id } });
    this.assertEditable(wo);
    const header = await this.headerData({ ...wo, ...d });
    const po = await this.prisma.productionOrder.findUniqueOrThrow({ where: { id: wo.productionOrderId } });
    await this.assertWithinPo(po, header.plannedQty, id);

    const replan =
      header.configurationId !== wo.configurationId ||
      header.plannedQty !== Number(wo.plannedQty) ||
      header.plannedStart.getTime() !== wo.plannedStart.getTime() ||
      header.plannedEnd.getTime() !== wo.plannedEnd.getTime();
    const plan = replan
      ? await this.planner.plan({
          configurationId: header.configurationId!,
          qty: header.plannedQty,
          start: header.plannedStart,
          end: header.plannedEnd,
          excludeWorkOrderId: id,
        })
      : null;

    return unique('work order', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.plannedWorkOrder.update({
          where: { id },
          data: {
            ...(trim(d.workOrderNo) ? { workOrderNo: trim(d.workOrderNo) } : {}),
            ...(trim(d.splitReason) ? { splitReason: trim(d.splitReason) } : {}),
            ...header,
          } as never,
        });
        if (plan) {
          // The old plan's holds go back before the new plan reserves.
          const freed = await this.readiness.releaseForWorkOrder(tx, id, 'CANCELLED', d.changedBy);
          await tx.materialRequirement.deleteMany({ where: { workOrderId: id } });
          await tx.plannedWorkOrderOperation.deleteMany({ where: { workOrderId: id } });
          await this.storePlan(tx, id, plan, d.changedBy);
          for (const m of freed) await this.readiness.refreshMaterial(tx, m, d.changedBy);
        }
        return updated;
      }),
    );
  }

  async remove(id: number) {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({ where: { id } });
    if (![...EDITABLE_STATUSES, 'Cancelled'].includes(wo.status)) {
      throw new BadRequestException(`${wo.workOrderNo} is ${wo.status} — cancel it instead, so the record stays.`);
    }
    return this.prisma.$transaction(async (tx) => {
      const freed = await this.readiness.releaseForWorkOrder(tx, id, 'CANCELLED');
      const row = await tx.plannedWorkOrder.delete({ where: { id } });
      for (const m of freed) await this.readiness.refreshMaterial(tx, m);
      return row;
    });
  }

  assertEditable(wo: { workOrderNo: string; status: string }) {
    if (!EDITABLE_STATUSES.includes(wo.status)) {
      throw new BadRequestException(`${wo.workOrderNo} is ${wo.status} — return it to Draft before changing its plan.`);
    }
  }

  private async orderablePo(id: any) {
    const po = await this.prisma.productionOrder.findUnique({ where: { id: Number(id) || 0 } });
    if (!po) throw new BadRequestException('Pick the production order this work order belongs to.');
    if (!ORDERABLE_PO_STATUSES.includes(po.status)) {
      throw new BadRequestException(`${po.orderNo} is ${po.status} — work orders can only be cut from an approved production order.`);
    }
    return po;
  }

  // The work orders of one production order may not ask for more than it is
  // allowed to make.
  private async assertWithinPo(
    po: { id: number; orderNo: string; plannedQty: any; maxCompletionQty: any },
    qty: number,
    exceptId?: number,
  ) {
    const others = await this.prisma.plannedWorkOrder.findMany({
      where: { productionOrderId: po.id, status: { not: 'Cancelled' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { plannedQty: true },
    });
    const used = others.reduce((n, w) => n + Number(w.plannedQty), 0);
    const cap = Number(po.maxCompletionQty ?? po.plannedQty);
    if (used + qty > cap + 1e-9) {
      throw new BadRequestException(
        `Work orders on ${po.orderNo} would total ${used + qty}, over the ${cap} it may make (${Math.max(0, cap - used)} left).`,
      );
    }
  }

  private async headerData(d: any, tx: Tx = this.prisma) {
    const missing = [
      ['workOrderType', 'Work Order Type'],
      ['priority', 'Priority'],
      ['productId', 'Product'],
      ['plantId', 'Plant'],
      ['lineId', 'Production Line'],
      ['configurationId', 'Configuration'],
      ['plannedQty', 'Planned Quantity'],
      ['uomId', 'Unit of Measurement'],
      ['plannedStart', 'Planned Start Date'],
      ['plannedEnd', 'Planned End Date'],
    ].find(([k]) => d[k] === null || d[k] === undefined || d[k] === '');
    if (missing) throw new BadRequestException(`${missing[1]} is required.`);

    const qty = Number(d.plannedQty);
    if (!(qty > 0)) throw new BadRequestException('Planned Quantity must be more than zero.');
    const start = new Date(d.plannedStart);
    const end = new Date(d.plannedEnd);
    if (!(end > start)) throw new BadRequestException('Planned End Date has to be after Planned Start Date.');

    const cfg = await tx.productConfiguration.findUnique({
      where: { id: Number(d.configurationId) },
      include: {
        revision: { select: { productId: true, revisionNo: true } },
        bomRevision: { select: { revisionNo: true, bom: { select: { bomCode: true } } } },
        routingRevision: { select: { revisionNo: true, routing: { select: { routingCode: true } } } },
        recipeRevision: { select: { revisionNo: true, recipe: { select: { recipeCode: true } } } },
      },
    });
    if (!cfg) throw new BadRequestException('That engineering configuration no longer exists.');
    if (cfg.revision.productId !== Number(d.productId)) {
      throw new BadRequestException(`${cfg.configurationCode} belongs to a different product.`);
    }

    // The line has to be in the plant — through its area.
    const line = await tx.organizationUnit.findUnique({
      where: { id: Number(d.lineId) },
      select: { unitName: true, parent: { select: { id: true, parentId: true } } },
    });
    if (!line) throw new BadRequestException('That production line no longer exists.');
    if (line.parent?.id !== Number(d.plantId) && line.parent?.parentId !== Number(d.plantId)) {
      throw new BadRequestException(`${line.unitName} is not in that plant.`);
    }

    return {
      workOrderType: d.workOrderType,
      priority: d.priority,
      isActive: d.isActive !== false,
      productId: Number(d.productId),
      plantId: Number(d.plantId),
      lineId: Number(d.lineId),
      configurationId: cfg.id,
      configurationCode: cfg.configurationCode,
      engineeringRevision: cfg.revision.revisionNo,
      bomRevision: cfg.bomRevision ? `${cfg.bomRevision.bom.bomCode} ${cfg.bomRevision.revisionNo}` : null,
      routingRevision: cfg.routingRevision ? `${cfg.routingRevision.routing.routingCode} ${cfg.routingRevision.revisionNo}` : null,
      recipeRevision: cfg.recipeRevision ? `${cfg.recipeRevision.recipe.recipeCode} ${cfg.recipeRevision.revisionNo}` : null,
      plannedQty: qty,
      uomId: Number(d.uomId),
      plannedStart: start,
      plannedEnd: end,
    };
  }

  private async storePlan(tx: Tx, workOrderId: number, plan: Plan, by?: string | null) {
    const opIds = new Map<number, number>();
    for (const o of plan.operations) {
      const row = await tx.plannedWorkOrderOperation.create({ data: { ...o, workOrderId } });
      opIds.set(o.sequence, row.id);
    }
    for (const r of plan.resources) {
      await tx.plannedWorkOrderResource.create({
        data: {
          workOrderId,
          operationId: opIds.get(r.sequence)!,
          resourceType: r.resourceType,
          requiredResource: r.requiredResource,
          quantity: r.quantity,
          duration: r.duration,
          durationUom: r.durationUom,
        },
      });
    }
    for (const a of plan.assignments) {
      const { sequence, ...rest } = a;
      await tx.plannedWorkOrderAssignment.create({ data: { ...rest, workOrderId, operationId: opIds.get(sequence)! } });
    }
    await this.storeRequirements(
      tx,
      workOrderId,
      plan.materials,
      plan.operations.map((o) => ({ id: opIds.get(o.sequence)!, sequence: o.sequence, plannedStart: o.plannedStart })),
      by,
    );
  }

  // Each BOM material becomes a material requirement, needed when the
  // operation that issues it starts (or the first operation). Free stock is
  // reserved toward it, and its readiness is worked out by Material Planning.
  private async storeRequirements(
    tx: Tx,
    workOrderId: number,
    materials: Plan['materials'],
    operations: { id: number; sequence: number; plannedStart: Date }[],
    by?: string | null,
  ) {
    const wo = await tx.plannedWorkOrder.findUniqueOrThrow({
      where: { id: workOrderId },
      select: { bomRevision: true, plannedStart: true },
    });
    const first = operations[0];
    for (const m of materials) {
      const op = operations.find((o) => o.sequence === m.sequence) ?? first;
      const req = await tx.materialRequirement.create({
        data: {
          requirementNo: await this.readiness.nextNo(tx, 'materialRequirement', 'requirementNo', 'MR'),
          workOrderId,
          operationId: op?.id ?? null,
          materialId: m.materialId,
          bomRevision: wo.bomRevision,
          bomComponentCode: m.bomComponentCode,
          grossQty: m.grossQty,
          scrapQty: m.scrapQty,
          netQty: m.requiredQty,
          uomCode: m.uomCode,
          requirementDate: op?.plannedStart ?? wo.plannedStart,
        },
      });
      await this.readiness.reserveShortfall(tx, req.id, by);
      await this.readiness.refresh(tx, req.id, by);
    }
  }

  // Stock moves: this reserves whatever free stock can now cover, earliest
  // requirement first, and checks readiness again.
  async recheckMaterials(id: number, by?: string | null) {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({
      where: { id },
      include: {
        configuration: { select: { bomRevisionId: true } },
        operations: {
          orderBy: { sequence: 'asc' },
          select: { id: true, sequence: true, plannedStart: true, routingOperationId: true },
        },
        _count: { select: { materialRequirements: true } },
      },
    });
    if (CLOSED_STATUSES.includes(wo.status)) throw new BadRequestException(`${wo.workOrderNo} is ${wo.status}.`);
    // A work order with no requirements (planned before Material Planning, or
    // whose lines were lost) gets them generated from its BOM now.
    if (!wo._count.materialRequirements && wo.configuration?.bomRevisionId) {
      const materials = await this.planner.materials(
        this.prisma,
        wo.configuration.bomRevisionId,
        Number(wo.plannedQty),
        wo.operations.map((o) => o.routingOperationId).filter((x): x is number => x != null),
        id,
      );
      await this.prisma.$transaction((tx) => this.storeRequirements(tx, id, materials, wo.operations, by));
      return this.materials(id);
    }
    const reqs = await this.prisma.materialRequirement.findMany({
      where: { workOrderId: id },
      orderBy: { requirementDate: 'asc' },
      select: { id: true },
    });
    await this.prisma.$transaction(async (tx) => {
      for (const r of reqs) {
        await this.readiness.reserveShortfall(tx, r.id, by);
        await this.readiness.refresh(tx, r.id, by);
      }
    });
    return this.materials(id);
  }

  // ── Release checks ─────────────────────────────────────────
  async validate(id: number): Promise<{ ok: boolean; issues: ValidationIssue[] }> {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({
      where: { id },
      include: {
        productionOrder: { select: { orderNo: true, status: true } },
        operations: { select: { id: true, operationName: true } },
        resources: { select: { operationId: true, resourceType: true, requiredResource: true } },
        assignments: { select: { operationId: true, equipmentId: true, assignedFrom: true, assignedTo: true } },
      },
    });
    const issues: ValidationIssue[] = [];
    const add = (check: string, ok: boolean, message: string) => issues.push({ check, ok, message });

    // 1. Not on hold.
    add('active', wo.isActive, wo.isActive ? 'Work order is active.' : 'Work order is on hold.');

    // 2. Its production order still stands.
    const poOk = ORDERABLE_PO_STATUSES.includes(wo.productionOrder.status);
    add('production-order', poOk, poOk ? `${wo.productionOrder.orderNo} is ${wo.productionOrder.status}.` : `${wo.productionOrder.orderNo} is ${wo.productionOrder.status}.`);

    // 3. There is something to do.
    add('operations', wo.operations.length > 0, wo.operations.length ? `${wo.operations.length} operation(s) planned.` : 'No operations are planned.');

    // 4. Every machine, tool or piece of equipment the routing asks for has an
    //    asset on that operation.
    const opName = new Map(wo.operations.map((o) => [o.id, o.operationName]));
    const missingAsset = wo.resources.filter(
      (r) => ASSET_RESOURCE_TYPES.includes(r.resourceType) && !wo.assignments.some((a) => a.operationId === r.operationId && a.equipmentId),
    );
    add(
      'resources',
      missingAsset.length === 0,
      missingAsset.length
        ? `No asset assigned for ${missingAsset.map((r) => `${r.requiredResource} (${opName.get(r.operationId)})`).join(', ')}.`
        : 'Required assets are assigned.',
    );

    // 5. No asset is booked twice.
    const busy = await this.planner.bookedAssets(this.prisma, id);
    const clash = wo.assignments.find((a) =>
      busy.some((b) => a.equipmentId && b.equipmentId === a.equipmentId && b.assignedFrom < a.assignedTo && a.assignedFrom < b.assignedTo),
    );
    const clashWith = clash && busy.find((b) => b.equipmentId === clash.equipmentId && b.assignedFrom < clash.assignedTo && clash.assignedFrom < b.assignedTo);
    add('conflicts', !clash, clash ? `An asset on ${opName.get(clash.operationId)} is already booked by ${clashWith?.workOrder.workOrderNo}.` : 'No asset clashes with another work order.');

    // 6. The material is there.
    const short = (await this.materials(id)).filter((m) => m.readiness === 'Shortage');
    add(
      'materials',
      short.length === 0,
      short.length ? `Short of ${short.map((m) => `${m.materialName} (${m.shortageQty} ${m.uomCode ?? ''})`.trim()).join(', ')}.` : 'Material is reserved.',
    );

    return { ok: issues.every((i) => i.ok), issues };
  }

  // ── Status workflow ────────────────────────────────────────
  async changeStatus(id: number, next: string, by?: string, reason?: string) {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({
      where: { id },
      include: { productionOrder: { select: { orderNo: true, status: true } } },
    });
    if (wo.status === next) throw new BadRequestException(`${wo.workOrderNo} is already ${next}.`);
    if (!canTransition(wo.status, next)) {
      throw new BadRequestException(`A ${wo.status} work order cannot go straight to ${next}.`);
    }

    // Submitting runs the release checks; a pass goes straight on to approval.
    if (next === 'Validation') {
      const { ok, issues } = await this.validate(id);
      if (!ok) {
        const failed = issues.filter((i) => !i.ok);
        throw new BadRequestException({
          message: `Release checks failed — ${failed.map((i) => i.message).join(' ')}`,
          issues: failed,
        });
      }
      await this.setStatus(this.prisma, id, wo.status, 'Validation', by, reason || 'Submitted for validation');
      return this.setStatus(this.prisma, id, 'Validation', 'Pending Approval', SYSTEM, 'Release checks passed');
    }
    if (next === 'Released' && !['Released', 'In Production'].includes(wo.productionOrder.status)) {
      throw new BadRequestException(`Release ${wo.productionOrder.orderNo} first — it is ${wo.productionOrder.status}.`);
    }
    if (['Released', 'In Production'].includes(next) && !wo.isActive) {
      throw new BadRequestException(`${wo.workOrderNo} is on hold.`);
    }

    const updated = await this.setStatus(this.prisma, id, wo.status, next, by, reason);
    if (next === 'Cancelled') {
      // Nothing more is done under it, and its machines are free again.
      await this.prisma.plannedWorkOrderAssignment.updateMany({ where: { workOrderId: id }, data: { status: 'Completed' } });
    }
    await this.syncProductionOrder(wo.productionOrderId, by);
    return updated;
  }

  async setStatus(tx: Tx, id: number, from: string, to: string, by?: string | null, reason?: string | null) {
    const updated = await tx.plannedWorkOrder.update({ where: { id }, data: { status: to } });
    await tx.plannedWorkOrderHistory.create({
      data: { workOrderId: id, previousStatus: from, newStatus: to, changedBy: by || null, reason: reason || null },
    });
    // A finished or cancelled work order no longer holds stock; what it frees
    // is offered to everyone else waiting on that material.
    if (CLOSED_STATUSES.includes(to)) {
      const freed = await this.readiness.releaseForWorkOrder(tx, id, 'RELEASED', by);
      for (const m of freed) await this.readiness.refreshMaterial(tx, m, by);
    }
    return updated;
  }

  // ── Roll-up ────────────────────────────────────────────────
  // The floor reports on operations; the work order follows them.
  async syncFromOperations(workOrderId: number, by?: string | null) {
    const wo = await this.prisma.plannedWorkOrder.findUniqueOrThrow({
      where: { id: workOrderId },
      include: { operations: { select: { status: true } } },
    });
    const started = wo.operations.some((o) => o.status !== 'Planned');
    const done = wo.operations.length > 0 && wo.operations.every((o) => ['Completed', 'Skipped'].includes(o.status));
    let status = wo.status;
    if (status === 'Released' && started) {
      await this.setStatus(this.prisma, workOrderId, status, 'In Production', by, 'First operation started');
      status = 'In Production';
    }
    if (status === 'In Production' && done) {
      await this.setStatus(this.prisma, workOrderId, status, 'Completed', by, 'All operations completed');
      await this.prisma.plannedWorkOrderAssignment.updateMany({ where: { workOrderId }, data: { status: 'Completed' } });
    }
    await this.syncProductionOrder(wo.productionOrderId, by);
  }

  // …and the production order follows its work orders.
  async syncProductionOrder(productionOrderId: number, by?: string | null) {
    const po = await this.prisma.productionOrder.findUniqueOrThrow({
      where: { id: productionOrderId },
      include: { workOrders: { select: { status: true } } },
    });
    const live = po.workOrders.filter((w) => w.status !== 'Cancelled');
    const record = (from: string, to: string, why: string) =>
      this.prisma.$transaction([
        this.prisma.productionOrder.update({ where: { id: po.id }, data: { status: to } }),
        this.prisma.productionOrderHistory.create({
          data: { orderId: po.id, previousStatus: from, newStatus: to, reason: why, changedBy: by || SYSTEM },
        }),
      ]);
    let status = po.status;
    if (status === 'Released' && live.some((w) => ['In Production', 'Completed'].includes(w.status))) {
      await record(status, 'In Production', 'First work order started');
      status = 'In Production';
    }
    if (status === 'In Production' && live.length && live.every((w) => w.status === 'Completed')) {
      await record(status, 'Completed', 'All work orders completed');
    }
  }
}
