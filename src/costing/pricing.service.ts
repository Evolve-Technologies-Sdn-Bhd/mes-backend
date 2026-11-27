import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Cost & Pricing Management — the product cost sheet and the selling price.
//
// The arithmetic lives here rather than in the forms. A margin typed on one
// screen and recomputed on another is how two screens come to disagree about
// the same product, so the server is the only thing that works these out.

const toDate = (v?: string | null) => (v ? new Date(v) : null);
const req = (v?: string | null) => (v ? new Date(v) : new Date());
const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const dec = (v?: number | string | null) => Number(num(v) ?? 0);
// Money is rounded once, at the point it is stored, so totals reconcile.
const money = (n: number) => Math.round(n * 10000) / 10000;

const CODES: Record<string, string> = {
  price_lists_price_list_code_key: 'that Price List Code',
  product_prices_price_list_id_product_id_key: 'that product on this price list',
  customer_prices_partner_id_product_id_key: 'that product for this customer',
  product_cost_sheets_cost_sheet_no_key: 'that Cost Sheet Number',
  product_cost_sheets_product_id_cost_version_key: 'that Cost Version for this product',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };
const productPick = { select: { id: true, productCode: true, productName: true, baseUom: true } };
const partnerPick = { select: { id: true, partnerCode: true, partnerName: true } };
const unitPick = { select: { id: true, unitCode: true, unitName: true } };

const sheetInclude = {
  product: productPick,
  plant: unitPick,
  uom: uomPick,
  lines: {
    orderBy: { sortOrder: 'asc' as const },
    include: { material: { select: { id: true, materialCode: true, materialName: true } }, uom: uomPick },
  },
};

// Margin is of the PRICE; markup is of the COST. Confusing the two is the most
// common costing error there is, so each has its own function and neither is
// ever used for the other.
export const marginPercent = (price: number, cost: number) =>
  price === 0 ? null : ((price - cost) / price) * 100;
export const priceFromMargin = (cost: number, margin: number) =>
  margin >= 100 ? null : cost / (1 - margin / 100);
export const priceFromMarkup = (cost: number, markup: number) => cost * (1 + markup / 100);

