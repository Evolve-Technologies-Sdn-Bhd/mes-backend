import { PrismaClient } from '@prisma/client';

// Cost & Pricing Management seed.
//
// Written against the plant that already exists in this database — steel bar,
// ABS resin and carbon black going into moulded and fabricated parts — rather
// than the mockup's hand sanitizer, so every reference resolves to a real
// material, supplier, machine, plant and product.
//
// It goes through the API rather than Prisma for the records whose arithmetic
// the service owns (cost sheets, prices), so the seeded numbers are produced by
// the same code the forms use. Anything else is written directly.

const API = 'http://localhost:3000/api';

const post = async (path: string, body: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST ${path} -> ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
};
const get = async (path: string) => {
  const res = await fetch(`${API}/${path}`);
  return res.ok ? res.json() : [];
};

const prisma = new PrismaClient();

const COMPONENTS = [
  {
    costCode: 'CST-MAT',
    costName: 'Material Cost',
    costCategory: 'Direct Material',
    calculationMethod: 'Actual Transaction Cost',
    allocationBasis: 'Material Quantity',
    description: 'Cost of raw material consumed, taken from the material cost records.',
  },
  {
    costCode: 'CST-LAB',
    costName: 'Direct Labour',
    costCategory: 'Direct Labour',
    calculationMethod: 'Rate × Time',
    allocationBasis: 'Labour Hour',
    defaultRate: 18.5,
    uomSymbol: 'hr',
  },
  {
    costCode: 'CST-MCH',
    costName: 'Machine Cost',
    costCategory: 'Machine Cost',
    calculationMethod: 'Rate × Time',
    allocationBasis: 'Machine Hour',
    defaultRate: 42.0,
    uomSymbol: 'hr',
  },
  {
    costCode: 'CST-ENE',
    costName: 'Electricity',
    costCategory: 'Variable Overhead',
    calculationMethod: 'Rate × Time',
    allocationBasis: 'Machine Hour',
    defaultRate: 3.5,
    uomSymbol: 'hr',
  },
  {
    costCode: 'CST-OHD',
    costName: 'Factory Overhead',
    costCategory: 'Fixed Overhead',
    calculationMethod: 'Percentage',
    allocationBasis: 'Production Cost',
    percentageBase: 'Total Production Cost',
    percentageValue: 12,
  },
  {
    costCode: 'CST-SCR',
    costName: 'Scrap Allowance',
    costCategory: 'Scrap & Loss',
    calculationMethod: 'Percentage',
    allocationBasis: 'Material Quantity',
    percentageBase: 'Direct Material Cost',
    percentageValue: 2,
  },
  {
    costCode: 'CST-PKG',
    costName: 'Packaging',
    costCategory: 'Packaging',
    calculationMethod: 'Rate × Quantity',
    allocationBasis: 'Production Quantity',
    defaultRate: 1.2,
    uomSymbol: 'pcs',
  },
];

// Standard cost first, then the movement that produced today's figure — so the
// Cost History tab has a real before-and-after rather than a single row.
const MATERIAL_COSTS: {
  code: string;
  costType: string;
  amount: number;
  uom: string;
  supplier?: string;
  source: string;
  ref?: string;
  raise?: number;
}[] = [
  { code: 'MAT001', costType: 'Standard Cost', amount: 8.0, uom: 'kg', source: 'Manual', raise: 8.2 },
  { code: 'MAT002', costType: 'Standard Cost', amount: 14.5, uom: 'sheet', source: 'Manual' },
  { code: 'MAT003', costType: 'Standard Cost', amount: 11.8, uom: 'kg', source: 'Manual', raise: 12.4 },
  { code: 'MAT004', costType: 'Standard Cost', amount: 9.6, uom: 'kg', source: 'Manual' },
  { code: 'MAT005', costType: 'Standard Cost', amount: 35.2, uom: 'kg', source: 'Manual', raise: 36.0 },
  {
    code: 'MAT001',
    costType: 'Latest Purchase Cost',
    amount: 8.45,
    uom: 'kg',
    supplier: 'SUP001',
    source: 'Goods Receipt',
    ref: 'GRN-2608045',
  },
  {
    code: 'MAT003',
    costType: 'Latest Purchase Cost',
    amount: 12.6,
    uom: 'kg',
    supplier: 'SUP002',
    source: 'Purchase Order',
    ref: 'PO-2607112',
  },
];

