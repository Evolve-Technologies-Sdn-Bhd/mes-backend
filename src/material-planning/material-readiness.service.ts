import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CLOSED_WORK_ORDER, READINESS_REASON, severityOf } from './material-planning.options';

// The readiness engine. One place decides what a requirement's readiness is:
//
//   available = on hand − what OTHER reservations hold
//   shortage  = net requirement − available
//   readiness = ALLOCATED if its allocations cover the need, else RESERVED if
//               its reservations do, else AVAILABLE / PARTIALLY_AVAILABLE /
//               NOT_AVAILABLE from the shortage
//
// Every change is written to the readiness history, and a shortage is raised
// or resolved to match. Anything that moves stock or holds — a receipt, a
// reservation, an allocation, a substitute — calls back in here.

type Tx = Prisma.TransactionClient | PrismaService;
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export interface Availability {
  netQty: number;
  inventoryQty: number;
  reservedQty: number; // held by others
  reservedMine: number;
  allocatedMine: number;
  availableQty: number;
  incomingQty: number;
  safetyStock: number;
  shortageQty: number;
  result: 'AVAILABLE' | 'PARTIALLY_AVAILABLE' | 'NOT_AVAILABLE';
  readiness: string;
}

@Injectable()
export class MaterialReadinessService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Numbering ──────────────────────────────────────────────
  // PREFIX-YYYY-NNNNN (or PREFIX-NNNNN for the history), counting up.
  async nextNo(
    tx: Tx,
    model: 'materialRequirement' | 'materialReceipt' | 'materialReservation' | 'materialAllocation' | 'materialShortage' | 'materialReadinessHistory',
    field: string,
    prefix: string,
    withYear = true,
  ): Promise<string> {
    const start = withYear ? `${prefix}-${new Date().getFullYear()}-` : `${prefix}-`;
    const last = await (tx as any)[model].findFirst({
      where: { [field]: { startsWith: start } },
      orderBy: { [field]: 'desc' },
      select: { [field]: true },
    });
    const n = last ? parseInt(String(last[field]).slice(start.length), 10) || 0 : 0;
    return `${start}${String(n + 1).padStart(5, '0')}`;
  }

  // ── Availability ───────────────────────────────────────────
  async availability(tx: Tx, requirementId: number): Promise<Availability> {
    const req = await tx.materialRequirement.findUniqueOrThrow({
      where: { id: requirementId },
      include: { material: { select: { id: true, quantity: true, reorderLevel: true } } },
    });
    const sum = (rows: { q: any }[]) => rows.reduce((n, r) => n + Number(r.q ?? 0), 0);

    const [others, mine, allocated, incoming] = await Promise.all([
      tx.materialReservation.findMany({
        where: { materialId: req.materialId, status: 'RESERVED', OR: [{ requirementId: null }, { requirementId: { not: req.id } }] },
        select: { reservedQty: true },
      }),
      tx.materialReservation.findMany({ where: { requirementId: req.id, status: 'RESERVED' }, select: { reservedQty: true } }),
      tx.materialAllocation.findMany({
        where: { status: 'ALLOCATED', reservation: { requirementId: req.id, status: 'RESERVED' } },
        select: { allocatedQty: true },
      }),
      tx.materialReceipt.findMany({ where: { materialId: req.materialId, status: 'Pending' }, select: { quantity: true } }),
    ]);

    const net = Number(req.netQty);
    const inventory = Number(req.material.quantity ?? 0);
    const reservedOthers = sum(others.map((r) => ({ q: r.reservedQty })));
    const reservedMine = sum(mine.map((r) => ({ q: r.reservedQty })));
    const allocatedMine = sum(allocated.map((r) => ({ q: r.allocatedQty })));
    const available = Math.max(0, inventory - reservedOthers);
    const shortage = Math.max(0, net - available);
    const result = shortage <= 1e-9 ? 'AVAILABLE' : shortage < net ? 'PARTIALLY_AVAILABLE' : 'NOT_AVAILABLE';
    const readiness =
      allocatedMine + 1e-9 >= net ? 'ALLOCATED' : reservedMine + 1e-9 >= net ? 'RESERVED' : result;

    return {
      netQty: net,
      inventoryQty: inventory,
      reservedQty: r4(reservedOthers),
      reservedMine: r4(reservedMine),
      allocatedMine: r4(allocatedMine),
      availableQty: r4(available),
      incomingQty: r4(sum(incoming.map((r) => ({ q: r.quantity })))),
      safetyStock: Number(req.material.reorderLevel ?? 0),
      shortageQty: r4(shortage),
      result,
      readiness,
    };
  }

  // What can still be taken from stock for this material, after every
  // active reservation.
  async freeStock(tx: Tx, materialId: number) {
    const [m, held] = await Promise.all([
      tx.material.findUniqueOrThrow({ where: { id: materialId }, select: { quantity: true } }),
      tx.materialReservation.aggregate({ where: { materialId, status: 'RESERVED' }, _sum: { reservedQty: true } }),
    ]);
    return Math.max(0, Number(m.quantity ?? 0) - Number(held._sum.reservedQty ?? 0));
  }

  // ── Refresh ────────────────────────────────────────────────
  // `always` records the history row even when readiness lands where it was —
  // for events worth a line of their own, such as a substitute being applied.
  async refresh(tx: Tx, requirementId: number, by?: string | null, reason?: string | null, always = false) {
    const req = await tx.materialRequirement.findUniqueOrThrow({
      where: { id: requirementId },
      include: { workOrder: { select: { status: true } } },
    });
    // A finished or cancelled work order's requirement is history.
    if (CLOSED_WORK_ORDER.includes(req.workOrder.status)) return req.readiness;

    const a = await this.availability(tx, requirementId);
    if (a.readiness !== req.readiness || always) {
      await tx.materialRequirement.update({ where: { id: requirementId }, data: { readiness: a.readiness } });
      await tx.materialReadinessHistory.create({
        data: {
          historyNo: await this.nextNo(tx, 'materialReadinessHistory', 'historyNo', 'RH', false),
          requirementId,
          previousStatus: req.readiness,
          newStatus: a.readiness,
          reason: reason || READINESS_REASON[a.readiness] || null,
          changedBy: by || 'System',
        },
      });
    }
    await this.syncShortage(tx, requirementId, a);
    return a.readiness;
  }

  // A shortage is open while the requirement is neither covered nor
  // coverable, and resolved the moment it is.
  private async syncShortage(tx: Tx, requirementId: number, a: Availability) {
    const open = await tx.materialShortage.findFirst({ where: { requirementId, status: 'OPEN' } });
    const short = !['RESERVED', 'ALLOCATED', 'AVAILABLE'].includes(a.readiness) && a.shortageQty > 0;
    if (!short) {
      if (open) await tx.materialShortage.update({ where: { id: open.id }, data: { status: 'RESOLVED', resolvedAt: new Date() } });
      return;
    }
    const numbers = {
      requiredQty: a.netQty,
      availableQty: a.availableQty,
      shortageQty: a.shortageQty,
      severity: severityOf(a.shortageQty, a.netQty, a.availableQty),
    };
    if (open) {
      await tx.materialShortage.update({ where: { id: open.id }, data: numbers });
      return;
    }
    const req = await tx.materialRequirement.findUniqueOrThrow({ where: { id: requirementId }, select: { materialId: true } });
    const nextReceipt = await tx.materialReceipt.findFirst({
      where: { materialId: req.materialId, status: 'Pending' },
      orderBy: { receiptDate: 'asc' },
      select: { receiptDate: true },
    });
    await tx.materialShortage.create({
      data: {
        shortageNo: await this.nextNo(tx, 'materialShortage', 'shortageNo', 'SH'),
        requirementId,
        ...numbers,
        expectedAvailable: nextReceipt?.receiptDate ?? null,
      },
    });
  }

  async refreshMaterial(tx: Tx, materialId: number, by?: string | null, reason?: string | null) {
    const reqs = await tx.materialRequirement.findMany({
      where: { materialId, workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      orderBy: { requirementDate: 'asc' },
      select: { id: true },
    });
    for (const r of reqs) await this.refresh(tx, r.id, by, reason);
  }

  async refreshAll(by?: string | null) {
    const reqs = await this.prisma.materialRequirement.findMany({
      where: { workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      orderBy: { requirementDate: 'asc' },
      select: { id: true },
    });
    for (const r of reqs) await this.refresh(this.prisma, r.id, by);
    return { checked: reqs.length };
  }

  // ── Production reservations ────────────────────────────────
  // Sets aside what free stock can give toward a work order requirement, up
  // to what it still needs. Earlier-dated requirements are served first by
  // the callers, which walk them in date order.
  async reserveShortfall(tx: Tx, requirementId: number, by?: string | null) {
    const req = await tx.materialRequirement.findUniqueOrThrow({
      where: { id: requirementId },
      include: { workOrder: { select: { workOrderNo: true, status: true } } },
    });
    if (CLOSED_WORK_ORDER.includes(req.workOrder.status)) return null;
    const mine = await tx.materialReservation.aggregate({
      where: { requirementId, status: 'RESERVED' },
      _sum: { reservedQty: true },
    });
    const need = Number(req.netQty) - Number(mine._sum.reservedQty ?? 0);
    if (need <= 1e-9) return null;
    const free = await this.freeStock(tx, req.materialId);
    const take = r4(Math.min(need, free));
    if (take <= 0) return null;
    return tx.materialReservation.create({
      data: {
        reservationNo: await this.nextNo(tx, 'materialReservation', 'reservationNo', 'RSV'),
        purpose: 'PRODUCTION',
        referenceType: 'WORK_ORDER',
        referenceNo: req.workOrder.workOrderNo,
        requirementId,
        materialId: req.materialId,
        availableQty: r4(free),
        reservedQty: take,
        reservedAt: new Date(),
        status: 'RESERVED',
        createdBy: by || 'System',
      },
    });
  }

  // A work order that is replanned, finished or cancelled gives its holds
  // back, and the stock it frees is offered to everyone else waiting.
  async releaseForWorkOrder(tx: Tx, workOrderId: number, status: 'RELEASED' | 'CANCELLED', by?: string | null) {
    const held = await tx.materialReservation.findMany({
      where: { status: 'RESERVED', requirement: { workOrderId } },
      select: { id: true, materialId: true },
    });
    if (!held.length) return [];
    await tx.materialAllocation.updateMany({
      where: { reservationId: { in: held.map((h) => h.id) }, status: 'ALLOCATED' },
      data: { status: 'CANCELLED' },
    });
    await tx.materialReservation.updateMany({ where: { id: { in: held.map((h) => h.id) } }, data: { status } });
    return [...new Set(held.map((h) => h.materialId))];
  }
}
