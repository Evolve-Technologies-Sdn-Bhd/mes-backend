import { PrismaClient } from '@prisma/client';

// Product master data, aligned to the seven-step Add Product wizard.
//
// The three products predate this module: they were a code and a name only,
// with no classification, revision, variants, packaging or traceability. They
// are FILLED IN rather than replaced, because BOMs and work orders already
// point at those ids — creating new products would leave production pointing
// at the old shells.
//
// Their names are left alone too. PROD001's BOM is steel bar, ABS resin and
// carbon black, so it is an engineered moulded part; renaming it after the
// mockup's hand sanitizer would make its own BOM nonsense.
//
// Everything a product points at comes from the module that owns it: units
// from Unit of Measure, customers from Business Partner, the production line
// from Organization Structure.

const CATEGORIES = [
  { categoryCode: 'PC-FG', categoryName: 'Finished Good' },
  { categoryCode: 'PC-SFG', categoryName: 'Semi-Finished Good' },
  { categoryCode: 'PC-COMP', categoryName: 'Component' },
];

const GROUPS = [
  { groupCode: 'PG-MOULD', groupName: 'Moulded Parts' },
  { groupCode: 'PG-FAB', groupName: 'Fabricated Parts' },
  { groupCode: 'PG-CMPD', groupName: 'Compounds' },
];

const FAMILIES = [
  { familyCode: 'PF-ENCL', familyName: 'Enclosures', description: 'Housings and covers that enclose an assembly.' },
  { familyCode: 'PF-STRUCT', familyName: 'Structural', description: 'Load-bearing brackets, frames and mounts.' },
  { familyCode: 'PF-MBATCH', familyName: 'Masterbatch', description: 'Pigmented compound supplied to the moulding lines.' },
];

// The vocabulary variants are described by. A Number attribute carries a unit
// from the UoM module rather than "mm" typed into the value.
const ATTRIBUTES = [
  { attributeCode: 'ATT-COL', attributeName: 'Colour', dataType: 'Text', uomSymbol: null },
  { attributeCode: 'ATT-GRADE', attributeName: 'Material Grade', dataType: 'Text', uomSymbol: null },
  { attributeCode: 'ATT-THICK', attributeName: 'Wall Thickness', dataType: 'Number', uomSymbol: 'mm' },
  { attributeCode: 'ATT-FINISH', attributeName: 'Surface Finish', dataType: 'Text', uomSymbol: null },
  { attributeCode: 'ATT-MASS', attributeName: 'Part Mass', dataType: 'Number', uomSymbol: 'g' },
];

type SpecSeed = {
  variantCode: string | null;
  specification: string;
  value?: string;
  min?: number;
  target?: number;
  max?: number;
  uomSymbol?: string;
};

type ProductSeed = {
  productCode: string;
  categoryCode: string;
  groupCode: string;
  familyCode: string;
  productType: string;
  baseUom: string;
  revision: string;
  revisionDescription: string;
  approvalStatus: string;
  effectiveFrom: string;
  orgUnitCode: string;
  productionStrategy: string;
  productionMode: string;
  quality: Record<string, boolean>;
  traceability: Record<string, boolean>;
  variants: { variantCode: string; variantName: string; attributes: Record<string, string> }[];
  specifications: SpecSeed[];
  extraUoms: { symbol: string; usageType: string }[];
  packagings: {
    packagingType: string;
    quantity: number;
    packageUomSymbol: string;
    netWeight?: number;
    grossWeight?: number;
    weightUomSymbol?: string;
  }[];
  customers: {
    partnerCode: string;
    customerProductCode: string;
    customerProductName: string;
    customerSpecification?: string;
  }[];
};

