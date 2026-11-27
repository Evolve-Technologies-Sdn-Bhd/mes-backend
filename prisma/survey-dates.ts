// Survey the business-date spread across every seeded table, so a reseed can
// shift the whole dataset forward without guessing.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '—');

async function span(label: string, rows: { d: Date | null }[]) {
  const dates = rows.map((r) => r.d).filter((d): d is Date => !!d);
  if (!dates.length) return console.log(`${label.padEnd(26)} (no rows)`);
  const min = new Date(Math.min(...dates.map((d) => d.getTime())));
  const max = new Date(Math.max(...dates.map((d) => d.getTime())));
  console.log(`${label.padEnd(26)} ${String(dates.length).padStart(4)} rows  ${fmt(min)} → ${fmt(max)}`);
  return max;
}

async function main() {
  console.log('today:', fmt(new Date()), '\n');
  await span('work_orders.dateIssued', (await prisma.prodWorkOrder.findMany({ select: { dateIssued: true } })).map((r) => ({ d: r.dateIssued })));
  await span('production_runs.startedAt', (await prisma.productionRun.findMany({ select: { startedAt: true } })).map((r) => ({ d: r.startedAt })));
  await span('run_materials.recordedAt', (await prisma.productionRunMaterial.findMany({ select: { recordedAt: true } })).map((r) => ({ d: r.recordedAt })));
  await span('requisitions.requestedDate', (await prisma.materialRequisition.findMany({ select: { requestedDate: true } })).map((r) => ({ d: r.requestedDate })));
  await span('reject.recordedAt', (await prisma.rejectRecord.findMany({ select: { recordedAt: true } })).map((r) => ({ d: r.recordedAt })));
  await span('scrap.recordedAt', (await prisma.scrapRecord.findMany({ select: { recordedAt: true } })).map((r) => ({ d: r.recordedAt })));
  await span('packing.packedAt', (await prisma.packingEntry.findMany({ select: { packedAt: true } })).map((r) => ({ d: r.packedAt })));
  await span('ipqc.checkedAt', (await prisma.ipqcRecord.findMany({ select: { checkedAt: true } })).map((r) => ({ d: r.checkedAt })));
  await span('oqc.checkedAt', (await prisma.oqcRecord.findMany({ select: { checkedAt: true } })).map((r) => ({ d: r.checkedAt })));
}

main().catch((e) => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
