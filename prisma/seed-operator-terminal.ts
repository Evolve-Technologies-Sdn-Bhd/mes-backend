// Operator Terminal seed: one station per work centre the planned operations
// are assigned to, so each terminal type has something to show.
//
//   • TM-CUT-01  Cutting — machine terminal (temperature / load)
//   • TM-AML-03  Assembly — assembly terminal (materials / tools ready)
//   • TM-QC-01   In-process check — QC terminal (inspection queue)
//
//   • an in-date lot per required material, because the older seeded batches
//     have all expired and Material Loading refuses those
//
// Safe to run twice. Run with:
//   npx ts-node prisma/seed-operator-terminal.ts

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// The work centre comes from where the operation is actually assigned.
async function workCenterOf(operationCode: string) {
  const assignment = await prisma.plannedWorkOrderAssignment.findFirst({
    where: { operation: { operationCode }, orgUnitId: { not: null } },
    select: { orgUnitId: true },
  });
  return assignment?.orgUnitId ?? null;
}

async function main() {
  const terminals = [
    { terminalCode: 'TM-CUT-01', terminalName: 'Cutting Station 01', terminalType: 'MACHINE', operationCode: 'MB-010' },
    { terminalCode: 'TM-AML-03', terminalName: 'Assembly Line 03', terminalType: 'ASSEMBLY', operationCode: 'MB-020' },
    { terminalCode: 'TM-QC-01', terminalName: 'In-Process QC 01', terminalType: 'QC', operationCode: 'MB-030' },
  ];

  for (const { operationCode, ...t } of terminals) {
    const workCenterId = await workCenterOf(operationCode);
    await prisma.operatorTerminal.upsert({
      where: { terminalCode: t.terminalCode },
      update: { ...t, workCenterId },
      create: { ...t, workCenterId },
    });
    console.log(`${t.terminalCode} → work centre ${workCenterId ?? '(none)'}`);
  }

  const required = await prisma.materialRequirement.findMany({ select: { materialId: true }, distinct: ['materialId'] });
  for (const { materialId } of required) {
    const batchNo = `LOT-2026-${String(materialId).padStart(3, '0')}`;
    await prisma.materialBatch.upsert({
      where: { batchNo },
      update: {},
      create: {
        batchNo,
        materialId,
        qtyReceived: 5000,
        qtyAvailable: 5000,
        receivedDate: new Date('2026-10-01'),
        expiryDate: new Date('2027-10-01'),
      },
    });
    console.log(`${batchNo} → material ${materialId}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
