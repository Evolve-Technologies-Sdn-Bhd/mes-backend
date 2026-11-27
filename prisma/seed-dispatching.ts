// Dispatching seed.
//
//   • DL-2026-0901-01  Cutting Station, 1 Sep — from the confirmed schedule
//   • DL-2026-0902-01  Line 01, 2 Sep — from the confirmed schedule
//   • DL-2026-0908-01  Assembly Area, 8 Sep — picked by hand from
//                      PO-2026-00125's operations
//   • an NCR hold on WO-2026-00102 (open) and a quality hold on WO-2026-00101
//     (released through its exception, so that resolution shows)
//   • one item's priority overridden to Critical
//   • one item reassigned to the Haitian machine at the cutting station —
//     which also lands in Capacity & Scheduling's reschedule history
//
// Every item is checked on creation. None of the work orders has been
// released yet (their steel is short), so the items are honestly NOT_READY
// with exceptions to show for it — nothing is forced onto the floor.
//
// Run with the backend up and capacity & scheduling seeded:
//   npx ts-node prisma/seed-dispatching.ts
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
  if ((await get('dispatch/lists')).length) {
    console.log('Dispatching already seeded — nothing to do.');
    return;
  }

  const units: any[] = await get('organization/units');
  const unit = (code: string) => units.find((u) => u.unitCode === code);
  const plant = units.find((u) => u.type?.typeCode === 'PLANT');
  const wos: any[] = await get('planned-work-orders');
  const wo = (no: string) => wos.find((w) => w.workOrderNo === no);

  // Holds first, so the ready checks see them.
  if (wo('WO-2026-00102')) {
    await post('dispatch/holds', { workOrderId: wo('WO-2026-00102').id, holdType: 'NCR_HOLD', reference: 'NCR-00045', reason: 'Burr on cut edges from the last lot.', createdBy: 'QA Manager' });
  }
  if (wo('WO-2026-00101')) {
    await post('dispatch/holds', { workOrderId: wo('WO-2026-00101').id, holdType: 'QUALITY_HOLD', reference: 'QH-00021', reason: 'First-article check pending.', createdBy: 'QA Manager' });
  }

  // ── From the confirmed schedule ────────────────────────────
  const tryList = async (body: any) => {
    try {
      return await post('dispatch/lists', body);
    } catch (e) {
      console.log(`  skipped: ${(e as Error).message.replace(/^.*?"message":"/, '').slice(0, 140)}`);
      return null;
    }
  };
  const cut = unit('WC-CUT');
  const line = unit('LINE-01');
  const asm = unit('AR-ASM');
  if (cut) await tryList({ plantId: plant.id, workCenterId: cut.id, dispatchAt: '2026-09-01T07:30:00+08:00', source: 'CONFIRMED_SCHEDULE', createdBy: 'Supervisor 01' });
  if (cut) await tryList({ plantId: plant.id, workCenterId: cut.id, dispatchAt: '2026-09-02T07:30:00+08:00', source: 'CONFIRMED_SCHEDULE', createdBy: 'Supervisor 01' });
  if (line) await tryList({ plantId: plant.id, workCenterId: line.id, dispatchAt: '2026-09-02T07:30:00+08:00', source: 'CONFIRMED_SCHEDULE', createdBy: 'Supervisor 01' });

  // ── By hand ────────────────────────────────────────────────
  const pos: any[] = await get('production-orders');
  const po = pos.find((p) => p.orderNo === 'PO-2026-00125');
  if (po && asm) {
    const tree: any[] = await get(`dispatch/manual-options?productionOrderId=${po.id}`);
    const ops = tree.flatMap((w) => w.operations).filter((o: any) => !o.dispatched && o.resourceCode === asm.unitCode);
    if (ops.length) await tryList({ plantId: plant.id, workCenterId: asm.id, dispatchAt: '2026-09-08T07:30:00+08:00', source: 'MANUAL_SELECTION', operationIds: ops.map((o: any) => o.id), createdBy: 'Planner 01' });
  }

  const items: any[] = await get('dispatch/items');

  // A dispatcher's override.
  const urgent = items.find((i) => i.workOrderNo === 'WO-2026-00103');
  if (urgent) await call('PATCH', `dispatch/items/${urgent.id}`, { priority: 'Critical', remarks: 'Customer escalated.' });

  // Moved to the machine at the cutting station.
  const assets: any[] = await get('assets');
  const mc001 = assets.find((a) => a.equipmentCode === 'MC001');
  const toMove = items.find((i) => i.resource?.resourceCode === 'WC-CUT');
  if (toMove && mc001 && cut) {
    try {
      await post(`dispatch/items/${toMove.id}/reassign`, { workCenterId: cut.id, equipmentId: mc001.id, reason: 'CAPACITY_OVERLOAD', remarks: 'Cutting station shared with the next order.', changedBy: 'Planner 02' });
    } catch (e) {
      console.log(`  reassignment skipped: ${(e as Error).message.slice(0, 160)}`);
    }
  }

  // The quality hold released through its exception.
  const ex = (await get('dispatch/exceptions')).find((x: any) => x.exceptionType === 'QUALITY_HOLD' && x.status === 'OPEN' && x.item.operation.workOrder.workOrderNo === 'WO-2026-00101');
  if (ex) await post(`dispatch/exceptions/${ex.id}/resolve`, { action: 'RELEASE_QUALITY_HOLD', comments: 'First article passed.', changedBy: 'QA Manager' });

  console.log(`Seeded ${(await get('dispatch/lists')).length} dispatch list(s), ${(await get('dispatch/items')).length} item(s).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
