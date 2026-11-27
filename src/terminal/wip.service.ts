import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ExecutionService } from './execution.service';

const pad = (n: number, width = 6) => String(n).padStart(width, '0');
const outputNo = (sessionId: number) => `OUT-${pad(sessionId)}`;
const withUom = (qty: number, uom?: string | null) => `${qty}${uom ? ` ${uom}` : ''}`;

// A unit in any of these is spoken for, and can't be split, moved or held again.
const BUSY = ['HOLD', 'REWORK', 'MERGED'];

export const WIP_VOCABULARY = {
  splitReasons: [
    'Partial Transfer',
    'Quality Separation',
    'Defect Separation',
    'Rework Separation',
    'Scrap Separation',
    'Hold Separation',
    'Operation Allocation',
    'Resource / Machine Allocation',
    'Batch / Lot Separation',
    'Location Separation',
    'Customer / Order Allocation',
    'Schedule Allocation',
    'Trial / Sample Separation',
    'Engineering Requirement',
    'Other',
  ],
  mergeReasons: [
    'Batch Consolidation',
    'Production Consolidation',
    'Resource Consolidation',
    'Capacity Recovery',
    'Partial Production Consolidation',
    'Schedule Consolidation',
    'Operation Consolidation',
    'Location Consolidation',
    'Lot Consolidation',
    'Container Consolidation',
    'Post-Rework Consolidation',
    'Post-Inspection Consolidation',
    'Material Consolidation',
    'Order Consolidation',
    'Other',
  ],
  holdTypes: ['QUALITY', 'PROCESS', 'MATERIAL', 'TRACEABILITY', 'OTHER'],
  holdSeverities: ['MINOR', 'MAJOR', 'CRITICAL'],
  holdReasons: ['Dimensional OOS', 'Visual Defect', 'Process Deviation', 'Material Certificate Missing', 'Identifier Mismatch', 'Suspected Nonconformance', 'Other'],
  holdLocations: ['Production', 'WIP Area', 'Quality Hold', 'Quarantine', 'Warehouse Hold', 'Other'],
  reworkTypes: ['SURFACE', 'ASSEMBLY', 'QUALITY', 'DIMENSIONAL', 'MATERIAL', 'OTHER'],
  reworkReasons: [
    'QUALITY_DEFECT',
    'DIMENSIONAL_OOS',
    'SURFACE_DEFECT',
    'ASSEMBLY_ERROR',
    'PROCESS_ERROR',
    'MATERIAL_ISSUE',
    'REPAIR_REQUIRED',
    'REPROCESSING_REQUIRED',
    'CUSTOMER_REQUIREMENT',
    'ENGINEERING_REQUIREMENT',
    'OTHER',
  ],
  movementTypes: ['TRANSFER', 'MOVE'],
  movementReasons: [
    'NEXT_OPERATION',
    'MACHINE_CHANGE',
    'LOCATION_CHANGE',
    'PRODUCTION_FLOW',
    'QUALITY_INSPECTION',
    'REWORK',
    'STORAGE',
    'CAPACITY_CONSTRAINT',
    'MACHINE_UNAVAILABLE',
    'SUPERVISOR_INSTRUCTION',
    'OTHER',
  ],
  reversalReasons: ['WRONG_QUANTITY', 'DATA_ENTRY_ERROR', 'WRONG_LOT', 'WRONG_PRODUCT', 'OTHER'],
};

const unitInclude = {
  workOrder: { select: { workOrderNo: true } },
  operation: { select: { sequence: true, operationName: true } },
  product: { select: { productCode: true, productName: true } },
};
type Unit = Prisma.WipUnitGetPayload<{ include: typeof unitInclude }>;

const opLabel = (o: { sequence: number; operationName: string }) => `${o.sequence}-${o.operationName}`;

const sessionInclude = {
  job: {
    include: {
      workOrder: { select: { id: true, workOrderNo: true, product: { select: { productCode: true } }, uom: { select: { uomCode: true } } } },
      operation: { select: { sequence: true, operationName: true, plannedQty: true } },
    },
  },
  confirmation: true,
  reversals: true,
};

// WIP & Output Control. Output comes from the terminal: every session that
// records a quantity becomes an output, a WIP unit and its identifiers. From
// there the unit is split, merged, moved, held and reworked here.
@Injectable()
export class WipService {
  constructor(
    private prisma: PrismaService,
    private execution: ExecutionService,
  ) {}

  // ── Born from the terminal ─────────────────────────────────

  private async nextWipNo() {
    const last = await this.prisma.wipUnit.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    return `WIP-${pad((last?.id ?? 0) + 1)}`;
  }

  private identify(unit: { id: number; wipNo: string; workOrderId: number; qty: Prisma.Decimal | number }, by?: string | null) {
    return this.prisma.wipIdentifier.create({
      data: {
        identifier: `QR-${unit.wipNo}`,
        idType: 'QR_CODE',
        entityType: 'WIP',
        reference: unit.wipNo,
        workOrderId: unit.workOrderId,
        wipId: unit.id,
        qty: unit.qty,
        generatedBy: by ?? 'System',
      },
    });
  }

