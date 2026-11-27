// One-off: add many production work orders spread across the last 4 weeks so the
// dashboard Work Order chart looks full. Run: npx ts-node prisma/seed-more-wo.ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const PRODUCTS = [
  { code: 'PRD-WMH-01', name: 'Wiper Motor Housing', tmpl: 'Injection Molding' },
  { code: 'PRD-BTB-02', name: 'Battery Terminal Bracket', tmpl: 'Stamping' },
  { code: 'PRD-ABS-03', name: 'ABS Compound Pellet (Black)', tmpl: 'Compounding' },
  { code: 'PRD-DAV-04', name: 'Dashboard Air Vent Louvre', tmpl: 'Injection Molding' },
  { code: 'PRD-CHR-05', name: '6-Pin Connector Housing', tmpl: 'Injection Molding' },
  { code: 'PRD-RFS-06', name: 'Radiator Fan Shroud', tmpl: 'Injection Molding' },
  { code: 'PRD-DHL-07', name: 'Door Handle Bezel', tmpl: 'Injection Molding' },
  { code: 'PRD-CLP-08', name: 'Cable Clip 12mm', tmpl: 'Injection Molding' },
];
const PRIORITIES = ['Low', 'Medium', 'High'];

function ymd(d: Date) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
// Deterministic pseudo-random so re-runs are stable-ish.
function rnd(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

async function main() {
  const planner = await prisma.user.findUnique({ where: { username: 'planner1' } });
  const bom = await prisma.bomList.findFirst({ where: { bomNo: 'BOM-100' } });
  const rev = bom ? await prisma.bomRevision.findFirst({ where: { bomListId: bom.id } }) : null;
  const customers = await prisma.businessPartner.findMany({ where: { classes: { some: { classType: "Customer" } } }, select: { id: true }, take: 3 });
  const machines = await prisma.equipment.findMany({ where: { assetType: 'Machine' }, select: { id: true }, take: 3 });
  const custIds = customers.map((c) => c.id);
  const machIds = machines.map((m) => m.id);

  const today = new Date();
  today.setHours(9, 0, 0, 0);

  let created = 0;
  for (let dayAgo = 27; dayAgo >= 0; dayAgo--) {
    const date = new Date(today);
    date.setDate(date.getDate() - dayAgo);
    // 0–3 work orders per day, varied.
    const count = Math.floor(rnd(dayAgo + 1) * 3.4);
    for (let i = 0; i < count; i++) {
      const seed = dayAgo * 10 + i + 1;
      const p = PRODUCTS[Math.floor(rnd(seed) * PRODUCTS.length)];
      // Older orders trend Completed; recent trend Issued/In Progress.
      let status: string;
      if (dayAgo > 16) status = rnd(seed + 1) < 0.85 ? 'Completed' : 'In Progress';
      else if (dayAgo > 6) status = rnd(seed + 1) < 0.55 ? 'In Progress' : rnd(seed + 2) < 0.5 ? 'Completed' : 'Issued';
      else status = rnd(seed + 1) < 0.6 ? 'Issued' : 'In Progress';

      const qty = 50 + Math.floor(rnd(seed + 3) * 950);
      const avail = Math.floor(qty * rnd(seed + 4));
      const woNo = `WO-${ymd(date)}-${String(20 + i).padStart(4, '0')}`;
      if (await prisma.prodWorkOrder.findUnique({ where: { woNo } })) continue;

      const m = machIds[Math.floor(rnd(seed + 5) * machIds.length)] ?? null;
      const m2 = machIds[Math.floor(rnd(seed + 6) * machIds.length)] ?? null;

      await prisma.prodWorkOrder.create({
        data: {
          woNo,
          priority: PRIORITIES[Math.floor(rnd(seed + 7) * PRIORITIES.length)],
          status,
          dateIssued: date,
          createdById: planner?.id ?? null,
          customerId: custIds[Math.floor(rnd(seed + 8) * custIds.length)] ?? null,
          bomListId: bom?.id ?? null,
          productCode: p.code,
          productName: p.name,
          drawingRevId: rev?.id ?? null,
          drawingRevNo: rev?.revNo ?? null,
          poReference: `PO-2026-${1100 + created}`,
          qtyRequested: qty,
          qtyAvailable: avail,
          balanceToProduce: qty - avail,
          cavity: 1 + Math.floor(rnd(seed + 9) * 4),
          length: 60 + Math.round(rnd(seed + 10) * 140),
          width: 30 + Math.round(rnd(seed + 11) * 70),
          thickness: 3 + Math.round(rnd(seed + 12) * 9),
          weightPerShot: Number((5 + rnd(seed + 13) * 40).toFixed(2)),
          stripWeight: Number((1 + rnd(seed + 14) * 9).toFixed(2)),
          processTemplate: p.tmpl,
          cycleTime: Number((15 + rnd(seed + 15) * 30).toFixed(1)),
          startDate: date,
          endDate: new Date(date.getTime() + (3 + Math.floor(rnd(seed + 16) * 6)) * 86400000),
          remarks: `${p.name} batch — ${status.toLowerCase()}.`,
          steps: {
            create: [
              { stepNo: 1, processName: 'Material Loading', machineId: m, remark: 'Dry resin 2h @ 80C' },
              { stepNo: 2, processName: 'Injection', machineId: m, remark: 'Hold pressure 45 bar' },
              { stepNo: 3, processName: 'Cooling', machineId: m, remark: '18s cooling' },
              { stepNo: 4, processName: 'Inspection', machineId: m2, remark: 'AQL 1.0' },
            ],
          },
        },
      });
      created++;
    }
  }
  console.log(`Created ${created} work orders across the last 28 days.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
