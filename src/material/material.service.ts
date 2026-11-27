import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

// Dates arrive as ISO strings and decimals as strings or numbers.
const toDate = (v?: string | null) => (v ? new Date(v) : null);
const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);

// Classification is resolved on every read so the Material List can show names
// rather than ids.
const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };

const materialInclude = {
  supplier: true,
  category: { select: { id: true, categoryCode: true, categoryName: true } },
  group: { select: { id: true, groupCode: true, groupName: true } },
  type: { select: { id: true, typeCode: true, typeName: true } },
  // The wizard's repeatable sections. Ordered by sortOrder so index 0 is the
  // primary — the supplier the Materials list shows.
  specifications: { orderBy: { sortOrder: 'asc' as const }, include: { uom: uomPick } },
  suppliers: {
    orderBy: { sortOrder: 'asc' as const },
    include: { supplier: { select: { id: true, partnerCode: true, partnerName: true, leadTimeDays: true } } },
  },
  packagings: { orderBy: { sortOrder: 'asc' as const }, include: { uom: uomPick } },
  substitutes: {
    orderBy: { sortOrder: 'asc' as const },
    include: { substitute: { select: { id: true, materialCode: true, materialName: true } } },
  },
  // Units and conversions live in the UoM module — the material references
  // them rather than keeping copies.
  uomConversions: {
    where: { scope: 'Material' as const },
    include: { fromUnit: uomPick, toUnit: uomPick },
  },
};

export interface MaterialDto {
  materialCode: string;
  materialName: string;
  categoryId?: number | null;
  groupId?: number | null;
  typeId?: number | null;
  revision?: string | null;
  status?: string;
  quantity?: number | null;
  unitOfMeasure?: string | null;
  reorderLevel?: number | null;
  storageLocation?: string | null;
  batchNo?: string | null;
  supplierId?: number | null;
  supplierName?: string | null;
  remarks?: string | null;

  // ── Revision ──
  revisionDescription?: string | null;
  approvalStatus?: string | null;
  revisionEffectiveFrom?: string | null;
  revisionEffectiveTo?: string | null;

  // ── Quality ──
  incomingInspectionRequired?: boolean;
  quarantineRequired?: boolean;
  coaRequired?: boolean;
  cocRequired?: boolean;

  // ── Traceability ──
  lotControlled?: boolean;
  batchControlled?: boolean;
  serialControlled?: boolean;
  expiryControlled?: boolean;
  inventoryMethod?: string | null;

  // Sent whole: what arrives replaces what is there. Absent means leave alone,
  // so a PATCH of one field cannot wipe a material's suppliers.
  specifications?: SpecificationDto[];
  suppliers?: MaterialSupplierDto[];
  packagings?: PackagingDto[];
  substitutes?: SubstituteDto[];
  // Extra units this material is handled in, beyond its base. Stored as
  // UomAssignment rows so the UoM module sees them too.
  uomAssignments?: UomAssignmentDto[];
  // Conversions that apply only to this material.
  uomConversions?: MaterialConversionDto[];
}

export interface SpecificationDto {
  specification?: string;
  value?: string | null;
  minimumLimit?: number | string | null;
  target?: number | string | null;
  maximumLimit?: number | string | null;
  uomId?: number | null;
}

export interface MaterialSupplierDto {
  supplierId?: number;
  supplierMaterialCode?: string | null;
  // Blank inherits the supplier's own default lead time.
  leadTimeDays?: number | null;
  status?: string;
}

export interface PackagingDto {
  packagingType?: string;
  quantity?: number | string | null;
  packageUomId?: number | null;
  status?: string;
}

export interface SubstituteDto {
  substituteMaterialId?: number;
  priority?: number | null;
  approvalRequired?: boolean;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
}

export interface UomAssignmentDto {
  uomId?: number;
  usageType?: string;
  status?: string;
}

export interface MaterialConversionDto {
  fromUomId?: number;
  toUomId?: number;
  factor?: number | string;
  rounding?: string | null;
  status?: string;
}

