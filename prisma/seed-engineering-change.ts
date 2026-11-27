// Engineering Change seed.
//
// The four changes from the screenshots, each at a different point in the
// workflow so every tab has something to show:
//
//   EC-2026-00021 Axle Shaft Material Change     Implementation — change order
//                                                 under way, two lines done
//   EC-2026-00022 CNC Turning Parameter Update   Implementation — lot-based
//                                                 effectivity, one line started
//   EC-2026-00023 Drawing Revision Update        Draft
//   EC-2026-00024 Surface Finish Spec Change     Under Review
//
// It goes through the API so the status moves, the history and the change
// order side effects are all produced by the same code the page uses.
// Run with the backend up:  npx ts-node prisma/seed-engineering-change.ts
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
const patch = (path: string, body: unknown) => call('PATCH', path, body);

interface Entry {
  key: string;
  type: string;
  code: string;
  label: string;
}

async function main() {
  const existing: { changeNo: string }[] = await get('engineering-changes');
  if (existing.some((c) => c.changeNo === 'EC-2026-00021')) {
    console.log('Engineering changes already seeded — nothing to do.');
    return;
  }

  const catalog: Entry[] = await get('engineering-changes/catalog');
  const units: any[] = await get('organization/units');
  const products: any[] = await get('products');

  // Prefer the axle records the other seeds created; fall back to whatever of
  // that type exists so the seed still runs on a different data set.
  const pick = (type: string, ...hints: string[]) => {
    const ofType = catalog.filter((c) => c.type === type);
    for (const h of hints) {
      const hit = ofType.find((c) => c.label.toLowerCase().includes(h.toLowerCase()));
      if (hit) return hit.key;
    }
    return ofType[0]?.key ?? null;
  };
  const obj = (type: string, action: string, ...hints: string[]) => {
    const key = pick(type, ...hints);
    return key ? { objectKey: key, changeAction: action } : null;
  };
  const objects = (...rows: (object | null)[]) => rows.filter(Boolean);

  const plant = units.find((u) => u.type?.typeCode === 'PLANT') ?? units[0];
  const product = products.find((p) => /axle/i.test(p.productName)) ?? products[0];

  // Walks a change up the workflow with the reasons the History tab shows.
  const moves: [string, string, string][] = [
    ['Submitted', 'Ahmad Rahman', 'Submitted for review'],
    ['Under Review', 'Siti Aminah', 'Review started'],
    ['Pending Approval', 'Siti Aminah', 'Impact assessment completed'],
    ['Approved', 'Plant Manager', 'Change approved'],
  ];
  const advance = async (id: number, until: string) => {
    for (const [status, changedBy, reason] of moves) {
      await post(`engineering-changes/${id}/status`, { status, changedBy, reason });
      if (status === until) return;
    }
  };

  // ── EC-2026-00021 ──────────────────────────────────────────
  const ec1 = await post('engineering-changes', {
    changeNo: 'EC-2026-00021',
    title: 'Axle Shaft Material Change',
    changeType: 'PRODUCT',
    description: 'Move the axle shaft from SS304 to SS316 for better corrosion resistance in coastal markets.',
    requester: 'Ahmad Rahman',
    priority: 'HIGH',
    requestedDate: '2026-08-20',
    createdBy: 'Ahmad Rahman',
    request: {
      currentCondition: 'Current shaft uses SS304',
      proposedChange: 'Change to SS316',
      changeReason: 'Improve corrosion resistance',
      requester: 'Ahmad Rahman',
      requestedDate: '2026-08-20',
    },
    objects: objects(
      obj('PRODUCT_REVISION', 'UPDATE', 'axle'),
      obj('BOM_REVISION', 'UPDATE', 'BOM-AXL-001', 'axle'),
      obj('BOM_COMPONENT', 'REPLACE', 'Stainless Steel Coil', 'steel'),
      obj('DRAWING', 'UPDATE', 'DWG-AXL', 'axle'),
      obj('WORK_INSTRUCTION_REVISION', 'UPDATE', 'asm', 'axle'),
    ),
    impacts: [
      { impactType: 'PRODUCTION', description: 'Cycle time may increase during transition', riskLevel: 'MEDIUM', mitigationAction: 'Run pilot batch', assessedBy: 'Production Manager' },
      { impactType: 'QUALITY', description: 'New material requires validation', riskLevel: 'HIGH', mitigationAction: 'Perform material qualification', assessedBy: 'QA Manager' },
      { impactType: 'COST', description: 'Material cost increases by 8%', riskLevel: 'MEDIUM', mitigationAction: 'Update standard cost', assessedBy: 'Cost Engineer' },
      { impactType: 'INVENTORY', description: 'Existing SS304 stock affected', riskLevel: 'LOW', mitigationAction: 'Consume existing stock first', assessedBy: 'Warehouse Manager' },
    ],
  });
  await advance(ec1.id, 'Approved');

  const ec1Objects: any[] = await get(`engineering-changes/objects?changeId=${ec1.id}`);
  const byType = (rows: any[], t: string) => rows.find((o) => o.objectType === t);
  const nextRev = (r?: string | null) => {
    const m = r?.match(/^(.*?)(\d+)$/);
    if (m) return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}`;
    const l = r?.match(/^(.*?)([A-Y])$/);
    return l ? `${l[1]}${String.fromCharCode(l[2].charCodeAt(0) + 1)}` : 'Rev 01';
  };
  const lineFor = (o: any, personInCharge: string, dueDate: string) =>
    o && { objectId: o.id, newRevision: nextRev(o.currentRevision), personInCharge, dueDate };

  const co1 = await post('engineering-changes/orders', {
    changeId: ec1.id,
    title: 'Axle Shaft Material Change',
    personInCharge: 'Ahmad Rahman',
    priority: 'HIGH',
    plannedStart: '2026-08-28',
    plannedEnd: '2026-09-05',
    instruction: 'Update the BOM and drawing to SS316, then revise the assembly work instruction.',
    items: [
      lineFor(byType(ec1Objects, 'BOM_REVISION'), 'Ahmad Rahman', '2026-09-01'),
      lineFor(byType(ec1Objects, 'DRAWING'), 'Farid Hakim', '2026-09-02'),
      lineFor(byType(ec1Objects, 'WORK_INSTRUCTION_REVISION'), 'Siti Aminah', '2026-09-05'),
    ].filter(Boolean),
  });

  const co1Lines: any[] = await get(`engineering-changes/implementations?orderId=${co1.id}`);
  const results: Record<string, [string, string]> = {
    BOM_REVISION: ['BOM successfully updated', 'Ahmad Rahman'],
    DRAWING: ['Drawing revision successfully created', 'Farid Hakim'],
  };
  for (const line of co1Lines) {
    const r = results[line.objectType];
    if (r) {
      await patch(`engineering-changes/implementations/${line.id}`, {
        status: 'Completed',
        result: r[0],
        implementedBy: r[1],
        verification: 'Passed',
      });
    }
  }

  for (const line of co1Lines.filter((l) => results[l.objectType])) {
    await post('engineering-changes/effectivities', {
      implementationId: line.id,
      effectivityType: 'Date',
      plantId: plant.id,
      productId: product.id,
      effectiveFrom: '2026-11-05',
    });
  }

  await post('engineering-changes/notices', {
    orderId: co1.id,
    title: 'SS304 to SS316 Material Change',
    message: 'From 5 Nov the axle shaft is made from SS316. Use the revised BOM and drawing; existing SS304 stock is consumed first.',
    effectiveFrom: '2026-11-05T00:00:00.000Z',
    issuedBy: 'Engineering Manager',
    issuedAt: '2026-10-15T06:00:00.000Z',
    status: 'Published',
    remarks: 'Notify Production, QA and Warehouse',
  });

  // ── EC-2026-00022 ──────────────────────────────────────────
  const ec2 = await post('engineering-changes', {
    changeNo: 'EC-2026-00022',
    title: 'CNC Turning Parameter Update',
    changeType: 'PROCESS',
    description: 'Tighten the CNC turning cycle on the axle line.',
    requester: 'Siti Aminah',
    priority: 'MEDIUM',
    requestedDate: '2026-08-21',
    createdBy: 'Siti Aminah',
    request: {
      currentCondition: 'CNC cycle time 45 sec',
      proposedChange: 'Reduce target to 40 sec',
      changeReason: 'Improve production efficiency',
      requester: 'Siti Aminah',
      requestedDate: '2026-08-21',
    },
    objects: objects(
      obj('ROUTING_REVISION', 'UPDATE', 'RTG-AXL', 'axle'),
      obj('ROUTING_OPERATION', 'UPDATE', 'CNC Turning', 'turning'),
    ),
    impacts: [
      { impactType: 'PRODUCTION', description: 'Shorter cycle raises line output by about 11%', riskLevel: 'LOW', mitigationAction: 'Monitor first three lots', assessedBy: 'Production Manager' },
      { impactType: 'QUALITY', description: 'Faster feed may affect surface finish', riskLevel: 'MEDIUM', mitigationAction: 'Add first-article inspection', assessedBy: 'QA Manager' },
    ],
  });
  await advance(ec2.id, 'Approved');

  const ec2Objects: any[] = await get(`engineering-changes/objects?changeId=${ec2.id}`);
  const co2 = await post('engineering-changes/orders', {
    changeId: ec2.id,
    title: 'CNC Turning Parameter Update',
    personInCharge: 'Siti Aminah',
    priority: 'MEDIUM',
    plannedStart: '2026-08-29',
    plannedEnd: '2026-09-03',
    instruction: 'Revise the routing and load the new cycle parameters on the CNC lathe.',
    items: [lineFor(byType(ec2Objects, 'ROUTING_REVISION'), 'Siti Aminah', '2026-09-03')].filter(Boolean),
  });
  const co2Lines: any[] = await get(`engineering-changes/implementations?orderId=${co2.id}`);
  if (co2Lines[0]) {
    await patch(`engineering-changes/implementations/${co2Lines[0].id}`, {
      status: 'In Progress',
      result: 'Operation sequence updated',
      implementedBy: 'Siti Aminah',
    });
    await post('engineering-changes/effectivities', {
      implementationId: co2Lines[0].id,
      effectivityType: 'Lot',
      lotNo: 'LOT-260910',
      plantId: plant.id,
      productId: product.id,
      effectiveFrom: '2026-09-10',
    });
  }
  await post('engineering-changes/notices', {
    orderId: co2.id,
    title: 'CNC Parameter Update',
    message: 'New cycle parameters apply to the CNC line from lot LOT-260910.',
    effectiveFrom: '2026-09-10T00:00:00.000Z',
    issuedBy: 'Production Manager',
    issuedAt: '2026-08-31T01:00:00.000Z',
    status: 'Published',
    remarks: 'New parameter applies to CNC Line 01',
  });

  // ── EC-2026-00023 — still a draft ──────────────────────────
  await post('engineering-changes', {
    changeNo: 'EC-2026-00023',
    title: 'Drawing Revision Update',
    changeType: 'DOCUMENT',
    requester: 'Farid Hakim',
    priority: 'LOW',
    requestedDate: '2026-08-22',
    createdBy: 'Farid Hakim',
    request: {
      currentCondition: 'Drawing tolerance block uses the old title format',
      proposedChange: 'Re-issue on the current drawing template',
      changeReason: 'Align with the document control standard',
      requester: 'Farid Hakim',
      requestedDate: '2026-08-22',
    },
    objects: objects(obj('DRAWING', 'UPDATE', 'BRK', 'bracket')),
    impacts: [],
  });

  // ── EC-2026-00024 — under review ───────────────────────────
  const ec4 = await post('engineering-changes', {
    changeNo: 'EC-2026-00024',
    title: 'Surface Finish Specification Change',
    changeType: 'QUALITY',
    description: 'Tighten the surface roughness requirement after customer feedback.',
    requester: 'Nurul Izzah',
    priority: 'HIGH',
    requestedDate: '2026-08-23',
    createdBy: 'Nurul Izzah',
    request: {
      currentCondition: 'Surface roughness Ra 1.6',
      proposedChange: 'Tighten to Ra 0.8',
      changeReason: 'Customer complaint on seal wear',
      requester: 'Nurul Izzah',
      requestedDate: '2026-08-23',
    },
    objects: objects(
      obj('SPECIFICATION', 'UPDATE', 'surface', 'finish'),
      obj('PRODUCT_REVISION', 'UPDATE', 'axle'),
      obj('ROUTING_OPERATION', 'UPDATE', 'grind', 'finish', 'turning'),
      obj('WORK_INSTRUCTION_REVISION', 'UPDATE', 'inspect', 'qc'),
    ),
    impacts: [
      { impactType: 'QUALITY', description: 'Inspection criteria need updating', riskLevel: 'MEDIUM', mitigationAction: 'Revise inspection plan', assessedBy: 'QA Manager' },
    ],
  });
  await advance(ec4.id, 'Under Review');

  console.log('Seeded EC-2026-00021 … EC-2026-00024 with their change orders, effectivity and notices.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