const PRODUCTS: ProductSeed[] = [
  {
    // Steel bar + ABS resin + carbon black: a moulded enclosure on a steel frame.
    productCode: 'PROD001',
    categoryCode: 'PC-FG',
    groupCode: 'PG-MOULD',
    familyCode: 'PF-ENCL',
    productType: 'Variant Product',
    baseUom: 'pcs',
    // Its BOM already has a revision B, so the product is on B too.
    revision: 'B',
    revisionDescription: 'Increased steel content and wall thickness after field cracking reports.',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-03-01',
    orgUnitCode: 'LINE-01',
    productionStrategy: 'Make to Stock',
    productionMode: 'Batch',
    quality: {
      inProcessInspectionRequired: true,
      finalInspectionRequired: true,
      certificateRequired: false,
      qualityReleaseRequired: true,
    },
    traceability: {
      lotControlled: true,
      batchControlled: true,
      serialControlled: false,
      genealogyRequired: true,
      expiryControlled: false,
    },
    variants: [
      {
        variantCode: 'WGT-A-BLK',
        variantName: 'Widget A Black',
        attributes: { 'ATT-COL': 'Black', 'ATT-GRADE': 'ABS-HI', 'ATT-THICK': '3.0', 'ATT-FINISH': 'Matte' },
      },
      {
        variantCode: 'WGT-A-GRY',
        variantName: 'Widget A Grey',
        attributes: { 'ATT-COL': 'Grey', 'ATT-GRADE': 'ABS-HI', 'ATT-THICK': '3.0', 'ATT-FINISH': 'Textured' },
      },
    ],
    specifications: [
      // No variant = every variant, which is what "All Variants" means.
      { variantCode: null, specification: 'Wall Thickness', min: 2.8, target: 3.0, max: 3.2, uomSymbol: 'mm' },
      { variantCode: null, specification: 'Part Mass', min: 415, target: 430, max: 445, uomSymbol: 'g' },
      // Tighter on the black variant: the darker pigment shows gloss variation.
      { variantCode: 'WGT-A-BLK', specification: 'Gloss Level', min: 4, target: 6, max: 8, uomSymbol: '%' },
    ],
    extraUoms: [{ symbol: 'ctn', usageType: 'Shipping' }],
    packagings: [
      { packagingType: 'Box', quantity: 1, packageUomSymbol: 'pcs', netWeight: 0.43, grossWeight: 0.49, weightUomSymbol: 'kg' },
      { packagingType: 'Carton', quantity: 24, packageUomSymbol: 'pcs', netWeight: 10.32, grossWeight: 11.4, weightUomSymbol: 'kg' },
    ],
    customers: [
      {
        partnerCode: 'CUST001',
        customerProductCode: 'APB-ENC-1140',
        customerProductName: 'Enclosure Assy 1140',
        customerSpecification: 'Deliver on their own returnable trays; no loose cartons accepted.',
      },
      {
        partnerCode: 'CUST002',
        customerProductCode: 'CG-HSG-88',
        customerProductName: 'Housing 88 Grey',
        customerSpecification: 'Grey variant only. Label each carton with their PO line number.',
      },
    ],
  },
  {
    // Aluminium sheet + PP resin: a fabricated structural bracket.
    productCode: 'PROD002',
    categoryCode: 'PC-FG',
    groupCode: 'PG-FAB',
    familyCode: 'PF-STRUCT',
    productType: 'Variant Product',
    baseUom: 'pcs',
    revision: 'A',
    revisionDescription: 'Initial release.',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-01-15',
    orgUnitCode: 'WC-CUT',
    productionStrategy: 'Make to Order',
    productionMode: 'Discrete',
    quality: {
      inProcessInspectionRequired: true,
      finalInspectionRequired: true,
      certificateRequired: true,
      qualityReleaseRequired: true,
    },
    traceability: {
      lotControlled: true,
      batchControlled: false,
      serialControlled: true,
      genealogyRequired: true,
      expiryControlled: false,
    },
    variants: [
      {
        variantCode: 'GDG-B-STD',
        variantName: 'Gadget B Standard',
        attributes: { 'ATT-GRADE': 'AL-5052', 'ATT-THICK': '1.5', 'ATT-FINISH': 'Anodised' },
      },
      {
        variantCode: 'GDG-B-HD',
        variantName: 'Gadget B Heavy Duty',
        attributes: { 'ATT-GRADE': 'AL-6061', 'ATT-THICK': '2.5', 'ATT-FINISH': 'Anodised' },
      },
    ],
    specifications: [
      { variantCode: null, specification: 'Sheet Thickness', min: 1.4, target: 1.5, max: 1.6, uomSymbol: 'mm' },
      { variantCode: 'GDG-B-HD', specification: 'Sheet Thickness', min: 2.4, target: 2.5, max: 2.6, uomSymbol: 'mm' },
      { variantCode: null, specification: 'Surface Finish', value: 'Anodised, Clear' },
    ],
    extraUoms: [{ symbol: 'box', usageType: 'Packaging' }],
    packagings: [
      { packagingType: 'Box', quantity: 10, packageUomSymbol: 'pcs', netWeight: 3.2, grossWeight: 3.6, weightUomSymbol: 'kg' },
    ],
    customers: [
      {
        // An anodised bracket with a certificate requirement fits the medical
        // customer, who is the one asking for the certificate.
        partnerCode: 'CUST003',
        customerProductCode: 'MD-BRK-220',
        customerProductName: 'Mounting Bracket 220',
        customerSpecification: 'Certificate of conformance with every delivery.',
      },
    ],
  },
  {
    // ABS resin + carbon black in bulk: the pigmented compound the lines feed on.
    productCode: 'PROD003',
    categoryCode: 'PC-SFG',
    groupCode: 'PG-CMPD',
    familyCode: 'PF-MBATCH',
    productType: 'Bulk Product',
    baseUom: 'kg',
    revision: 'A',
    revisionDescription: 'Initial release.',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-01-15',
    orgUnitCode: 'AR-ASM',
    productionStrategy: 'Make to Stock',
    productionMode: 'Continuous',
    quality: {
      inProcessInspectionRequired: true,
      finalInspectionRequired: false,
      certificateRequired: false,
      qualityReleaseRequired: true,
    },
    traceability: {
      lotControlled: true,
      batchControlled: true,
      serialControlled: false,
      genealogyRequired: false,
      // It is a compound with a shelf life, so it expires.
      expiryControlled: true,
    },
    // A bulk product is sold by quantity, not as named variants.
    variants: [],
    specifications: [
      { variantCode: null, specification: 'Carbon Loading', min: 2.8, target: 3.0, max: 3.3, uomSymbol: '%' },
      { variantCode: null, specification: 'Moisture', min: 0, target: 0.05, max: 0.1, uomSymbol: '%' },
      { variantCode: null, specification: 'Appearance', value: 'Uniform black pellets, no streaking' },
    ],
    extraUoms: [{ symbol: 't', usageType: 'Planning' }],
    packagings: [
      { packagingType: 'Bulk Container', quantity: 500, packageUomSymbol: 'kg', netWeight: 500, grossWeight: 528, weightUomSymbol: 'kg' },
    ],
    // Consumed internally by the moulding lines rather than sold on.
    customers: [],
  },
];