@Injectable()
export class MaterialService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.material.findMany({ orderBy: { materialCode: 'asc' }, include: materialInclude });
  }

  findOne(id: number) {
    return this.prisma.material.findUnique({ where: { id }, include: materialInclude });
  }


  // ── Detail sections ────────────────────────────────────────
  // Each is sent whole, so replacing the set is the simplest correct thing. An
  // absent collection is left alone — that is what lets a PATCH of one scalar
  // not wipe a material's suppliers or specifications.
  private async replaceDetails(materialId: number, d: Partial<MaterialDto>) {
    if (d.specifications) {
      await this.prisma.materialSpecification.deleteMany({ where: { materialId } });
      const rows = d.specifications.filter((x) => x.specification?.trim());
      if (rows.length) {
        await this.prisma.materialSpecification.createMany({
          data: rows.map((x, i) => ({
            materialId,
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

    if (d.suppliers) {
      await this.prisma.materialSupplier.deleteMany({ where: { materialId } });
      // One row per supplier; the same supplier twice is a duplicate, not two.
      const seen = new Set<number>();
      const rows = d.suppliers.filter((x) => {
        if (!x.supplierId || seen.has(x.supplierId)) return false;
        seen.add(x.supplierId);
        return true;
      });
      if (rows.length) {
        await this.prisma.materialSupplier.createMany({
          data: rows.map((x, i) => ({
            materialId,
            supplierId: x.supplierId!,
            supplierMaterialCode: x.supplierMaterialCode ?? null,
            leadTimeDays: x.leadTimeDays ?? null,
            status: x.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.packagings) {
      await this.prisma.materialPackaging.deleteMany({ where: { materialId } });
      const rows = d.packagings.filter((x) => x.packagingType?.trim());
      if (rows.length) {
        await this.prisma.materialPackaging.createMany({
          data: rows.map((x, i) => ({
            materialId,
            packagingType: x.packagingType!.trim(),
            quantity: num(x.quantity),
            packageUomId: x.packageUomId ?? null,
            status: x.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.substitutes) {
      await this.prisma.materialSubstitute.deleteMany({ where: { materialId } });
      const seen = new Set<number>();
      const rows = d.substitutes.filter((x) => {
        // A material cannot substitute for itself, and each stand-in once only.
        if (!x.substituteMaterialId || x.substituteMaterialId === materialId) return false;
        if (seen.has(x.substituteMaterialId)) return false;
        seen.add(x.substituteMaterialId);
        return true;
      });
      if (rows.length) {
        await this.prisma.materialSubstitute.createMany({
          data: rows.map((x, i) => ({
            materialId,
            substituteMaterialId: x.substituteMaterialId!,
            priority: x.priority ?? null,
            approvalRequired: !!x.approvalRequired,
            effectiveFrom: toDate(x.effectiveFrom),
            effectiveTo: toDate(x.effectiveTo),
            sortOrder: i,
          })),
        });
      }
    }

    await this.replaceUomAssignments(materialId, d);
    await this.replaceMaterialConversions(materialId, d);
  }

  // The material's units live in the UoM module as UomAssignment rows, so they
  // show up under UoM > Assignments too rather than being a private copy.
  //
  // The base row is DERIVED from the material's own Base UoM rather than asked
  // for a second time: step 1 of the wizard is the only place it is entered.
  private async replaceUomAssignments(materialId: number, d: Partial<MaterialDto>) {
    if (!d.uomAssignments && d.unitOfMeasure === undefined) return;

    const material = await this.prisma.material.findUnique({
      where: { id: materialId },
      select: { materialName: true, unitOfMeasure: true },
    });
    if (!material) return;

    // When only the Base UoM changed, the extra rows were not sent — absent
    // means leave alone, so keep what is already there rather than wiping it.
    const existing = d.uomAssignments
      ? undefined
      : await this.prisma.uomAssignment.findMany({
          where: { entityType: 'Material', entityId: materialId, isDefault: false },
          orderBy: { id: 'asc' },
        });
    const incoming =
      d.uomAssignments ??
      (existing ?? []).map((a) => ({ uomId: a.uomId, usageType: a.usageType, status: a.status }));

    await this.prisma.uomAssignment.deleteMany({
      where: { entityType: 'Material', entityId: materialId },
    });

    const baseUnit = material.unitOfMeasure
      ? await this.prisma.unitOfMeasure.findUnique({ where: { symbol: material.unitOfMeasure } })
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
        entityType: 'Material',
        entityId: materialId,
        entityName: material.materialName,
        uomId: baseUnit.id,
        usageType: 'Base',
        isDefault: true,
        status: 'Active',
      });
    }

    for (const a of incoming) {
      // The base unit is already there; a second row for it would be the
      // duplicate this whole design exists to avoid.
      if (!a.uomId || a.uomId === baseUnit?.id) continue;
      rows.push({
        entityType: 'Material',
        entityId: materialId,
        entityName: material.materialName,
        uomId: a.uomId,
        usageType: a.usageType ?? 'Inventory',
        isDefault: false,
        status: a.status ?? 'Active',
      });
    }

    if (rows.length) await this.prisma.uomAssignment.createMany({ data: rows });
  }

  // Conversions that apply only to this material, e.g. its own Drum -> Litre.
  // Global conversions stay in the UoM module and are not re-entered here.
  private async replaceMaterialConversions(materialId: number, d: Partial<MaterialDto>) {
    if (!d.uomConversions) return;
    await this.prisma.uomConversion.deleteMany({ where: { materialId, scope: 'Material' } });
    const seen = new Set<string>();
    const rows = (d.uomConversions ?? []).filter((c) => {
      if (!c.fromUomId || !c.toUomId || c.fromUomId === c.toUomId) return false;
      const key = c.fromUomId + '>' + c.toUomId;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (!rows.length) return;
    await this.prisma.uomConversion.createMany({
      data: rows.map((c) => ({
        fromUomId: c.fromUomId!,
        toUomId: c.toUomId!,
        scope: 'Material' as const,
        materialId,
        factor: Number(c.factor ?? 1),
        rounding: c.rounding ?? null,
        status: c.status ?? 'Active',
      })),
    });
  }

  // The Materials list and the partner form both read supplierId. It is no
  // longer entered directly: it mirrors the first row of the supplier list, the
  // same way a partner's primary contact mirrors its first contact.
  private async mirrorPrimarySupplier(materialId: number) {
    const first = await this.prisma.materialSupplier.findFirst({
      where: { materialId },
      orderBy: { sortOrder: 'asc' },
      include: { supplier: { select: { partnerName: true } } },
    });
    if (!first) return;
    await this.prisma.material.update({
      where: { id: materialId },
      data: { supplierId: first.supplierId, supplierName: first.supplier.partnerName },
    });
  }
  // `supplierName` is a denormalised copy of the supplier's name that predates
  // the `supplierId` foreign key. Nothing reads it any more — the lists join the
  // relation — but it is still written, so it drifts: MAT001 ended up pointing
  // at one partner while the name column named another. Deriving it from the FK
  // on every write keeps the two from disagreeing again.
  private async supplierNameFor(supplierId: number | null | undefined) {
    if (!supplierId) return null;
    const partner = await this.prisma.businessPartner.findUnique({
      where: { id: supplierId },
      select: { partnerName: true },
    });
    return partner?.partnerName ?? null;
  }

  async create(data: MaterialDto) {
    const supplierName = await this.supplierNameFor(data.supplierId);
    const created = await this.prisma.material.create({
      data: {
        materialCode: data.materialCode,
        materialName: data.materialName,
        categoryId: data.categoryId ?? null,
        groupId: data.groupId ?? null,
        typeId: data.typeId ?? null,
        revision: data.revision,
        ...(data.status !== undefined && { status: data.status }),
        quantity: data.quantity ?? null,
        unitOfMeasure: data.unitOfMeasure,
        reorderLevel: data.reorderLevel ?? null,
        storageLocation: data.storageLocation,
        batchNo: data.batchNo,
        supplierId: data.supplierId ?? null,
        supplierName,
        remarks: data.remarks,
        revisionDescription: data.revisionDescription ?? null,
        approvalStatus: data.approvalStatus ?? null,
        revisionEffectiveFrom: toDate(data.revisionEffectiveFrom),
        revisionEffectiveTo: toDate(data.revisionEffectiveTo),
        incomingInspectionRequired: !!data.incomingInspectionRequired,
        quarantineRequired: !!data.quarantineRequired,
        coaRequired: !!data.coaRequired,
        cocRequired: !!data.cocRequired,
        lotControlled: !!data.lotControlled,
        batchControlled: !!data.batchControlled,
        serialControlled: !!data.serialControlled,
        expiryControlled: !!data.expiryControlled,
        inventoryMethod: data.inventoryMethod ?? null,
      },
    });
    await this.replaceDetails(created.id, data);
    await this.mirrorPrimarySupplier(created.id);
    return this.findOne(created.id);
  }

  async update(id: number, data: Partial<MaterialDto>) {
    await this.prisma.material.findUniqueOrThrow({ where: { id } });
    // Not returned directly: the detail sections and the mirrored primary
    // supplier are written after this, and findOne() re-reads with them.
    await this.prisma.material.update({
      where: { id },
      data: {
        ...(data.materialCode !== undefined && { materialCode: data.materialCode }),
        ...(data.materialName !== undefined && { materialName: data.materialName }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.groupId !== undefined && { groupId: data.groupId }),
        ...(data.typeId !== undefined && { typeId: data.typeId }),
        ...(data.revision !== undefined && { revision: data.revision }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.quantity !== undefined && { quantity: data.quantity }),
        ...(data.unitOfMeasure !== undefined && { unitOfMeasure: data.unitOfMeasure }),
        ...(data.reorderLevel !== undefined && { reorderLevel: data.reorderLevel }),
        ...(data.storageLocation !== undefined && { storageLocation: data.storageLocation }),
        ...(data.batchNo !== undefined && { batchNo: data.batchNo }),
        // Changing the supplier rewrites the cached name with it, so the two
        // cannot drift apart.
        ...(data.supplierId !== undefined && {
          supplierId: data.supplierId,
          supplierName: await this.supplierNameFor(data.supplierId),
        }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.revisionDescription !== undefined && { revisionDescription: data.revisionDescription }),
        ...(data.approvalStatus !== undefined && { approvalStatus: data.approvalStatus }),
        ...(data.revisionEffectiveFrom !== undefined && { revisionEffectiveFrom: toDate(data.revisionEffectiveFrom) }),
        ...(data.revisionEffectiveTo !== undefined && { revisionEffectiveTo: toDate(data.revisionEffectiveTo) }),
        ...(data.incomingInspectionRequired !== undefined && { incomingInspectionRequired: data.incomingInspectionRequired }),
        ...(data.quarantineRequired !== undefined && { quarantineRequired: data.quarantineRequired }),
        ...(data.coaRequired !== undefined && { coaRequired: data.coaRequired }),
        ...(data.cocRequired !== undefined && { cocRequired: data.cocRequired }),
        ...(data.lotControlled !== undefined && { lotControlled: data.lotControlled }),
        ...(data.batchControlled !== undefined && { batchControlled: data.batchControlled }),
        ...(data.serialControlled !== undefined && { serialControlled: data.serialControlled }),
        ...(data.expiryControlled !== undefined && { expiryControlled: data.expiryControlled }),
        ...(data.inventoryMethod !== undefined && { inventoryMethod: data.inventoryMethod }),
      },
    });
    await this.replaceDetails(id, data);
    await this.mirrorPrimarySupplier(id);
    return this.findOne(id);
  }

  remove(id: number) {
    return this.prisma.material.delete({ where: { id } });
  }
}
