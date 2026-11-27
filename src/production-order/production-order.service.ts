import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { PRODUCIBLE_PRODUCT_STATUSES } from '../product/product-management.options';
import { PlannedWorkOrderService } from '../planned-work-order/planned-work-order.service';
import {
  canTransition,
  EDITABLE_STATUSES,
  sourceLabel,
  type ValidationIssue,
} from './production-order.options';

// Production Order — the order header, the Add Production Order wizard, the
// per-tab reads and the status workflow.
//
// The rule that matters is VALIDATION. Submitting an order runs the checks a
// planner would otherwise do by eye — is the product producible, is it built
// to a released engineering revision, do the quantities and dates make sense,
// is there somewhere to make it — and refuses with the list of what failed.
// An order that passes moves on to review by itself, so nobody reviews an order
// the system already knows is wrong.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export const CODES: Record<string, string> = {
  production_orders_order_no_key: 'that Production Order No',
  production_order_locations_order_id_line_id_key: 'that production line on this order',
  production_order_dependencies_order_id_predecessor_id_key: 'that predecessor order',
};

const unitPick = { select: { id: true, unitCode: true, unitName: true } };
const orderPick = { select: { id: true, orderNo: true, status: true } };

type Tx = Prisma.TransactionClient | PrismaService;
export const SYSTEM = 'System';

@Injectable()
export class ProductionOrderService {
  constructor(
    private readonly prisma: PrismaService,
    // An order's splits are its work orders, cut and released through the same
    // code the Work Order page uses.
    private readonly workOrders: PlannedWorkOrderService,
  ) {}

