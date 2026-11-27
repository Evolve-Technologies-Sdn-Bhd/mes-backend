import { PrismaClient } from '@prisma/client';

// Recipe Management seed.
//
// The ABS compounding recipe from the screenshots, plus two more, written
// against the materials, machines and products that already exist so every
// reference resolves.
//
// It goes through the API so the derived percentages, the current-revision
// mirroring and the status event are all produced by the same code the form
// triggers — the seeded numbers are not hand-written.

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
  const [units, materials, assets, products] = await Promise.all([
    prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } }),
    prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true } }),
    prisma.equipment.findMany({ select: { id: true, equipmentCode: true, assetType: true } }),
    prisma.product.findMany({ select: { id: true, productCode: true } }),
  ]);

  const uom = (s: string) => units.find((u) => u.symbol === s)?.id ?? null;
  const mat = (code: string) => materials.find((m) => m.materialCode === code)?.id ?? null;
  const machines = assets.filter((a) => a.assetType === 'Machine');
  const product = (code: string) => products.find((p) => p.productCode === code)?.id ?? products[0]?.id ?? null;

  await prisma.recipe.deleteMany({
    where: { recipeCode: { in: ['RCP-ABS-001', 'RCP-PA66-002', 'RCP-COAT-003'] } },
  });

  // Quantities sum to the formula total, so the derived percentages come out at
  // the round numbers the screenshot shows.
  const recipes = [
    {
      recipeCode: 'RCP-ABS-001',
      recipeName: 'ABS Plastic Compounding',
      productId: product('PROD001'),
      recipeType: 'Manufacturing',
      description: 'Pigmented ABS compound for moulded enclosures.',
      lifecycleStatus: 'Active',
      revisions: [
        { revisionNo: 'Rev 01', description: 'Initial recipe', createdBy: 'Ahmad', status: 'Obsolete', isCurrent: false, batchSize: 500, batchUomId: uom('kg') },
        { revisionNo: 'Rev 02', description: 'Adjusted glass fibre loading', createdBy: 'Sarah', status: 'Obsolete', isCurrent: false, batchSize: 500, batchUomId: uom('kg') },
        { revisionNo: 'Rev 03', description: 'Added impact modifier', createdBy: 'Daniel', status: 'Released', isCurrent: true, batchSize: 500, batchUomId: uom('kg') },
      ],
      formulas: [
        {
          formulaName: 'ABS Compound Base',
          totalQuantity: 500,
          uomId: uom('kg'),
          ingredients: [
            { sequence: 10, materialId: mat('MAT003'), requiredQuantity: 350, uomId: uom('kg'), mandatory: true },
            { sequence: 20, materialId: mat('MAT001'), requiredQuantity: 100, uomId: uom('kg'), mandatory: true },
            { sequence: 30, materialId: mat('MAT004'), requiredQuantity: 25, uomId: uom('kg'), mandatory: true },
            { sequence: 40, materialId: mat('MAT005'), requiredQuantity: 25, uomId: uom('kg'), mandatory: false },
          ].filter((x) => x.materialId),
        },
      ],
      processSteps: [
        {
          sequence: 10, stepCode: 'MIX-01', stepName: 'Material Charging',
          expectedDuration: 15, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [],
        },
        {
          sequence: 20, stepCode: 'MIX-02', stepName: 'High Speed Mixing',
          expectedDuration: 20, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Mixing Speed', parameterType: 'Numeric',
              targetValue: 1200, uomId: uom('min'), lowerLimit: 1100, upperLimit: 1300,
              warningLower: 1150, warningUpper: 1250,
              equipmentId: machines[0]?.id ?? null, machineParameter: 'Motor Speed',
            },
            {
              parameterName: 'Mixing Time', parameterType: 'Numeric',
              targetValue: 20, uomId: uom('min'), lowerLimit: 18, upperLimit: 22,
              warningLower: 19, warningUpper: 21,
              equipmentId: machines[0]?.id ?? null, machineParameter: 'Cycle Time',
            },
          ],
        },
        {
          sequence: 30, stepCode: 'MIX-03', stepName: 'Heating',
          expectedDuration: 30, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Temperature', parameterType: 'Numeric',
              targetValue: 180, uomId: null, lowerLimit: 175, upperLimit: 185,
              warningLower: 178, warningUpper: 182,
              equipmentId: machines[1]?.id ?? machines[0]?.id ?? null, machineParameter: 'Barrel Temperature',
            },
          ],
        },
        {
          sequence: 40, stepCode: 'MIX-04', stepName: 'Cooling',
          expectedDuration: 15, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Cooling Temperature', parameterType: 'Numeric',
              targetValue: 60, uomId: null, lowerLimit: 55, upperLimit: 65,
              warningLower: 58, warningUpper: 62,
              equipmentId: machines[1]?.id ?? machines[0]?.id ?? null, machineParameter: 'Cooling Temperature',
            },
          ],
        },
        {
          sequence: 50, stepCode: 'MIX-05', stepName: 'Pelletizing',
          expectedDuration: 25, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Cutter Mode', parameterType: 'Text', textValue: 'Auto',
              equipmentId: machines[0]?.id ?? null, machineParameter: 'Auto/Manual Mode',
            },
          ],
        },
      ],
    },
    {
      recipeCode: 'RCP-PA66-002',
      recipeName: 'PA66 Glass Filled',
      productId: product('PROD002'),
      recipeType: 'Manufacturing',
      description: 'Glass filled polyamide for structural brackets.',
      lifecycleStatus: 'Active',
      revisions: [
        { revisionNo: 'Rev 02', description: 'Revised drying step', createdBy: 'Sarah', status: 'Approved', isCurrent: true, batchSize: 250, batchUomId: uom('kg') },
      ],
      formulas: [
        {
          formulaName: 'PA66 GF Base',
          totalQuantity: 250,
          uomId: uom('kg'),
          ingredients: [
            { sequence: 10, materialId: mat('MAT004'), requiredQuantity: 175, uomId: uom('kg'), mandatory: true },
            { sequence: 20, materialId: mat('MAT001'), requiredQuantity: 75, uomId: uom('kg'), mandatory: true },
          ].filter((x) => x.materialId),
        },
      ],
      processSteps: [
        {
          sequence: 10, stepCode: 'DRY-01', stepName: 'Drying',
          expectedDuration: 240, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Drying Temperature', parameterType: 'Numeric',
              targetValue: 80, uomId: null, lowerLimit: 75, upperLimit: 85,
              warningLower: 78, warningUpper: 82,
              equipmentId: machines[0]?.id ?? null, machineParameter: 'Heater Temperature',
            },
          ],
        },
        {
          sequence: 20, stepCode: 'EXT-01', stepName: 'Extrusion',
          expectedDuration: 45, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Screw Speed', parameterType: 'Numeric',
              targetValue: 300, uomId: null, lowerLimit: 280, upperLimit: 320,
              warningLower: 290, warningUpper: 310,
              equipmentId: machines[1]?.id ?? machines[0]?.id ?? null, machineParameter: 'Screw Speed',
            },
          ],
        },
      ],
    },
    {
      recipeCode: 'RCP-COAT-003',
      recipeName: 'Zinc Coating Process',
      productId: product('PROD002'),
      recipeType: 'Coating',
      description: 'Zinc coating line for fabricated brackets.',
      lifecycleStatus: 'Draft',
      revisions: [
        { revisionNo: 'Rev 01', description: 'Initial recipe', createdBy: 'Ahmad', status: 'Draft', isCurrent: true, batchSize: 100, batchUomId: uom('L') },
      ],
      formulas: [
        {
          formulaName: 'Zinc Bath',
          totalQuantity: 100,
          uomId: uom('L'),
          ingredients: [
            { sequence: 10, materialId: mat('MAT005'), requiredQuantity: 100, uomId: uom('L'), mandatory: true },
          ].filter((x) => x.materialId),
        },
      ],
      processSteps: [
        {
          sequence: 10, stepCode: 'CT-01', stepName: 'Bath Immersion',
          expectedDuration: 12, durationUomId: uom('min'), mandatory: true, status: 'Active',
          parameters: [
            {
              parameterName: 'Bath Temperature', parameterType: 'Numeric',
              targetValue: 55, uomId: null, lowerLimit: 50, upperLimit: 60,
              warningLower: 52, warningUpper: 58,
              equipmentId: machines[0]?.id ?? null, machineParameter: 'Operating Temperature',
            },
          ],
        },
      ],
    },
  ];

  for (const r of recipes) {
    const created = await post('recipes', r);
    const ingredients = (created.formulas ?? []).reduce((n: number, f: any) => n + f.ingredients.length, 0);
    const params = (created.processSteps ?? []).reduce((n: number, s: any) => n + s.parameters.length, 0);
    const pcts = (created.formulas ?? [])
      .flatMap((f: any) => f.ingredients.map((x: any) => `${Number(x.percentage)}%`))
      .join(' ');
    console.log(
      `  ✓ ${r.recipeCode}: ${ingredients} ingredients, ${created.processSteps?.length ?? 0} steps,` +
        ` ${params} parameters, rev ${created.currentRevision} (${created.revisionStatus})` +
        ` batch ${created.batchSize ? Number(created.batchSize) : '—'} ${created.batchUom?.symbol ?? ''}`,
    );
    if (pcts) console.log(`      derived percentages: ${pcts}`);
  }
}

main()
  .then(() => console.log('Recipes seeded.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
