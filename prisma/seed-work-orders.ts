// Work Order seed.
//
// PO-2026-00125's three splits from the screenshots as work orders, each
// planned from the order's configuration — operations from the routing,
// resource needs from the routing resources, material from the BOM:
//
//   WO-2026-00101  200 PCS  01 Sep 08:00 → 02 Sep 17:00
//   WO-2026-00102  200 PCS  03 Sep 08:00 → 04 Sep 17:00
//   WO-2026-00103  100 PCS  05 Sep 08:00 → 05 Sep 17:00
//
// WO-2026-00101 also gets a person on its first operation and a custom final
// inspection, and is submitted for release checks. Whether it passes depends
// on stock: the checks refuse while its material is short, and the seed says
// so rather than forcing it through.
//
// It goes through the API so the plans and the history are produced by the
// same code the page uses. Run with the backend up and production orders
// seeded:  npx ts-node prisma/seed-work-orders.ts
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
  const existing: { workOrderNo: string }[] = await get('planned-work-orders');
  if (existing.some((w) => w.workOrderNo === 'WO-2026-00101')) {
    console.log('Work orders already seeded — nothing to do.');
    return;
  }

  const orders: any[] = await get('production-orders');
  const po = orders.find((o) => o.orderNo === 'PO-2026-00125');
  if (!po) throw new Error('Seed production orders first (prisma/seed-production-orders.ts).');
  const full = await get(`production-orders/${po.id}`);
  const loc = full.locations[0];

  const base = {
    productionOrderId: po.id,
    splitReason: 'Capacity',
    workOrderType: 'Standard',
    priority: po.priority,
    isActive: true,
    productId: full.productId,
    plantId: loc.plantId,
    lineId: loc.lineId,
    configurationId: full.configurationId,
    uomId: full.uomId,
    createdBy: 'Planner',
  };
  const plan = [
    ['WO-2026-00101', 200, '2026-09-01T08:00:00+08:00', '2026-09-02T17:00:00+08:00'],
    ['WO-2026-00102', 200, '2026-09-03T08:00:00+08:00', '2026-09-04T17:00:00+08:00'],
    ['WO-2026-00103', 100, '2026-09-05T08:00:00+08:00', '2026-09-05T17:00:00+08:00'],
  ] as const;

  const created: any[] = [];
  for (const [workOrderNo, plannedQty, plannedStart, plannedEnd] of plan) {
    created.push(await post('planned-work-orders', { ...base, workOrderNo, plannedQty, plannedStart, plannedEnd }));
  }
  const wo1 = created[0];

  // A person on the first operation, alongside the asset the routing named.
  const users: any[] = await get('users');
  const assignments: any[] = await get(`planned-work-orders/assignments?workOrderId=${wo1.id}`);
  if (assignments.length && users.length) {
    await call('PUT', `planned-work-orders/${wo1.id}/assignments`, {
      assignments: assignments.map((a, i) => ({
        id: a.id,
        operationId: a.operationId,
        orgUnitId: a.orgUnitId,
        equipmentId: a.equipmentId,
        employeeId: i === 0 ? users[users.length - 1].id : a.employeeId,
        assignedFrom: a.assignedFrom,
        assignedTo: a.assignedTo,
      })),
    });
  }

  // Work the routing does not cover.
  const ops: any[] = await get(`planned-work-orders/operations?workOrderId=${wo1.id}`);
  const lastOp = ops[ops.length - 1];
  if (lastOp) {
    const start = new Date(lastOp.plannedEnd);
    await post('planned-work-orders/operations', {
      workOrderId: wo1.id,
      sequence: lastOp.sequence + 10,
      operationCode: 'OP-CUST-01',
      operationName: 'Final Inspection & Packing',
      plannedQty: 200,
      plannedStart: start.toISOString(),
      plannedEnd: new Date(start.getTime() + 60 * 60000).toISOString(),
    });
  }

  try {
    await post(`planned-work-orders/${wo1.id}/status`, { status: 'Validation', changedBy: 'Planner', reason: 'Submitted for validation' });
    console.log('WO-2026-00101 passed release checks.');
  } catch (e) {
    console.log(`WO-2026-00101 stays Planned — release checks refused: ${(e as Error).message.replace(/^.*?"message":"/, '').slice(0, 200)}`);
  }

  console.log('Seeded WO-2026-00101 … WO-2026-00103.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
