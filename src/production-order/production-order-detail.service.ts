import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { CODES, ProductionOrderService } from './production-order.service';
import { PlannedWorkOrderService } from '../planned-work-order/planned-work-order.service';
import { SPLITTABLE_STATUSES } from './production-order.options';

// Per-tab writes for Production Order. Locations, sources and dependencies are
// part of what gets validated and approved, so they follow the order's edit
// lock. Splits are the opposite: they are work orders, only cut once the order
// is approved.

const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

@Injectable()
export class ProductionOrderDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: ProductionOrderService,
    private readonly workOrders: PlannedWorkOrderService,
  ) {}

  // ── Production locations ───────────────────────────────────
  async createLocation(d: any) {
    if (!d.orderId) throw new BadRequestException('A location has to belong to a production order.');
    await this.orders.assertEditable(d.orderId);
    const data = this.orders.locationData(d);
    if (!data) throw new BadRequestException('Pick the plant, area and production line.');
    await this.orders.assertLocation(data);
    const row = await unique('location', CODES, () =>
      this.prisma.productionOrderLocation.create({ data: { ...data, orderId: d.orderId } }),
    );
    // The first location on an order is its preferred one whatever was ticked.
    const count = await this.prisma.productionOrderLocation.count({ where: { orderId: d.orderId } });
    if (row.isPreferred || count === 1) await this.orders.onePreferred(d.orderId, row.id);
    return row;
  }

  async updateLocation(id: number, d: any) {
    const row = await this.prisma.productionOrderLocation.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    const data = this.orders.locationData({ ...row, ...d });
    if (!data) throw new BadRequestException('Pick the plant, area and production line.');
    await this.orders.assertLocation(data);
    if (row.isPreferred && !data.isPreferred) {
      throw new BadRequestException('Mark another location as preferred instead — an order needs one.');
    }
    const updated = await unique('location', CODES, () =>
      this.prisma.productionOrderLocation.update({ where: { id }, data }),
    );
    if (updated.isPreferred) await this.orders.onePreferred(row.orderId, id);
    return updated;
  }

  async removeLocation(id: number) {
    const row = await this.prisma.productionOrderLocation.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    await this.prisma.productionOrderLocation.delete({ where: { id } });
    // Losing the preferred location hands the role to the next one.
    if (row.isPreferred) await this.orders.onePreferred(row.orderId, undefined);
    return row;
  }

  // ── Order sources ──────────────────────────────────────────
  async createSource(d: any) {
    if (!d.orderId) throw new BadRequestException('A source has to belong to a production order.');
    await this.orders.assertEditable(d.orderId);
    const data = this.orders.sourceData(d);
    if (!data) throw new BadRequestException('Fill in the source type, system and document number.');
    return this.prisma.productionOrderSource.create({ data: { ...data, orderId: d.orderId } as never });
  }

  async updateSource(id: number, d: any) {
    const row = await this.prisma.productionOrderSource.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    const data = this.orders.sourceData({ ...row, ...d });
    if (!data) throw new BadRequestException('Fill in the source type, system and document number.');
    return this.prisma.productionOrderSource.update({ where: { id }, data: data as never });
  }

  async removeSource(id: number) {
    const row = await this.prisma.productionOrderSource.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    return this.prisma.productionOrderSource.delete({ where: { id } });
  }

  // ── Dependencies ───────────────────────────────────────────
  async createDependency(d: any) {
    if (!d.orderId) throw new BadRequestException('A dependency has to belong to a production order.');
    await this.orders.assertEditable(d.orderId);
    const data = this.orders.dependencyData(d);
    if (!data) throw new BadRequestException('Pick the predecessor order.');
    await this.orders.assertNoCycle(d.orderId, data.predecessorId);
    return unique('dependency', CODES, () =>
      this.prisma.productionOrderDependency.create({ data: { ...data, orderId: d.orderId } as never }),
    );
  }

  async updateDependency(id: number, d: any) {
    const row = await this.prisma.productionOrderDependency.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    const data = this.orders.dependencyData({ ...row, ...d });
    if (!data) throw new BadRequestException('Pick the predecessor order.');
    if (data.predecessorId !== row.predecessorId) await this.orders.assertNoCycle(row.orderId, data.predecessorId);
    return unique('dependency', CODES, () =>
      this.prisma.productionOrderDependency.update({ where: { id }, data: data as never }),
    );
  }

  async removeDependency(id: number) {
    const row = await this.prisma.productionOrderDependency.findUniqueOrThrow({ where: { id } });
    await this.orders.assertEditable(row.orderId);
    return this.prisma.productionOrderDependency.delete({ where: { id } });
  }

  // ── Splits ─────────────────────────────────────────────────
  // A split is a work order. Cutting, resizing and removing one goes through
  // the Work Order service, which plans it from the order's configuration and
  // keeps the splits within what the order may make.
  async createSplit(d: any) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: Number(d.orderId) || 0 } });
    if (!order) throw new BadRequestException('Pick the production order to split.');
    if (!SPLITTABLE_STATUSES.includes(order.status)) {
      throw new BadRequestException(`${order.orderNo} is ${order.status} — only an approved order can be split into work orders.`);
    }
    const qty = Number(d.splitQty);
    if (!(qty > 0)) throw new BadRequestException('Split Qty must be more than zero.');
    if (!trim(d.reason)) throw new BadRequestException('Reason is required.');
    return this.workOrders.createFromProductionOrder(order.id, qty, trim(d.reason) as string, d.createdBy);
  }

  updateSplit(id: number, d: any) {
    return this.workOrders.update(id, {
      ...(d.splitQty === undefined ? {} : { plannedQty: d.splitQty }),
      ...(trim(d.reason) ? { splitReason: d.reason } : {}),
    });
  }

  removeSplit(id: number) {
    return this.workOrders.remove(id);
  }
}
