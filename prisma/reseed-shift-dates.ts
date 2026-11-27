// Reseed by sliding the whole dataset forward in time. The seed scripts anchor
// to `new Date()`, so data seeded weeks ago sits in the past. Rather than wipe
// and regenerate (which would break the work-order ↔ run ↔ material and WIP
// relationships built up over several seeds), this shifts every business date
// by one uniform offset so the newest record lands on today and every relative
// gap is preserved exactly.
//
// Idempotent: it re-derives the offset from the current data each run, so once
// the newest record is today the offset is 0 and it does nothing.
//
// Run: npx ts-node prisma/reseed-shift-dates.ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

// table -> datetime columns to shift (snake_case, as stored).
const COLUMNS: Record<string, string[]> = {
  prod_work_orders: ['date_issued', 'start_date', 'end_date', 'created_at'],
  production_runs: ['started_at', 'ended_at', 'created_at'],
  production_run_materials: ['recorded_at'],
  material_requisitions: ['requested_date', 'created_at'],
  reject_records: ['recorded_at', 'created_at'],
  scrap_records: ['recorded_at', 'created_at'],
  packing_entries: ['packed_at', 'created_at'],
  ipqc_records: ['checked_at'],
  oqc_records: ['checked_at'],
};

const midnight = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

async function main() {
  // Newest business date across the columns the charts/tables actually display.
  const maxes = await Promise.all([
    prisma.prodWorkOrder.aggregate({ _max: { dateIssued: true } }).then((r) => r._max.dateIssued),
    prisma.productionRun.aggregate({ _max: { startedAt: true } }).then((r) => r._max.startedAt),
    prisma.productionRunMaterial.aggregate({ _max: { recordedAt: true } }).then((r) => r._max.recordedAt),
    prisma.rejectRecord.aggregate({ _max: { recordedAt: true } }).then((r) => r._max.recordedAt),
    prisma.scrapRecord.aggregate({ _max: { recordedAt: true } }).then((r) => r._max.recordedAt),
    prisma.packingEntry.aggregate({ _max: { packedAt: true } }).then((r) => r._max.packedAt),
  ]);
  const present = maxes.filter((d): d is Date => !!d);
  if (!present.length) {
    console.log('No dated rows found — nothing to shift.');
    return;
  }
  const newest = new Date(Math.max(...present.map((d) => d.getTime())));

  const today = new Date();
  const offsetDays = Math.round((midnight(today).getTime() - midnight(newest).getTime()) / 86_400_000);

  console.log(`newest business date: ${newest.toISOString().slice(0, 10)}`);
  console.log(`today:                ${today.toISOString().slice(0, 10)}`);
  console.log(`offset:               +${offsetDays} day(s)`);

  if (offsetDays <= 0) {
    console.log('Data is already current — no shift applied.');
    return;
  }

  let total = 0;
  await prisma.$transaction(async (tx) => {
    for (const [table, cols] of Object.entries(COLUMNS)) {
      // DATE_ADD(NULL, …) stays NULL, so nullable columns are safe to include.
      const sets = cols.map((c) => `\`${c}\` = DATE_ADD(\`${c}\`, INTERVAL ${offsetDays} DAY)`).join(', ');
      const n = await tx.$executeRawUnsafe(`UPDATE \`${table}\` SET ${sets}`);
      console.log(`  ${table.padEnd(26)} ${String(n).padStart(4)} rows`);
      total += n;
    }
  });
  console.log(`Shifted ${total} rows forward by ${offsetDays} days.`);
}

main().catch((e) => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
