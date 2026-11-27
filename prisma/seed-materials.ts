import { PrismaClient } from '@prisma/client';

// Material master data, aligned to the six-step Add Material wizard.
//
// The existing five materials were created before the wizard existed, so they
// had no category, no revision, no quality or traceability settings, and their
// specifications were free-text only. This fills all of that in.
//
// It also closes three gaps the wizard exposes:
//   * no unit existed for "sheet", which is MAT002's own base UoM — so its base
//     assignment could not be derived;
//   * no percent unit existed, which purity and moisture specs need;
//   * no material had a category, which step 1 requires.
//
// Everything a material points at comes from the modules that own it: units and
// conversions from Unit of Measure, suppliers from Business Partner.

// ── Units the materials need but the UoM module did not have ────────────────
const EXTRA_UOM_CATEGORIES = [
  {
    categoryCode: 'PERCENTAGE',
    categoryName: 'Percentage',
    dimension: 'Percentage' as const,
    description: 'Proportions — purity, moisture, tolerance.',
  },
];

const EXTRA_UNITS = [
  {
    uomCode: 'SHEET',
    name: 'Sheet',
    symbol: 'sheet',
    category: 'QUANTITY',
    decimalPlaces: 0,
    description: 'A single sheet of plate or board.',
  },
  {
    uomCode: 'PCT',
    name: 'Percent',
    symbol: '%',
    category: 'PERCENTAGE',
    decimalPlaces: 2,
    isBase: true,
    description: 'Proportion of the whole.',
  },
];

const MATERIAL_CATEGORIES = [
  { categoryCode: 'DIRECT', categoryName: 'Direct Material' },
  { categoryCode: 'INDIRECT', categoryName: 'Indirect Material' },
];

const MATERIAL_GROUPS = [
  { groupCode: 'METAL', groupName: 'Metals' },
  { groupCode: 'POLYMER', groupName: 'Polymers' },
  { groupCode: 'ADDITIVE', groupName: 'Additives' },
];

type Spec = {
  specification: string;
  value?: string;
  min?: number;
  target?: number;
  max?: number;
  uom?: string;
};

type MaterialSeed = {
  code: string;
  category: string;
  group: string;
  type: string;
  scalars: Record<string, unknown>;
  specs: Spec[];
  suppliers: { code: string; theirCode: string; leadTimeDays?: number }[];
  packagings: { packagingType: string; quantity: number; uom: string }[];
  substitutes: { code: string; priority: number; approvalRequired: boolean }[];
  // Units beyond the base. The base row is derived from the material's own
  // unitOfMeasure and must not be repeated here.
  extraUnits: { uom: string; usageType: string }[];
  // Conversions true only of this material.
  conversions: { from: string; to: string; factor: number; rounding: string }[];
};