  // ── Numbering ──────────────────────────────────────────────
  async nextNumber(prefix: 'PO', tx: Tx = this.prisma): Promise<string> {
    const start = `${prefix}-${new Date().getFullYear()}-`;
    const last = (await tx.productionOrder.findFirst({ where: { orderNo: { startsWith: start } }, orderBy: { orderNo: 'desc' } }))?.orderNo;
    const n = last ? parseInt(last.slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  async nextNumbers() {
    const [orderNo, workOrderNo] = await Promise.all([this.nextNumber('PO'), this.workOrders.nextNumber()]);
    return { orderNo, workOrderNo };
  }

  // ── Reads ──────────────────────────────────────────────────
  async orders() {
    const rows = await this.prisma.productionOrder.findMany({
      orderBy: { orderNo: 'desc' },
      include: {
        product: { select: { id: true, productCode: true, productName: true, status: true } },
        uom: { select: { id: true, uomCode: true, symbol: true } },
        locations: {
          orderBy: [{ isPreferred: 'desc' }, { id: 'asc' }],
          include: { plant: unitPick, area: unitPick, line: unitPick },
        },
        sources: { orderBy: { id: 'asc' } },
        _count: { select: { workOrders: true, dependencies: true } },
      },
    });
    // Plant, Line and Source on the list are read from the rows below the order
    // — the preferred location and the first source — never stored twice.
    return rows.map((o) => {
      const loc = o.locations[0] ?? null;
      return {
        ...o,
        productLabel: `${o.product.productCode} ${o.product.productName}`,
        plant: loc?.plant ?? null,
        line: loc?.line ?? null,
        qtyLabel: `${Number(o.plannedQty).toLocaleString('en-US')} ${o.uom.uomCode}`,
        sourceLabel: sourceLabel(o.sources[0]?.sourceType),
      };
    });
  }

  order(id: number) {
    return this.prisma.productionOrder.findUniqueOrThrow({
      where: { id },
      include: {
        product: { select: { id: true, productCode: true, productName: true } },
        uom: { select: { id: true, uomCode: true } },
        locations: { orderBy: [{ isPreferred: 'desc' }, { id: 'asc' }] },
        sources: { orderBy: { id: 'asc' } },
        dependencies: { orderBy: { id: 'asc' } },
      },
    });
  }

  locations(orderId?: number) {
    return this.prisma.productionOrderLocation.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ orderId: 'desc' }, { isPreferred: 'desc' }, { id: 'asc' }],
      include: { order: orderPick, plant: unitPick, area: unitPick, line: unitPick },
    });
  }

  sources(orderId?: number) {
    return this.prisma.productionOrderSource.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ orderId: 'desc' }, { id: 'asc' }],
      include: { order: orderPick },
    });
  }

  dependencies(orderId?: number) {
    return this.prisma.productionOrderDependency.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ orderId: 'desc' }, { id: 'asc' }],
      include: { order: orderPick, predecessor: orderPick },
    });
  }

  // The Split tab is the order's work orders, read in the shape it shows.
  async splits(orderId?: number) {
    const rows = await this.prisma.plannedWorkOrder.findMany({
      where: orderId ? { productionOrderId: orderId } : undefined,
      orderBy: [{ productionOrderId: 'desc' }, { splitSeq: 'asc' }],
      include: { productionOrder: { select: { id: true, orderNo: true, status: true } }, uom: { select: { uomCode: true } } },
    });
    return rows.map((w) => ({
      id: w.id,
      orderId: w.productionOrderId,
      order: { ...w.productionOrder, uom: w.uom },
      splitSeq: w.splitSeq,
      workOrderNo: w.workOrderNo,
      splitQty: w.plannedQty,
      reason: w.splitReason,
      status: w.status,
    }));
  }

  history(orderId?: number) {
    return this.prisma.productionOrderHistory.findMany({
      where: orderId ? { orderId } : undefined,
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      take: 500,
      include: { order: orderPick },
    });
  }

  // ── Guards ─────────────────────────────────────────────────
  async assertEditable(orderId: number, tx: Tx = this.prisma) {
    const o = await tx.productionOrder.findUnique({ where: { id: orderId }, select: { orderNo: true, status: true } });
    if (!o) throw new BadRequestException('That production order no longer exists.');
    if (!EDITABLE_STATUSES.includes(o.status)) {
      throw new BadRequestException(`${o.orderNo} is ${o.status} — return it to Draft before changing it.`);
    }
  }

  // ── Wizard: create ─────────────────────────────────────────
  // All six steps arrive together and are saved together.
  async create(d: any) {
    const header = await this.headerData(d);
    const location = this.locationData(d.location);
    const source = this.sourceData(d.source);
    if (!location) throw new BadRequestException('Pick the plant, area and production line.');
    if (!source) throw new BadRequestException('Fill in the order source.');
    await this.assertLocation(location);

    return unique('production order', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const order = await tx.productionOrder.create({
          data: {
            orderNo: trim(d.orderNo) || (await this.nextNumber('PO', tx)),
            ...header,
            status: 'Draft',
            createdBy: d.createdBy ?? null,
          } as never,
        });
        await tx.productionOrderLocation.create({ data: { ...location, isPreferred: true, orderId: order.id } });
        await tx.productionOrderSource.create({ data: { ...source, orderId: order.id } as never });
        const dep = this.dependencyData(d.dependency);
        if (dep) {
          await this.assertNoCycle(order.id, dep.predecessorId, tx);
          await tx.productionOrderDependency.create({ data: { ...dep, orderId: order.id } as never });
        }
        await tx.productionOrderHistory.create({
          data: { orderId: order.id, previousStatus: null, newStatus: 'Draft', reason: 'Order created', changedBy: d.createdBy ?? null },
        });
        return order;
      }),
    );
  }

  // ── Wizard: edit ───────────────────────────────────────────
  // The edit form shows all six steps on one page. Each of the three child
  // rows it carries is matched by id: updated if it came back, created if it
  // is new, and — for the optional dependency — removed if it was cleared.
  async update(id: number, d: any) {
    await this.assertEditable(id);
    const header = await this.headerData(d);
    const location = this.locationData(d.location);
    const source = this.sourceData(d.source);
    const dep = this.dependencyData(d.dependency);
    if (location) await this.assertLocation(location);

    return unique('production order', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const order = await tx.productionOrder.update({
          where: { id },
          data: { ...(trim(d.orderNo) ? { orderNo: trim(d.orderNo) } : {}), ...header } as never,
        });

        if (location && d.location?.id) {
          await tx.productionOrderLocation.update({ where: { id: d.location.id }, data: location });
        } else if (location) {
          await tx.productionOrderLocation.create({ data: { ...location, orderId: id } });
        }
        if (location && d.location?.isPreferred !== false) await this.onePreferred(id, d.location?.id, tx);

        if (source && d.source?.id) {
          await tx.productionOrderSource.update({ where: { id: d.source.id }, data: source as never });
        } else if (source) {
          await tx.productionOrderSource.create({ data: { ...source, orderId: id } as never });
        }

        if (dep) {
          await this.assertNoCycle(id, dep.predecessorId, tx);
          if (d.dependency?.id) await tx.productionOrderDependency.update({ where: { id: d.dependency.id }, data: dep as never });
          else await tx.productionOrderDependency.create({ data: { ...dep, orderId: id } as never });
        } else if (d.dependency?.id) {
          await tx.productionOrderDependency.delete({ where: { id: d.dependency.id } });
        }
        return order;
      }),
    );
  }

  async remove(id: number) {
    const o = await this.prisma.productionOrder.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { successors: true, workOrders: true } } },
    });
    if (!['Draft', 'Planned', 'Rejected', 'Cancelled'].includes(o.status)) {
      throw new BadRequestException(`${o.orderNo} is ${o.status} — cancel it instead, so the record stays.`);
    }
    if (o._count.successors) {
      throw new BadRequestException(`Other orders wait on ${o.orderNo} — remove those dependencies first.`);
    }
    return this.prisma.productionOrder.delete({ where: { id } });
  }

  // Header fields, with the engineering references copied from the chosen
  // configuration and the completion window worked out from the tolerance
  // where it was not typed.
  private async headerData(d: any) {
    const missing = [
      ['orderType', 'Order Type'],
      ['priority', 'Priority'],
      ['productId', 'Product'],
      ['configurationId', 'Engineering Configuration'],
      ['plannedQty', 'Planned Quantity'],
      ['uomId', 'Unit of Measurement'],
      ['requestedStart', 'Requested Start'],
      ['requestedEnd', 'Requested End'],
    ].find(([k]) => d[k] === null || d[k] === undefined || d[k] === '');
    if (missing) throw new BadRequestException(`${missing[1]} is required.`);

    const qty = Number(d.plannedQty);
    if (!(qty > 0)) throw new BadRequestException('Planned Quantity must be more than zero.');
    if (new Date(d.requestedEnd) <= new Date(d.requestedStart)) {
      throw new BadRequestException('Requested End has to be after Requested Start.');
    }

    const cfg = await this.prisma.productConfiguration.findUnique({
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

    const over = num(d.overproductionPct) ?? 0;
    const under = num(d.underproductionPct) ?? 0;
    if (over < 0 || under < 0 || under > 100) throw new BadRequestException('Tolerances have to be between 0 and 100%.');
    const max = num(d.maxCompletionQty) ?? qty * (1 + over / 100);
    const min = num(d.minCompletionQty) ?? qty * (1 - under / 100);
    if (min > qty || max < qty) {
      throw new BadRequestException('Minimum completion has to be at or below the planned quantity, and maximum at or above it.');
    }

    return {
      orderType: d.orderType,
      priority: d.priority,
      description: d.description || null,
      productId: Number(d.productId),
      configurationId: cfg.id,
      engineeringRevision: cfg.revision.revisionNo,
      bomRevision: cfg.bomRevision ? `${cfg.bomRevision.bom.bomCode} ${cfg.bomRevision.revisionNo}` : null,
      routingRevision: cfg.routingRevision ? `${cfg.routingRevision.routing.routingCode} ${cfg.routingRevision.revisionNo}` : null,
      recipeRevision: cfg.recipeRevision ? `${cfg.recipeRevision.recipe.recipeCode} ${cfg.recipeRevision.revisionNo}` : null,
      plannedQty: qty,
      uomId: Number(d.uomId),
      overproductionPct: over,
      underproductionPct: under,
      maxCompletionQty: max,
      minCompletionQty: min,
      requestedStart: toDate(d.requestedStart),
      requestedEnd: toDate(d.requestedEnd),
      customerRequiredDate: toDate(d.customerRequiredDate),
    };
  }

  locationData(l: any) {
    if (!l || !l.plantId || !l.areaId || !l.lineId) return null;
    return { plantId: Number(l.plantId), areaId: Number(l.areaId), lineId: Number(l.lineId), isPreferred: l.isPreferred !== false };
  }

  // The three pickers walk down the plant model, so the area has to sit under
  // the plant and the line under the area — anything else is a stale pick.
  async assertLocation(l: { plantId: number; areaId: number; lineId: number }) {
    const units = await this.prisma.organizationUnit.findMany({
      where: { id: { in: [l.plantId, l.areaId, l.lineId] } },
      select: { id: true, parentId: true, unitName: true },
    });
    const by = new Map(units.map((u) => [u.id, u]));
    const area = by.get(l.areaId);
    const line = by.get(l.lineId);
    if (!by.get(l.plantId) || !area || !line) throw new BadRequestException('That location no longer exists.');
    if (area.parentId !== l.plantId) throw new BadRequestException(`${area.unitName} is not in that plant.`);
    if (line.parentId !== l.areaId) throw new BadRequestException(`${line.unitName} is not in that area.`);
  }

  sourceData(s: any) {
    if (!s || !(trim(s.sourceType) || trim(s.documentNo))) return null;
    if (!s.sourceType) throw new BadRequestException('Source Type is required.');
    if (!trim(s.sourceSystem)) throw new BadRequestException('Source System is required.');
    if (!trim(s.documentNo)) throw new BadRequestException('Source Document No is required.');
    return {
      sourceType: s.sourceType,
      sourceSystem: trim(s.sourceSystem),
      documentNo: trim(s.documentNo),
      lineNo: trim(s.lineNo) ? String(trim(s.lineNo)) : null,
    };
  }

  dependencyData(dep: any) {
    if (!dep || !dep.predecessorId) return null;
    if (!dep.dependencyType) throw new BadRequestException('Pick a dependency type for the predecessor order.');
    const lag = num(dep.lagDuration) ?? 0;
    if (lag < 0) throw new BadRequestException('Lag Duration cannot be negative.');
    return { predecessorId: Number(dep.predecessorId), dependencyType: dep.dependencyType, lagDuration: lag, lagUom: dep.lagUom || 'HOUR' };
  }

  // Waiting on yourself, directly or round a loop, would mean the order can
  // never start.
  async assertNoCycle(orderId: number, predecessorId: number, tx: Tx = this.prisma) {
    if (orderId === predecessorId) throw new BadRequestException('An order cannot depend on itself.');
    const all = await tx.productionOrderDependency.findMany({ select: { orderId: true, predecessorId: true } });
    const preds = new Map<number, number[]>();
    for (const r of all) preds.set(r.orderId, [...(preds.get(r.orderId) ?? []), r.predecessorId]);
    const seen = new Set<number>();
    const stack = [predecessorId];
    while (stack.length) {
      const n = stack.pop()!;
      if (n === orderId) throw new BadRequestException('That dependency would make a loop — the orders would wait on each other.');
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...(preds.get(n) ?? []));
    }
  }

  async onePreferred(orderId: number, keepId: number | undefined, tx: Tx = this.prisma) {
    const keep =
      keepId ??
      (await tx.productionOrderLocation.findFirst({ where: { orderId }, orderBy: { id: 'desc' } }))?.id;
    if (!keep) return;
    await tx.productionOrderLocation.updateMany({ where: { orderId, id: { not: keep } }, data: { isPreferred: false } });
    await tx.productionOrderLocation.update({ where: { id: keep }, data: { isPreferred: true } });
  }

  // ── Validation ─────────────────────────────────────────────
  // Run on demand so the page can show it, and again inside the transition so
  // the answer cannot go stale between looking and acting.
  async validate(id: number): Promise<{ ok: boolean; issues: ValidationIssue[] }> {
    const o = await this.prisma.productionOrder.findUniqueOrThrow({
      where: { id },
      include: {
        product: { select: { status: true, productCode: true } },
        configuration: { select: { configurationCode: true, status: true, revision: { select: { revisionNo: true, engineeringStatus: true } } } },
        locations: true,
        sources: true,
        dependencies: { include: { predecessor: { select: { orderNo: true, status: true } } } },
      },
    });
    const issues: ValidationIssue[] = [];
    const add = (check: string, ok: boolean, message: string) => issues.push({ check, ok, message });

    // 1. The product may be produced at all.
    const producible = PRODUCIBLE_PRODUCT_STATUSES.includes(o.product.status);
    add('product', producible, producible ? `Product is ${o.product.status}.` : `Product is ${o.product.status}, which does not allow production.`);

    // 2. Built to a released engineering revision.
    const rev = o.configuration?.revision;
    add(
      'engineering',
      rev?.engineeringStatus === 'Released',
      !o.configuration
        ? 'No engineering configuration is set.'
        : rev?.engineeringStatus === 'Released'
          ? `${o.configuration.configurationCode} on released revision ${rev.revisionNo}.`
          : `Revision ${rev?.revisionNo} is ${rev?.engineeringStatus}, not Released.`,
    );

    // 3. The quantity window makes sense.
    const qty = Number(o.plannedQty);
    const min = Number(o.minCompletionQty ?? qty);
    const max = Number(o.maxCompletionQty ?? qty);
    const qtyOk = qty > 0 && min <= qty && qty <= max;
    add('quantity', qtyOk, qtyOk ? `Plan ${qty}, accept ${min}–${max}.` : 'The completion window does not contain the planned quantity.');

    // 4. Somewhere to make it, with one preferred place.
    const preferred = o.locations.filter((l) => l.isPreferred).length;
    add(
      'location',
      o.locations.length > 0 && preferred === 1,
      !o.locations.length ? 'No production location is set.' : preferred === 1 ? `${o.locations.length} location(s), one preferred.` : 'Exactly one location has to be preferred.',
    );

    // 5. The schedule fits inside what the customer asked for.
    const late =
      o.customerRequiredDate &&
      new Date(o.requestedEnd.toISOString().slice(0, 10)) > new Date(o.customerRequiredDate.toISOString().slice(0, 10));
    add('schedule', !late, late ? 'Requested End is after the Customer Required Date.' : 'Schedule meets the customer date.');

    // 6. Someone asked for it.
    add('source', o.sources.length > 0, o.sources.length ? `${o.sources.length} source document(s).` : 'No order source is recorded.');

    // 7. Nothing it waits on has been cancelled.
    const dead = o.dependencies.filter((d) => d.predecessor.status === 'Cancelled');
    add('dependency', dead.length === 0, dead.length ? `Predecessor ${dead.map((d) => d.predecessor.orderNo).join(', ')} is cancelled.` : 'Dependencies are live.');

    return { ok: issues.every((i) => i.ok), issues };
  }

  // ── Status workflow ────────────────────────────────────────
  async changeStatus(id: number, next: string, by?: string, reason?: string) {
    const o = await this.prisma.productionOrder.findUniqueOrThrow({
      where: { id },
      include: {
        workOrders: { select: { id: true, status: true } },
        dependencies: { include: { predecessor: { select: { orderNo: true, status: true } } } },
      },
    });
    if (o.status === next) throw new BadRequestException(`${o.orderNo} is already ${next}.`);
    if (!canTransition(o.status, next)) {
      throw new BadRequestException(`A ${o.status} order cannot go straight to ${next}.`);
    }

    // Submitting runs the checks. A pass goes straight on to review, the same
    // way the history shows it: the planner submitted, the system validated.
    if (next === 'Validation') {
      const { ok, issues } = await this.validate(id);
      if (!ok) {
        const failed = issues.filter((i) => !i.ok);
        throw new BadRequestException({
          message: `Validation failed — ${failed.map((i) => i.message).join(' ')}`,
          issues: failed,
        });
      }
      await this.setStatus(this.prisma, id, o.status, 'Validation', by, reason || 'Submitted for validation');
      return this.setStatus(this.prisma, id, 'Validation', 'Under Review', SYSTEM, 'Validation completed');
    }

    // Starting production respects what the order waits on.
    if (next === 'In Production') {
      const blocked = o.dependencies.filter(
        (d) =>
          (d.dependencyType === 'FINISH_TO_START' && d.predecessor.status !== 'Completed') ||
          (d.dependencyType === 'START_TO_START' && !['In Production', 'Completed'].includes(d.predecessor.status)),
      );
      if (blocked.length) {
        throw new BadRequestException(
          `Waiting on ${blocked.map((d) => `${d.predecessor.orderNo} (${d.dependencyType.replace(/_/g, ' ').toLowerCase()}, now ${d.predecessor.status})`).join(', ')}.`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      // Releasing hands the order to the floor. An order nobody split goes out
      // as one work order for the whole quantity; its work orders are then
      // released one by one from the Work Order page.
      const live = o.workOrders.filter((w) => w.status !== 'Cancelled');
      if (next === 'Released' && !live.length) {
        await this.workOrders.createFromProductionOrder(id, Number(o.plannedQty), 'Full Order', by, tx);
      }
      // Cancelling the order cancels whatever under it has not finished.
      if (next === 'Cancelled') {
        for (const w of o.workOrders.filter((w) => !['Completed', 'Cancelled'].includes(w.status))) {
          await this.workOrders.setStatus(tx, w.id, w.status, 'Cancelled', by, `${o.orderNo} cancelled`);
        }
      }
      return this.setStatus(tx, id, o.status, next, by, reason);
    });
  }

  async setStatus(tx: Tx, id: number, from: string, to: string, by?: string | null, reason?: string | null) {
    const updated = await tx.productionOrder.update({ where: { id }, data: { status: to } });
    await tx.productionOrderHistory.create({
      data: { orderId: id, previousStatus: from, newStatus: to, changedBy: by || null, reason: reason || null },
    });
    return updated;
  }
}
