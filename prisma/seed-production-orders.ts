// Production Order seed.
//
// The four orders from the screenshots, each at a different point in the
// workflow:
//
//   PO-2026-00125 Make to Order  Released     — validated, approved, split
//                                                into three work orders
//   PO-2026-00126 Make to Stock  Planned      — waits on 00125 (finish→finish)
//   PO-2026-00127 Prototype      Draft        — built to a revision still under
//                                                review, so validation refuses it
//   PO-2026-00128 Rework         Under Review — passed validation
//
// It goes through the API so validation, the status history and the release
// side effects are produced by the same code the page uses.
// Run with the backend up:  npx ts-node prisma/seed-production-orders.ts
// (set API=http://localhost:3100/api to point it somewhere else).

// A module, so its names don't collide with the other seed scripts'.
export {};

const API = process.env.API ?? 'http://localhost:3000/api';

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
};
const get = (path: string) => call('GET', path);
const post = (path: string, body: unknown) => call('POST', path, body);

async function main() {
  const existing: { orderNo: string }[] = await get('production-orders');
  if (existing.some((o) => o.orderNo === 'PO-2026-00125')) {
    console.log('Production orders already seeded — nothing to do.');
    return;
  }

  const [units, uoms, configs]: any[][] = await Promise.all([
    get('organization/units'),
    get('uom/units'),
    get('product-management/configurations'),
  ]);

  // Walk the plant model down to the first line that has an area and a plant
  // above it.
  const byId = new Map(units.map((u) => [u.id, u]));
  const line = units.find((u) => u.type?.typeCode === 'LINE' && byId.get(u.parentId)?.type?.typeCode === 'AREA');
  if (!line) throw new Error('No production line under an area to plan on.');
  const area = byId.get(line.parentId);
  const location = { plantId: area.parentId, areaId: area.id, lineId: line.id, isPreferred: true };

  const pcs = uoms.find((u) => u.uomCode === 'PCS') ?? uoms[0];
  // A released configuration per product where there is one; the prototype
  // deliberately uses one whose revision is still under review.
  const cfgFor = (productCode: string, released = true) =>
    configs.find(
      (c) =>
        c.revision?.product?.productCode === productCode &&
        (released ? c.revision?.engineeringStatus === 'Released' : c.revision?.engineeringStatus !== 'Released'),
    ) ?? configs.find((c) => c.revision?.product?.productCode === productCode);

  const order = (o: {
    orderNo: string;
    orderType: string;
    priority: string;
    productCode: string;
    released?: boolean;
    qty: number;
    start: string;
    end: string;
    customer?: string;
    source: object;
    description?: string;
  }) => {
    const cfg = cfgFor(o.productCode, o.released !== false);
    if (!cfg) throw new Error(`No engineering configuration for ${o.productCode}.`);
    return post('production-orders', {
      orderNo: o.orderNo,
      orderType: o.orderType,
      priority: o.priority,
      description: o.description ?? null,
      productId: cfg.revision.product.id,
      configurationId: cfg.id,
      plannedQty: o.qty,
      uomId: pcs.id,
      overproductionPct: 5,
      underproductionPct: 2,
      requestedStart: o.start,
      requestedEnd: o.end,
      customerRequiredDate: o.customer ?? null,
      location,
      source: o.source,
      createdBy: 'Hanish',
    });
  };
  const move = (id: number, status: string, changedBy: string, reason: string) =>
    post(`production-orders/${id}/status`, { status, changedBy, reason });

  // ── PO-2026-00125 — released ───────────────────────────────
  const po125 = await order({
    orderNo: 'PO-2026-00125',
    orderType: 'Make to Order',
    priority: 'High',
    productCode: 'PROD001',
    qty: 500,
    start: '2026-09-01T08:00:00+08:00',
    end: '2026-09-05T17:00:00+08:00',
    customer: '2026-09-05',
    description: 'Customer order for the September axle delivery.',
    source: { sourceType: 'ERP_SALES_ORDER', sourceSystem: 'SAP', documentNo: 'SO-2026-00892', lineNo: '10' },
  });
  await post('production-orders/sources', {
    orderId: po125.id,
    sourceType: 'ERP_PLANNED_ORDER',
    sourceSystem: 'SAP',
    documentNo: 'PL-2026-00120',
    lineNo: '20',
  });
  await move(po125.id, 'Validation', 'Hanish', 'Submitted for validation');
  await move(po125.id, 'Pending Approval', 'Planner', 'Submitted for approval');
  await move(po125.id, 'Approved', 'Plant Manager', 'All approvals completed');
  for (const qty of [200, 200, 100]) {
    await post('production-orders/splits', { orderId: po125.id, splitQty: qty, reason: 'Capacity' });
  }
  await move(po125.id, 'Released', 'Planner', 'Order released for production');

  // ── PO-2026-00126 — planned, waits on 00125 ────────────────
  const po126 = await order({
    orderNo: 'PO-2026-00126',
    orderType: 'Make to Stock',
    priority: 'Medium',
    productCode: 'PROD002',
    qty: 1000,
    start: '2026-09-02T08:00:00+08:00',
    end: '2026-09-07T17:00:00+08:00',
    customer: '2026-09-07',
    source: { sourceType: 'FORECAST', sourceSystem: 'SAP IBP', documentNo: 'FC-2026-09-JB', lineNo: '1' },
  });
  await post('production-orders/dependencies', {
    orderId: po126.id,
    predecessorId: po125.id,
    dependencyType: 'FINISH_TO_FINISH',
    lagDuration: 1,
    lagUom: 'DAY',
  });
  await move(po126.id, 'Planned', 'Planner', 'Scheduled into the September plan');

  // ── PO-2026-00127 — draft prototype ────────────────────────
  const po127 = await order({
    orderNo: 'PO-2026-00127',
    orderType: 'Prototype',
    priority: 'Low',
    productCode: 'PROD003',
    released: false,
    qty: 200,
    start: '2026-09-05T08:00:00+08:00',
    end: '2026-09-10T17:00:00+08:00',
    customer: '2026-09-10',
    source: { sourceType: 'PROTOTYPE', sourceSystem: 'MES', documentNo: 'PT-2026-00031', lineNo: '1' },
  });
  await post('production-orders/dependencies', {
    orderId: po127.id,
    predecessorId: po125.id,
    dependencyType: 'START_TO_START',
    lagDuration: 4,
    lagUom: 'HOUR',
  });

  // ── PO-2026-00128 — under review ───────────────────────────
  const po128 = await order({
    orderNo: 'PO-2026-00128',
    orderType: 'Rework',
    priority: 'High',
    productCode: 'PROD001',
    qty: 50,
    start: '2026-09-03T13:00:00+08:00',
    end: '2026-09-04T17:00:00+08:00',
    customer: '2026-09-04',
    source: { sourceType: 'QUALITY_REQUEST', sourceSystem: 'MES', documentNo: 'QR-2026-00044', lineNo: '1' },
  });
  await move(po128.id, 'Validation', 'Hanish', 'Submitted for validation');

  console.log('Seeded PO-2026-00125 … PO-2026-00128.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