const LABOUR = [
  { labourRateCode: 'LAB-OP-01', roleSkill: 'Production Operator', standardRate: 18.5, overtimeRate: 27.75, weekendRate: 37.0, holidayRate: 46.25 },
  { labourRateCode: 'LAB-QC-01', roleSkill: 'QC Inspector', standardRate: 24.0, overtimeRate: 36.0, weekendRate: 48.0, holidayRate: 60.0 },
  { labourRateCode: 'LAB-TECH-01', roleSkill: 'Maintenance Technician', standardRate: 28.5, overtimeRate: 42.75, weekendRate: 57.0, holidayRate: 71.25 },
];

const PROCESSES = [
  { processCode: 'PROC-CUT', processName: 'Cutting', costingMethod: 'Per Unit', setupCost: 25, runRate: 0.15, uom: 'pcs', minimumCharge: 50, external: false },
  { processCode: 'PROC-CNC', processName: 'CNC Machining', costingMethod: 'Per Time', setupCost: 80, runRate: 52, uom: 'hr', minimumCharge: 80, external: false },
  { processCode: 'PROC-HT', processName: 'Heat Treatment', costingMethod: 'Per Weight', setupCost: 150, runRate: 2.8, uom: 'kg', minimumCharge: 500, external: true },
];

const OVERHEADS = [
  { overheadCode: 'OHD-FAC', overheadName: 'Factory Overhead', overheadType: 'Variable', allocationBasis: 'Production Cost', rate: 12, rateType: 'Percentage' },
  { overheadCode: 'OHD-UTIL', overheadName: 'Utilities', overheadType: 'Variable', allocationBasis: 'Machine Hour', rate: 3.5, rateType: 'Amount', uom: 'hr' },
  { overheadCode: 'OHD-ADMIN', overheadName: 'Production Admin', overheadType: 'Fixed', allocationBasis: 'Labour Hour', rate: 2.0, rateType: 'Amount', uom: 'hr' },
];

