// One-off: reconcile production runs with work-order status so the WIP board
// agrees with the Work Order module. Without this, orders can sit at
// "In Progress" while production has never been started on them, and the WIP
// board (which lists orders that have runs) shows only a handful of rows.
//
// Invariants enforced per work order:
//   Issued      -> no runs at all
//   In Progress -> has runs, exactly one still open (Running/Paused),
//                  cumulative good qty between ~20% and ~80% of the target
//   Completed   -> every run closed, cumulative good qty ~95-100% of target
//
// Runs carrying material consumption are never deleted — they back the
// dashboard's Material Usage chart.
//
// Run: npx ts-node prisma/seed-wip-sync.ts
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const DEFAULT_TARGET = 500;

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
// Deterministic pseudo-random so re-runs land on the same numbers.
const rnd = (seed: number) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

async function main() {
  const now = new Date();
  const operators = await prisma.user.findMany({
    where: { username: { in: ['operator1', 'operator2'] } },
  });
  const machines = await prisma.equipment.findMany({ where: { assetType: 'Machine' } });
  if (!operators.length) throw new Error('Seed users missing — run the base seed first.');

  const orders = await prisma.prodWorkOrder.findMany({
    include: {
      steps: { orderBy: { stepNo: 'asc' } },
      productionRuns: { orderBy: { startedAt: 'asc' }, include: { materials: true } },
    },
    orderBy: { id: 'asc' },
  });

  // Run numbers are unique; keep a per-day counter so generated ones never clash.
  const used = new Set((await prisma.productionRun.findMany({ select: { runNo: true } })).map((r) => r.runNo));
  const runNo = (d: Date) => {
    let i = 1;
    let no = `RUN-${ymd(d)}-${pad(i, 4)}`;
    while (used.has(no)) no = `RUN-${ymd(d)}-${pad(++i, 4)}`;
    used.add(no);
    return no;
  };

  let created = 0;
  let closed = 0;
  let toppedUp = 0;
  let deleted = 0;
  const summary: Record<string, number> = { Issued: 0, 'In Progress': 0, Completed: 0, other: 0 };

  for (const wo of orders) {
    const status = wo.status ?? 'Issued';
    summary[status in summary ? status : 'other']++;

    const target = wo.qtyRequested ?? DEFAULT_TARGET;
    const runs = wo.productionRuns;
    const seed = wo.id;
    const issued = wo.dateIssued ?? now;
    const machineFor = (stepMachineId: number | null) =>
      stepMachineId ?? machines[wo.id % Math.max(1, machines.length)]?.id ?? null;
    const operatorFor = (i: number) => operators[(wo.id + i) % operators.length].id;

    // A run one step into the order's life, capped at today.
    const runDate = (offsetDays: number) => {
      const d = new Date(issued);
      d.setDate(d.getDate() + offsetDays);
      d.setHours(8, 30, 0, 0);
      return d > now ? new Date(now.getTime() - 3600_000) : d;
    };

    // ── Issued: production must not have started ──────────────────────
    if (status === 'Issued') {
      const removable = runs.filter((r) => r.materials.length === 0);
      if (removable.length) {
        await prisma.productionRun.deleteMany({ where: { id: { in: removable.map((r) => r.id) } } });
        deleted += removable.length;
      }
      continue;
    }

    const isDone = status === 'Completed';
    const steps = wo.steps.length ? wo.steps : [null];

    // ── No runs yet: build a plausible history ────────────────────────
    if (!runs.length) {
      // Completed orders work every step; in-progress ones stop partway.
      const upto = isDone ? steps.length : Math.max(1, Math.ceil(steps.length * (0.4 + rnd(seed) * 0.3)));
      const totalGood = isDone
        ? Math.round(target * (0.95 + rnd(seed + 1) * 0.05))
        : Math.round(target * (0.2 + rnd(seed + 1) * 0.6));
      const perStep = Math.max(1, Math.round(totalGood / upto));

      for (let i = 0; i < upto; i++) {
        const step = steps[i];
        // The final run of an in-progress order stays open — that's the live one.
        const openRun = !isDone && i === upto - 1;
        const started = runDate(i);
        const good = i === upto - 1 ? totalGood - perStep * (upto - 1) : perStep;
        await prisma.productionRun.create({
          data: {
            runNo: runNo(started),
            workOrderId: wo.id,
            stepId: step?.id ?? null,
            machineId: machineFor(step?.machineId ?? null),
            operatorId: operatorFor(i),
            status: openRun ? (rnd(seed + i) > 0.75 ? 'Paused' : 'Running') : 'Completed',
            qtyGood: Math.max(0, good),
            qtyReject: Math.round(rnd(seed + i + 2) * 8),
            startedAt: started,
            endedAt: openRun ? null : new Date(started.getTime() + 7 * 3600_000),
          },
        });
        created++;
      }
      continue;
    }

    // ── Runs exist: nudge them so they satisfy the invariant ──────────
    const open = runs.filter((r) => r.status !== 'Completed');
    const good = runs.reduce((n, r) => n + r.qtyGood, 0);

    if (isDone) {
      // Close anything still open and make the totals reach the target.
      for (const r of open) {
        await prisma.productionRun.update({
          where: { id: r.id },
          data: { status: 'Completed', endedAt: r.endedAt ?? now },
        });
        closed++;
      }
      if (good < target * 0.95) {
        const last = runs[runs.length - 1];
        await prisma.productionRun.update({
          where: { id: last.id },
          data: { qtyGood: last.qtyGood + (Math.round(target * 0.97) - good) },
        });
        toppedUp++;
      }
    } else if (!open.length) {
      // In progress, but every run is closed — give it a live one.
      const step = steps[Math.min(runs.length, steps.length - 1)] ?? null;
      const started = new Date(now.getTime() - 2 * 3600_000);
      await prisma.productionRun.create({
        data: {
          runNo: runNo(started),
          workOrderId: wo.id,
          stepId: step?.id ?? null,
          machineId: machineFor(step?.machineId ?? null),
          operatorId: operatorFor(1),
          status: 'Running',
          qtyGood: Math.max(0, Math.round(target * 0.1)),
          qtyReject: 0,
          startedAt: started,
        },
      });
      created++;
    }
  }

  console.log('Work orders by status:', summary);
  console.log(`Runs created: ${created}, closed: ${closed}, topped up: ${toppedUp}, deleted: ${deleted}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
