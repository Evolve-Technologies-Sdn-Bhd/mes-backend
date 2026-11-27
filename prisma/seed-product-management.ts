import { PrismaClient } from '@prisma/client';

// Product Management seed.
//
// The four product revisions from the screenshots, each at a different point in
// the workflow so every status and both sides of release validation are visible
// without anyone having to build the data by hand:
//
//   Rev 04 Axle Shaft      Released    — full chain, all approvals signed off
//   Rev 02 Mounting Bracket Released   — a second released revision
//   Rev 03 Precision Pin    Under Review — one approval still pending
//   Rev 06 Gear Housing     Draft      — deliberately incomplete, so the
//                                        release checklist has something to
//                                        refuse
//
// It goes through the API so the status workflow, the approval chain and the
// release gate are all produced by the same code the form uses.

const API = 'http://localhost:3000/api';

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
};
const post = (path: string, body: unknown) => call('POST', path, body);
const patch = (path: string, body: unknown) => call('PATCH', path, body);

const prisma = new PrismaClient();

async function main() {
  const [products, units, bomRevs, routingRevs, recipeRevs, wiRevs] = await Promise.all([
    prisma.product.findMany({ select: { id: true, productCode: true, productName: true } }),
    prisma.organizationUnit.findMany({ select: { id: true, unitCode: true } }),
    prisma.productBomRevision.findMany({ select: { id: true, revisionNo: true, status: true } }),
    prisma.routingRevision.findMany({ select: { id: true, revisionNo: true, status: true } }),
    prisma.recipeRevision.findMany({ select: { id: true, revisionNo: true, status: true } }),
    prisma.workInstructionRevision.findMany({ select: { id: true, revisionNo: true, status: true } }),
  ]);

  if (!products.length) throw new Error('No products to attach revisions to.');

  const product = (i: number) => products[i % products.length];
  const plant = units.find((u) => u.unitCode.startsWith('PLT'))?.id ?? units[0]?.id ?? null;
  const plantB = units.find((u) => u.unitCode.startsWith('PLT') && u.id !== plant)?.id ?? plant;

  // Prefer a reference that is already in a usable state, so the seeded
  // revisions can actually be released.
  const usable = (rows: { id: number; status: string }[]) =>
    rows.find((r) => ['Approved', 'Released', 'Active'].includes(r.status))?.id ?? rows[0]?.id ?? null;
  const unusable = (rows: { id: number; status: string }[]) =>
    rows.find((r) => !['Approved', 'Released', 'Active'].includes(r.status))?.id ?? null;

  const bomRev = usable(bomRevs);
  const routingRev = usable(routingRevs);
  const recipeRev = usable(recipeRevs);
  const wiRev = usable(wiRevs);

  // Re-running must not pile up duplicates.
  const existing = await prisma.productRevision.findMany({
    where: { revisionNo: { in: ['Rev 04', 'Rev 02', 'Rev 03', 'Rev 06'] } },
    select: { id: true },
  });
  if (existing.length) {
    await prisma.productRevision.deleteMany({ where: { id: { in: existing.map((e) => e.id) } } });
  }

  // ── Rev 04 — Axle Shaft, to be released ────────────────────
  const axle = await post('product-management', {
    productId: product(0).id,
    revisionNo: 'Rev 04',
    currentReleasedRevision: 'Rev 03',
    revisionType: 'Engineering Change',
    description: 'Updated spline geometry',
    changeReference: 'ECR-2026-0142',
    reasonForRevision: 'Spline profile revised to cut assembly interference.',
    createdBy: 'Amir',
    // Step 2 of the wizard
    configurationCode: 'CFG-AXL-04A',
    configurationName: 'Standard Malaysia',
    configurationStatus: 'Active',
    bomRevisionId: bomRev,
    routingRevisionId: routingRev,
    recipeRevisionId: recipeRev,
    workInstructionRevisionId: wiRev,
    plantId: plant,
    // Step 3
    drawingNumber: 'DWG-AXL-2204',
    drawingRevision: 'Rev C',
    drawingType: 'Product Drawing',
    documentReference: 'DOC-AXL-2204-C',
    drawingTitle: 'Automotive Axle Shaft — spline detail',
    isPrimary: true,
    drawingEffectiveFrom: '2026-08-01',
    // Step 4
    effectivityType: 'Plant',
    effectivityPlantId: plant,
    effectivityFrom: '2026-08-01',
    priority: 1,
  });

  // A second configuration on the same revision: the export build.
  await post('product-management/configurations', {
    revisionId: axle.id,
    configurationCode: 'CFG-AXL-04B',
    configurationName: 'Export Variant',
    status: 'Active',
    bomRevisionId: bomRev,
    routingRevisionId: routingRev,
    recipeRevisionId: recipeRev,
    plantId: plant,
  });

  // The three approval steps from the screenshot.
  const steps = [
    [1, 'Amir Rahman', 'Engineering', 'Engineering check completed'],
    [2, 'Melissa Tan', 'Production', 'Production readiness confirmed'],
    [3, 'Sarah Lim', 'Quality', 'Quality requirements verified'],
  ] as const;
  const axleApprovals: number[] = [];
  for (const [step, name, role] of steps) {
    const a = await post('product-management/approvals', {
      revisionId: axle.id, step, approverName: name, approverRole: role,
    });
    axleApprovals.push(a.id);
  }

  // Draft -> Under Review, then sign the chain off in order, which moves it to
  // Approved on its own.
  await post(`product-management/${axle.id}/status`, { status: 'Under Review', changedBy: 'Amir' });
  for (let i = 0; i < steps.length; i++) {
    await patch(`product-management/approvals/${axleApprovals[i]}`, {
      decision: 'Approved', comment: steps[i][3], approverName: steps[i][1],
    });
  }
  await post(`product-management/${axle.id}/status`, { status: 'Released', changedBy: 'Amir' });

  // ── Rev 02 — Mounting Bracket, released ────────────────────
  const brkt = await post('product-management', {
    productId: product(1).id,
    revisionNo: 'Rev 02',
    currentReleasedRevision: 'Rev 01',
    revisionType: 'Engineering Change',
    description: 'Hole position revision',
    changeReference: 'ECR-2026-0118',
    createdBy: 'Farid',
    configurationCode: 'CFG-BRK-02A',
    configurationName: 'Standard',
    configurationStatus: 'Active',
    bomRevisionId: bomRev,
    routingRevisionId: routingRev,
    plantId: plant,
    drawingNumber: 'DWG-BRK-1188',
    drawingRevision: 'Rev B',
    drawingType: 'Detail Drawing',
    documentReference: 'DOC-BRK-1188-B',
    drawingTitle: 'Mounting Bracket — hole pattern',
    isPrimary: true,
    drawingEffectiveFrom: '2026-07-15',
    effectivityType: 'Plant',
    effectivityPlantId: plant,
    effectivityFrom: '2026-07-15',
    priority: 1,
  });
  const brktApproval = await post('product-management/approvals', {
    revisionId: brkt.id, step: 1, approverName: 'Farid Hassan', approverRole: 'Engineering',
  });
  await post(`product-management/${brkt.id}/status`, { status: 'Under Review', changedBy: 'Farid' });
  await patch(`product-management/approvals/${brktApproval.id}`, {
    decision: 'Approved', comment: 'Checked against customer print.', approverName: 'Farid Hassan',
  });
  await post(`product-management/${brkt.id}/status`, { status: 'Released', changedBy: 'Farid' });

  // ── Rev 03 — Precision Pin, still under review ─────────────
  const pin = await post('product-management', {
    productId: product(2).id,
    revisionNo: 'Rev 03',
    currentReleasedRevision: 'Rev 02',
    revisionType: 'Material Change',
    description: 'Material grade update',
    changeReference: 'ECR-2026-0151',
    createdBy: 'Sara',
    configurationCode: 'CFG-PIN-03A',
    configurationName: 'Standard',
    configurationStatus: 'Draft',
    bomRevisionId: bomRev,
    routingRevisionId: routingRev,
    plantId: plant,
    drawingNumber: 'DWG-PIN-1002',
    drawingRevision: 'Rev D',
    drawingType: 'Product Drawing',
    documentReference: 'DOC-PIN-1002-D',
    drawingTitle: 'Precision Pin — material callout',
    isPrimary: true,
    drawingEffectiveFrom: '2026-09-05',
    effectivityType: 'Plant',
    effectivityPlantId: plant,
    effectivityFrom: '2026-09-05',
    priority: 1,
  });
  await post('product-management/approvals', {
    revisionId: pin.id, step: 1, approverName: 'Sara Idris', approverRole: 'Engineering',
  });
  const pinStep2 = await post('product-management/approvals', {
    revisionId: pin.id, step: 2, approverName: 'Melissa Tan', approverRole: 'Production',
  });
  await post(`product-management/${pin.id}/status`, { status: 'Under Review', changedBy: 'Sara' });
  // Step 1 signed, step 2 left Pending — that is the row the screenshot shows.
  const pinApprovals = await call('GET', `product-management/approvals?revisionId=${pin.id}`);
  await patch(`product-management/approvals/${pinApprovals[0].id}`, {
    decision: 'Approved', comment: 'Material grade verified.', approverName: 'Sara Idris',
  });
  void pinStep2;

  // ── Rev 06 — Gear Housing, deliberately incomplete ─────────
  // No drawing, no effectivity, no approvals: the release checklist has
  // something real to refuse, which is the point of the module.
  const hsg = await post('product-management', {
    productId: product(0).id,
    revisionNo: 'Rev 06',
    currentReleasedRevision: 'Rev 05',
    revisionType: 'Supplier Change',
    description: 'Supplier tooling update',
    changeReference: 'ECR-2026-0163',
    createdBy: 'Kumar',
    configurationCode: 'CFG-HSG-06A',
    configurationName: 'Standard',
    configurationStatus: 'Draft',
    // Points at a routing that is NOT in a usable state where one exists, so
    // check 3 fails the way the screenshot describes.
    bomRevisionId: bomRev,
    routingRevisionId: unusable(routingRevs) ?? routingRev,
    plantId: plantB,
  });

  const validation = await call('GET', `product-management/${hsg.id}/validate`);
  const failed = validation.issues.filter((i: { ok: boolean }) => !i.ok);

  console.log('seeded 4 product revisions');
  console.log(`  Rev 06 release check: ${failed.length} issue(s) — ${failed.map((f: { message: string }) => f.message).join(' ')}`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
