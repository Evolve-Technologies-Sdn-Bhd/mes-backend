// One-off: seed the full material-usage chain so the dashboard's Material Usage
// chart has real data — a complete work order, the approved material
// requisition that issued stock against it, and daily production runs where the
// operator reported how much was used (balance returns to store).
//
// Run: npx ts-node prisma/seed-material-usage.ts
import { PrismaClient, Prisma } from '@prisma/client';
const prisma = new PrismaClient();

const DAYS = 30;

// Recipe for one order: what the store issues and roughly how much of it a
// day's production burns. Quantities are per production day.
const RECIPE = [
  { code: 'MAT003', name: 'Plastic Resin ABS', uom: 'kg', perDay: 42, spread: 14 },
  { code: 'MAT005', name: 'Carbon Black', uom: 'kg', perDay: 6, spread: 3 },
  { code: 'MAT001', name: 'Steel Bar', uom: 'kg', perDay: 12, spread: 5 },
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
// Deterministic pseudo-random so re-runs produce the same shape.
const rnd = (seed: number) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));

async function main() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [planner, operator] = await Promise.all([
    prisma.user.findFirst({ where: { username: 'planner1' } }),
    prisma.user.findFirst({ where: { username: 'operator1' } }),
  ]);
  const customer = await prisma.businessPartner.findFirst({ where: { classes: { some: { classType: "Customer" } } } });
  const machine = await prisma.equipment.findFirst({ where: { assetType: 'Machine' } });
  const prodDept = await prisma.department.findFirst({ where: { departmentName: 'Production' } });
  if (!planner || !operator) throw new Error('Seed users missing — run the base seed first.');

  // Materials must exist so the requisition items can reference them.
  const materials = await prisma.material.findMany({
    where: { materialCode: { in: RECIPE.map((r) => r.code) } },
  });
  const byCode = new Map(materials.map((m) => [m.materialCode, m]));

  // ── 1. The work order ───────────────────────────────────────────────
  const woNo = `WO-${ymd(today)}-9001`;
  await prisma.prodWorkOrder.deleteMany({ where: { woNo } }); // idempotent re-run

  const start = new Date(today);
  start.setDate(start.getDate() - DAYS);

  const wo = await prisma.prodWorkOrder.create({
    data: {
      woNo,
      priority: 'High',
      customerId: customer?.id ?? null,
      createdById: planner.id,
      dateIssued: start,
      status: 'In Progress',
      productCode: 'PRD-WMH-01',
      productName: 'Wiper Motor Housing',
      poReference: 'PO-2026-4417',
      qtyRequested: 6000,
      qtyAvailable: 0,
      balanceToProduce: 6000,
      cavity: 4,
      cycleTime: dec(38.5),
      weightPerShot: dec(0.185),
      processTemplate: 'Injection Molding',
      startDate: start,
      endDate: today,
      remarks: 'Seeded order backing the Material Usage dashboard chart.',
      steps: {
        create: [
          { stepNo: 1, processName: 'Material Preparation', machineId: machine?.id ?? null },
          { stepNo: 2, processName: 'Injection Molding', machineId: machine?.id ?? null },
          { stepNo: 3, processName: 'Trimming & Finishing', machineId: machine?.id ?? null },
        ],
      },
    },
    include: { steps: { orderBy: { stepNo: 'asc' } } },
  });

  // ── 2. The approved requisition that issued stock for it ────────────
  const reqNo = `MRQ${String(today.getFullYear()).slice(2)}${pad(today.getMonth() + 1)}${pad(today.getDate())}901`;
  await prisma.materialRequisition.deleteMany({ where: { requisitionNo: reqNo } });

  // Issue enough to cover the whole run, with headroom so a balance remains.
  await prisma.materialRequisition.create({
    data: {
      requisitionNo: reqNo,
      status: 'Approved',
      requestedById: planner.id,
      departmentId: prodDept?.id ?? null,
      jobOrderId: woNo, // how a requisition points at its work order
      requestedDate: start,
      items: {
        create: RECIPE.map((r) => {
          const m = byCode.get(r.code);
          return {
            materialId: m?.id ?? null,
            materialName: m?.materialName ?? r.name,
            materialCode: r.code,
            quantity: dec(r.perDay * DAYS * 1.15),
            uom: r.uom,
            stockQty: m?.quantity ?? null,
          };
        }),
      },
    },
  });

  // ── 3. A run per production day, with reported consumption ──────────
  let runs = 0;
  let rows = 0;
  for (let i = DAYS - 1; i >= 0; i--) {
    const day = new Date(today);
    day.setDate(day.getDate() - i);
    const dow = day.getDay();
    if (dow === 0) continue; // no Sunday shift

    const seed = day.getTime() / 86_400_000;
    const shiftEnd = new Date(day);
    shiftEnd.setHours(17, 30, 0, 0);

    const step = wo.steps[1]; // molding is where material is consumed
    const qtyGood = Math.round(140 + rnd(seed) * 90);
    const qtyReject = Math.round(rnd(seed + 0.5) * 12);

    const run = await prisma.productionRun.create({
      data: {
        runNo: `RUN-${ymd(day)}-9${pad(runs + 1, 3)}`,
        workOrderId: wo.id,
        stepId: step?.id ?? null,
        machineId: machine?.id ?? null,
        operatorId: operator.id,
        status: 'Completed',
        qtyGood,
        qtyReject,
        startedAt: new Date(day.getTime() + 8 * 3600_000),
        endedAt: shiftEnd,
      },
    });
    runs++;

    for (const [idx, r] of RECIPE.entries()) {
      const m = byCode.get(r.code);
      // Saturday is a half shift, so it burns noticeably less.
      const shift = dow === 6 ? 0.5 : 1;
      const issued = r.perDay * 1.15;
      const used = Math.max(0, (r.perDay + (rnd(seed + idx) - 0.5) * r.spread) * shift);
      await prisma.productionRunMaterial.create({
        data: {
          runId: run.id,
          materialId: m?.id ?? null,
          materialCode: r.code,
          materialName: m?.materialName ?? r.name,
          uom: r.uom,
          qtyIssued: dec(issued),
          qtyUsed: dec(Math.min(used, issued)),
          qtyBalance: dec(Math.max(0, issued - used)),
          recordedAt: shiftEnd,
        },
      });
      rows++;
    }
  }

  console.log(`Seeded ${woNo}: ${runs} runs, ${rows} material rows, requisition ${reqNo}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
