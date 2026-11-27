import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Dates arrive as ISO strings and decimals as strings or numbers.
const toDate = (v?: string | null) => (v ? new Date(v) : null);
const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };

// Classification, the production line and the customer mappings are resolved on
// every read so the Products list shows names rather than ids.
const productInclude = {
  category: { select: { id: true, categoryCode: true, categoryName: true } },
  group: { select: { id: true, groupCode: true, groupName: true } },
  family: { select: { id: true, familyCode: true, familyName: true } },
  defaultOrgUnit: { select: { id: true, unitCode: true, unitName: true } },
  variants: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      attributes: {
        orderBy: { sortOrder: 'asc' as const },
        include: { attribute: { select: { id: true, attributeCode: true, attributeName: true } } },
      },
    },
  },
  specifications: {
    orderBy: { sortOrder: 'asc' as const },
    include: { uom: uomPick, variant: { select: { id: true, variantCode: true } } },
  },
  packagings: {
    orderBy: { sortOrder: 'asc' as const },
    include: { uom: uomPick, weightUom: uomPick },
  },
  partners: {
    orderBy: { sortOrder: 'asc' as const },
    include: { partner: { select: { id: true, partnerCode: true, partnerName: true } } },
  },
};

export interface ProductDto {
  productCode: string;
  productName: string;
  categoryId?: number | null;
  groupId?: number | null;
  familyId?: number | null;
  productType?: string | null;
  baseUom?: string | null;
  status?: string;

  // ── Revision ──
  revision?: string | null;
  revisionDescription?: string | null;
  approvalStatus?: string | null;
  revisionEffectiveFrom?: string | null;
  revisionEffectiveTo?: string | null;

  // ── Production configuration ──
  defaultOrgUnitId?: number | null;
  productionStrategy?: string | null;
  productionMode?: string | null;

  // ── Quality ──
  inProcessInspectionRequired?: boolean;
  finalInspectionRequired?: boolean;
  certificateRequired?: boolean;
  qualityReleaseRequired?: boolean;

  // ── Traceability ──
  lotControlled?: boolean;
  batchControlled?: boolean;
  serialControlled?: boolean;
  genealogyRequired?: boolean;
  expiryControlled?: boolean;

  // Sent whole: what arrives replaces what is there. Absent means leave alone,
  // so a PATCH of one field cannot wipe a product's variants.
  variants?: VariantDto[];
  specifications?: ProductSpecificationDto[];
  packagings?: ProductPackagingDto[];
  customerMappings?: CustomerMappingDto[];
  // Extra units this product is handled in, beyond its base. Stored as
  // UomAssignment rows so the UoM module sees them too.
  uomAssignments?: UomAssignmentDto[];
}

export interface VariantAttributeDto {
  attributeId?: number;
  value?: string | null;
}

export interface VariantDto {
  variantCode?: string;
  variantName?: string;
  status?: string;
  attributes?: VariantAttributeDto[];
}

export interface ProductSpecificationDto {
  // The variant this applies to, by code. Blank means every variant.
  variantCode?: string | null;
  specification?: string;
  value?: string | null;
  minimumLimit?: number | string | null;
  target?: number | string | null;
  maximumLimit?: number | string | null;
  uomId?: number | null;
}

export interface ProductPackagingDto {
  packagingType?: string;
  quantity?: number | string | null;
  packageUomId?: number | null;
  netWeight?: number | string | null;
  grossWeight?: number | string | null;
  weightUomId?: number | null;
  status?: string;
}

export interface CustomerMappingDto {
  partnerId?: number;
  customerProductCode?: string | null;
  customerProductName?: string | null;
  customerSpecification?: string | null;
}

export interface UomAssignmentDto {
  uomId?: number;
  usageType?: string;
  status?: string;
}

const CODES: Record<string, string> = {
  products_product_code_key: 'that Product Code',
  product_variants_product_id_variant_code_key: 'that Variant Code',
};

