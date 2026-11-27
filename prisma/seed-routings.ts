import { PrismaClient } from '@prisma/client';

// Routing Management seed.
//
// The axle-shaft routing from the screenshots, written against the products,
// materials, machines and work instructions that already exist so every
// reference resolves.
//
// It goes through the API so the cycle check, the primary-resource rule and the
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
  const [units, uoms, materials, assets, products, instructions] = await Promise.all([
    prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, unitName: true } }),
    prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true } }),
    prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true } }),
    prisma.equipment.findMany({ select: { id: true, equipmentCode: true, equipmentName: true, assetType: true } }),
    prisma.product.findMany({ select: { id: true, productCode: true, productName: true } }),
    prisma.workInstruction.findMany({ select: { id: true, instructionCode: true, currentRevision: true } }),
  ]);

  const uom = (s: string) => uoms.find((u) => u.symbol === s)?.id ?? null;
  const unit = (code: string) => units.find((u) => u.unitCode === code) ?? units[0];
  const mat = (code: string) => materials.find((m) => m.materialCode === code);
  const machines = assets.filter((a) => a.assetType === 'Machine');
  const tools = assets.filter((a) => a.assetType === 'Tool');
  const wi = (code: string) => instructions.find((w) => w.instructionCode === code);

  await prisma.routing.deleteMany({
    where: { routingCode: { in: ['RTG-AXL-001', 'RTG-MB-002'] } },
  });

  const plant = unit('PLT-A');
  const cutting = unit('WC-CUT');
  const line = unit('LINE-01');
  const steel = mat('MAT001');
  const resin = mat('MAT003');
  const product = products[0];
  const scrapMaterial = mat('MAT005');

  const asmWi = wi('WI-ASM-001');
  const cncWi = wi('WI-CNC-002');
  const qcWi = wi('WI-QC-003');

  // Operations are named by code in the relations, exactly as the form does it.
  const routings = [
    {
      routingCode: 'RTG-AXL-001',
      routingName: 'Axle Shaft Manufacturing',
      productId: product?.id ?? null,
      description: 'Cut, turn, treat, grind and inspect the axle shaft.',
      plantId: plant?.id ?? null,
      baseQuantity: 1,
      baseUomId: uom('pcs'),
      status: 'Released',
      revisions: [
        { revisionNo: 'Rev 03', description: 'Revised grinding allowance', status: 'Obsolete', isCurrent: false, effectiveFrom: '2026-05-01', createdBy: 'Ahmad' },
        { revisionNo: 'Rev 04', description: 'Added final inspection checkpoint', status: 'Released', isCurrent: true, effectiveFrom: '2026-08-01', createdBy: 'Sarah' },
      ],
      operations: [
        {
          sequence: 10, operationCode: 'OP-010', operationName: 'Cutting', operationType: 'Cutting', mandatory: true,
          resources: [
            { resourceType: 'WORK_CENTER', orgUnitId: cutting?.id, resourceName: cutting?.unitName ?? 'Cutting', isPrimary: false, requiredQuantity: 1 },
            { resourceType: 'MACHINE', equipmentId: machines[0]?.id, resourceName: machines[0]?.equipmentName ?? 'Machine', isPrimary: true, requiredQuantity: 1 },
          ].filter((r) => r.orgUnitId || r.equipmentId),
          standardTime: { setupTime: 10, cycleTime: 3, labourTime: 2, queueTime: 1, waitTime: 0, moveTime: 1, timeUomId: uom('min') },
          materials: steel ? [{ materialId: steel.id, issueMethod: 'Backflush', issueQuantity: 8.5, uomId: uom('kg') }] : [],
          outputs: [],
          checkpoints: [],
          instructions: asmWi ? [{ workInstructionId: asmWi.id, instructionRevision: asmWi.currentRevision, displaySequence: 1, mandatory: true }] : [],
        },
        {
          sequence: 20, operationCode: 'OP-020', operationName: 'CNC Turning', operationType: 'Machining', mandatory: true,
          resources: [
            { resourceType: 'MACHINE', equipmentId: machines[1]?.id ?? machines[0]?.id, resourceName: (machines[1] ?? machines[0])?.equipmentName ?? 'CNC', isPrimary: true, requiredQuantity: 1 },
            { resourceType: 'TOOL', equipmentId: tools[0]?.id, resourceName: tools[0]?.equipmentName ?? 'Turning Tool', isPrimary: false, requiredQuantity: 1 },
          ].filter((r) => r.equipmentId),
          standardTime: { setupTime: 15, cycleTime: 8, labourTime: 4, queueTime: 2, waitTime: 1, moveTime: 1, timeUomId: uom('min') },
          materials: resin ? [{ materialId: resin.id, issueMethod: 'Manual Issue', issueQuantity: 0.05, uomId: uom('L') }] : [],
          outputs: [],
          checkpoints: [{ checkpointType: 'Dimensional', qualityPlan: 'QP-AXLE-001', mandatory: true, holdOnFailure: true }],
          instructions: cncWi ? [{ workInstructionId: cncWi.id, instructionRevision: cncWi.currentRevision, displaySequence: 1, mandatory: true }] : [],
        },
        {
          sequence: 30, operationCode: 'OP-030', operationName: 'Heat Treatment', operationType: 'Heat Treatment', mandatory: true,
          resources: [
            { resourceType: 'WORK_CENTER', orgUnitId: line?.id, resourceName: line?.unitName ?? 'Line', isPrimary: true, requiredQuantity: 1 },
          ].filter((r) => r.orgUnitId),
          standardTime: { setupTime: 30, cycleTime: 45, labourTime: 5, queueTime: 10, waitTime: 15, moveTime: 2, timeUomId: uom('min') },
          materials: [],
          outputs: product ? [{ outputType: 'Main Output', productId: product.id, outputName: product.productName, expectedQuantity: 1, uomId: uom('pcs') }] : [],
          checkpoints: [{ checkpointType: 'Temperature', qualityPlan: 'QP-AXLE-002', mandatory: true, holdOnFailure: true }],
          instructions: [],
        },
        {
          sequence: 40, operationCode: 'OP-040', operationName: 'Grinding', operationType: 'Machining', mandatory: true,
          resources: [
            { resourceType: 'MACHINE', equipmentId: machines[0]?.id, resourceName: machines[0]?.equipmentName ?? 'Grinder', isPrimary: true, requiredQuantity: 1 },
          ].filter((r) => r.equipmentId),
          standardTime: { setupTime: 10, cycleTime: 6, labourTime: 3, queueTime: 1, waitTime: 0, moveTime: 1, timeUomId: uom('min') },
          materials: [],
          outputs: [
            ...(product ? [{ outputType: 'Main Output', productId: product.id, outputName: product.productName, expectedQuantity: 0.98, uomId: uom('pcs') }] : []),
            ...(scrapMaterial ? [{ outputType: 'Scrap', materialId: scrapMaterial.id, outputName: scrapMaterial.materialName, expectedQuantity: 0.02, uomId: uom('kg') }] : []),
          ],
          checkpoints: [],
          instructions: [],
        },
        {
          sequence: 50, operationCode: 'OP-050', operationName: 'Dimensional Inspection', operationType: 'Inspection', mandatory: true,
          resources: [
            { resourceType: 'WORK_STATION', orgUnitId: unit('AR-ASM')?.id, resourceName: unit('AR-ASM')?.unitName ?? 'QC Station', isPrimary: true, requiredQuantity: 1 },
          ].filter((r) => r.orgUnitId),
          standardTime: { setupTime: 0, cycleTime: 5, labourTime: 5, queueTime: 1, waitTime: 0, moveTime: 1, timeUomId: uom('min') },
          materials: [],
          outputs: [],
          checkpoints: [{ checkpointType: 'Final Inspection', qualityPlan: 'QP-AXLE-003', mandatory: true, holdOnFailure: true }],
          instructions: qcWi ? [{ workInstructionId: qcWi.id, instructionRevision: qcWi.currentRevision, displaySequence: 1, mandatory: true }] : [],
        },
      ],
      // A straight chain, with one overlap: grinding may start on 10 pieces
      // before heat treatment finishes the batch.
      relations: [
        { predecessorCode: 'OP-010', successorCode: 'OP-020', relationType: 'FINISH_TO_START', overlapQuantity: 0 },
        { predecessorCode: 'OP-020', successorCode: 'OP-030', relationType: 'FINISH_TO_START', overlapQuantity: 0 },
        { predecessorCode: 'OP-030', successorCode: 'OP-040', relationType: 'FINISH_TO_START', overlapQuantity: 10 },
        { predecessorCode: 'OP-040', successorCode: 'OP-050', relationType: 'FINISH_TO_START', overlapQuantity: 0 },
      ],
    },
    {
      routingCode: 'RTG-MB-002',
      routingName: 'Mounting Bracket Assembly',
      productId: products[1]?.id ?? null,
      description: 'Cut and assemble the bracket, inspecting in parallel.',
      plantId: plant?.id ?? null,
      baseQuantity: 1,
      baseUomId: uom('pcs'),
      status: 'Released',
      revisions: [
        { revisionNo: 'Rev 02', description: 'Parallel inspection', status: 'Released', isCurrent: true, effectiveFrom: '2026-08-01', createdBy: 'Ahmad' },
      ],
      operations: [
        {
          sequence: 10, operationCode: 'MB-010', operationName: 'Cutting', operationType: 'Cutting', mandatory: true,
          resources: [{ resourceType: 'WORK_CENTER', orgUnitId: cutting?.id, resourceName: cutting?.unitName ?? 'Cutting', isPrimary: true, requiredQuantity: 1 }].filter((r) => r.orgUnitId),
          standardTime: { setupTime: 8, cycleTime: 4, labourTime: 2, queueTime: 1, waitTime: 0, moveTime: 1, timeUomId: uom('min') },
          materials: [], outputs: [], checkpoints: [], instructions: [],
        },
        {
          sequence: 20, operationCode: 'MB-020', operationName: 'Assembly', operationType: 'Assembly', mandatory: true,
          resources: [{ resourceType: 'WORK_CENTER', orgUnitId: line?.id, resourceName: line?.unitName ?? 'Line', isPrimary: true, requiredQuantity: 1 }].filter((r) => r.orgUnitId),
          standardTime: { setupTime: 5, cycleTime: 12, labourTime: 12, queueTime: 2, waitTime: 0, moveTime: 1, timeUomId: uom('min') },
          materials: [], outputs: [], checkpoints: [], instructions: [],
        },
        {
          // Runs alongside assembly — start-to-start, so the flow view shows
          // the two in the same stage rather than one after the other.
          sequence: 30, operationCode: 'MB-030', operationName: 'In-Process Check', operationType: 'Inspection', mandatory: false,
          resources: [{ resourceType: 'WORK_STATION', orgUnitId: unit('AR-ASM')?.id, resourceName: unit('AR-ASM')?.unitName ?? 'QC', isPrimary: true, requiredQuantity: 1 }].filter((r) => r.orgUnitId),
          standardTime: { setupTime: 0, cycleTime: 3, labourTime: 3, queueTime: 0, waitTime: 0, moveTime: 0, timeUomId: uom('min') },
          materials: [], outputs: [], checkpoints: [{ checkpointType: 'Visual', qualityPlan: 'QP-MB-001', mandatory: false, holdOnFailure: false }], instructions: [],
        },
      ],
      relations: [
        { predecessorCode: 'MB-010', successorCode: 'MB-020', relationType: 'FINISH_TO_START', overlapQuantity: 0 },
        { predecessorCode: 'MB-010', successorCode: 'MB-030', relationType: 'FINISH_TO_START', overlapQuantity: 0 },
      ],
    },
  ];

  for (const r of routings) {
    const created = await post('routings', r);
    const ops = created.operations ?? [];
    const count = (f: (o: any) => number) => ops.reduce((n: number, o: any) => n + f(o), 0);
    console.log(
      `  ✓ ${r.routingCode}: ${ops.length} operations, ${created.relations?.length ?? 0} relations,` +
        ` ${count((o) => o.resources.length)} resources, ${count((o) => (o.standardTime ? 1 : 0))} times,` +
        ` ${count((o) => o.materials.length)} materials, ${count((o) => o.outputs.length)} outputs,` +
        ` ${count((o) => o.checkpoints.length)} checkpoints, ${count((o) => o.instructions.length)} instruction links` +
        ` — rev ${created.currentRevision} (${created.status})`,
    );
  }
}

main()
  .then(() => console.log('Routings seeded.'))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
