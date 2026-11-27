import { PrismaClient } from '@prisma/client';

// Bill of Material seed.
//
// The axle-assembly BOM from the screenshots, plus the assembly, repair and
// disassembly BOMs that make the type-specific tabs show something. Written
// against the products, materials and units that already exist so every
// reference resolves.
//
// It goes through the API so the feature matrix, the cost derivation and the
// current-revision mirroring are all produced by the same code the form uses.

const API = 'http://localhost:3000/api';

const post = async (path: string, body: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} -> ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
};

const prisma = new PrismaClient();

async function main() {
  const [products, materials, uoms, units] = await Promise.all([
    prisma.product.findMany({ select: { id: true, productCode: true, productName: true } }),
    prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true } }),
    prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } }),
    prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, unitName: true } }),
  ]);

  const uom = (symbol: string) => uoms.find((u) => u.symbol === symbol)?.id ?? uoms[0]?.id ?? null;
  const product = (i: number) => products[i % products.length]?.id ?? null;
  const material = (i: number) => materials[i % materials.length]?.id ?? null;
  const plant = units.find((u) => u.unitCode.startsWith('PLT'))?.id ?? units[0]?.id ?? null;

  const KG = uom('kg');
  const PCS = uom('pcs') ?? uom('ea') ?? uom('unit') ?? uoms[0]?.id ?? null;
  const L = uom('L');

  // Anything already seeded is removed first, so re-running does not pile up
  // duplicates or trip the unique BOM code.
  const codes = ['BOM-AXL-001', 'BOM-MB-002', 'BOM-PIN-003', 'BOM-REP-004', 'BOM-DIS-005', 'BOM-AXL-ALT-001'];
  await prisma.productBom.deleteMany({ where: { bomCode: { in: codes } } });

  // ── BOM-AXL-001: the one the screenshots show ──────────────
  const axle = await post('product-bom', {
    bomCode: 'BOM-AXL-001',
    bomName: 'Automotive Axle Assembly',
    productId: product(0),
    description: 'Axle shaft assembly for the JB plant.',
    bomType: 'Manufacturing',
    lifecycleStatus: 'Active',
    revisionNo: 'Rev 04',
    baseQuantity: 1,
    baseUomId: PCS,
    plantId: plant,
    revisionStatus: 'Released',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-08-01',
    revisionDescription: 'Lubricant changed to the high-temperature grade.',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(0),
        componentName: 'Stainless Steel Coil', requiredQuantity: 8.5, uomId: KG,
        issueMethod: 'Backflush', mandatory: true,
        scrapMethod: 'PERCENTAGE', scrapPercentage: 2,
        costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        unitCost: 8.2, currency: 'MYR', costEffectiveDate: '2026-08-01',
        // One substitute and one effectivity, so the Component Rules step has
        // something to show.
        substitutes: [
          { substituteMaterialId: material(1), substituteName: 'Stainless Steel 316', priority: 1, substitutionRatio: 1, approvalRequired: true },
        ],
        effectivities: [
          { plantId: plant, productVariant: 'Standard', effectiveFrom: '2026-08-01', status: 'Active' },
        ],
      },
      {
        sequence: 20, componentType: 'PRODUCT', productId: product(1),
        componentName: 'Bearing Assembly', requiredQuantity: 2, uomId: PCS,
        issueMethod: 'Manual Issue', mandatory: true,
        costSource: 'Standard Cost', costVersion: 'MCV-2026-08',
        unitCost: 8.5, currency: 'MYR', costEffectiveDate: '2026-08-01',
      },
      {
        sequence: 30, componentType: 'MATERIAL', materialId: material(2),
        componentName: 'Industrial Lubricant', requiredQuantity: 0.05, uomId: L,
        issueMethod: 'Backflush', mandatory: true,
        scrapMethod: 'PERCENTAGE', scrapPercentage: 1,
        costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        unitCost: 12, currency: 'MYR', costEffectiveDate: '2026-08-01',
      },
      {
        sequence: 40, componentType: 'PACKAGING', productId: product(2),
        componentName: 'Packaging Box', requiredQuantity: 1, uomId: PCS,
        issueMethod: 'Manual Issue', mandatory: false,
        costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        unitCost: 1.2, currency: 'MYR', costEffectiveDate: '2026-08-01',
      },
    ],
  });

  // ── An alternative to it, for the Alternatives tab ─────────
  const altBom = await post('product-bom', {
    bomCode: 'BOM-AXL-ALT-001',
    bomName: 'Automotive Axle Assembly (alternative)',
    // The same product — an alternative is a different way to build the same
    // thing, and the server refuses one that is not.
    productId: product(0),
    description: 'Used when stainless coil is short.',
    bomType: 'Manufacturing',
    lifecycleStatus: 'Active',
    revisionNo: 'Rev 02',
    baseQuantity: 1,
    baseUomId: PCS,
    plantId: plant,
    revisionStatus: 'Released',
    approvalStatus: 'Approved',
    effectiveFrom: '2026-08-01',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(1),
        componentName: 'Aluminium Sheet', requiredQuantity: 9, uomId: KG,
        issueMethod: 'Backflush', mandatory: true,
        scrapMethod: 'PERCENTAGE', scrapPercentage: 3,
        costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        unitCost: 7.4, currency: 'MYR', costEffectiveDate: '2026-08-01',
      },
    ],
  });

  await post('product-bom/alternatives', {
    primaryRevisionId: axle.currentRevisionRow.id,
    alternativeRevisionId: altBom.currentRevisionRow.id,
    priority: 1,
    usageCondition: 'Material shortage',
    status: 'Active',
  });

  // ── BOM-MB-002 / BOM-PIN-003 / BOM-REP-004 ─────────────────
  await post('product-bom', {
    bomCode: 'BOM-MB-002', bomName: 'Engine Mount Assembly', productId: product(1),
    bomType: 'Assembly', lifecycleStatus: 'Active',
    revisionNo: 'Rev 02', baseQuantity: 1, baseUomId: PCS, plantId: plant,
    revisionStatus: 'Released', approvalStatus: 'Approved', effectiveFrom: '2026-08-01',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(1),
        componentName: 'Mounting Bracket Blank', requiredQuantity: 1, uomId: PCS,
        issueMethod: 'Pick & Issue', mandatory: true,
        unitCost: 14.5, currency: 'MYR', costSource: 'Standard Cost', costVersion: 'MCV-2026-08',
        costEffectiveDate: '2026-08-01',
      },
      {
        sequence: 20, componentType: 'MATERIAL', materialId: material(3),
        componentName: 'Vibration Damper', requiredQuantity: 2, uomId: PCS,
        issueMethod: 'Backflush', mandatory: true,
        scrapMethod: 'FIXED_QUANTITY', fixedScrapQuantity: 0.1,
        unitCost: 6.25, currency: 'MYR', costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        costEffectiveDate: '2026-08-01',
      },
    ],
  });

  await post('product-bom', {
    bomCode: 'BOM-PIN-003', bomName: 'Precision Pin Assembly', productId: product(2),
    bomType: 'Manufacturing', lifecycleStatus: 'Draft',
    // Stated per 100, which is what Base Quantity is for.
    revisionNo: 'Rev 03', baseQuantity: 100, baseUomId: PCS, plantId: plant,
    revisionStatus: 'Draft', approvalStatus: 'Pending', effectiveFrom: '2026-08-05',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(0),
        componentName: 'Steel Bar', requiredQuantity: 12, uomId: KG,
        issueMethod: 'Auto Issue', mandatory: true,
        scrapMethod: 'PERCENTAGE', scrapPercentage: 4,
        unitCost: 5.6, currency: 'MYR', costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        costEffectiveDate: '2026-08-05',
      },
    ],
  });

  await post('product-bom', {
    bomCode: 'BOM-REP-004', bomName: 'Axle Repair BOM', productId: product(0),
    bomType: 'Repair', lifecycleStatus: 'Active',
    revisionNo: 'Rev 01', baseQuantity: 1, baseUomId: PCS, plantId: plant,
    revisionStatus: 'Approved', approvalStatus: 'Approved', effectiveFrom: '2026-08-10',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(2),
        componentName: 'Replacement Seal Kit', requiredQuantity: 1, uomId: PCS,
        issueMethod: 'Manual Issue', mandatory: true,
        unitCost: 22, currency: 'MYR', costSource: 'Supplier Cost', costVersion: 'MCV-2026-08',
        costEffectiveDate: '2026-08-10',
      },
    ],
  });

  // ── BOM-DIS-005: a disassembly BOM, for the Recovery tab ───
  // Scrap rules are deliberately absent — the server refuses them on this type.
  const dis = await post('product-bom', {
    bomCode: 'BOM-DIS-005', bomName: 'Axle Disassembly BOM', productId: product(0),
    bomType: 'Disassembly', lifecycleStatus: 'Active',
    revisionNo: 'Rev 01', baseQuantity: 1, baseUomId: PCS, plantId: plant,
    revisionStatus: 'Released', approvalStatus: 'Approved', effectiveFrom: '2026-08-18',
    components: [
      {
        sequence: 10, componentType: 'MATERIAL', materialId: material(0),
        componentName: 'Used Axle Assembly', requiredQuantity: 1, uomId: PCS,
        issueMethod: 'Manual Issue', mandatory: true,
        unitCost: 0, currency: 'MYR',
      },
    ],
  });

  const input = dis.currentRevisionRow.components[0];
  const recoveries = [
    ['REUSABLE_COMPONENT', 1, PCS, 100, true, 'RETURN_TO_INVENTORY', 'Refurbish'],
    ['REPAIRABLE_COMPONENT', 2, PCS, 80, true, 'REWORK', 'Repair'],
    ['RECYCLABLE_MATERIAL', 8, KG, 70, false, 'RETURN_TO_PRODUCTION', 'Recycle'],
    ['SCRAP', 1, KG, 10, false, 'SCRAP', 'Dispose'],
    ['WASTE', 0.5, KG, 5, false, 'DISPOSE', 'Dispose'],
  ] as const;
  for (const [cls, qty, u, pct, inspect, rule, dest] of recoveries) {
    await post('product-bom/recoveries', {
      componentId: input.id,
      outputClassification: cls,
      expectedQuantity: qty,
      uomId: u,
      recoveryPercentage: pct,
      inspectionRequired: inspect,
      dispositionRule: rule,
      destination: dest,
    });
  }

  console.log(`seeded ${codes.length} BOMs, 1 alternative and ${recoveries.length} recovery rows`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