const MATERIALS: MaterialSeed[] = [
  {
    code: 'MAT001',
    category: 'DIRECT',
    group: 'METAL',
    // Structural steel is a raw material, not a consumable.
    type: 'RAW_MATERIAL',
    scalars: {
      revision: 'A',
      revisionDescription: 'Initial release against EN 10025.',
      approvalStatus: 'Approved',
      incomingInspectionRequired: true,
      cocRequired: true,
      lotControlled: true,
      inventoryMethod: 'FIFO',
      reorderLevel: 50,
    },
    specs: [
      { specification: 'Grade', value: 'A36' },
      { specification: 'Bar Length', min: 5.95, target: 6, max: 6.05, uom: 'm' },
      { specification: 'Diameter', min: 11.8, target: 12, max: 12.2, uom: 'mm' },
    ],
    suppliers: [
      { code: 'SUP001', theirCode: 'GC-STL-A36', leadTimeDays: 14 },
      // No lead time: inherits Metals Inc.'s own default of 21 days.
      { code: 'SUP002', theirCode: 'MI-A36-12' },
    ],
    packagings: [{ packagingType: 'Pallet', quantity: 500, uom: 'kg' }],
    substitutes: [],
    extraUnits: [{ uom: 't', usageType: 'Purchase' }],
    conversions: [],
  },
  {
    code: 'MAT002',
    category: 'DIRECT',
    group: 'METAL',
    type: 'RAW_MATERIAL',
    scalars: {
      revision: 'A',
      revisionDescription: 'Initial release, 6061-T6 temper.',
      approvalStatus: 'Approved',
      incomingInspectionRequired: true,
      cocRequired: true,
      lotControlled: true,
      inventoryMethod: 'FIFO',
      reorderLevel: 30,
    },
    specs: [
      { specification: 'Grade', value: '6061' },
      { specification: 'Sheet Size', value: '1x2m' },
      { specification: 'Thickness', min: 1.9, target: 2, max: 2.1, uom: 'mm' },
    ],
    suppliers: [{ code: 'SUP002', theirCode: 'MI-AL-6061', leadTimeDays: 21 }],
    packagings: [{ packagingType: 'Pallet', quantity: 50, uom: 'sheet' }],
    substitutes: [],
    extraUnits: [{ uom: 'box', usageType: 'Receiving' }],
    // A box of THIS sheet holds 25. True of this material only, which is
    // exactly what a material-scoped conversion is for.
    conversions: [{ from: 'box', to: 'sheet', factor: 25, rounding: 'Whole Number' }],
  },
  {
    code: 'MAT003',
    category: 'DIRECT',
    group: 'POLYMER',
    type: 'RAW_MATERIAL',
    scalars: {
      revision: 'B',
      revisionDescription: 'Melt flow tightened after the 2025 process review.',
      approvalStatus: 'Approved',
      incomingInspectionRequired: true,
      coaRequired: true,
      lotControlled: true,
      batchControlled: true,
      expiryControlled: true,
      inventoryMethod: 'FEFO',
      reorderLevel: 100,
    },
    specs: [
      { specification: 'Type', value: 'ABS' },
      { specification: 'Colour', value: 'White' },
      { specification: 'Melt Flow Index', min: 18, target: 20, max: 22 },
      { specification: 'Moisture', min: 0, target: 0.05, max: 0.1, uom: '%' },
    ],
    suppliers: [
      { code: 'SUP001', theirCode: 'GC-ABS-20', leadTimeDays: 14 },
      { code: 'SUP003', theirCode: 'PS-ABS-W' },
    ],
    packagings: [{ packagingType: 'Bag', quantity: 25, uom: 'kg' }],
    // ABS and PP stand in for each other on non-critical parts.
    substitutes: [{ code: 'MAT004', priority: 1, approvalRequired: true }],
    extraUnits: [{ uom: 't', usageType: 'Purchase' }],
    conversions: [],
  },
  {
    code: 'MAT004',
    category: 'DIRECT',
    group: 'POLYMER',
    type: 'RAW_MATERIAL',
    scalars: {
      revision: 'A',
      revisionDescription: 'Initial release.',
      approvalStatus: 'Approved',
      incomingInspectionRequired: true,
      coaRequired: true,
      lotControlled: true,
      batchControlled: true,
      expiryControlled: true,
      inventoryMethod: 'FEFO',
      reorderLevel: 100,
    },
    specs: [
      { specification: 'Type', value: 'PP' },
      { specification: 'Colour', value: 'Natural' },
      { specification: 'Melt Flow Index', min: 10, target: 12, max: 14 },
      { specification: 'Moisture', min: 0, target: 0.05, max: 0.1, uom: '%' },
    ],
    suppliers: [{ code: 'SUP003', theirCode: 'PS-PP-12', leadTimeDays: 10 }],
    packagings: [{ packagingType: 'Bag', quantity: 25, uom: 'kg' }],
    substitutes: [{ code: 'MAT003', priority: 1, approvalRequired: true }],
    extraUnits: [],
    conversions: [],
  },
  {
    code: 'MAT005',
    category: 'INDIRECT',
    group: 'ADDITIVE',
    type: 'CONSUMABLE',
    scalars: {
      revision: 'A',
      revisionDescription: 'Initial release, N330 grade.',
      approvalStatus: 'Approved',
      incomingInspectionRequired: true,
      quarantineRequired: true,
      coaRequired: true,
      batchControlled: true,
      expiryControlled: true,
      inventoryMethod: 'FEFO',
      reorderLevel: 100,
    },
    specs: [
      { specification: 'Type', value: 'N330' },
      { specification: 'Particle Size', min: 26, target: 28, max: 30, uom: 'mm' },
      { specification: 'Ash Content', min: 0, target: 0.2, max: 0.5, uom: '%' },
    ],
    suppliers: [{ code: 'SUP001', theirCode: 'GC-CB-N330', leadTimeDays: 14 }],
    packagings: [{ packagingType: 'Bag', quantity: 20, uom: 'kg' }],
    substitutes: [],
    extraUnits: [],
    conversions: [],
  },
];

