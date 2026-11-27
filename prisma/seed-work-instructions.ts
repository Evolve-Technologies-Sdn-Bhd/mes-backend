import { PrismaClient } from '@prisma/client';

// Work Instruction seed.
//
// Written against the plant that already exists — moulded and fabricated parts
// on real machines, with real materials — so every resource, assignment and
// unit resolves to a record rather than a placeholder.
//
// It goes through the API so the current-revision rule and the status event are
// produced by the same code the form triggers.

const API = 'http://localhost:3000/api';

const post = async (path: string, body: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
};

const prisma = new PrismaClient();

async function main() {
  const [units, materials, assets, products] = await Promise.all([
    prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } }),
    prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true } }),
    prisma.equipment.findMany({ select: { id: true, equipmentCode: true, equipmentName: true, assetType: true } }),
    prisma.product.findMany({ select: { id: true, productCode: true, productName: true } }),
  ]);

  const uom = (s: string) => units.find((u) => u.symbol === s)?.id ?? null;
  const material = (code: string) => materials.find((m) => m.materialCode === code);
  const machine = assets.find((a) => a.assetType === 'Machine');
  const tool = assets.find((a) => a.assetType === 'Tool') ?? assets[1];
  const product = products[0];

  // Start clean so re-running does not pile up duplicates.
  await prisma.workInstruction.deleteMany({
    where: { instructionCode: { in: ['WI-ASM-001', 'WI-CNC-002', 'WI-QC-003'] } },
  });

  const steel = material('MAT001');
  const resin = material('MAT003');

  const instructions = [
    {
      instructionCode: 'WI-ASM-001',
      instructionName: 'Widget A Enclosure Assembly',
      instructionType: 'Assembly',
      description: 'Assembling the moulded enclosure onto its steel frame.',
      lifecycleStatus: 'Active',
      revisions: [
        { revisionNo: 'Rev 01', description: 'Initial instruction', createdBy: 'Ahmad', status: 'Obsolete', isCurrent: false },
        { revisionNo: 'Rev 02', description: 'Updated torque procedure', createdBy: 'Ahmad', status: 'Obsolete', isCurrent: false },
        { revisionNo: 'Rev 03', description: 'Added safety instruction', createdBy: 'Siti', status: 'Released', isCurrent: true },
      ],
      steps: [
        {
          sequence: 10,
          stepTitle: 'Prepare Components',
          instruction:
            'Check the frame and the moulded cover against the drawing.\nConfirm the batch label matches the work order.\nSet both on the bench within reach.',
          expectedDuration: 2,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [
            { requirementType: 'PPE', safetyLevel: 'Medium', description: 'Wear safety gloves', acknowledgementRequired: true },
          ],
          resources: steel
            ? [{ resourceType: 'Material', materialId: steel.id, resourceName: steel.materialName, requiredQuantity: 1, uomId: uom('kg') }]
            : [],
        },
        {
          sequence: 20,
          stepTitle: 'Press Fit Cover',
          instruction:
            'Seat the cover squarely on the frame.\nRun the press to the programmed depth.\nDo not press a cover that is visibly warped.',
          expectedDuration: 3,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [
            { requirementType: 'Machine Safety', safetyLevel: 'Critical', description: 'Keep hands clear of the press area', acknowledgementRequired: true },
            { requirementType: 'PPE', safetyLevel: 'Medium', description: 'Wear safety glasses', acknowledgementRequired: true },
          ],
          resources: [
            ...(machine ? [{ resourceType: 'Machine', equipmentId: machine.id, resourceName: machine.equipmentName, requiredQuantity: 1, uomId: uom('unit') }] : []),
            ...(resin ? [{ resourceType: 'Material', materialId: resin.id, resourceName: resin.materialName, requiredQuantity: 0.5, uomId: uom('kg') }] : []),
          ],
        },
        {
          sequence: 30,
          stepTitle: 'Torque Fasteners',
          instruction: 'Tighten the four fasteners to specification, crosswise.\nRe-check the first fastener after the last.',
          expectedDuration: 2,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [
            { requirementType: 'Ergonomic', safetyLevel: 'Low', description: 'Keep the wrist straight while torquing', acknowledgementRequired: false },
          ],
          resources: tool
            ? [{ resourceType: 'Tool', equipmentId: tool.id, resourceName: tool.equipmentName, requiredQuantity: 1, uomId: uom('unit') }]
            : [],
        },
        {
          sequence: 40,
          stepTitle: 'Visual Inspection',
          instruction: 'Check for gaps, cracks and pigment streaking.\nReject anything that does not sit flush.',
          expectedDuration: 1,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [],
          resources: [{ resourceType: 'PPE', resourceName: 'Inspection light', requiredQuantity: 1, uomId: uom('unit') }],
        },
      ],
      trainings: [
        { skill: 'Assembly Operation', minimumSkillLevel: 'Level 2', certificationRequired: false, status: 'Active' },
        { skill: 'Torque Tool Operation', minimumSkillLevel: 'Level 1', certificationRequired: false, status: 'Active' },
      ],
      assignments: [
        { assignmentType: 'Routing Operation', reference: 'OP-020 Assembly', status: 'Active' },
        ...(product ? [{ assignmentType: 'Product', productId: product.id, reference: `${product.productCode} - ${product.productName}`, status: 'Active' }] : []),
        ...(machine ? [{ assignmentType: 'Asset', equipmentId: machine.id, reference: `${machine.equipmentCode} - ${machine.equipmentName}`, status: 'Active' }] : []),
      ],
    },
    {
      instructionCode: 'WI-CNC-002',
      instructionName: 'CNC Turning Setup',
      instructionType: 'Machine Setup',
      description: 'Setting the lathe before a turning run.',
      lifecycleStatus: 'Active',
      revisions: [{ revisionNo: 'Rev 02', description: 'Revised offsets table', createdBy: 'Ahmad', status: 'Draft', isCurrent: true }],
      steps: [
        {
          sequence: 10,
          stepTitle: 'Load Program',
          instruction: 'Load the program named on the work order.\nConfirm the revision matches before running.',
          expectedDuration: 5,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [{ requirementType: 'Machine Safety', safetyLevel: 'High', description: 'Guard door closed before any spindle motion', acknowledgementRequired: true }],
          resources: machine ? [{ resourceType: 'Machine', equipmentId: machine.id, resourceName: machine.equipmentName, requiredQuantity: 1, uomId: uom('unit') }] : [],
        },
        {
          sequence: 20,
          stepTitle: 'Set Tool Offsets',
          instruction: 'Touch off each tool and record the offset.\nDry-run the first part before cutting.',
          expectedDuration: 10,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [{ requirementType: 'PPE', safetyLevel: 'Medium', description: 'Wear safety glasses', acknowledgementRequired: true }],
          resources: [],
        },
      ],
      trainings: [{ skill: 'CNC Machine Operation', minimumSkillLevel: 'Level 2', certificationRequired: true, status: 'Active' }],
      assignments: [{ assignmentType: 'Routing Operation', reference: 'OP-010 CNC Turning', status: 'Active' }],
    },
    {
      instructionCode: 'WI-QC-003',
      instructionName: 'Final Dimension Inspection',
      instructionType: 'Inspection',
      description: 'Dimensional check before the part is released.',
      lifecycleStatus: 'Active',
      revisions: [{ revisionNo: 'Rev 01', description: 'Initial instruction', createdBy: 'Siti', status: 'Released', isCurrent: true }],
      steps: [
        {
          sequence: 10,
          stepTitle: 'Measure Wall Thickness',
          instruction: 'Measure at three points around the rim.\nRecord each reading; do not average in your head.',
          expectedDuration: 3,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [{ requirementType: 'General Safety', safetyLevel: 'Informational', description: 'Handle parts by the edge — they may be warm', acknowledgementRequired: false }],
          resources: [{ resourceType: 'Gauge', resourceName: 'Digital caliper', requiredQuantity: 1, uomId: uom('unit') }],
        },
        {
          sequence: 20,
          stepTitle: 'Record Result',
          instruction: 'Enter the readings against the work order.\nFlag anything outside the specification immediately.',
          expectedDuration: 2,
          durationUomId: uom('min'),
          mandatory: true,
          safety: [],
          resources: [],
        },
      ],
      trainings: [{ skill: 'Dimensional Inspection', minimumSkillLevel: 'Level 2', certificationRequired: true, status: 'Active' }],
      assignments: [{ assignmentType: 'Routing Operation', reference: 'OP-030 Inspection', status: 'Active' }],
    },
  ];

  for (const wi of instructions) {
    const created = await post('work-instructions', wi);
    const steps = created.steps?.length ?? 0;
    const safety = (created.steps ?? []).reduce((n: number, s: any) => n + s.safety.length, 0);
    const resources = (created.steps ?? []).reduce((n: number, s: any) => n + s.resources.length, 0);
    console.log(
      `  ✓ ${wi.instructionCode}: ${steps} steps, ${safety} safety, ${resources} resources,` +
        ` ${created.trainings?.length ?? 0} trainings, ${created.assignments?.length ?? 0} assignments,` +
        ` current rev ${created.currentRevision} (${created.revisionStatus})`,
    );
  }
}

main()
  .then(() => console.log('Work instructions seeded.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
