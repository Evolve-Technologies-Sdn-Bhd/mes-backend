// Capacity & Scheduling seed.
//
//   • capacity resources for Plant A's work centres (Cutting Station, Line 01,
//     Assembly Area) and two machines at the cutting station
//   • a Manufacturing Calendar for each: 08:00–17:00, break 12:00–13:00,
//     Monday to Saturday, September to December, with half an hour or an hour
//     of planned maintenance on some
//   • the five plant-wide scheduling rules from the screenshots
//   • SCH-00001 "Week 36 Production Plan" (finite forward, 1–7 Sep), generated
//     by the scheduler, its conflicts worked through — one rescheduled, the
//     rest ignored with a reason — and confirmed
//   • SCH-00002 "September Master Plan" (infinite forward), left as a draft
//     with its conflicts open
//
// It goes through the API so the schedules, conflicts and history are
// produced by the same code the page uses. Run with the backend up and work
// orders seeded:  npx ts-node prisma/seed-capacity-scheduling.ts
// (set API=http://localhost:3100/api to point it somewhere else).

export {};

const API = process.env.API ?? 'http://localhost:3000/api';

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 400)}`);
  return res.json();
};
const get = (path: string) => call('GET', path);
const post = (path: string, body: unknown) => call('POST', path, body);

async function main() {
  const existing: any[] = await get('capacity/resources');
  if (existing.length) {
    console.log('Capacity & scheduling already seeded — nothing to do.');
    return;
  }

  const units: any[] = await get('organization/units');
  const assets: any[] = await get('assets');
  const unit = (code: string) => units.find((u) => u.unitCode === code);
  const asset = (code: string) => assets.find((a) => a.equipmentCode === code);
  const plant = units.find((u) => u.type?.typeCode === 'PLANT');
  if (!plant) throw new Error('No plant in the organization structure.');

  // ── Resources ──────────────────────────────────────────────
  const defs = [
    { type: 'WORK_CENTER', unit: 'WC-CUT', maint: 0.5 },
    { type: 'WORK_CENTER', unit: 'LINE-01', maint: 0 },
    { type: 'WORK_STATION', unit: 'AR-ASM', maint: 0 },
    { type: 'MACHINE', unit: 'WC-CUT', asset: 'MC001', maint: 1 },
    { type: 'MACHINE', unit: 'WC-CUT', asset: 'MC002', maint: 0 },
  ];
  let seq = 1;
  for (const d of defs) {
    const u = unit(d.unit);
    const a = d.asset ? asset(d.asset) : null;
    if (!u || (d.asset && !a)) continue;
    const r = await post('capacity/resources', {
      resourceType: d.type,
      orgUnitId: u.id,
      equipmentId: a?.id ?? null,
      standardCapacity: 16,
      capacityUom: 'HOUR/DAY',
      displaySequence: seq++,
      effectiveFrom: '2026-01-01',
      effectiveTo: '2026-12-31',
    });
    await post('capacity/calendars', {
      resourceId: r.id,
      calendarName: 'Manufacturing Calendar',
      availableFrom: '2026-09-01',
      availableTo: '2026-12-31',
      shiftStart: '08:00',
      shiftEnd: '17:00',
      breakStart: '12:00',
      breakEnd: '13:00',
      maintenanceHours: d.maint,
      shutdownHours: 0,
      workingDays: 'MON,TUE,WED,THU,FRI,SAT',
    });
  }

  // ── Rules ──────────────────────────────────────────────────
  const rules = [
    ['Material Availability', 'Fully Ready', 'Only schedule material-ready operations'],
    ['Customer Priority', 'High First', 'High-priority customer first'],
    ['Due Date', 'Earliest First', 'Earlier due date first'],
    ['Resource Availability', 'Available First', 'Prefer available resource'],
    ['Minimum Changeover', 'Enabled', 'Minimize changeover where possible'],
  ];
  for (const [i, [ruleType, setting, remarks]] of rules.entries()) {
    await post('capacity/rules', { priority: i + 1, ruleType, setting, status: 'Active', remarks });
  }
  const ruleSet = (overrides: Record<string, string>) =>
    rules.map(([ruleType, setting], i) => ({ ruleType, setting: overrides[ruleType] ?? setting, priority: i + 1 }));

  // ── SCH-00001: generated, worked through, confirmed ────────
  const week: any[] = await get(`capacity/schedulable?plantId=${plant.id}&start=2026-09-01&end=2026-09-07`);
  const s1 = await post('capacity/schedules', {
    plantId: plant.id,
    name: 'Week 36 Production Plan',
    method: 'FINITE_FORWARD',
    startDate: '2026-09-01',
    endDate: '2026-09-07',
    // Allow Partial, so the order with part of its steel reserved can run.
    rules: ruleSet({ 'Material Availability': 'Allow Partial' }),
    operationIds: week.map((o) => o.id),
    force: true,
    createdBy: 'Planner 01',
  });

  // ── SCH-00002: a draft over the month, made before SCH-00001 is confirmed
  // so it still has operations to hold ─────────────────────────────────
  const month: any[] = await get(`capacity/schedulable?plantId=${plant.id}&start=2026-09-01&end=2026-09-30`);
  const s2 = await post('capacity/schedules', {
    plantId: plant.id,
    name: 'September Master Plan',
    method: 'INFINITE_FORWARD',
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rules: ruleSet({ 'Material Availability': 'Ignore' }),
    operationIds: month.map((o) => o.id),
    force: true,
    createdBy: 'Planner 02',
  });

  // ── Work SCH-00001's conflicts through, then confirm it ───
  let conflicts = (await get('capacity/conflicts')).filter((c: any) => c.item.schedule.id === s1.id && c.status === 'OPEN');
  // The last operation of a late order moved to the next morning, to level
  // the assembly area.
  const last = conflicts.find((c: any) => c.conflictType === 'DUE_DATE_VIOLATION' && c.item.operation.operationCode.endsWith('030'));
  if (last) {
    const next = new Date(last.item.startAt);
    next.setDate(next.getDate() + 1);
    next.setHours(8, 0, 0, 0);
    await post(`capacity/conflicts/${last.id}/reschedule`, {
      newStart: next.toISOString(),
      reason: 'RESOURCE_OVERLOAD',
      remarks: 'Moved to the next morning to level the assembly area.',
      changedBy: 'Planner 01',
    });
  }
  conflicts = (await get('capacity/conflicts')).filter((c: any) => c.item.schedule.id === s1.id && c.status === 'OPEN');
  for (const c of conflicts) {
    await post(`capacity/conflicts/${c.id}/ignore`, {
      reason: c.conflictType === 'MATERIAL_DELAY' ? 'MANAGEMENT_DECISION' : 'CUSTOMER_ACCEPTED_DELAY',
      remarks: c.conflictType === 'MATERIAL_DELAY' ? 'Steel PO-SUP-2026-0410 expedited.' : 'Customer agreed to the later delivery.',
      acknowledged: true,
      changedBy: 'Plant Manager',
    });
  }
  await post(`capacity/schedules/${s1.id}/status`, { status: 'CONFIRMED' });

  // SCH-00002 now runs into the confirmed plan — detection shows where.
  await post(`capacity/schedules/${s2.id}/detect`, {});

  console.log('Seeded resources, calendars, rules and two production schedules.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
