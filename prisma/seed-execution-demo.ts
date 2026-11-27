// Execution demo: released work for the Operator Terminal to run.
//
// The planning seeds are honestly NOT_READY (their steel is short), so nothing
// reaches the floor from them. This adds its own production order, PO-DEMO-0001,
// with three released work orders. Each has Cutting, Assembly and In-Process
// Check, dispatched to the work centres the seeded terminals sit in, with
// material marked available, so all three terminals have a queue.
//
// Needs the planning, dispatching and terminal seeds first. Safe to run twice.
//   npx ts-node prisma/seed-execution-demo.ts
//   npx ts-node prisma/seed-execution-demo.ts --remove   takes all of it out

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_PO = 'PO-DEMO-0001';
const WORK_ORDERS = [
  { no: 'WO-DEMO-00001', qty: 100, hour: 8 },
  { no: 'WO-DEMO-00002', qty: 100, hour: 10 },
  { no: 'WO-DEMO-00003', qty: 50, hour: 14 },
];
// The operations, the work centre the terminal sits at, and the instruction the
// setup screen shows.
const OPERATIONS = [
  { sequence: 10, code: 'MB-010', name: 'Cutting', terminal: 'TM-CUT-01', instruction: 'WI-CNC-002' },
  { sequence: 20, code: 'MB-020', name: 'Assembly', terminal: 'TM-AML-03', instruction: 'WI-ASM-001' },
  { sequence: 30, code: 'MB-030', name: 'In-Process Check', terminal: 'TM-QC-01', instruction: 'WI-QC-003' },
];

async function remove() {
  const po = await prisma.productionOrder.findUnique({ where: { orderNo: DEMO_PO }, include: { workOrders: { select: { id: true } } } });
  if (!po) return console.log('Nothing to remove.');
  const ids = po.workOrders.map((w) => w.id);
  await prisma.terminalEvent.deleteMany({ where: { OR: [{ workOrderId: { in: ids } }, { job: { workOrderId: { in: ids } } }] } });
  await prisma.terminalJob.deleteMany({ where: { workOrderId: { in: ids } } });
  await prisma.dispatchList.deleteMany({ where: { listNo: { startsWith: 'DL-DEMO-' } } });
  await prisma.productionOrder.delete({ where: { id: po.id } });
  console.log(`Removed ${DEMO_PO} and ${ids.length} work orders.`);
}

async function seed() {
  if (await prisma.productionOrder.findUnique({ where: { orderNo: DEMO_PO } })) return console.log(`${DEMO_PO} is already there.`);

  // Shaped on the seeded order, so product, plant, line and revisions are real.
  const sourceWo = await prisma.plannedWorkOrder.findFirstOrThrow({ orderBy: { id: 'asc' }, include: { productionOrder: true } });
  const { id: _poId, createdAt: _c, updatedAt: _u, ...poData } = sourceWo.productionOrder as any;
  const po = await prisma.productionOrder.create({ data: { ...poData, orderNo: DEMO_PO, status: 'Released' } });

  const terminals = await prisma.operatorTerminal.findMany();
  const requirements = await prisma.materialRequirement.findMany({ where: { workOrderId: sourceWo.id }, select: { materialId: true, uomCode: true } });
  const links = await prisma.routingInstruction.findMany({ include: { workInstruction: { select: { instructionCode: true } } } });

  const today = new Date();
  const at = (hour: number, days = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour);

  // One dispatch list per work centre.
  const lists = new Map<number, number>();
  for (const [i, t] of terminals.filter((x) => x.workCenterId).entries()) {
    const list = await prisma.dispatchList.create({
      data: {
        listNo: `DL-DEMO-${String(i + 1).padStart(2, '0')}`,
        plantId: sourceWo.plantId,
        workCenterId: t.workCenterId!,
        dispatchAt: at(7),
        source: 'MANUAL_SELECTION',
        status: 'RELEASED',
        createdBy: 'Demo seed',
      },
    });
    lists.set(t.workCenterId!, list.id);
  }

  let itemNo = 1;
  let requirementNo = 1;
  for (const [i, w] of WORK_ORDERS.entries()) {
    const start = at(w.hour);
    const end = at(w.hour + 3, 1);
    const wo = await prisma.plannedWorkOrder.create({
      data: {
        workOrderNo: w.no,
        productionOrderId: po.id,
        splitSeq: i + 1,
        splitReason: 'Full Order',
        workOrderType: 'Standard',
        priority: 'Medium',
        productId: sourceWo.productId,
        plantId: sourceWo.plantId,
        lineId: sourceWo.lineId,
        configurationId: sourceWo.configurationId,
        configurationCode: sourceWo.configurationCode,
        engineeringRevision: sourceWo.engineeringRevision,
        bomRevision: sourceWo.bomRevision,
        routingRevision: sourceWo.routingRevision,
        recipeRevision: sourceWo.recipeRevision,
        plannedQty: w.qty,
        uomId: sourceWo.uomId,
        plannedStart: start,
        plannedEnd: end,
        status: 'Released',
        createdBy: 'Demo seed',
      },
    });

    for (const op of OPERATIONS) {
      const terminal = terminals.find((t) => t.terminalCode === op.terminal)!;
      const link = links.find((l) => l.workInstruction.instructionCode === op.instruction);
      const operation = await prisma.plannedWorkOrderOperation.create({
        data: {
          workOrderId: wo.id,
          routingOperationId: link?.operationId ?? null,
          sequence: op.sequence,
          operationCode: op.code,
          operationName: op.name,
          plannedQty: w.qty,
          plannedStart: start,
          plannedEnd: end,
        },
      });
      await prisma.plannedWorkOrderAssignment.create({
        data: { workOrderId: wo.id, operationId: operation.id, orgUnitId: terminal.workCenterId, assignedFrom: start, assignedTo: end, status: 'Assigned' },
      });
      await prisma.dispatchItem.create({
        data: {
          itemNo: `DI-D${String(itemNo++).padStart(4, '0')}`,
          listId: lists.get(terminal.workCenterId!)!,
          operationId: operation.id,
          sequence: op.sequence,
          plannedStart: start,
          plannedEnd: end,
          requiredHours: 3,
          priority: 'Medium',
          readiness: 'READY',
          status: 'DISPATCHED',
          releasedAt: new Date(),
          releasedBy: 'Demo seed',
        },
      });
      if (op.sequence === OPERATIONS[0].sequence) {
        for (const r of requirements) {
          await prisma.materialRequirement.create({
            data: {
              requirementNo: `MR-DEMO-${String(requirementNo++).padStart(5, '0')}`,
              workOrderId: wo.id,
              operationId: operation.id,
              materialId: r.materialId,
              grossQty: w.qty,
              netQty: w.qty,
              uomCode: r.uomCode,
              requirementDate: start,
              readiness: 'AVAILABLE',
            },
          });
        }
      }
    }
    console.log(`${w.no}: ${OPERATIONS.length} operations dispatched`);
  }
}

(process.argv.includes('--remove') ? remove() : seed())
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
