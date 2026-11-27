// Material Planning seed.
//
// The work orders' requirements and production reservations are made by the
// planner already. This adds the rest of the screenshots' story without
// touching stock on hand:
//
//   • two PENDING receipts (Steel Bar from a supplier PO, Carbon Black) — they
//     show as incoming and give the open shortages an expected date. They are
//     not posted: posting adds to the material's quantity on hand, which is a
//     real stock movement, so that is left for someone to do on purpose.
//   • manual reservations for a maintenance request and an engineering trial
//   • allocations against WO-2026-00101's resin reservation and the
//     maintenance reservation
//   • a proposed substitute (ABS → PP, from the material master's substitutes)
//
// Run with the backend up and work orders seeded:
//   npx ts-node prisma/seed-material-planning.ts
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
  const receipts: any[] = await get('material-planning/receipts');
  if (receipts.length) {
    console.log('Material planning already seeded — nothing to do.');
    return;
  }

  const materials: any[] = await get('materials');
  const mat = (code: string) => materials.find((m) => m.materialCode === code);
  const requirements: any[] = await get('material-planning/requirements');
  if (!requirements.length) throw new Error('No material requirements — seed work orders first (prisma/seed-work-orders.ts).');

  // ── Incoming stock ─────────────────────────────────────────
  if (mat('MAT001')) {
    await post('material-planning/receipts', {
      materialId: mat('MAT001').id,
      quantity: 2000,
      uomCode: 'KG',
      receiptDate: '2026-10-30',
      sourceType: 'SUPPLIER_PO',
      sourceReference: 'PO-SUP-2026-0410',
      status: 'Pending',
      remarks: 'Steel bar for the September axle orders.',
    });
  }
  if (mat('MAT005')) {
    await post('material-planning/receipts', {
      materialId: mat('MAT005').id,
      quantity: 100,
      uomCode: 'KG',
      receiptDate: '2026-11-04',
      sourceType: 'SUPPLIER_PO',
      sourceReference: 'PO-SUP-2026-0415',
      status: 'Pending',
    });
  }

  // ── Holds that are not production ──────────────────────────
  let maintenance: any = null;
  if (mat('MAT004')) {
    maintenance = await post('material-planning/reservations', {
      purpose: 'MAINTENANCE',
      referenceType: 'MAINTENANCE_REQUEST',
      referenceNo: 'MRQ-2026-00015',
      materialId: mat('MAT004').id,
      reservedQty: 5,
      reservedAt: '2026-09-01T08:40:00+08:00',
      remarks: 'Purge compound for the injection unit overhaul.',
    });
  }
  if (mat('MAT002')) {
    await post('material-planning/reservations', {
      purpose: 'ENGINEERING',
      referenceType: 'ENGINEERING_TRIAL',
      referenceNo: 'ENG-2026-00008',
      materialId: mat('MAT002').id,
      reservedQty: 2,
      reservedAt: '2026-09-01T09:10:00+08:00',
    });
  }

  // ── Allocations ────────────────────────────────────────────
  const reservations: any[] = await get('material-planning/reservations');
  const resin = reservations.find((r) => r.referenceNo === 'WO-2026-00101' && r.material.materialCode === 'MAT003');
  if (resin) {
    await post('material-planning/allocations', {
      reservationId: resin.id,
      allocatedQty: Number(resin.reservedQty),
      priority: 1,
      allocatedAt: '2026-09-01T08:35:00+08:00',
    });
  }
  if (maintenance) {
    await post('material-planning/allocations', {
      reservationId: maintenance.id,
      allocatedQty: 5,
      priority: 2,
      allocatedAt: '2026-09-01T08:45:00+08:00',
    });
  }

  // ── A substitute waiting for a decision ────────────────────
  const abs = requirements.find((r) => r.workOrder.workOrderNo === 'WO-2026-00102' && r.material.materialCode === 'MAT003');
  if (abs && mat('MAT004')) {
    await post('material-planning/substitutes', {
      requirementId: abs.id,
      substituteMaterialId: mat('MAT004').id,
      ratio: 1,
      reason: 'ABS supply delayed — PP is an approved substitute in the material master.',
    });
  }

  console.log('Seeded receipts, reservations, allocations and a substitute recommendation.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