const prisma = new PrismaClient();

async function main() {
  // ── Classification ────────────────────────────────────────
  for (const c of CATEGORIES) {
    await prisma.productCategory.upsert({
      where: { categoryCode: c.categoryCode },
      update: { categoryName: c.categoryName, status: 'Active' },
      create: { ...c, status: 'Active' },
    });
  }
  for (const g of GROUPS) {
    await prisma.productGroup.upsert({
      where: { groupCode: g.groupCode },
      update: { groupName: g.groupName, status: 'Active' },
      create: { ...g, status: 'Active' },
    });
  }
  for (const f of FAMILIES) {
    await prisma.productFamily.upsert({
      where: { familyCode: f.familyCode },
      update: { familyName: f.familyName, description: f.description, status: 'Active' },
      create: { ...f, status: 'Active' },
    });
  }

  // ── Attributes ────────────────────────────────────────────
  const units = await prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } });
  const uomId = (symbol?: string | null) =>
    symbol ? (units.find((u) => u.symbol === symbol)?.id ?? null) : null;

  for (const a of ATTRIBUTES) {
    await prisma.productAttribute.upsert({
      where: { attributeCode: a.attributeCode },
      update: { attributeName: a.attributeName, dataType: a.dataType, uomId: uomId(a.uomSymbol), status: 'Active' },
      create: {
        attributeCode: a.attributeCode,
        attributeName: a.attributeName,
        dataType: a.dataType,
        uomId: uomId(a.uomSymbol),
        status: 'Active',
      },
    });
  }

  const categories = await prisma.productCategory.findMany();
  const groups = await prisma.productGroup.findMany();
  const families = await prisma.productFamily.findMany();
  const attributes = await prisma.productAttribute.findMany();
  const orgUnits = await prisma.organizationUnit.findMany({ select: { id: true, unitCode: true } });
  const partners = await prisma.businessPartner.findMany({ select: { id: true, partnerCode: true } });

  // ── Products ──────────────────────────────────────────────
  for (const p of PRODUCTS) {
    const product = await prisma.product.findUnique({ where: { productCode: p.productCode } });
    if (!product) {
      console.log(`  ! ${p.productCode} not found — skipped`);
      continue;
    }
    const id = product.id;

    await prisma.product.update({
      where: { id },
      data: {
        categoryId: categories.find((c) => c.categoryCode === p.categoryCode)?.id ?? null,
        groupId: groups.find((g) => g.groupCode === p.groupCode)?.id ?? null,
        familyId: families.find((f) => f.familyCode === p.familyCode)?.id ?? null,
        productType: p.productType,
        baseUom: p.baseUom,
        status: 'Active',
        revision: p.revision,
        revisionDescription: p.revisionDescription,
        approvalStatus: p.approvalStatus,
        revisionEffectiveFrom: new Date(p.effectiveFrom),
        defaultOrgUnitId: orgUnits.find((u) => u.unitCode === p.orgUnitCode)?.id ?? null,
        productionStrategy: p.productionStrategy,
        productionMode: p.productionMode,
        ...p.quality,
        ...p.traceability,
      },
    });

    // Variants, with their attribute values.
    await prisma.productVariant.deleteMany({ where: { productId: id } });
    const variantIdByCode = new Map<string, number>();
    for (const [i, v] of p.variants.entries()) {
      const created = await prisma.productVariant.create({
        data: {
          productId: id,
          variantCode: v.variantCode,
          variantName: v.variantName,
          status: 'Active',
          sortOrder: i,
        },
      });
      variantIdByCode.set(v.variantCode, created.id);
      const rows = Object.entries(v.attributes)
        .map(([code, value], j) => ({
          variantId: created.id,
          attributeId: attributes.find((a) => a.attributeCode === code)?.id,
          value,
          sortOrder: j,
        }))
        .filter((r): r is { variantId: number; attributeId: number; value: string; sortOrder: number } =>
          r.attributeId !== undefined,
        );
      if (rows.length) await prisma.productVariantAttribute.createMany({ data: rows });
    }

    // Specifications. A null variant means every variant.
    await prisma.productSpecification.deleteMany({ where: { productId: id } });
    await prisma.productSpecification.createMany({
      data: p.specifications.map((s, i) => ({
        productId: id,
        variantId: s.variantCode ? (variantIdByCode.get(s.variantCode) ?? null) : null,
        specification: s.specification,
        value: s.value ?? null,
        minimumLimit: s.min ?? null,
        target: s.target ?? null,
        maximumLimit: s.max ?? null,
        uomId: uomId(s.uomSymbol),
        sortOrder: i,
      })),
    });

    // Packaging.
    await prisma.productPackaging.deleteMany({ where: { productId: id } });
    await prisma.productPackaging.createMany({
      data: p.packagings.map((k, i) => ({
        productId: id,
        packagingType: k.packagingType,
        quantity: k.quantity,
        packageUomId: uomId(k.packageUomSymbol),
        netWeight: k.netWeight ?? null,
        grossWeight: k.grossWeight ?? null,
        weightUomId: uomId(k.weightUomSymbol),
        status: 'Active',
        sortOrder: i,
      })),
    });

    // Customer mapping. A partner code that does not resolve is skipped rather
    // than guessed at.
    await prisma.partnerProduct.deleteMany({ where: { productId: id } });
    const mappings = p.customers
      .map((c, i) => ({
        productId: id,
        partnerId: partners.find((x) => x.partnerCode === c.partnerCode)?.id,
        customerProductCode: c.customerProductCode,
        customerProductName: c.customerProductName,
        customerSpecification: c.customerSpecification ?? null,
        sortOrder: i,
      }))
      .filter((m): m is typeof m & { partnerId: number } => m.partnerId !== undefined);
    if (mappings.length) await prisma.partnerProduct.createMany({ data: mappings });

    // UoM assignments, the same way the service derives them: a Base row from
    // the product's own Base UoM, plus the extras.
    await prisma.uomAssignment.deleteMany({ where: { entityType: 'Product', entityId: id } });
    const baseId = uomId(p.baseUom);
    const assignments: {
      entityType: string;
      entityId: number;
      entityName: string;
      uomId: number;
      usageType: string;
      isDefault: boolean;
      status: string;
    }[] = [];
    if (baseId) {
      assignments.push({
        entityType: 'Product',
        entityId: id,
        entityName: product.productName,
        uomId: baseId,
        usageType: 'Production Output',
        isDefault: true,
        status: 'Active',
      });
    }
    for (const e of p.extraUoms) {
      const uid = uomId(e.symbol);
      if (!uid || uid === baseId) continue;
      assignments.push({
        entityType: 'Product',
        entityId: id,
        entityName: product.productName,
        uomId: uid,
        usageType: e.usageType,
        isDefault: false,
        status: 'Active',
      });
    }
    if (assignments.length) await prisma.uomAssignment.createMany({ data: assignments });

    console.log(
      `  ✓ ${p.productCode}: ${p.variants.length} variants, ${p.specifications.length} specs, ` +
        `${p.packagings.length} packagings, ${mappings.length} customers, ${assignments.length} UoM rows`,
    );
  }
}

main()
  .then(() => console.log('Product master seeded.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