export async function seedMaterials(prisma: PrismaClient) {
  // ── Units the materials reference ────────────────────────────────────────
  for (const c of EXTRA_UOM_CATEGORIES) {
    await prisma.uomCategory.upsert({
      where: { categoryCode: c.categoryCode },
      update: { categoryName: c.categoryName, dimension: c.dimension },
      create: c,
    });
  }
  const uomCatId = Object.fromEntries(
    (await prisma.uomCategory.findMany()).map((c) => [c.categoryCode, c.id]),
  );

  for (const u of EXTRA_UNITS) {
    const data = {
      uomCode: u.uomCode,
      name: u.name,
      symbol: u.symbol,
      categoryId: uomCatId[u.category],
      decimalPlaces: u.decimalPlaces,
      isBaseUom: u.isBase ?? false,
      description: u.description,
    };
    await prisma.unitOfMeasure.upsert({
      where: { symbol: u.symbol },
      update: data,
      create: data,
    });
  }
  const uomId = Object.fromEntries(
    (await prisma.unitOfMeasure.findMany()).map((u) => [u.symbol, u.id]),
  );

  // ── Classification ───────────────────────────────────────────────────────
  for (const c of MATERIAL_CATEGORIES) {
    await prisma.materialCategory.upsert({
      where: { categoryCode: c.categoryCode },
      update: { categoryName: c.categoryName },
      create: c,
    });
  }
  for (const g of MATERIAL_GROUPS) {
    await prisma.materialGroup.upsert({
      where: { groupCode: g.groupCode },
      update: { groupName: g.groupName },
      create: g,
    });
  }
  const catId = Object.fromEntries(
    (await prisma.materialCategory.findMany()).map((c) => [c.categoryCode, c.id]),
  );
  const grpId = Object.fromEntries(
    (await prisma.materialGroup.findMany()).map((g) => [g.groupCode, g.id]),
  );
  const typeId = Object.fromEntries(
    (await prisma.materialType.findMany()).map((t) => [t.typeCode, t.id]),
  );
  const partnerId = Object.fromEntries(
    (await prisma.businessPartner.findMany()).map((p) => [p.partnerCode, p.id]),
  );

  // ── The materials themselves ─────────────────────────────────────────────
  const materialId: Record<string, number> = {};
  for (const m of MATERIALS) {
    const row = await prisma.material.update({
      where: { materialCode: m.code },
      data: {
        categoryId: catId[m.category],
        groupId: grpId[m.group],
        typeId: typeId[m.type],
        revisionEffectiveFrom: new Date('2026-01-01'),
        ...m.scalars,
      } as never,
    });
    materialId[m.code] = row.id;
  }

  // Children second, so a substitute can point at a material seeded after it.
  for (const m of MATERIALS) {
    const id = materialId[m.code];

    await prisma.materialSpecification.deleteMany({ where: { materialId: id } });
    await prisma.materialSpecification.createMany({
      data: m.specs.map((s, i) => ({
        materialId: id,
        specification: s.specification,
        value: s.value ?? null,
        minimumLimit: s.min ?? null,
        target: s.target ?? null,
        maximumLimit: s.max ?? null,
        uomId: s.uom ? (uomId[s.uom] ?? null) : null,
        sortOrder: i,
      })),
    });

    await prisma.materialSupplier.deleteMany({ where: { materialId: id } });
    await prisma.materialSupplier.createMany({
      data: m.suppliers.map((s, i) => ({
        materialId: id,
        supplierId: partnerId[s.code],
        supplierMaterialCode: s.theirCode,
        // Left null where the supplier's own default applies.
        leadTimeDays: s.leadTimeDays ?? null,
        status: 'Active',
        sortOrder: i,
      })),
    });

    await prisma.materialPackaging.deleteMany({ where: { materialId: id } });
    await prisma.materialPackaging.createMany({
      data: m.packagings.map((pk, i) => ({
        materialId: id,
        packagingType: pk.packagingType,
        quantity: pk.quantity,
        packageUomId: uomId[pk.uom] ?? null,
        status: 'Active',
        sortOrder: i,
      })),
    });

    await prisma.materialSubstitute.deleteMany({ where: { materialId: id } });
    await prisma.materialSubstitute.createMany({
      data: m.substitutes.map((sb, i) => ({
        materialId: id,
        substituteMaterialId: materialId[sb.code],
        priority: sb.priority,
        approvalRequired: sb.approvalRequired,
        effectiveFrom: new Date('2026-01-01'),
        sortOrder: i,
      })),
    });

    // Units live in the UoM module. The Base row is derived from the material's
    // own unitOfMeasure — never listed in `extraUnits`.
    const material = await prisma.material.findUnique({
      where: { id },
      select: { materialName: true, unitOfMeasure: true },
    });
    await prisma.uomAssignment.deleteMany({
      where: { entityType: 'Material', entityId: id },
    });
    const baseId = material?.unitOfMeasure ? uomId[material.unitOfMeasure] : undefined;
    const assignments = [
      ...(baseId
        ? [{ uomId: baseId, usageType: 'Base', isDefault: true }]
        : []),
      ...m.extraUnits
        .filter((e) => uomId[e.uom] && uomId[e.uom] !== baseId)
        .map((e) => ({ uomId: uomId[e.uom], usageType: e.usageType, isDefault: false })),
    ];
    if (assignments.length) {
      await prisma.uomAssignment.createMany({
        data: assignments.map((a) => ({
          entityType: 'Material',
          entityId: id,
          entityName: material!.materialName,
          uomId: a.uomId,
          usageType: a.usageType,
          isDefault: a.isDefault,
          status: 'Active',
        })),
      });
    }

    await prisma.uomConversion.deleteMany({ where: { materialId: id, scope: 'Material' } });
    if (m.conversions.length) {
      await prisma.uomConversion.createMany({
        data: m.conversions.map((c) => ({
          fromUomId: uomId[c.from],
          toUomId: uomId[c.to],
          scope: 'Material' as const,
          materialId: id,
          factor: c.factor,
          rounding: c.rounding,
          status: 'Active',
        })),
      });
    }

    // The Materials list and the partner form read `supplierId`; keep it
    // agreeing with row 0 of the supplier list.
    const first = await prisma.materialSupplier.findFirst({
      where: { materialId: id },
      orderBy: { sortOrder: 'asc' },
      include: { supplier: { select: { partnerName: true } } },
    });
    if (first) {
      await prisma.material.update({
        where: { id },
        data: { supplierId: first.supplierId, supplierName: first.supplier.partnerName },
      });
    }
  }

  console.log('✅ Materials aligned to the wizard: specs, suppliers, packaging, substitutes, units');
}