@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService) {}

  // ── Product cost sheets ────────────────────────────────────
  costSheets() {
    return this.prisma.productCostSheet.findMany({
      include: sheetInclude,
      orderBy: [{ productId: 'asc' }, { effectiveFrom: 'desc' }],
    });
  }

  costSheet(id: number) {
    return this.prisma.productCostSheet.findUnique({ where: { id }, include: sheetInclude });
  }

  costEvents() {
    return this.prisma.productCostEvent.findMany({
      include: {
        costSheet: { select: { id: true, costSheetNo: true, costVersion: true, product: productPick } },
      },
      orderBy: { occurredAt: 'desc' },
      take: 500,
    });
  }

  async createCostSheet(d: any) {
    const sheet = await unique('cost sheet', CODES, () =>
      this.prisma.productCostSheet.create({
        data: {
          ...this.sheetScalars(d),
          costSheetNo: d.costSheetNo || this.nextSheetNo(),
        } as never,
      }),
    );
    await this.replaceLines(sheet.id, d);
    await this.rollUp(sheet.id);
    await this.event(sheet.id, 'Cost Calculated', null, null, 'Sheet created');
    return this.costSheet(sheet.id);
  }

  async updateCostSheet(id: number, d: any) {
    const before = await this.prisma.productCostSheet.findUniqueOrThrow({ where: { id } });
    await unique('cost sheet', CODES, () =>
      this.prisma.productCostSheet.update({ where: { id }, data: this.sheetScalars(d) as never }),
    );
    await this.replaceLines(id, d);
    const after = await this.rollUp(id);

    if (Number(before.unitCost) !== Number(after.unitCost)) {
      await this.event(
        id,
        'Cost Calculated',
        `RM${Number(before.unitCost).toFixed(2)}`,
        `RM${Number(after.unitCost).toFixed(2)}`,
        'Recalculated from lines',
      );
    }
    if (before.status !== after.status) {
      await this.event(id, 'Activated', before.status, after.status, null);
    }
    if (before.approvalStatus !== after.approvalStatus) {
      await this.event(id, 'Approved', before.approvalStatus, after.approvalStatus, null);
    }
    return this.costSheet(id);
  }

  removeCostSheet(id: number) {
    return this.prisma.productCostSheet.delete({ where: { id } });
  }

  // A readable, sortable number rather than a bare id, which is what the
  // mockup's CS-2026-00125 is.
  private nextSheetNo() {
    return `CS-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
  }

  private sheetScalars(d: any) {
    return {
      productId: d.productId,
      plantId: d.plantId ?? null,
      costType: d.costType ?? 'Standard',
      costVersion: d.costVersion,
      currency: d.currency ?? 'MYR',
      costingQuantity: dec(d.costingQuantity ?? 1),
      costingUomId: d.costingUomId ?? null,
      productRevision: d.productRevision ?? null,
      bomRevision: d.bomRevision ?? null,
      routingRevision: d.routingRevision ?? null,
      batchSize: num(d.batchSize),
      yieldPercentage: num(d.yieldPercentage),
      scrapAllowance: num(d.scrapAllowance),
      approvalStatus: d.approvalStatus ?? 'Draft',
      approvedBy: d.approvedBy ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Draft',
      remarks: d.remarks ?? null,
    };
  }

  // Sent whole; absent means leave alone, same rule as everywhere else.
  private async replaceLines(costSheetId: number, d: any) {
    if (!d.lines) return;
    await this.prisma.productCostLine.deleteMany({ where: { costSheetId } });
    const rows = (d.lines as any[]).filter((l) => l.description?.trim());
    if (!rows.length) return;

    await this.prisma.productCostLine.createMany({
      data: rows.map((l, i) => {
        const bom = num(l.bomQuantity);
        const scrap = num(l.scrapPercent);
        // Required quantity is what the BOM asks for plus what scrap eats. It is
        // derived, not entered, so it cannot contradict the two it comes from.
        const required =
          l.requiredQuantity != null
            ? Number(l.requiredQuantity)
            : bom != null
              ? bom * (1 + (scrap ?? 0) / 100)
              : null;

        const extended =
          l.extendedCost != null
            ? Number(l.extendedCost)
            : l.section === 'Material'
              ? money((required ?? 0) * (num(l.unitCost) ?? 0))
              : l.section === 'Production'
                ? money(
                    (num(l.labourCost) ?? 0) + (num(l.machineCost) ?? 0) + (num(l.processCost) ?? 0),
                  )
                : 0;

        return {
          costSheetId,
          section: l.section ?? 'Other',
          materialId: l.materialId ?? null,
          description: l.description.trim(),
          bomQuantity: bom,
          scrapPercent: scrap,
          requiredQuantity: required,
          unitCost: num(l.unitCost),
          uomId: l.uomId ?? null,
          setupTime: num(l.setupTime),
          runTime: num(l.runTime),
          labourCost: num(l.labourCost),
          machineCost: num(l.machineCost),
          processCost: num(l.processCost),
          costComponentId: l.costComponentId ?? null,
          extendedCost: money(extended),
          overridden: !!l.overridden,
          sortOrder: i,
        };
      }),
    });
  }

  // The sheet's totals are the sum of its lines, written back on every save.
  // Nothing else may set them: a total that can be typed is a total that will
  // eventually disagree with the breakdown under it.
  private async rollUp(costSheetId: number) {
    const [sheet, lines] = await Promise.all([
      this.prisma.productCostSheet.findUniqueOrThrow({ where: { id: costSheetId } }),
      this.prisma.productCostLine.findMany({ where: { costSheetId } }),
    ]);

    // Decimal columns come back as Prisma Decimal objects, not numbers, so the
    // accessor is untyped and every value goes through Number() once here.
    const sum = (f: (l: (typeof lines)[number]) => unknown) =>
      money(lines.reduce((t, l) => t + (Number(f(l) ?? 0) || 0), 0));

    const material = sum((l) => (l.section === 'Material' ? Number(l.extendedCost) : 0));
    const labour = sum((l) => l.labourCost);
    const machine = sum((l) => l.machineCost);
    const process = sum((l) => l.processCost);
    const other = sum((l) => (l.section === 'Other' ? Number(l.extendedCost) : 0));

    const total = money(material + labour + machine + process + other);
    const qty = Number(sheet.costingQuantity) || 1;

    return this.prisma.productCostSheet.update({
      where: { id: costSheetId },
      data: {
        materialCost: material,
        labourCost: labour,
        machineCost: machine,
        processCost: process,
        otherCost: other,
        totalCost: total,
        unitCost: money(total / qty),
      },
    });
  }

  private event(
    costSheetId: number,
    action: string,
    previousValue: string | null,
    newValue: string | null,
    reason: string | null,
  ) {
    return this.prisma.productCostEvent.create({
      data: { costSheetId, action, previousValue, newValue, reason, changedBy: 'System' },
    });
  }

  // ── Price lists ────────────────────────────────────────────
  priceLists() {
    return this.prisma.priceList.findMany({ include: { uom: uomPick }, orderBy: { priceListCode: 'asc' } });
  }

  createPriceList(d: any) {
    return unique('price list', CODES, () =>
      this.prisma.priceList.create({ data: this.priceListData(d) as never }),
    );
  }

  updatePriceList(id: number, d: any) {
    return unique('price list', CODES, () =>
      this.prisma.priceList.update({ where: { id }, data: this.priceListData(d) as never }),
    );
  }

  removePriceList(id: number) {
    return this.prisma.priceList.delete({ where: { id } });
  }

  private priceListData(d: any) {
    return {
      priceListCode: d.priceListCode,
      priceListName: d.priceListName,
      priceListType: d.priceListType,
      description: d.description ?? null,
      customerType: d.customerType ?? null,
      region: d.region ?? null,
      currency: d.currency ?? 'MYR',
      priceUomId: d.priceUomId ?? null,
      priceBasis: d.priceBasis,
      defaultMargin: num(d.defaultMargin),
      defaultMarkup: num(d.defaultMarkup),
      minimumMargin: num(d.minimumMargin),
      maximumDiscount: num(d.maximumDiscount),
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Product prices ─────────────────────────────────────────
  productPrices() {
    return this.prisma.productPrice.findMany({
      include: {
        priceList: { select: { id: true, priceListCode: true, priceListName: true, minimumMargin: true } },
        product: productPick,
        costSheet: { select: { id: true, costVersion: true, costType: true, unitCost: true, effectiveFrom: true } },
        uom: uomPick,
      },
      orderBy: [{ priceListId: 'asc' }, { productId: 'asc' }],
    });
  }

  async createProductPrice(d: any) {
    const data = await this.productPriceData(d);
    const row = await unique('product price', CODES, () =>
      this.prisma.productPrice.create({ data: data as never }),
    );
    await this.recordPriceChange({
      priceType: 'Product Price',
      priceListId: row.priceListId,
      productId: row.productId,
      partnerId: null,
      previous: null,
      next: Number(row.sellingPrice),
      uomId: row.priceUomId,
      currency: row.currency,
      reason: 'New price',
      effectiveDate: row.effectiveFrom,
    });
    return this.findProductPrice(row.id);
  }

  async updateProductPrice(id: number, d: any) {
    const before = await this.prisma.productPrice.findUniqueOrThrow({ where: { id } });
    const data = await this.productPriceData(d);
    const row = await unique('product price', CODES, () =>
      this.prisma.productPrice.update({ where: { id }, data: data as never }),
    );
    if (Number(before.sellingPrice) !== Number(row.sellingPrice)) {
      await this.recordPriceChange({
        priceType: 'Product Price',
        priceListId: row.priceListId,
        productId: row.productId,
        partnerId: null,
        previous: Number(before.sellingPrice),
        next: Number(row.sellingPrice),
        uomId: row.priceUomId,
        currency: row.currency,
        reason: d.changeReason ?? 'Price revision',
        effectiveDate: row.effectiveFrom,
      });
    }
    return this.findProductPrice(id);
  }

  removeProductPrice(id: number) {
    return this.prisma.productPrice.delete({ where: { id } });
  }

  private findProductPrice(id: number) {
    return this.prisma.productPrice.findUnique({
      where: { id },
      include: {
        priceList: true,
        product: productPick,
        costSheet: { select: { id: true, costVersion: true, costType: true, unitCost: true } },
        uom: uomPick,
      },
    });
  }

  private async productPriceData(d: any) {
    // The cost behind the price comes from the cost sheet, never from the form:
    // a price whose cost was typed in cannot be reconciled against the costing.
    const sheet = d.costSheetId
      ? await this.prisma.productCostSheet.findUnique({ where: { id: d.costSheetId } })
      : null;
    const cost = sheet ? Number(sheet.unitCost) : 0;

    const margin = num(d.marginPercent);
    const markup = num(d.markupPercent);
    const calculated =
      d.priceBasis === 'Cost + Margin' && margin != null
        ? priceFromMargin(cost, margin)
        : d.priceBasis === 'Cost + Markup' && markup != null
          ? priceFromMarkup(cost, markup)
          : null;

    // The seller may round the calculated figure to something sellable; if they
    // gave no price at all, the calculation stands.
    const selling = num(d.sellingPrice) ?? (calculated != null ? money(calculated) : 0);

    const list = d.priceListId
      ? await this.prisma.priceList.findUnique({ where: { id: d.priceListId } })
      : null;
    const floor = list?.minimumMargin != null ? Number(list.minimumMargin) : null;
    const actual = marginPercent(selling, cost);
    if (floor != null && actual != null && sheet && actual < floor) {
      throw new BadRequestException(
        `That price gives a margin of ${actual.toFixed(2)}%, below the ${floor}% minimum for this price list.`,
      );
    }

    return {
      priceListId: d.priceListId,
      productId: d.productId,
      productRevision: d.productRevision ?? null,
      priceUomId: d.priceUomId ?? null,
      currency: d.currency ?? 'MYR',
      costSheetId: d.costSheetId ?? null,
      priceBasis: d.priceBasis ?? 'Fixed Price',
      marginPercent: margin,
      markupPercent: markup,
      calculatedPrice: calculated != null ? money(calculated) : null,
      sellingPrice: money(selling),
      minimumSellingPrice: num(d.minimumSellingPrice),
      maximumDiscount: num(d.maximumDiscount),
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
      remarks: d.remarks ?? null,
    };
  }

  // ── Customer-specific prices ───────────────────────────────
  customerPrices() {
    return this.prisma.customerPrice.findMany({
      include: {
        partner: partnerPick,
        product: productPick,
        priceList: { select: { id: true, priceListCode: true, priceListName: true } },
        uom: uomPick,
      },
      orderBy: [{ partnerId: 'asc' }, { productId: 'asc' }],
    });
  }

  async createCustomerPrice(d: any) {
    const data = await this.customerPriceData(d);
    const row = await unique('customer price', CODES, () =>
      this.prisma.customerPrice.create({ data: data as never }),
    );
    await this.recordPriceChange({
      priceType: 'Customer Price',
      priceListId: row.priceListId,
      productId: row.productId,
      partnerId: row.partnerId,
      previous: null,
      next: Number(row.customerPrice),
      uomId: row.priceUomId,
      currency: row.currency,
      reason: d.changeReason ?? 'New contract',
      effectiveDate: row.effectiveFrom,
    });
    return row;
  }

  async updateCustomerPrice(id: number, d: any) {
    const before = await this.prisma.customerPrice.findUniqueOrThrow({ where: { id } });
    const data = await this.customerPriceData(d);
    const row = await unique('customer price', CODES, () =>
      this.prisma.customerPrice.update({ where: { id }, data: data as never }),
    );
    if (Number(before.customerPrice) !== Number(row.customerPrice)) {
      await this.recordPriceChange({
        priceType: 'Customer Price',
        priceListId: row.priceListId,
        productId: row.productId,
        partnerId: row.partnerId,
        previous: Number(before.customerPrice),
        next: Number(row.customerPrice),
        uomId: row.priceUomId,
        currency: row.currency,
        reason: d.changeReason ?? 'Contract revision',
        effectiveDate: row.effectiveFrom,
      });
    }
    return row;
  }

  removeCustomerPrice(id: number) {
    return this.prisma.customerPrice.delete({ where: { id } });
  }

  private async customerPriceData(d: any) {
    // The base price is the list price for the same product and list — looked
    // up, not re-entered, so a discount is always a discount off the real one.
    const base =
      d.priceListId && d.productId
        ? await this.prisma.productPrice.findUnique({
            where: { priceListId_productId: { priceListId: d.priceListId, productId: d.productId } },
            include: { costSheet: { select: { unitCost: true } } },
          })
        : null;

    const basePrice = base ? Number(base.sellingPrice) : 0;
    const cost = base?.costSheet ? Number(base.costSheet.unitCost) : 0;
    const discount = num(d.discountPercent);

    const price =
      d.pricingMethod === 'Discount from Base Price' && discount != null
        ? money(basePrice * (1 - discount / 100))
        : money(num(d.customerPrice) ?? 0);

    return {
      partnerId: d.partnerId,
      productId: d.productId,
      priceListId: d.priceListId ?? null,
      priceUomId: d.priceUomId ?? null,
      currency: d.currency ?? 'MYR',
      pricingMethod: d.pricingMethod ?? 'Fixed Customer Price',
      discountPercent: discount,
      customerPrice: price,
      // Derived from the cost behind the base price, so the margin shown is the
      // margin this customer actually leaves.
      customerMargin: cost ? Number((marginPercent(price, cost) ?? 0).toFixed(4)) : null,
      minOrderQuantity: num(d.minOrderQuantity),
      maxOrderQuantity: num(d.maxOrderQuantity),
      contractReference: d.contractReference ?? null,
      effectiveFrom: req(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Active',
    };
  }

  // ── Price history ──────────────────────────────────────────
  priceChanges() {
    return this.prisma.priceChange.findMany({
      include: {
        product: productPick,
        partner: partnerPick,
        priceList: { select: { id: true, priceListCode: true } },
        uom: uomPick,
      },
      orderBy: [{ effectiveDate: 'desc' }, { id: 'desc' }],
      take: 500,
    });
  }

  private async recordPriceChange(a: {
    priceType: string;
    priceListId: number | null;
    productId: number;
    partnerId: number | null;
    previous: number | null;
    next: number;
    uomId: number | null;
    currency: string;
    reason: string;
    effectiveDate: Date;
  }) {
    const variance = a.previous == null ? null : a.next - a.previous;
    const variancePercent =
      a.previous == null || a.previous === 0 ? null : ((a.next - a.previous) / a.previous) * 100;

    await this.prisma.priceChange.updateMany({
      where: {
        priceType: a.priceType,
        productId: a.productId,
        partnerId: a.partnerId,
        status: 'Current',
      },
      data: { status: 'Superseded' },
    });

    await this.prisma.priceChange.create({
      data: {
        effectiveDate: a.effectiveDate,
        priceType: a.priceType,
        priceListId: a.priceListId,
        productId: a.productId,
        partnerId: a.partnerId,
        previousPrice: a.previous,
        newPrice: a.next,
        variance,
        variancePercent,
        uomId: a.uomId,
        currency: a.currency,
        reason: a.reason,
        changedBy: 'System',
        status: 'Current',
      },
    });
  }

  // ── Costing overview ───────────────────────────────────────
  // The landing tab: one row per product pairing what it costs with what it
  // sells for. Assembled here rather than in the browser so the margin on the
  // screen is the same arithmetic as the margin stored on a price.
  async overview() {
    const products = await this.prisma.product.findMany({
      orderBy: { productCode: 'asc' },
      include: {
        costSheets: {
          where: { status: 'Active' },
          orderBy: { effectiveFrom: 'desc' },
          take: 1,
          select: { id: true, costVersion: true, costType: true, unitCost: true, effectiveFrom: true, status: true },
        },
        listPrices: {
          where: { status: 'Active' },
          orderBy: { effectiveFrom: 'desc' },
          take: 1,
          select: {
            id: true,
            sellingPrice: true,
            effectiveFrom: true,
            priceList: { select: { priceListCode: true, priceListName: true } },
          },
        },
      },
    });

    return products.map((p) => {
      const sheet = p.costSheets[0] ?? null;
      const price = p.listPrices[0] ?? null;
      const cost = sheet ? Number(sheet.unitCost) : null;
      const selling = price ? Number(price.sellingPrice) : null;
      const margin = cost != null && selling != null ? money(selling - cost) : null;

      return {
        id: p.id,
        productCode: p.productCode,
        productName: p.productName,
        standardCost: cost,
        currentSellingPrice: selling,
        margin,
        marginPercent:
          cost != null && selling != null ? Number((marginPercent(selling, cost) ?? 0).toFixed(2)) : null,
        costVersion: sheet?.costVersion ?? null,
        costType: sheet?.costType ?? null,
        priceList: price?.priceList?.priceListCode ?? null,
        effectiveDate: sheet?.effectiveFrom ?? price?.effectiveFrom ?? null,
        // A product with no active cost sheet is not "inactive" — it is not
        // costed yet, which is a different thing and worth saying.
        status: sheet ? 'Active' : 'Not Costed',
      };
    });
  }
}