const PRICE_LISTS = [
  { priceListCode: 'PL-STD-MY', priceListName: 'Malaysia Standard', priceListType: 'Standard', customerType: 'General', region: 'Malaysia', currency: 'MYR', priceBasis: 'Cost + Margin', defaultMargin: 25, minimumMargin: 12, maximumDiscount: 15 },
  { priceListCode: 'PL-OEM-MY', priceListName: 'OEM Malaysia', priceListType: 'Contract', customerType: 'OEM', region: 'Malaysia', currency: 'MYR', priceBasis: 'Cost + Markup', defaultMarkup: 26, minimumMargin: 10, maximumDiscount: 10 },
  { priceListCode: 'PL-DIST-MY', priceListName: 'Distributor Malaysia', priceListType: 'Distributor', customerType: 'Distributor', region: 'Malaysia', currency: 'MYR', priceBasis: 'Fixed Price', minimumMargin: 8, maximumDiscount: 20 },
  { priceListCode: 'PL-EXP-USD', priceListName: 'Export Price', priceListType: 'Export', customerType: 'Export', region: 'International', currency: 'USD', priceBasis: 'Fixed Price', minimumMargin: 15, maximumDiscount: 12 },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const FROM = iso(new Date(Date.UTC(2026, 7, 1)));
const EARLIER = iso(new Date(Date.UTC(2026, 3, 1)));

async function main() {
  const [units, materials, partners, equipment, orgUnits, products] = await Promise.all([
    prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } }),
    prisma.material.findMany({ select: { id: true, materialCode: true } }),
    prisma.businessPartner.findMany({ select: { id: true, partnerCode: true } }),
    prisma.equipment.findMany({ where: { assetType: 'Machine' }, select: { id: true, equipmentCode: true } }),
    prisma.organizationUnit.findMany({ select: { id: true, unitCode: true } }),
    prisma.product.findMany({ select: { id: true, productCode: true, revision: true, baseUom: true } }),
  ]);

  const uom = (s?: string | null) => (s ? (units.find((u) => u.symbol === s)?.id ?? null) : null);
  const mat = (c: string) => materials.find((m) => m.materialCode === c)?.id ?? null;
  const partner = (c: string) => partners.find((p) => p.partnerCode === c)?.id ?? null;
  const plant = orgUnits.find((u) => u.unitCode === 'PLT-A')?.id ?? orgUnits[0]?.id ?? null;
  const line = orgUnits.find((u) => u.unitCode === 'LINE-01')?.id ?? plant;
  const cutting = orgUnits.find((u) => u.unitCode === 'WC-CUT')?.id ?? line;

  // ── Cost components ───────────────────────────────────────
  for (const c of COMPONENTS) {
    const { uomSymbol, ...rest } = c as any;
    await prisma.costComponent.upsert({
      where: { costCode: c.costCode },
      update: { ...rest, uomId: uom(uomSymbol), currency: 'MYR', effectiveFrom: new Date(FROM), status: 'Active' },
      create: { ...rest, uomId: uom(uomSymbol), currency: 'MYR', effectiveFrom: new Date(FROM), status: 'Active' },
    });
  }
  console.log(`  cost components: ${COMPONENTS.length}`);

  // ── Material & supplier cost ──────────────────────────────
  // Through the API so the Cost History rows are written by the same code the
  // form triggers, rather than being faked alongside them.
  await prisma.costChange.deleteMany({});
  await prisma.materialCost.deleteMany({});
  await prisma.supplierCost.deleteMany({});

  let costRows = 0;
  for (const c of MATERIAL_COSTS) {
    const materialId = mat(c.code);
    if (!materialId) continue;
    const created = await post('costing/material-costs', {
      materialId,
      costType: c.costType,
      costAmount: c.amount,
      costUomId: uom(c.uom),
      currency: 'MYR',
      supplierId: c.supplier ? partner(c.supplier) : null,
      source: c.source,
      referenceNumber: c.ref ?? null,
      effectiveFrom: EARLIER,
      status: 'Active',
    });
    costRows++;
    // A second write at a higher figure, so the history has a real movement
    // with a variance rather than a single opening row.
    if (c.raise) {
      await fetch(`${API}/costing/material-costs/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          materialId,
          costType: c.costType,
          costAmount: c.raise,
          costUomId: uom(c.uom),
          currency: 'MYR',
          source: 'Cost Review',
          referenceNumber: 'CR-2026-0081',
          effectiveFrom: FROM,
          status: 'Active',
        }),
      });
    }
  }
  console.log(`  material costs: ${costRows}`);

  const supplierQuotes = [
    { supplier: 'SUP001', material: 'MAT001', code: 'AS-304-C', unitCost: 8.45, uom: 'kg', moq: 5000, lead: 7, preferred: true },
    { supplier: 'SUP002', material: 'MAT001', code: 'GM-304', unitCost: 8.6, uom: 'kg', moq: 2000, lead: 5, preferred: false },
    { supplier: 'SUP002', material: 'MAT003', code: 'GM-ABS', unitCost: 12.6, uom: 'kg', moq: 1000, lead: 10, preferred: true },
  ];
  let quotes = 0;
  for (const q of supplierQuotes) {
    const supplierId = partner(q.supplier);
    const materialId = mat(q.material);
    if (!supplierId || !materialId) continue;
    await post('costing/supplier-costs', {
      supplierId,
      materialId,
      supplierMaterialCode: q.code,
      unitCost: q.unitCost,
      currency: 'MYR',
      purchaseUomId: uom(q.uom),
      moq: q.moq,
      leadTimeDays: q.lead,
      preferred: q.preferred,
      source: 'Supplier Quotation',
      effectiveFrom: FROM,
      status: 'Active',
    });
    quotes++;
  }
  console.log(`  supplier costs: ${quotes}`);

  // ── Production costing ────────────────────────────────────
  for (const l of LABOUR) {
    await prisma.labourCost.upsert({
      where: { labourRateCode: l.labourRateCode },
      update: {},
      create: {
        ...l,
        plantId: plant,
        rateType: 'Standard',
        currency: 'MYR',
        rateUomId: uom('hr'),
        effectiveFrom: new Date(FROM),
        status: 'Active',
      },
    });
  }
  console.log(`  labour rates: ${LABOUR.length}`);

  await prisma.machineCost.deleteMany({});
  const machineRates = [
    { code: equipment[0]?.equipmentCode, depreciation: 35, energy: 4, maintenance: 5, tooling: 8 },
    { code: equipment[1]?.equipmentCode, depreciation: 28, energy: 6, maintenance: 4.5, tooling: 7.5 },
  ].filter((m) => m.code);
  for (const m of machineRates) {
    const equipmentId = equipment.find((e) => e.equipmentCode === m.code)!.id;
    await post('costing/machine-costs', {
      equipmentId,
      currency: 'MYR',
      rateUomId: uom('hr'),
      depreciationRate: m.depreciation,
      energyRate: m.energy,
      maintenanceRate: m.maintenance,
      toolingRate: m.tooling,
      operatorAllocation: 0,
      otherRate: 0,
      effectiveFrom: FROM,
      status: 'Active',
    });
  }
  console.log(`  machine rates: ${machineRates.length}`);

  // Heat treatment is sent out, so the partner doing it has to actually hold a
  // Subcontractor class — otherwise the seeded row names a partner the form's
  // own dropdown would never offer.
  const heatTreater = partner('SUP003');
  if (heatTreater) {
    const has = await prisma.partnerClass.findFirst({
      where: { partnerId: heatTreater, classType: 'Subcontractor' },
    });
    if (!has) {
      await prisma.partnerClass.create({
        data: { partnerId: heatTreater, classType: 'Subcontractor' },
      });
      console.log('  gave SUP003 a Subcontractor class');
    }
  }

  for (const p of PROCESSES) {
    const { uom: u, external, ...rest } = p as any;
    await prisma.processCost.upsert({
      where: { processCode: p.processCode },
      update: {},
      create: {
        ...rest,
        external,
        workCenterId: external ? null : p.processCode === 'PROC-CUT' ? cutting : line,
        subcontractorId: external ? partner('SUP003') : null,
        costUomId: uom(u),
        currency: 'MYR',
        effectiveFrom: new Date(FROM),
        status: 'Active',
      },
    });
  }
  console.log(`  process rates: ${PROCESSES.length}`);

  for (const o of OVERHEADS) {
    const { uom: u, ...rest } = o as any;
    await prisma.overheadCost.upsert({
      where: { overheadCode: o.overheadCode },
      update: {},
      create: {
        ...rest,
        costUomId: uom(u),
        currency: 'MYR',
        plantId: plant,
        effectiveFrom: new Date(FROM),
        status: 'Active',
      },
    });
  }
  console.log(`  overhead rates: ${OVERHEADS.length}`);

  // ── Price lists ───────────────────────────────────────────
  await prisma.priceChange.deleteMany({});
  await prisma.customerPrice.deleteMany({});
  await prisma.productPrice.deleteMany({});
  await prisma.priceList.deleteMany({});
  for (const l of PRICE_LISTS) {
    await prisma.priceList.create({
      data: {
        ...l,
        priceUomId: uom('pcs'),
        effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
        effectiveTo: l.priceListCode === 'PL-EXP-USD' ? new Date(Date.UTC(2026, 11, 31)) : null,
        status: 'Active',
      },
    });
  }
  console.log(`  price lists: ${PRICE_LISTS.length}`);

  // ── Cost sheets, through the API so the roll-up is real ───
  await prisma.productCostSheet.deleteMany({});
  const standardCosts = await get('costing/material-costs');
  const costOf = (materialId: number) =>
    standardCosts.find((c: any) => c.materialId === materialId && c.costType === 'Standard Cost');

  const sheets: { product: string; version: string; lines: any[]; qty: number }[] = [
    {
      product: 'PROD001',
      version: 'CV-2026-04',
      qty: 1,
      lines: [
        { section: 'Material', code: 'MAT001', bom: 10.5, scrap: 2 },
        { section: 'Material', code: 'MAT003', bom: 5.2, scrap: 2 },
        { section: 'Material', code: 'MAT005', bom: 0.1, scrap: 1 },
        { section: 'Production', description: 'Cutting', setup: 0.1, run: 0.05, labour: 1.85, machine: 2.3, process: 0.5 },
        { section: 'Production', description: 'CNC Turning', setup: 0.15, run: 0.2, labour: 3.7, machine: 10.4, process: 0 },
        { section: 'Production', description: 'Inspection', run: 0.05, labour: 1.2, process: 0.3 },
        { section: 'Other', description: 'Factory Overhead', amount: 6.5 },
        { section: 'Other', description: 'Packaging', amount: 1.2 },
      ],
    },
    {
      product: 'PROD002',
      version: 'CV-2026-03',
      qty: 1,
      lines: [
        { section: 'Material', code: 'MAT002', bom: 8, scrap: 3 },
        { section: 'Material', code: 'MAT004', bom: 2.5, scrap: 1 },
        { section: 'Production', description: 'Cutting', setup: 0.08, run: 0.04, labour: 1.4, machine: 1.9, process: 0.4 },
        { section: 'Production', description: 'Inspection', run: 0.05, labour: 1.2, process: 0.3 },
        { section: 'Other', description: 'Factory Overhead', amount: 3.1 },
      ],
    },
    {
      product: 'PROD003',
      version: 'CV-2026-02',
      qty: 100,
      lines: [
        { section: 'Material', code: 'MAT003', bom: 15, scrap: 2 },
        { section: 'Material', code: 'MAT005', bom: 0.5, scrap: 1 },
        { section: 'Production', description: 'Mixing', setup: 0.2, run: 0.5, labour: 9.25, machine: 14, process: 0 },
        { section: 'Other', description: 'Utilities', amount: 4.4 },
      ],
    },
  ];

  const created: Record<string, any> = {};
  for (const s of sheets) {
    const product = products.find((p) => p.productCode === s.product);
    if (!product) continue;
    const lines = s.lines.map((l) => {
      if (l.section === 'Material') {
        const materialId = mat(l.code)!;
        const c = costOf(materialId);
        return {
          section: 'Material',
          materialId,
          description: l.code,
          bomQuantity: l.bom,
          scrapPercent: l.scrap,
          unitCost: c ? Number(c.costAmount) : 0,
          uomId: c?.costUomId ?? null,
        };
      }
      if (l.section === 'Production') {
        return {
          section: 'Production',
          description: l.description,
          setupTime: l.setup ?? null,
          runTime: l.run ?? null,
          labourCost: l.labour ?? 0,
          machineCost: l.machine ?? 0,
          processCost: l.process ?? 0,
        };
      }
      return { section: 'Other', description: l.description, extendedCost: l.amount };
    });

    created[s.product] = await post('costing/cost-sheets', {
      productId: product.id,
      plantId: plant,
      costType: 'Standard Cost',
      costVersion: s.version,
      currency: 'MYR',
      costingQuantity: s.qty,
      costingUomId: uom(product.baseUom ?? 'pcs'),
      productRevision: product.revision ?? 'A',
      bomRevision: product.revision ?? 'A',
      routingRevision: 'R01',
      batchSize: s.qty,
      yieldPercentage: 98,
      scrapAllowance: 2,
      approvalStatus: 'Approved',
      approvedBy: 'Finance Manager',
      effectiveFrom: FROM,
      status: 'Active',
      lines,
    });
  }
  console.log(`  cost sheets: ${Object.keys(created).length}`);

  // ── Selling prices ────────────────────────────────────────
  const lists = await get('costing/price-lists');
  const listId = (code: string) => lists.find((l: any) => l.priceListCode === code)?.id ?? null;

  let priced = 0;
  for (const [productCode, sheet] of Object.entries(created)) {
    const product = products.find((p) => p.productCode === productCode)!;
    // Cost + Margin on the standard list, so the selling price is the
    // calculation rather than a number someone invented.
    await post('costing/product-prices', {
      priceListId: listId('PL-STD-MY'),
      productId: product.id,
      productRevision: product.revision ?? 'A',
      uomId: uom(product.baseUom ?? 'pcs'),
      priceUomId: uom(product.baseUom ?? 'pcs'),
      currency: 'MYR',
      costSheetId: sheet.id,
      priceBasis: 'Cost + Margin',
      marginPercent: 25,
      effectiveFrom: FROM,
      status: 'Active',
    });
    priced++;
  }
  console.log(`  product prices: ${priced}`);

  // One negotiated customer price, so the customer tab and the price history
  // both have something real in them.
  const customer = partner('CUST001');
  const firstProduct = products.find((p) => p.productCode === 'PROD001');
  if (customer && firstProduct) {
    await post('costing/customer-prices', {
      partnerId: customer,
      productId: firstProduct.id,
      priceListId: listId('PL-STD-MY'),
      priceUomId: uom(firstProduct.baseUom ?? 'pcs'),
      currency: 'MYR',
      pricingMethod: 'Discount from Base Price',
      discountPercent: 8.7,
      minOrderQuantity: 500,
      contractReference: 'CTR-2026-0021',
      effectiveFrom: FROM,
      status: 'Active',
    });
    console.log('  customer prices: 1');
  }
}

main()
  .then(() => console.log('Cost & pricing seeded.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