@Injectable()
export class ProductService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.product.findMany({ orderBy: { productCode: 'asc' }, include: productInclude });
  }

  findOne(id: number) {
    return this.prisma.product.findUnique({ where: { id }, include: productInclude });
  }

  // ── Detail sections ────────────────────────────────────────
  // Each is sent whole, so replacing the set is the simplest correct thing. An
  // absent collection is left alone — that is what lets a PATCH of one scalar
  // not wipe a product's variants or specifications.
  private async replaceDetails(productId: number, d: Partial<ProductDto>) {
    // Variants first: specifications point at them by code, so they have to
    // exist before the specifications are written.
    if (d.variants) {
      // Cascades to product_variant_attributes, and to any specification
      // pinned to a variant that is no longer there.
      await this.prisma.productVariant.deleteMany({ where: { productId } });
      const seen = new Set<string>();
      const rows = d.variants.filter((v) => {
        const code = v.variantCode?.trim();
        if (!code || seen.has(code)) return false;
        seen.add(code);
        return true;
      });
      for (const [i, v] of rows.entries()) {
        const created = await this.prisma.productVariant.create({
          data: {
            productId,
            variantCode: v.variantCode!.trim(),
            variantName: v.variantName?.trim() || v.variantCode!.trim(),
            status: v.status ?? 'Active',
            sortOrder: i,
          },
        });
        // One value per attribute; the same attribute twice on one variant is
        // a correction, not two values, so the last one entered wins.
        const byAttribute = new Map<number, string>();
        for (const a of v.attributes ?? []) {
          if (!a.attributeId) continue;
          byAttribute.set(a.attributeId, (a.value ?? '').toString());
        }
        if (byAttribute.size) {
          await this.prisma.productVariantAttribute.createMany({
            data: [...byAttribute.entries()].map(([attributeId, value], j) => ({
              variantId: created.id,
              attributeId,
              value,
              sortOrder: j,
            })),
          });
        }
      }
    }

    if (d.specifications) {
      await this.prisma.productSpecification.deleteMany({ where: { productId } });
      // Specifications name their variant by code, which is what the form
      // shows; ids are resolved here so the frontend never has to hold them.
      const variants = await this.prisma.productVariant.findMany({
        where: { productId },
        select: { id: true, variantCode: true },
      });
      const idByCode = new Map(variants.map((v) => [v.variantCode, v.id]));
      const rows = d.specifications.filter((x) => x.specification?.trim());
      if (rows.length) {
        await this.prisma.productSpecification.createMany({
          data: rows.map((x, i) => ({
            productId,
            // An unknown code falls back to "all variants" rather than being
            // dropped: losing the specification would be the worse outcome.
            variantId: x.variantCode ? (idByCode.get(x.variantCode) ?? null) : null,
            specification: x.specification!.trim(),
            value: x.value ?? null,
            minimumLimit: num(x.minimumLimit),
            target: num(x.target),
            maximumLimit: num(x.maximumLimit),
            uomId: x.uomId ?? null,
            sortOrder: i,
          })),
        });
      }
    }

    if (d.packagings) {
      await this.prisma.productPackaging.deleteMany({ where: { productId } });
      const rows = d.packagings.filter((x) => x.packagingType?.trim());
      if (rows.length) {
        await this.prisma.productPackaging.createMany({
          data: rows.map((x, i) => ({
            productId,
            packagingType: x.packagingType!.trim(),
            quantity: num(x.quantity),
            packageUomId: x.packageUomId ?? null,
            netWeight: num(x.netWeight),
            grossWeight: num(x.grossWeight),
            weightUomId: x.weightUomId ?? null,
            status: x.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.customerMappings) {
      await this.prisma.partnerProduct.deleteMany({ where: { productId } });
      const seen = new Set<number>();
      const rows = d.customerMappings.filter((x) => {
        if (!x.partnerId || seen.has(x.partnerId)) return false;
        seen.add(x.partnerId);
        return true;
      });
      if (rows.length) {
        await this.prisma.partnerProduct.createMany({
          data: rows.map((x, i) => ({
            productId,
            partnerId: x.partnerId!,
            customerProductCode: x.customerProductCode ?? null,
            customerProductName: x.customerProductName ?? null,
            customerSpecification: x.customerSpecification ?? null,
            sortOrder: i,
          })),
        });
      }
    }

    await this.replaceUomAssignments(productId, d);
  }

  // The product's units live in the UoM module as UomAssignment rows, so they
  // show up under UoM > Assignments too rather than being a private copy.
  //
  // The base row is DERIVED from the product's own Base UoM rather than asked
  // for a second time: step 1 of the wizard is the only place it is entered.
  private async replaceUomAssignments(productId: number, d: Partial<ProductDto>) {
    if (!d.uomAssignments && d.baseUom === undefined) return;

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { productName: true, baseUom: true },
    });
    if (!product) return;

    // When only the Base UoM changed, the extra rows were not sent — absent
    // means leave alone, so keep what is already there rather than wiping it.
    const existing = d.uomAssignments
      ? undefined
      : await this.prisma.uomAssignment.findMany({
          where: { entityType: 'Product', entityId: productId, isDefault: false },
          orderBy: { id: 'asc' },
        });
    const incoming =
      d.uomAssignments ??
      (existing ?? []).map((a) => ({ uomId: a.uomId, usageType: a.usageType, status: a.status }));

    await this.prisma.uomAssignment.deleteMany({
      where: { entityType: 'Product', entityId: productId },
    });

    const baseUnit = product.baseUom
      ? await this.prisma.unitOfMeasure.findUnique({ where: { symbol: product.baseUom } })
      : null;

    const rows: {
      entityType: string;
      entityId: number;
      entityName: string;
      uomId: number;
      usageType: string;
      isDefault: boolean;
      status: string;
    }[] = [];

    if (baseUnit) {
      rows.push({
        entityType: 'Product',
        entityId: productId,
        entityName: product.productName,
        uomId: baseUnit.id,
        usageType: 'Production Output',
        isDefault: true,
        status: 'Active',
      });
    }

    for (const a of incoming) {
      // The base unit is already there; a second row for it would be the
      // duplicate this whole design exists to avoid.
      if (!a.uomId || a.uomId === baseUnit?.id) continue;
      rows.push({
        entityType: 'Product',
        entityId: productId,
        entityName: product.productName,
        uomId: a.uomId,
        usageType: a.usageType ?? 'Inventory',
        isDefault: false,
        status: a.status ?? 'Active',
      });
    }

    if (rows.length) await this.prisma.uomAssignment.createMany({ data: rows });
  }

  private scalars(data: Partial<ProductDto>) {
    return {
      ...(data.productCode !== undefined && { productCode: data.productCode }),
      ...(data.productName !== undefined && { productName: data.productName }),
      ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      ...(data.groupId !== undefined && { groupId: data.groupId }),
      ...(data.familyId !== undefined && { familyId: data.familyId }),
      ...(data.productType !== undefined && { productType: data.productType }),
      ...(data.baseUom !== undefined && { baseUom: data.baseUom }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.revision !== undefined && { revision: data.revision }),
      ...(data.revisionDescription !== undefined && { revisionDescription: data.revisionDescription }),
      ...(data.approvalStatus !== undefined && { approvalStatus: data.approvalStatus }),
      ...(data.revisionEffectiveFrom !== undefined && { revisionEffectiveFrom: toDate(data.revisionEffectiveFrom) }),
      ...(data.revisionEffectiveTo !== undefined && { revisionEffectiveTo: toDate(data.revisionEffectiveTo) }),
      ...(data.defaultOrgUnitId !== undefined && { defaultOrgUnitId: data.defaultOrgUnitId }),
      ...(data.productionStrategy !== undefined && { productionStrategy: data.productionStrategy }),
      ...(data.productionMode !== undefined && { productionMode: data.productionMode }),
      ...(data.inProcessInspectionRequired !== undefined && { inProcessInspectionRequired: data.inProcessInspectionRequired }),
      ...(data.finalInspectionRequired !== undefined && { finalInspectionRequired: data.finalInspectionRequired }),
      ...(data.certificateRequired !== undefined && { certificateRequired: data.certificateRequired }),
      ...(data.qualityReleaseRequired !== undefined && { qualityReleaseRequired: data.qualityReleaseRequired }),
      ...(data.lotControlled !== undefined && { lotControlled: data.lotControlled }),
      ...(data.batchControlled !== undefined && { batchControlled: data.batchControlled }),
      ...(data.serialControlled !== undefined && { serialControlled: data.serialControlled }),
      ...(data.genealogyRequired !== undefined && { genealogyRequired: data.genealogyRequired }),
      ...(data.expiryControlled !== undefined && { expiryControlled: data.expiryControlled }),
    };
  }

  async create(data: ProductDto) {
    const created = await unique('product', CODES, () =>
      this.prisma.product.create({
        data: {
          productCode: data.productCode,
          productName: data.productName,
          ...this.scalars(data),
        },
      }),
    );
    await this.replaceDetails(created.id, data);
    return this.findOne(created.id);
  }

  async update(id: number, data: Partial<ProductDto>) {
    await this.prisma.product.findUniqueOrThrow({ where: { id } });
    // Not returned directly: the detail sections are written after this, and
    // findOne() re-reads with them.
    await unique('product', CODES, () =>
      this.prisma.product.update({ where: { id }, data: this.scalars(data) }),
    );
    await this.replaceDetails(id, data);
    return this.findOne(id);
  }

  async remove(id: number) {
    // The product's UoM assignments are not foreign-keyed, so they would
    // otherwise be left behind pointing at an id that no longer exists.
    await this.prisma.uomAssignment.deleteMany({ where: { entityType: 'Product', entityId: id } });
    return this.prisma.product.delete({ where: { id } });
  }
  // Every variant across all products, flat. Product Management needs it to
  // offer "which variant does this revision apply to" without first having to
  // know which product — the caller filters by productId.
  async variants() {
    return this.prisma.productVariant.findMany({
      orderBy: [{ productId: 'asc' }, { sortOrder: 'asc' }],
      select: {
        id: true,
        productId: true,
        variantCode: true,
        variantName: true,
        status: true,
        product: { select: { id: true, productCode: true, productName: true } },
      },
    });
  }

}