  async recordOutput(sessionId: number) {
    const session = await this.prisma.terminalJobSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: {
        job: {
          include: {
            terminal: { select: { workCenter: { select: { unitName: true } } } },
            machine: { select: { equipmentCode: true } },
            operation: { select: { operationCode: true } },
            workOrder: { select: { workOrderNo: true, productId: true, uom: { select: { uomCode: true } }, product: { select: { productCode: true } } } },
          },
        },
      },
    });
    const { job } = session;
    const unit = await this.prisma.wipUnit.create({
      data: {
        wipNo: await this.nextWipNo(),
        sessionId,
        workOrderId: job.workOrderId,
        operationId: job.operationId,
        productId: job.workOrder.productId,
        qty: session.outputQty,
        uomCode: job.workOrder.uom?.uomCode ?? null,
        // One lot per work order and operation, so its units stay mergeable.
        lotNo: `LOT-${job.workOrder.workOrderNo}-${job.operation.operationCode}`,
        location: job.machine?.equipmentCode ?? null,
        machineCode: job.machine?.equipmentCode ?? null,
        workCenter: job.terminal.workCenter?.unitName ?? null,
        status: 'WAITING',
      },
    });
    const by = session.workerName;
    await this.prisma.wipTransaction.create({
      data: { wipId: unit.id, type: 'CREATE', toOperation: unit.operationId, qty: session.outputQty, toLocation: unit.location, performedBy: 'System' },
    });
    await this.prisma.wipIdentifier.create({
      data: {
        identifier: `${outputNo(sessionId).replace('-', '')}-${job.workOrder.product.productCode}`,
        idType: 'BARCODE',
        entityType: 'PRODUCTION_OUTPUT',
        reference: outputNo(sessionId),
        workOrderId: unit.workOrderId,
        wipId: unit.id,
        qty: session.outputQty,
        generatedBy: 'System',
      },
    });
    await this.identify(unit, 'System');
    return { unit, by };
  }

  // ── Production Output ──────────────────────────────────────

  private sessions() {
    return this.prisma.terminalJobSession.findMany({
      where: { outputQty: { gt: 0 } },
      include: sessionInclude,
      orderBy: { id: 'desc' },
    });
  }

  private applied = (s: { reversals: { status: string; qty: Prisma.Decimal }[] }) =>
    s.reversals.filter((r) => r.status === 'APPLIED').reduce((n, r) => n + Number(r.qty), 0);

  private async jobRows() {
    const jobs = await this.prisma.terminalJob.findMany({
      orderBy: { id: 'desc' },
      include: {
        workOrder: { select: { workOrderNo: true, product: { select: { productCode: true } } } },
        operation: { select: { sequence: true, operationName: true, plannedQty: true } },
        events: { orderBy: { id: 'asc' } },
        sessions: { include: { confirmation: true, reversals: true, wipUnits: { include: { holds: true, reworks: true } } } },
      },
    });
    return jobs.map((j) => {
      const outputs = j.sessions.filter((s) => Number(s.outputQty) > 0);
      const good = outputs.reduce((n, s) => n + Number(s.outputQty) - this.applied(s), 0);
      const losses = this.execution.losses(j);
      const reject = losses.reduce((n, l) => n + l.rejectQty, 0);
      const scrap = losses.reduce((n, l) => n + l.scrapQty, 0);
      const units = outputs.flatMap((s) => s.wipUnits);
      const rework = units.flatMap((u) => u.reworks).reduce((n, r) => n + Number(r.qty), 0);
      const target = Number(j.reworkQty ?? j.operation.plannedQty);
      const held = units.some((u) => u.status === 'HOLD');
      const confirmed = outputs.filter((s) => s.confirmation?.result === 'CONFIRMED').length;
      const pending = outputs.some((s) => s.confirmation?.result === 'PENDING');
      const status = held
        ? 'ON HOLD'
        : pending
          ? 'PENDING INSPECTION'
          : outputs.length && confirmed === outputs.length
            ? 'ACCEPTED'
            : j.status === 'COMPLETED'
              ? 'COMPLETED'
              : 'IN PROGRESS';
      return {
        id: j.id,
        woNo: j.workOrder.workOrderNo,
        operation: opLabel(j.operation),
        product: j.workOrder.product.productCode,
        target,
        good,
        reject,
        scrap,
        rework,
        status,
      };
    });
  }

  async outputRecords() {
    const rows = await this.jobRows();
    return rows.map((r) => ({
      ...r,
      remaining: Math.max(0, r.target - r.good),
      progress: r.target > 0 ? Math.round((r.good / r.target) * 1000) / 10 : 0,
    }));
  }

  async yields() {
    const rows = await this.jobRows();
    return rows.map((r) => {
      const input = r.good + r.reject + r.scrap + r.rework;
      return { ...r, inputQty: input, yield: input > 0 ? Math.round((r.good / input) * 10000) / 100 : 0 };
    });
  }

  async confirmations() {
    const rows = await this.prisma.outputConfirmation.findMany({
      orderBy: { id: 'desc' },
      include: { session: { include: sessionInclude } },
    });
    return rows.map((c) => ({
      id: c.id,
      confirmationNo: `CNF-${pad(c.sessionId)}`,
      outputNo: outputNo(c.sessionId),
      woNo: c.session.job.workOrder.workOrderNo,
      operation: opLabel(c.session.job.operation),
      material: c.materialComplete,
      quality: c.qualityComplete,
      label: c.labelComplete,
      result: c.result,
      confirmedBy: c.confirmedBy,
      confirmedAt: c.result === 'CONFIRMED' ? c.confirmedAt : null,
    }));
  }

  // Confirming again replaces the last answer: a pending output gets fixed, not
  // duplicated.
  async confirm(d: any) {
    const sessionId = Number(d.sessionId);
    const session = await this.prisma.terminalJobSession.findUnique({ where: { id: sessionId } });
    if (!session || !(Number(session.outputQty) > 0)) throw new NotFoundException('Output not found');
    if (!(Number(d.qty) > 0)) throw new BadRequestException('Enter the output quantity.');
    const data = {
      qty: Number(d.qty),
      materialComplete: !!d.materialComplete,
      qualityComplete: !!d.qualityComplete,
      labelComplete: !!d.labelComplete,
      result: d.materialComplete && d.qualityComplete ? 'CONFIRMED' : 'PENDING',
      confirmedBy: d.by ?? null,
      confirmedAt: new Date(),
      remarks: d.remarks || null,
    };
    return this.prisma.outputConfirmation.upsert({ where: { sessionId }, update: data, create: { sessionId, ...data } });
  }

  async reversals() {
    const rows = await this.prisma.outputReversal.findMany({
      orderBy: { id: 'desc' },
      include: { session: { include: sessionInclude } },
    });
    return rows.map((r) => ({
      id: r.id,
      reversalNo: `OREV-${pad(r.id, 5)}`,
      outputNo: outputNo(r.sessionId),
      woNo: r.session.job.workOrder.workOrderNo,
      operation: opLabel(r.session.job.operation),
      originalQty: Number(r.session.outputQty),
      reversedQty: Number(r.qty),
      reason: r.reason,
      approvedBy: r.approvedBy,
      date: r.createdAt,
      status: r.status,
    }));
  }

  private available(s: { outputQty: Prisma.Decimal; reversals: { status: string; qty: Prisma.Decimal }[] }) {
    const claimed = s.reversals.filter((r) => r.status !== 'REJECTED').reduce((n, r) => n + Number(r.qty), 0);
    return Math.max(0, Number(s.outputQty) - claimed);
  }

  async reverse(d: any) {
    const session = await this.prisma.terminalJobSession.findUnique({ where: { id: Number(d.sessionId) }, include: { reversals: true } });
    if (!session) throw new NotFoundException('Output not found');
    if (!WIP_VOCABULARY.reversalReasons.includes(d.reason)) throw new BadRequestException('Select a reason.');
    const qty = Number(d.qty);
    if (!(qty > 0)) throw new BadRequestException('Enter the quantity to reverse.');
    if (qty > this.available(session)) throw new BadRequestException(`Only ${this.available(session)} can be reversed.`);
    return this.prisma.outputReversal.create({
      data: { sessionId: session.id, qty, reason: d.reason, remarks: d.remarks || null, createdBy: d.by ?? null },
    });
  }

  // Applying takes the quantity out of the output and out of its WIP unit.
  async decideReversal(id: number, decision: 'APPLIED' | 'REJECTED', by?: string) {
    const reversal = await this.prisma.outputReversal.findUnique({ where: { id } });
    if (!reversal) throw new NotFoundException('Reversal not found');
    if (reversal.status !== 'PENDING') throw new BadRequestException('This has already been decided.');

    if (decision === 'APPLIED') {
      const unit = await this.prisma.wipUnit.findFirst({ where: { sessionId: reversal.sessionId, status: { not: 'MERGED' } } });
      if (unit) {
        const qty = Math.max(0, Number(unit.qty) - Number(reversal.qty));
        await this.prisma.wipUnit.update({ where: { id: unit.id }, data: { qty } });
        await this.prisma.wipTransaction.create({
          data: { wipId: unit.id, type: 'ADJUST', toOperation: unit.operationId, qty: reversal.qty, fromLocation: unit.location, toLocation: unit.location, reason: reversal.reason, performedBy: by ?? null },
        });
      }
    }
    return this.prisma.outputReversal.update({ where: { id }, data: { status: decision, approvedBy: by ?? null } });
  }

  // Told from what happened to each output.
  async outputHistory() {
    const sessions = await this.sessions();
    return sessions
      .flatMap((s) => {
        const base = { woNo: s.job.workOrder.workOrderNo, operation: opLabel(s.job.operation), outputNo: outputNo(s.id) };
        const at = s.scanOut!;
        const rows = [{ ...base, id: `${s.id}-a`, time: at, previousStatus: 'DRAFT', newStatus: 'RECORDED', reason: 'Output Recorded', changedBy: s.workerName }];
        const c = s.confirmation;
        if (c?.result === 'PENDING') {
          rows.push({ ...base, id: `${s.id}-b`, time: c.confirmedAt, previousStatus: 'RECORDED', newStatus: 'PENDING_INSPECTION', reason: 'QC Required', changedBy: 'System' });
        }
        if (c?.result === 'CONFIRMED') {
          rows.push({ ...base, id: `${s.id}-c`, time: c.confirmedAt, previousStatus: 'RECORDED', newStatus: 'ACCEPTED', reason: 'Confirmation Completed', changedBy: c.confirmedBy ?? 'System' });
        }
        return rows;
      })
      .sort((a, b) => b.time.getTime() - a.time.getTime());
  }

  // ── Identifiers ────────────────────────────────────────────

  async identifiers(scope?: 'output') {
    const rows = await this.prisma.wipIdentifier.findMany({
      where: scope ? { entityType: 'PRODUCTION_OUTPUT' } : {},
      orderBy: { id: 'desc' },
      include: {
        workOrder: { select: { workOrderNo: true, product: { select: { productCode: true } } } },
        wip: { select: { lotNo: true, uomCode: true } },
      },
    });
    return rows.map((i) => ({
      id: i.id,
      identifier: i.identifier,
      type: i.idType,
      entityType: i.entityType,
      reference: i.reference,
      outputNo: i.entityType === 'PRODUCTION_OUTPUT' ? i.reference : null,
      woNo: i.workOrder.workOrderNo,
      product: i.workOrder.product.productCode,
      lot: i.wip?.lotNo ?? null,
      qty: Number(i.qty),
      quantity: withUom(Number(i.qty), i.wip?.uomCode),
      uom: i.wip?.uomCode ?? null,
      status: i.status,
      generatedAt: i.createdAt,
      generatedBy: i.generatedBy,
      updatedAt: i.updatedAt,
    }));
  }

  async setIdentifier(id: number, status: 'PRINTED' | 'VOID') {
    const row = await this.prisma.wipIdentifier.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Identifier not found');
    if (row.status === 'VOID') throw new BadRequestException(`${row.identifier} has been voided.`);
    return this.prisma.wipIdentifier.update({ where: { id }, data: { status } });
  }

  // ── Work in Progress ───────────────────────────────────────

  private unit(id: number) {
    return this.prisma.wipUnit.findUnique({ where: { id }, include: unitInclude });
  }

  private async freeUnit(id: number) {
    const unit = await this.unit(id);
    if (!unit) throw new NotFoundException('WIP unit not found');
    if (BUSY.includes(unit.status)) throw new BadRequestException(`${unit.wipNo} is ${unit.status} and can't be used.`);
    return unit;
  }

  private row(u: Unit) {
    return {
      id: u.id,
      wipNo: u.wipNo,
      woNo: u.workOrder.workOrderNo,
      product: u.product.productCode,
      operation: opLabel(u.operation),
      workCenter: u.workCenter,
      qty: Number(u.qty),
      uom: u.uomCode,
      location: u.location,
      status: u.status,
      updatedAt: u.updatedAt,
    };
  }

  async units() {
    const rows = await this.prisma.wipUnit.findMany({ where: { status: { not: 'MERGED' } }, include: unitInclude, orderBy: { id: 'desc' } });
    return rows.map((u) => this.row(u));
  }

  async lots() {
    const rows = await this.prisma.wipUnit.findMany({ where: { status: { not: 'MERGED' } }, include: unitInclude, orderBy: { id: 'desc' } });
    return rows.map((u) => ({
      ...this.row(u),
      lotNo: u.lotNo,
      serialNo: null,
      type: 'LOT',
      status: u.status === 'HOLD' ? 'HOLD' : u.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
    }));
  }

  async transactions() {
    const rows = await this.prisma.wipTransaction.findMany({
      orderBy: { id: 'desc' },
      include: { wip: { include: unitInclude } },
    });
    const ops = await this.prisma.plannedWorkOrderOperation.findMany({ select: { id: true, sequence: true, operationName: true } });
    const opById = new Map(ops.map((o) => [o.id, opLabel(o)]));
    return rows.map((t) => {
      const from = t.fromOperation ? opById.get(t.fromOperation) : null;
      const to = t.toOperation ? opById.get(t.toOperation) : null;
      return {
        id: t.id,
        transactionNo: `WTX-${pad(t.id)}`,
        wipNo: t.wip.wipNo,
        woNo: t.wip.workOrder.workOrderNo,
        product: t.wip.product.productCode,
        type: t.type,
        fromOperation: from,
        toOperation: to,
        operation: from && to && from !== to ? `${from}→${to}` : (to ?? from),
        qty: Number(t.qty),
        fromLocation: t.fromLocation,
        toLocation: t.toLocation,
        date: t.createdAt,
        performedBy: t.performedBy,
      };
    });
  }

  private async splitOff(unit: Unit, qty: number, location: string | null, by?: string) {
    const remaining = Number(unit.qty) - qty;
    if (!(qty > 0) || remaining < 0) throw new BadRequestException(`Only ${Number(unit.qty)} is available in ${unit.wipNo}.`);
    await this.prisma.wipUnit.update({ where: { id: unit.id }, data: { qty: remaining } });
    const child = await this.prisma.wipUnit.create({
      data: {
        wipNo: await this.nextWipNo(),
        // Still that output's stock, so a hold or rework on it counts against it.
        sessionId: unit.sessionId,
        parentId: unit.id,
        workOrderId: unit.workOrderId,
        operationId: unit.operationId,
        productId: unit.productId,
        qty,
        uomCode: unit.uomCode,
        lotNo: unit.lotNo,
        location: location ?? unit.location,
        machineCode: unit.machineCode,
        workCenter: unit.workCenter,
        status: unit.status,
      },
      include: unitInclude,
    });
    await this.identify(child, by);
    return child;
  }

  async splitMerges() {
    const rows = await this.prisma.wipTransaction.findMany({
      where: { type: { in: ['SPLIT', 'MERGE'] } },
      orderBy: { id: 'desc' },
      include: { wip: { include: unitInclude } },
    });
    return rows.map((t) => {
      const d = t.details as Prisma.JsonObject;
      return {
        id: t.id,
        transactionNo: `WSM-${pad(t.id, 5)}`,
        type: t.type,
        sourceWip: d.sourceLabel,
        resultWip: d.resultLabel,
        woNo: t.wip.workOrder.workOrderNo,
        originalQty: d.originalLabel,
        resultQty: d.resultQtyLabel,
        reason: t.reason,
        performedBy: t.performedBy,
        date: t.createdAt,
      };
    });
  }

  async split(d: any) {
    const unit = await this.freeUnit(Number(d.wipId));
    const qty = Number(d.qty);
    if (!d.reason) throw new BadRequestException('Select a reason.');
    if (qty >= Number(unit.qty)) throw new BadRequestException('Split less than the whole unit, or move it instead.');
    const original = Number(unit.qty);
    const child = await this.splitOff(unit, qty, d.destination || null, d.by);
    return this.prisma.wipTransaction.create({
      data: {
        wipId: unit.id,
        type: 'SPLIT',
        fromOperation: unit.operationId,
        toOperation: unit.operationId,
        qty,
        fromLocation: unit.location,
        toLocation: child.location,
        reason: d.reason,
        remarks: d.remarks || null,
        performedBy: d.by ?? null,
        details: {
          resultWipId: child.id,
          sourceLabel: unit.wipNo,
          resultLabel: child.wipNo,
          originalLabel: String(original),
          resultQtyLabel: `${original - qty} + ${qty}`,
        },
      },
    });
  }

  async merge(d: any) {
    const ids: number[] = (d.wipIds ?? []).map(Number);
    if (ids.length < 2) throw new BadRequestException('Select at least two WIP units.');
    if (!d.reason) throw new BadRequestException('Select a reason.');
    const units = await Promise.all(ids.map((id) => this.freeUnit(id)));

    const first = units[0];
    const same = (key: 'workOrderId' | 'productId' | 'operationId' | 'uomCode' | 'lotNo') => units.every((u) => u[key] === first[key]);
    const problems = [
      !same('workOrderId') && 'work order',
      !same('productId') && 'product',
      !same('operationId') && 'operation',
      !same('uomCode') && 'unit of measurement',
      !same('lotNo') && 'lot',
    ].filter(Boolean);
    if (problems.length) throw new BadRequestException(`These units can't be merged: different ${problems.join(', ')}.`);

    const total = units.reduce((n, u) => n + Number(u.qty), 0);
    const result = await this.prisma.wipUnit.create({
      data: {
        wipNo: await this.nextWipNo(),
        sessionId: first.sessionId,
        parentId: first.id,
        workOrderId: first.workOrderId,
        operationId: first.operationId,
        productId: first.productId,
        qty: total,
        uomCode: first.uomCode,
        lotNo: first.lotNo,
        location: d.destination || first.location,
        machineCode: first.machineCode,
        workCenter: first.workCenter,
        status: 'WAITING',
      },
    });
    await this.identify(result, d.by);
    await this.prisma.wipUnit.updateMany({ where: { id: { in: ids } }, data: { status: 'MERGED', qty: 0 } });
    return this.prisma.wipTransaction.create({
      data: {
        wipId: result.id,
        type: 'MERGE',
        fromOperation: first.operationId,
        toOperation: first.operationId,
        qty: total,
        fromLocation: first.location,
        toLocation: result.location,
        reason: d.reason,
        remarks: d.remarks || null,
        performedBy: d.by ?? null,
        details: {
          sources: units.map((u) => ({ id: u.id, qty: Number(u.qty), status: u.status })),
          sourceLabel: units.map((u) => u.wipNo).join(' + '),
          resultLabel: result.wipNo,
          originalLabel: units.map((u) => Number(u.qty)).join(' + '),
          resultQtyLabel: String(total),
        },
      },
    });
  }

  // An undone unit never existed, so its labels go with it.
  private async dropUnit(id: number) {
    await this.prisma.wipIdentifier.deleteMany({ where: { wipId: id } });
    await this.prisma.wipUnit.delete({ where: { id } });
  }

  // Undoes a split or merge, as long as nothing has happened to what it made.
  async undoSplitMerge(id: number) {
    const t = await this.prisma.wipTransaction.findUnique({ where: { id } });
    if (!t || !['SPLIT', 'MERGE'].includes(t.type)) throw new NotFoundException('Transaction not found');
    const d = t.details as Prisma.JsonObject;
    const resultId = t.type === 'SPLIT' ? Number(d.resultWipId) : t.wipId;
    const others = await this.prisma.wipTransaction.count({ where: { wipId: resultId, id: { not: id } } });
    const parents = await this.prisma.wipUnit.count({ where: { parentId: resultId } });
    const result = await this.prisma.wipUnit.findUnique({ where: { id: resultId } });
    if (others || parents || !result || BUSY.includes(result.status)) {
      throw new BadRequestException('The resulting unit has moved on, so this can no longer be undone.');
    }

    if (t.type === 'SPLIT') {
      await this.prisma.wipUnit.update({ where: { id: t.wipId }, data: { qty: { increment: t.qty } } });
      await this.prisma.wipTransaction.delete({ where: { id } });
    } else {
      for (const s of d.sources as { id: number; qty: number; status: string }[]) {
        await this.prisma.wipUnit.update({ where: { id: s.id }, data: { qty: s.qty, status: s.status } });
      }
    }
    await this.dropUnit(resultId);
    return { ok: true };
  }

  async holds() {
    const rows = await this.prisma.wipHold.findMany({ orderBy: { id: 'desc' }, include: { wip: { include: unitInclude } } });
    return rows.map((h) => ({
      id: h.id,
      holdNo: `WH-${pad(h.id, 5)}`,
      wipNo: h.wip.wipNo,
      woNo: h.wip.workOrder.workOrderNo,
      product: h.wip.product.productCode,
      operation: opLabel(h.wip.operation),
      qty: Number(h.qty),
      type: h.holdType,
      severity: h.severity,
      reason: h.reason,
      status: h.status,
      createdBy: h.createdBy,
    }));
  }

  // Holding part of a unit splits it first, so only that part stops.
  private async portion(unit: Unit, qty: number, by?: string) {
    if (!(qty > 0) || qty > Number(unit.qty)) throw new BadRequestException(`Only ${Number(unit.qty)} is available in ${unit.wipNo}.`);
    return qty < Number(unit.qty) ? this.splitOff(unit, qty, null, by) : unit;
  }

  async placeHold(d: any) {
    for (const key of ['holdType', 'severity', 'reason', 'location']) {
      if (!d[key]) throw new BadRequestException(`Missing: ${key}.`);
    }
    const unit = await this.freeUnit(Number(d.wipId));
    const target = await this.portion(unit, Number(d.qty), d.by);
    await this.prisma.wipUnit.update({ where: { id: target.id }, data: { status: 'HOLD', location: d.location } });
    await this.prisma.wipTransaction.create({
      data: { wipId: target.id, type: 'HOLD', fromOperation: target.operationId, toOperation: target.operationId, qty: Number(d.qty), fromLocation: target.location, toLocation: d.location, reason: d.reason, performedBy: d.by ?? null },
    });
    return this.prisma.wipHold.create({
      data: {
        wipId: target.id,
        qty: Number(d.qty),
        holdType: d.holdType,
        severity: d.severity,
        reason: d.reason,
        location: d.location,
        description: d.description || null,
        evidence: d.evidence ?? undefined,
        createdBy: d.by ?? null,
      },
    });
  }

  async releaseHold(id: number, by?: string) {
    const hold = await this.prisma.wipHold.findUnique({ where: { id } });
    if (!hold) throw new NotFoundException('Hold not found');
    if (hold.status === 'RELEASED') throw new BadRequestException('This hold has already been released.');
    await this.prisma.wipUnit.update({ where: { id: hold.wipId }, data: { status: 'WAITING' } });
    await this.prisma.wipTransaction.create({
      data: { wipId: hold.wipId, type: 'RELEASE', qty: hold.qty, fromLocation: hold.location, toLocation: hold.location, reason: 'Hold released', performedBy: by ?? null },
    });
    return this.prisma.wipHold.update({ where: { id }, data: { status: 'RELEASED', releasedBy: by ?? null, releasedAt: new Date() } });
  }

  async reworks() {
    const rows = await this.prisma.wipRework.findMany({ orderBy: { id: 'desc' }, include: { wip: { include: unitInclude } } });
    return rows.map((r) => ({
      id: r.id,
      reworkNo: `RWK-${pad(r.id, 5)}`,
      wipNo: r.wip.wipNo,
      woNo: r.wip.workOrder.workOrderNo,
      product: r.wip.product.productCode,
      operation: opLabel(r.wip.operation),
      qty: Number(r.qty),
      type: r.reworkType,
      reason: r.reason,
      status: r.status,
      assignedTo: r.assignedTo,
    }));
  }

  async createRework(d: any) {
    for (const key of ['reworkType', 'reason', 'targetOperation']) {
      if (!d[key]) throw new BadRequestException(`Missing: ${key}.`);
    }
    const unit = await this.freeUnit(Number(d.wipId));
    const target = await this.portion(unit, Number(d.qty), d.by);
    await this.prisma.wipUnit.update({ where: { id: target.id }, data: { status: 'REWORK' } });
    await this.prisma.wipTransaction.create({
      data: { wipId: target.id, type: 'REWORK', fromOperation: target.operationId, toOperation: target.operationId, qty: Number(d.qty), fromLocation: target.location, toLocation: target.location, reason: d.reason, performedBy: d.by ?? null },
    });
    return this.prisma.wipRework.create({
      data: {
        wipId: target.id,
        qty: Number(d.qty),
        reworkType: d.reworkType,
        reason: d.reason,
        instruction: d.instruction || null,
        targetOperation: String(d.targetOperation),
        remarks: d.remarks || null,
        assignedTo: d.by ?? null,
        createdBy: d.by ?? null,
      },
    });
  }

  async completeRework(id: number) {
    const rework = await this.prisma.wipRework.findUnique({ where: { id } });
    if (!rework) throw new NotFoundException('Rework not found');
    if (rework.status === 'COMPLETED') throw new BadRequestException('This rework is already complete.');
    await this.prisma.wipUnit.update({ where: { id: rework.wipId }, data: { status: 'WAITING' } });
    return this.prisma.wipRework.update({ where: { id }, data: { status: 'COMPLETED' } });
  }

  async removeRework(id: number) {
    const rework = await this.prisma.wipRework.findUnique({ where: { id } });
    if (!rework) throw new NotFoundException('Rework not found');
    if (rework.status === 'COMPLETED') throw new BadRequestException('A completed rework stays on record.');
    await this.prisma.wipUnit.update({ where: { id: rework.wipId }, data: { status: 'WAITING' } });
    return this.prisma.wipRework.delete({ where: { id } });
  }

  // ── WIP Movement ───────────────────────────────────────────

  async movements() {
    const all = await this.transactions();
    return all
      .filter((t) => t.type === 'TRANSFER' || t.type === 'MOVE')
      .map((t) => ({ ...t, movementNo: `MOV-${pad(t.id, 5)}`, status: 'COMPLETED' }));
  }

  async move(d: any) {
    if (!['TRANSFER', 'MOVE'].includes(d.movementType)) throw new BadRequestException('Select a movement type.');
    if (!d.reason) throw new BadRequestException('Select a reason.');
    if (!d.toLocation) throw new BadRequestException('Select where it is going.');
    const unit = await this.freeUnit(Number(d.wipId));
    const qty = Number(d.qty);
    // A move stays at the same operation; only a transfer changes it.
    const toOperation = d.movementType === 'MOVE' ? unit.operationId : Number(d.toOperationId);
    if (!toOperation) throw new BadRequestException('Select the operation it is going to.');
    const op = await this.prisma.plannedWorkOrderOperation.findUnique({ where: { id: toOperation } });
    if (!op || op.workOrderId !== unit.workOrderId) throw new BadRequestException('That operation is not on this work order.');

    const from = { operationId: unit.operationId, location: unit.location, workCenter: unit.workCenter, machineCode: unit.machineCode };
    const target = await this.portion(unit, qty, d.by);
    await this.prisma.wipUnit.update({
      where: { id: target.id },
      data: {
        operationId: toOperation,
        location: d.toLocation,
        workCenter: d.toWorkCenter || from.workCenter,
        machineCode: d.toMachine || from.machineCode,
      },
    });
    return this.prisma.wipTransaction.create({
      data: {
        wipId: target.id,
        type: d.movementType,
        fromOperation: from.operationId,
        toOperation,
        qty,
        fromLocation: from.location,
        toLocation: d.toLocation,
        reason: d.reason,
        remarks: d.remarks || null,
        performedBy: d.by ?? null,
        details: { from, splitFromId: target.id !== unit.id ? unit.id : null },
      },
    });
  }

  async undoMove(id: number) {
    const t = await this.prisma.wipTransaction.findUnique({ where: { id } });
    if (!t || !['TRANSFER', 'MOVE'].includes(t.type)) throw new NotFoundException('Movement not found');
    const later = await this.prisma.wipTransaction.count({ where: { wipId: t.wipId, id: { gt: id } } });
    const unit = await this.prisma.wipUnit.findUnique({ where: { id: t.wipId } });
    if (later || !unit || BUSY.includes(unit.status)) throw new BadRequestException('This unit has moved on, so the movement can no longer be undone.');

    const d = t.details as { from: { operationId: number; location: string | null; workCenter: string | null; machineCode: string | null }; splitFromId: number | null };
    if (d.splitFromId) {
      await this.prisma.wipUnit.update({ where: { id: d.splitFromId }, data: { qty: { increment: t.qty } } });
      await this.dropUnit(t.wipId);
    } else {
      await this.prisma.wipUnit.update({ where: { id: t.wipId }, data: d.from });
      await this.prisma.wipTransaction.delete({ where: { id } });
    }
    return { ok: true };
  }

  // ── Traceability ───────────────────────────────────────────

  // Assembled from the records themselves, so it can't drift from them.
  async genealogy() {
    const [units, materials, txs, holds, reworks] = await Promise.all([
      this.prisma.wipUnit.findMany({ include: unitInclude }),
      this.prisma.terminalJobMaterial.findMany({ select: { id: true, lotNo: true, recordedQty: true, uomCode: true, createdAt: true, job: { select: { sessions: { select: { id: true } } } } } }),
      this.prisma.wipTransaction.findMany({ where: { type: { in: ['SPLIT', 'MERGE'] } } }),
      this.prisma.wipHold.findMany(),
      this.prisma.wipRework.findMany(),
    ]);
    const byId = new Map(units.map((u) => [u.id, u]));
    const rows: Record<string, unknown>[] = [];
    const add = (parentType: string, parent: string, childType: string, child: string, u: Unit, qty: number, relationship: string, date: Date) =>
      rows.push({
        id: rows.length + 1,
        genealogyRef: `GEN-${pad(rows.length + 1)}`,
        parentType,
        parent,
        childType,
        child,
        woNo: u.workOrder.workOrderNo,
        product: u.product.productCode,
        qty: withUom(qty, u.uomCode),
        relationship,
        date,
      });

    for (const u of units) {
      if (!u.sessionId || u.parentId) continue;
      for (const m of materials.filter((x) => x.job.sessions.some((s) => s.id === u.sessionId))) {
        add('MATERIAL', m.lotNo, 'WIP', u.wipNo, u, Number(m.recordedQty), 'CONSUMED_IN', u.createdAt);
      }
      add('WIP', u.wipNo, 'OUTPUT', outputNo(u.sessionId), u, Number(u.qty), 'PRODUCED_AS', u.createdAt);
    }
    for (const t of txs) {
      const d = t.details as Prisma.JsonObject;
      const unit = byId.get(t.wipId);
      if (!unit) continue;
      if (t.type === 'SPLIT') {
        add('WIP', unit.wipNo, 'WIP', d.resultLabel as string, unit, Number(t.qty), 'SPLIT_TO', t.createdAt);
      } else {
        for (const s of d.sources as { id: number; qty: number }[]) {
          const source = byId.get(s.id);
          if (source) add('WIP', source.wipNo, 'WIP', unit.wipNo, unit, s.qty, 'MERGED_INTO', t.createdAt);
        }
      }
    }
    for (const h of holds) {
      const u = byId.get(h.wipId);
      if (u) add('WIP', u.wipNo, 'HOLD', `WH-${pad(h.id, 5)}`, u, Number(h.qty), 'PLACED_ON_HOLD', h.createdAt);
    }
    for (const r of reworks) {
      const u = byId.get(r.wipId);
      if (u) add('WIP', u.wipNo, 'REWORK', `RWK-${pad(r.id, 5)}`, u, Number(r.qty), 'REWORKED_AS', r.createdAt);
    }
    return rows.reverse();
  }

  // ── What the dialogs offer ─────────────────────────────────

  async formOptions() {
    const [units, sessions, ops, machines, centers] = await Promise.all([
      this.prisma.wipUnit.findMany({ where: { status: { notIn: BUSY }, qty: { gt: 0 } }, include: unitInclude, orderBy: { id: 'desc' } }),
      this.sessions(),
      this.prisma.plannedWorkOrderOperation.findMany({ select: { id: true, workOrderId: true, sequence: true, operationName: true }, orderBy: { sequence: 'asc' } }),
      this.prisma.equipment.findMany({ where: { assetType: 'Machine' }, select: { equipmentCode: true } }),
      this.prisma.operatorTerminal.findMany({ where: { workCenterId: { not: null } }, select: { workCenter: { select: { unitName: true } } }, distinct: ['workCenterId'] }),
    ]);
    const wos = new Map(units.map((u) => [u.workOrderId, u.workOrder.workOrderNo]));
    const machineCodes = machines.map((m) => ({ value: m.equipmentCode, label: m.equipmentCode }));
    const areas = WIP_VOCABULARY.holdLocations.filter((l) => l !== 'Other').map((l) => ({ value: l, label: l }));
    return {
      workOrders: [...wos].map(([value, label]) => ({ value, label })),
      units: units.map((u) => ({
        value: u.id,
        label: `${u.wipNo} (${Number(u.qty)} ${u.uomCode ?? ''})`.trim(),
        workOrderId: u.workOrderId,
        operationId: u.operationId,
        product: `${u.product.productCode} ${u.product.productName}`,
        operation: opLabel(u.operation),
        location: u.location,
        workCenter: u.workCenter,
        machine: u.machineCode,
        qty: Number(u.qty),
        uom: u.uomCode,
      })),
      outputs: sessions.map((s) => ({
        value: s.id,
        label: `${outputNo(s.id)} – ${s.job.workOrder.workOrderNo}`,
        qty: Number(s.outputQty),
        reversed: Number(s.outputQty) - this.available(s),
        available: this.available(s),
      })),
      operations: ops.map((o) => ({ value: o.id, label: opLabel(o), workOrderId: o.workOrderId })),
      machines: machineCodes,
      workCenters: centers.map((c) => ({ value: c.workCenter!.unitName, label: c.workCenter!.unitName })),
      locations: [...machineCodes, ...areas],
      uoms: (await this.prisma.unitOfMeasure.findMany({ select: { uomCode: true }, orderBy: { uomCode: 'asc' } })),
    };
  }
}
