import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { MaterialReadinessService } from './material-readiness.service';
import { CLOSED_WORK_ORDER, LINKED_REFERENCES } from './material-planning.options';

// Material Planning — the per-tab reads and writes. Requirements themselves
// are made by the work order planner; everything here either reads them or
// changes the stock and holds their readiness is worked out from, and then
// asks the readiness engine to look again.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
const r4 = (n: number) => Math.round(n * 10000) / 10000;

const materialPick = { select: { id: true, materialCode: true, materialName: true, unitOfMeasure: true } };
const requirementPick = {
  select: {
    id: true,
    requirementNo: true,
    materialId: true,
    netQty: true,
    uomCode: true,
    workOrder: { select: { id: true, workOrderNo: true } },
  },
};

@Injectable()
export class MaterialPlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly readiness: MaterialReadinessService,
  ) {}

  // ── Material requirements ──────────────────────────────────
  async requirements(workOrderId?: number) {
    const rows = await this.prisma.materialRequirement.findMany({
      where: workOrderId ? { workOrderId } : undefined,
      orderBy: { requirementNo: 'desc' },
      include: {
        material: materialPick,
        operation: { select: { id: true, sequence: true, operationCode: true, operationName: true } },
        workOrder: {
          select: {
            id: true,
            workOrderNo: true,
            status: true,
            product: { select: { productCode: true, productName: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      ...r,
      operationLabel: r.operation ? `${r.operation.operationCode} ${r.operation.operationName}` : null,
      materialLabel: `${r.material.materialCode} ${r.material.materialName}`,
    }));
  }

  // The calculation behind each open requirement's readiness, worked out now.
  async availability() {
    const reqs = await this.prisma.materialRequirement.findMany({
      where: { workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      orderBy: { requirementNo: 'desc' },
      include: { material: materialPick },
    });
    const out = [];
    for (const r of reqs) {
      const a = await this.readiness.availability(this.prisma, r.id);
      out.push({ id: r.id, requirementNo: r.requirementNo, material: r.material, uomCode: r.uomCode, readiness: r.readiness, ...a });
    }
    return out;
  }

  runCheck(by?: string) {
    return this.readiness.refreshAll(by);
  }

  // ── Material receipts ──────────────────────────────────────
  receipts() {
    return this.prisma.materialReceipt.findMany({ orderBy: { receiptNo: 'desc' }, include: { material: materialPick } });
  }

  async createReceipt(d: any) {
    const data = this.receiptData(d);
    const posted = data.status === 'Posted';
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.materialReceipt.create({
        data: {
          ...data,
          receiptNo: await this.readiness.nextNo(tx, 'materialReceipt', 'receiptNo', 'MRCP'),
          postedAt: posted ? new Date() : null,
        } as never,
      });
      if (posted) await this.post(tx, row.materialId, Number(row.quantity), d.createdBy);
      else await this.expectBy(tx, row.materialId, row.receiptDate, d.createdBy);
      return row;
    });
  }

  // A pending receipt is the answer to "when will it be here" for any open
  // shortage of that material that has no answer yet.
  private async expectBy(tx: any, materialId: number, receiptDate: Date, by?: string) {
    await tx.materialShortage.updateMany({
      where: { status: 'OPEN', expectedAvailable: null, requirement: { materialId } },
      data: { expectedAvailable: receiptDate },
    });
    await this.readiness.refreshMaterial(tx, materialId, by);
  }

  // A posted receipt is stock that arrived — its material and quantity are
  // fixed from then on. Posting a pending one is what brings the stock in.
  async updateReceipt(id: number, d: any) {
    const row = await this.prisma.materialReceipt.findUniqueOrThrow({ where: { id } });
    if (row.status === 'Posted') {
      if (d.status === 'Pending') throw new BadRequestException(`${row.receiptNo} is posted — post a correcting receipt instead.`);
      const changed =
        (d.materialId !== undefined && Number(d.materialId) !== row.materialId) ||
        (d.quantity !== undefined && Number(d.quantity) !== Number(row.quantity));
      if (changed) throw new BadRequestException(`${row.receiptNo} is posted — its material and quantity can't change.`);
      return this.prisma.materialReceipt.update({
        where: { id },
        data: { sourceReference: d.sourceReference ?? row.sourceReference, remarks: d.remarks ?? row.remarks },
      });
    }
    const data = this.receiptData({ ...row, ...d });
    const posting = data.status === 'Posted';
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.materialReceipt.update({
        where: { id },
        data: { ...data, postedAt: posting ? new Date() : null } as never,
      });
      if (posting) await this.post(tx, updated.materialId, Number(updated.quantity), d.createdBy);
      else await this.expectBy(tx, updated.materialId, updated.receiptDate, d.createdBy);
      if (row.materialId !== updated.materialId) await this.readiness.refreshMaterial(tx, row.materialId, d.createdBy);
      return updated;
    });
  }

  async removeReceipt(id: number) {
    const row = await this.prisma.materialReceipt.findUniqueOrThrow({ where: { id } });
    if (row.status === 'Posted') throw new BadRequestException(`${row.receiptNo} is posted — post a correcting receipt instead.`);
    return this.prisma.$transaction(async (tx) => {
      await tx.materialReceipt.delete({ where: { id } });
      await this.readiness.refreshMaterial(tx, row.materialId);
      return row;
    });
  }

  // Stock in: on hand goes up, and the work orders waiting on this material
  // get first call on it, earliest requirement first.
  private async post(tx: any, materialId: number, qty: number, by?: string) {
    await tx.material.update({ where: { id: materialId }, data: { quantity: { increment: qty } } });
    const waiting = await tx.materialRequirement.findMany({
      where: { materialId, workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
      orderBy: { requirementDate: 'asc' },
      select: { id: true },
    });
    for (const r of waiting) await this.readiness.reserveShortfall(tx, r.id, by);
    await this.readiness.refreshMaterial(tx, materialId, by, 'Stock received');
  }

  private receiptData(d: any) {
    if (!d.materialId) throw new BadRequestException('Material is required.');
    const qty = Number(d.quantity);
    if (!(qty > 0)) throw new BadRequestException('Receipt Quantity must be more than zero.');
    if (!d.receiptDate) throw new BadRequestException('Receipt Date is required.');
    if (!d.sourceType) throw new BadRequestException('Source Type is required.');
    return {
      materialId: Number(d.materialId),
      quantity: qty,
      uomCode: d.uomCode || null,
      receiptDate: toDate(d.receiptDate),
      sourceType: d.sourceType,
      sourceReference: trim(d.sourceReference) || null,
      status: d.status === 'Posted' ? 'Posted' : 'Pending',
      remarks: d.remarks || null,
    };
  }

  // ── Shortages ──────────────────────────────────────────────
  shortages() {
    return this.prisma.materialShortage.findMany({
      orderBy: [{ status: 'asc' }, { shortageNo: 'desc' }],
      include: { requirement: { select: { ...requirementPick.select, material: materialPick } } },
    });
  }

  // Raised and resolved by the engine; the planner only says when the stock
  // is expected.
  async updateShortage(id: number, d: any) {
    return this.prisma.materialShortage.update({
      where: { id },
      data: { expectedAvailable: d.expectedAvailable === undefined ? undefined : toDate(d.expectedAvailable) },
    });
  }

  async removeShortage(id: number) {
    const row = await this.prisma.materialShortage.findUniqueOrThrow({ where: { id } });
    if (row.status === 'OPEN') throw new BadRequestException(`${row.shortageNo} is still open — it closes itself when the material is covered.`);
    return this.prisma.materialShortage.delete({ where: { id } });
  }

  // ── Substitute recommendations ─────────────────────────────
  async substitutes() {
    const rows = await this.prisma.materialSubstituteRecommendation.findMany({
      orderBy: { id: 'desc' },
      include: {
        substitute: materialPick,
        requirement: { select: { ...requirementPick.select, material: materialPick } },
      },
    });
    const ids = [...new Set(rows.map((r) => r.originalMaterialId))];
    const originals = await this.prisma.material.findMany({ where: { id: { in: ids } }, ...materialPick });
    const byId = new Map(originals.map((m) => [m.id, m]));
    return rows.map((r) => ({ ...r, workOrderId: r.requirement.workOrder.id, original: byId.get(r.originalMaterialId) ?? null }));
  }

  async createSubstitute(d: any) {
    const req = await this.openRequirement(d.requirementId);
    if (!d.substituteMaterialId) throw new BadRequestException('Substitute Material is required.');
    if (Number(d.substituteMaterialId) === req.materialId) throw new BadRequestException('The substitute has to be a different material.');
    const ratio = Number(d.ratio);
    if (!(ratio > 0)) throw new BadRequestException('Substitution Ratio must be more than zero.');
    return this.prisma.materialSubstituteRecommendation.create({
      data: {
        requirementId: req.id,
        originalMaterialId: req.materialId,
        substituteMaterialId: Number(d.substituteMaterialId),
        ratio,
        reason: d.reason || null,
        status: 'PROPOSED',
      },
    });
  }

  // Approving switches the requirement to the substitute: its quantities
  // scale by the ratio, holds on the old material are given back, and stock of
  // the new one is reserved where it can be.
  async updateSubstitute(id: number, d: any) {
    const rec = await this.prisma.materialSubstituteRecommendation.findUniqueOrThrow({ where: { id } });
    if (rec.status !== 'PROPOSED') throw new BadRequestException(`This recommendation is already ${rec.status}.`);
    const next = d.status ?? 'PROPOSED';
    if (next === 'PROPOSED') {
      const ratio = d.ratio === undefined ? Number(rec.ratio) : Number(d.ratio);
      if (!(ratio > 0)) throw new BadRequestException('Substitution Ratio must be more than zero.');
      return this.prisma.materialSubstituteRecommendation.update({
        where: { id },
        data: {
          ratio,
          reason: d.reason ?? rec.reason,
          ...(d.substituteMaterialId ? { substituteMaterialId: Number(d.substituteMaterialId) } : {}),
        },
      });
    }
    if (next === 'REJECTED') {
      return this.prisma.materialSubstituteRecommendation.update({
        where: { id },
        data: { status: 'REJECTED', decidedBy: d.changedBy ?? null, decidedAt: new Date() },
      });
    }
    if (next !== 'APPROVED') throw new BadRequestException(`Unknown status ${next}.`);

    const req = await this.openRequirement(rec.requirementId);
    const ratio = Number(rec.ratio);
    const sub = await this.prisma.material.findUniqueOrThrow({ where: { id: rec.substituteMaterialId }, select: { materialCode: true } });
    return this.prisma.$transaction(async (tx) => {
      await tx.materialAllocation.updateMany({
        where: { status: 'ALLOCATED', reservation: { requirementId: req.id, status: 'RESERVED' } },
        data: { status: 'CANCELLED' },
      });
      await tx.materialReservation.updateMany({ where: { requirementId: req.id, status: 'RESERVED' }, data: { status: 'CANCELLED' } });
      await tx.materialRequirement.update({
        where: { id: req.id },
        data: {
          materialId: rec.substituteMaterialId,
          originalMaterialId: req.originalMaterialId ?? req.materialId,
          grossQty: r4(Number(req.grossQty) * ratio),
          scrapQty: r4(Number(req.scrapQty) * ratio),
          netQty: r4(Number(req.netQty) * ratio),
        },
      });
      // Only one substitute can win.
      await tx.materialSubstituteRecommendation.updateMany({
        where: { requirementId: req.id, status: 'PROPOSED', id: { not: id } },
        data: { status: 'REJECTED', decidedBy: d.changedBy ?? null, decidedAt: new Date() },
      });
      const updated = await tx.materialSubstituteRecommendation.update({
        where: { id },
        data: { status: 'APPROVED', decidedBy: d.changedBy ?? null, decidedAt: new Date() },
      });
      await this.readiness.reserveShortfall(tx, req.id, d.changedBy);
      await this.readiness.refresh(tx, req.id, d.changedBy, `Substitute ${sub.materialCode} applied`, true);
      await this.readiness.refreshMaterial(tx, req.materialId, d.changedBy);
      return updated;
    });
  }

  async removeSubstitute(id: number) {
    const rec = await this.prisma.materialSubstituteRecommendation.findUniqueOrThrow({ where: { id } });
    if (rec.status === 'APPROVED') throw new BadRequestException('An applied substitute stays on record.');
    return this.prisma.materialSubstituteRecommendation.delete({ where: { id } });
  }

  private async openRequirement(id: any) {
    const req = await this.prisma.materialRequirement.findUnique({
      where: { id: Number(id) || 0 },
      include: { workOrder: { select: { status: true, workOrderNo: true } } },
    });
    if (!req) throw new BadRequestException('Pick the requirement.');
    if (CLOSED_WORK_ORDER.includes(req.workOrder.status)) {
      throw new BadRequestException(`${req.workOrder.workOrderNo} is ${req.workOrder.status}.`);
    }
    return req;
  }

  // ── Reservations ───────────────────────────────────────────
  async reservations() {
    const rows = await this.prisma.materialReservation.findMany({
      orderBy: { reservationNo: 'desc' },
      include: {
        material: materialPick,
        requirement: { select: { id: true, requirementNo: true, workOrderId: true } },
        allocations: { where: { status: 'ALLOCATED' }, select: { allocatedQty: true } },
      },
    });
    return rows.map((r) => ({
      ...r,
      allocatedQty: r4(r.allocations.reduce((n, a) => n + Number(a.allocatedQty), 0)),
    }));
  }

  async createReservation(d: any) {
    const data = await this.reservationData(d);
    return this.prisma.$transaction(async (tx) => {
      const free = await this.readiness.freeStock(tx, data.materialId);
      if (data.status === 'RESERVED' && data.reservedQty > free + 1e-9) {
        throw new BadRequestException(`Only ${r4(free)} is free to reserve.`);
      }
      const row = await tx.materialReservation.create({
        data: {
          ...data,
          reservationNo: await this.readiness.nextNo(tx, 'materialReservation', 'reservationNo', 'RSV'),
          availableQty: r4(free),
          createdBy: d.createdBy ?? null,
        },
      });
      await this.readiness.refreshMaterial(tx, row.materialId, d.createdBy);
      return row;
    });
  }

  async updateReservation(id: number, d: any) {
    const row = await this.prisma.materialReservation.findUniqueOrThrow({
      where: { id },
      include: { allocations: { where: { status: 'ALLOCATED' }, select: { allocatedQty: true } } },
    });
    if (row.status !== 'RESERVED') throw new BadRequestException(`${row.reservationNo} is ${row.status}.`);
    // The row's own requirement link is not a newly picked reference — only
    // what the edit sends is.
    const data = await this.reservationData({ ...row, requirementId: undefined, ...d }, row);
    const allocated = row.allocations.reduce((n, a) => n + Number(a.allocatedQty), 0);
    if (data.status === 'RESERVED' && data.reservedQty + 1e-9 < allocated) {
      throw new BadRequestException(`${allocated} of it is already allocated — reserve at least that much.`);
    }
    return this.prisma.$transaction(async (tx) => {
      if (data.status === 'RESERVED') {
        // What is free plus what this reservation already holds.
        const free = (await this.readiness.freeStock(tx, data.materialId)) + (data.materialId === row.materialId ? Number(row.reservedQty) : 0);
        if (data.reservedQty > free + 1e-9) throw new BadRequestException(`Only ${r4(free)} is free to reserve.`);
      } else {
        // Releasing gives back everything allocated from it too.
        await tx.materialAllocation.updateMany({ where: { reservationId: id, status: 'ALLOCATED' }, data: { status: 'CANCELLED' } });
      }
      const updated = await tx.materialReservation.update({ where: { id }, data });
      await this.readiness.refreshMaterial(tx, updated.materialId, d.changedBy);
      if (row.materialId !== updated.materialId) await this.readiness.refreshMaterial(tx, row.materialId, d.changedBy);
      return updated;
    });
  }

  async removeReservation(id: number) {
    const row = await this.prisma.materialReservation.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { allocations: { where: { status: 'ALLOCATED' } } } } },
    });
    if (row._count.allocations) throw new BadRequestException(`${row.reservationNo} has allocations — release it instead.`);
    return this.prisma.$transaction(async (tx) => {
      await tx.materialReservation.delete({ where: { id } });
      await this.readiness.refreshMaterial(tx, row.materialId);
      return row;
    });
  }

  // The reference is looked up where the system knows it, typed where it
  // doesn't. A work order reservation is tied to that order's requirement for
  // the same material, so it counts toward its readiness.
  // On an edit, `existing` keeps the reference it already points at unless a
  // new one is picked — the edit form doesn't send the looked-up record again.
  private async reservationData(
    d: any,
    existing?: { referenceType: string; referenceNo: string; requirementId: number | null; materialId: number },
  ) {
    if (!d.purpose) throw new BadRequestException('Purpose is required.');
    if (!d.referenceType) throw new BadRequestException('Reference Type is required.');
    const qty = Number(d.reservedQty);
    if (!(qty > 0)) throw new BadRequestException('Reserved Quantity must be more than zero.');

    let referenceNo = trim(d.referenceNo) as string | null;
    let materialId = d.materialId ? Number(d.materialId) : null;
    let requirementId: number | null = null;
    const keep =
      existing &&
      existing.referenceType === d.referenceType &&
      LINKED_REFERENCES.includes(d.referenceType) &&
      !d.workOrderId && !d.productionOrderId && !d.requirementId;

    if (keep) {
      referenceNo = existing.referenceNo;
      requirementId = existing.requirementId;
      materialId = d.referenceType === 'MATERIAL_REQUIREMENT' ? existing.materialId : (materialId ?? existing.materialId);
      // A different material on the same work order is a different requirement.
      if (d.referenceType === 'WORK_ORDER' && materialId !== existing.materialId) {
        const req = await this.prisma.materialRequirement.findFirst({
          where: { materialId, workOrder: { workOrderNo: existing.referenceNo } },
        });
        requirementId = req?.id ?? null;
      }
    } else if (d.referenceType === 'MATERIAL_REQUIREMENT') {
      const req = await this.openRequirement(d.requirementId);
      referenceNo = req.requirementNo;
      materialId = req.materialId;
      requirementId = req.id;
    } else if (d.referenceType === 'WORK_ORDER') {
      const wo = await this.prisma.plannedWorkOrder.findUnique({ where: { id: Number(d.workOrderId) || 0 } });
      if (!wo) throw new BadRequestException('Pick the work order.');
      referenceNo = wo.workOrderNo;
      if (materialId) {
        const req = await this.prisma.materialRequirement.findFirst({ where: { workOrderId: wo.id, materialId } });
        requirementId = req?.id ?? null;
      }
    } else if (d.referenceType === 'PRODUCTION_ORDER') {
      const po = await this.prisma.productionOrder.findUnique({ where: { id: Number(d.productionOrderId) || 0 } });
      if (!po) throw new BadRequestException('Pick the production order.');
      referenceNo = po.orderNo;
    }
    if (!LINKED_REFERENCES.includes(d.referenceType) && !referenceNo) throw new BadRequestException('Reference No is required.');
    if (!materialId) throw new BadRequestException('Material is required.');

    return {
      purpose: d.purpose,
      referenceType: d.referenceType,
      referenceNo: referenceNo!,
      requirementId,
      materialId,
      reservedQty: qty,
      reservedAt: toDate(d.reservedAt) ?? new Date(),
      status: d.status === 'RELEASED' ? 'RELEASED' : 'RESERVED',
      remarks: d.remarks || null,
    };
  }

  // ── Allocations ────────────────────────────────────────────
  allocations() {
    return this.prisma.materialAllocation.findMany({
      orderBy: { allocationNo: 'desc' },
      include: { reservation: { include: { material: materialPick } } },
    });
  }

  async createAllocation(d: any) {
    const res = await this.activeReservation(d.reservationId);
    const data = await this.allocationData(d, res);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.materialAllocation.create({
        data: { ...data, reservationId: res.id, allocationNo: await this.readiness.nextNo(tx, 'materialAllocation', 'allocationNo', 'AL') },
      });
      if (res.requirementId) await this.readiness.refresh(tx, res.requirementId, d.createdBy);
      return row;
    });
  }

  async updateAllocation(id: number, d: any) {
    const row = await this.prisma.materialAllocation.findUniqueOrThrow({ where: { id } });
    if (row.status === 'CANCELLED') throw new BadRequestException(`${row.allocationNo} is cancelled.`);
    const res = await this.activeReservation(row.reservationId);
    const data = await this.allocationData({ ...row, ...d }, res, id);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.materialAllocation.update({ where: { id }, data });
      if (res.requirementId) await this.readiness.refresh(tx, res.requirementId, d.changedBy);
      return updated;
    });
  }

  async removeAllocation(id: number) {
    const row = await this.prisma.materialAllocation.findUniqueOrThrow({ where: { id }, include: { reservation: true } });
    return this.prisma.$transaction(async (tx) => {
      await tx.materialAllocation.delete({ where: { id } });
      if (row.reservation.requirementId) await this.readiness.refresh(tx, row.reservation.requirementId);
      return row;
    });
  }

  private async activeReservation(id: any) {
    const res = await this.prisma.materialReservation.findUnique({ where: { id: Number(id) || 0 } });
    if (!res) throw new BadRequestException('Pick the reservation to allocate from.');
    if (res.status !== 'RESERVED') throw new BadRequestException(`${res.reservationNo} is ${res.status} — only active reservations can be allocated.`);
    return res;
  }

  // Allocations from one reservation may not exceed what it holds.
  private async allocationData(d: any, res: { id: number; reservedQty: any; reservationNo: string }, exceptId?: number) {
    const qty = Number(d.allocatedQty);
    if (!(qty > 0)) throw new BadRequestException('Allocated Quantity must be more than zero.');
    const status = d.status === 'CANCELLED' ? 'CANCELLED' : 'ALLOCATED';
    if (status === 'ALLOCATED') {
      const others = await this.prisma.materialAllocation.aggregate({
        where: { reservationId: res.id, status: 'ALLOCATED', ...(exceptId ? { id: { not: exceptId } } : {}) },
        _sum: { allocatedQty: true },
      });
      const left = Number(res.reservedQty) - Number(others._sum.allocatedQty ?? 0);
      if (qty > left + 1e-9) throw new BadRequestException(`Only ${r4(left)} of ${res.reservationNo} is left to allocate.`);
    }
    return {
      allocatedQty: qty,
      priority: Number(d.priority) || 1,
      allocatedAt: toDate(d.allocatedAt) ?? new Date(),
      status,
      remarks: d.remarks || null,
    };
  }

  // ── Exceptions & history ───────────────────────────────────
  // What needs a planner's attention right now — worked out live, so it is
  // never out of date and never needs closing by hand.
  async exceptions() {
    const now = new Date();
    const out: any[] = [];
    const push = (type: string, severity: string, requirement: any, material: any, message: string, detectedAt: Date) =>
      out.push({ id: out.length + 1, exceptionType: type, severity, requirement, material, message, detectedAt });

    const [shortages, reqs, proposals, materials, held] = await Promise.all([
      this.prisma.materialShortage.findMany({
        where: { status: 'OPEN' },
        include: { requirement: { select: { requirementNo: true, uomCode: true, material: materialPick } } },
      }),
      this.prisma.materialRequirement.findMany({
        where: { workOrder: { status: { notIn: CLOSED_WORK_ORDER } } },
        include: { material: materialPick },
      }),
      this.prisma.materialSubstituteRecommendation.findMany({
        where: { status: 'PROPOSED' },
        include: { requirement: { select: { requirementNo: true, material: materialPick } } },
      }),
      this.prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true, unitOfMeasure: true, quantity: true, reorderLevel: true } }),
      this.prisma.materialReservation.groupBy({ by: ['materialId'], where: { status: 'RESERVED' }, _sum: { reservedQty: true } }),
    ]);

    for (const s of shortages) {
      push('SHORTAGE', s.severity, s.requirement.requirementNo, s.requirement.material,
        `Short by ${r4(Number(s.shortageQty))} ${s.requirement.uomCode ?? ''}`.trim() + (s.expectedAvailable ? `, expected ${s.expectedAvailable.toISOString().slice(0, 10)}.` : ', no receipt expected.'),
        s.createdAt);
    }
    for (const r of reqs) {
      if (r.readiness === 'NOT_CHECKED') {
        push('NOT_CHECKED', 'Low', r.requirementNo, r.material, 'Availability has not been checked.', r.createdAt);
      } else if (r.requirementDate < now && !['RESERVED', 'ALLOCATED'].includes(r.readiness)) {
        push('OVERDUE', 'High', r.requirementNo, r.material, `Needed from ${r.requirementDate.toISOString().slice(0, 16).replace('T', ' ')} but not reserved.`, r.requirementDate);
      }
    }
    const heldBy = new Map(held.map((h) => [h.materialId, Number(h._sum.reservedQty ?? 0)]));
    for (const m of materials) {
      const free = Number(m.quantity ?? 0) - (heldBy.get(m.id) ?? 0);
      const safety = Number(m.reorderLevel ?? 0);
      if (safety > 0 && free < safety) {
        push('BELOW_SAFETY_STOCK', free <= 0 ? 'High' : 'Medium', null, m,
          `Free stock ${r4(Math.max(0, free))} ${m.unitOfMeasure ?? ''} is below the safety stock of ${safety}.`.replace(/\s+/g, ' '), now);
      }
    }
    for (const p of proposals) {
      push('SUBSTITUTE_PENDING', 'Low', p.requirement.requirementNo, p.requirement.material, 'A substitute is waiting for a decision.', p.createdAt);
    }
    const rank: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    return out.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
  }

  history() {
    return this.prisma.materialReadinessHistory.findMany({
      orderBy: { historyNo: 'desc' },
      take: 500,
      include: { requirement: { select: { id: true, requirementNo: true, material: materialPick } } },
    });
  }
}
