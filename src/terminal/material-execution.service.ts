import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

const pad = (n: number, width = 5) => String(n).padStart(width, '0');
const withUom = (qty: number, uom?: string | null) => `${qty}${uom ? ` ${uom}` : ''}`;

export const REVERSAL_REASONS = ['WRONG_ENTRY', 'DUPLICATE_ENTRY', 'OVER_CONSUMPTION', 'MATERIAL_RETURNED', 'OTHER'];

const include = {
  material: { select: { materialCode: true, materialName: true } },
  reversals: { select: { id: true, reversedQty: true, status: true } },
  job: {
    select: {
      id: true,
      jobNo: true,
      status: true,
      startedAt: true,
      completedAt: true,
      operationId: true,
      operation: { select: { sequence: true, operationName: true } },
      sessions: { where: { outputQty: { gt: 0 } }, select: { id: true }, orderBy: { id: 'asc' as const }, take: 1 },
      workOrder: {
        select: {
          workOrderNo: true,
          materialRequirements: { select: { materialId: true, netQty: true } },
        },
      },
    },
  },
};

type Loaded = Prisma.TerminalJobMaterialGetPayload<{ include: typeof include }>;

const mexNo = (m: { id: number }) => `MEX-${pad(m.id, 6)}`;
const conNo = (m: { id: number }) => `CON-${pad(m.id)}`;

// Material Execution: what the terminals loaded, read lot by lot. A job material
// row is one execution and one consumption; everything else hangs off it.
@Injectable()
export class MaterialExecutionService {
  constructor(private prisma: PrismaService) {}

  private rows() {
    return this.prisma.terminalJobMaterial.findMany({ include, orderBy: { id: 'desc' } });
  }

  // Loaded, less what came back, less what an approved reversal took out.
  private consumed(m: Loaded) {
    const reversed = m.reversals.filter((r) => r.status === 'APPROVED').reduce((n, r) => n + Number(r.reversedQty), 0);
    return Number(m.recordedQty) - Number(m.balanceQty) - reversed;
  }

  private required(m: Loaded) {
    const need = m.job.workOrder.materialRequirements.filter((r) => r.materialId === m.materialId);
    return need.length ? need.reduce((n, r) => n + Number(r.netQty), 0) : null;
  }

  async executions() {
    const rows = await this.rows();
    return rows.map((m) => ({
      id: m.id,
      executionNo: mexNo(m),
      woNo: m.job.workOrder.workOrderNo,
      operation: `${m.job.operation.sequence} - ${m.job.operation.operationName}`,
      material: m.material.materialCode,
      lot: m.lotNo,
      required: this.required(m),
      consumed: this.consumed(m),
      uom: m.uomCode,
      status: m.job.status === 'COMPLETED' ? 'COMPLETED' : 'CONSUMING',
    }));
  }

  async consumptions() {
    const rows = await this.rows();
    return rows.map((m) => ({
      id: m.id,
      consumptionNo: conNo(m),
      time: m.createdAt,
      lot: m.lotNo,
      method: 'MANUAL',
      quantity: withUom(this.consumed(m), m.uomCode),
      consumedBy: m.createdBy,
    }));
  }

  // What stores issued: the approved requisitions. They aren't lot-tracked.
  async issues() {
    const requisitions = await this.prisma.materialRequisition.findMany({
      where: { status: 'Approved' },
      orderBy: { id: 'desc' },
      include: { items: { include: { material: { select: { materialCode: true, storageLocation: true } } } } },
    });
    return requisitions.flatMap((r) =>
      r.items.map((i) => ({
        id: i.id,
        reference: r.requisitionNo,
        material: i.material?.materialCode ?? i.materialCode ?? i.materialName,
        lot: null,
        quantity: withUom(Number(i.quantity), i.uom),
        sourceLocation: i.material?.storageLocation ?? null,
        issuedAt: r.requestedDate,
      })),
    );
  }

  async verifications() {
    const events = await this.prisma.terminalEvent.findMany({
      where: { eventType: 'MATERIAL_VERIFY' },
      orderBy: { id: 'desc' },
    });
    return events.map((e) => {
      const d = e.details as Prisma.JsonObject;
      return {
        id: e.id,
        scanValue: d.lotNo,
        identifierType: 'LOT',
        lot: d.lotNo,
        verifiedQty: withUom(Number(d.qty), d.uomCode as string),
        result: d.result,
        verifiedAt: e.createdAt,
        verifiedBy: e.createdBy,
      };
    });
  }

  async allocations() {
    const rows = await this.rows();
    return rows.map((m) => ({
      id: m.id,
      allocationNo: `CAL-${pad(m.id)}`,
      consumptionNo: conNo(m),
      productionOutput: m.job.sessions[0] ? `OUT-${pad(m.job.sessions[0].id, 6)}` : null,
      allocatedQty: withUom(this.consumed(m), m.uomCode),
      method: 'LOT_BASED',
    }));
  }

  // Over the requirement, per job and material: several lots can add up to it.
  async variances() {
    const rows = await this.rows();
    const groups = new Map<string, { first: Loaded; actual: number }>();
    for (const m of [...rows].reverse()) {
      const key = `${m.jobId}-${m.materialId}`;
      const group = groups.get(key);
      if (group) group.actual += this.consumed(m);
      else groups.set(key, { first: m, actual: this.consumed(m) });
    }
    return [...groups.values()]
      .filter(({ first, actual }) => {
        const required = this.required(first);
        return required !== null && actual > required;
      })
      .map(({ first, actual }) => {
        const required = this.required(first)!;
        return {
          id: first.id,
          executionNo: mexNo(first),
          material: first.material.materialCode,
          requiredQty: withUom(required, first.uomCode),
          actualQty: withUom(actual, first.uomCode),
          excess: withUom(Math.round((actual - required) * 10000) / 10000, first.uomCode),
          reason: null,
          approval: 'Pending',
          status: 'REVIEW',
        };
      });
  }

  // Returns are what came back as balance; waste and substitutions come from
  // the terminal's material changes.
  async references() {
    const rows = await this.rows();
    const returns = rows
      .filter((m) => Number(m.balanceQty) > 0)
      .map((m) => ({
        id: `ret-${m.id}`,
        reference: `INV-RET-${pad(m.id)}`,
        type: 'RETURN',
        executionNo: mexNo(m),
        material: m.material.materialCode,
        quantity: withUom(Number(m.balanceQty), m.uomCode),
        status: 'COMPLETED',
      }));

    const events = await this.prisma.terminalEvent.findMany({ where: { eventType: 'MATERIAL_CHANGE' }, orderBy: { id: 'desc' } });
    const changes = events.flatMap((e) => {
      const d = e.details as Prisma.JsonObject;
      const row = rows.find((m) => m.jobId === e.jobId && m.materialId === Number(d.materialId));
      const base = { executionNo: row ? mexNo(row) : null, material: row?.material.materialCode ?? null };
      const out: Record<string, unknown>[] = [];
      if (d.disposition === 'Scrap') {
        out.push({ ...base, id: `wst-${e.id}`, reference: `WST-${pad(e.id)}`, type: 'WASTE', quantity: withUom(Number(d.scrapQty), d.uomCode as string), status: 'APPROVED' });
      }
      if (d.changeType === 'Material Substitution') {
        out.push({ ...base, id: `sub-${e.id}`, reference: `SUB-${pad(e.id)}`, type: 'SUBSTITUTION', quantity: withUom(Number(d.qty), d.uomCode as string), status: 'APPLIED' });
      }
      return out;
    });
    return [...returns, ...changes];
  }

  // Told from what happened, so it needs no writing of its own.
  async statusHistory() {
    const rows = await this.rows();
    const verified = await this.prisma.terminalEvent.findMany({ where: { eventType: 'MATERIAL_VERIFY' }, orderBy: { id: 'asc' } });

    return rows
      .flatMap((m) => {
        const pass = verified.find((e) => {
          const d = e.details as Prisma.JsonObject;
          return d.result === 'PASS' && d.lotNo === m.lotNo && d.operationId === m.job.operationId;
        });
        const step = (id: string, time: Date, previousStatus: string, newStatus: string, reason: string, changedBy?: string | null) => ({
          id: `${m.id}-${id}`,
          time,
          executionNo: mexNo(m),
          previousStatus,
          newStatus,
          reason,
          changedBy: changedBy ?? 'System',
        });
        return [
          step('a', m.job.startedAt, 'CREATED', 'ACTIVE', 'Execution Started'),
          ...(pass
            ? [
                step('b', pass.createdAt, 'ACTIVE', 'VERIFIED', 'Material Verified', pass.createdBy),
                step('c', m.createdAt, 'VERIFIED', 'CONSUMING', 'Consumption Started'),
              ]
            : [step('c', m.createdAt, 'ACTIVE', 'CONSUMING', 'Consumption Started')]),
          ...(m.job.completedAt ? [step('d', m.job.completedAt, 'CONSUMING', 'COMPLETED', 'Operation Completed')] : []),
        ];
      })
      .sort((a, b) => b.time.getTime() - a.time.getTime());
  }

  // ── Reversals ──────────────────────────────────────────────

  async reversalOptions() {
    const rows = await this.rows();
    return {
      reasons: REVERSAL_REASONS,
      consumptions: rows.map((m) => ({
        id: m.id,
        executionNo: mexNo(m),
        consumptionNo: conNo(m),
        originalQty: this.consumed(m),
        // What is still free to reverse: a pending reversal has a claim on it.
        reversible: this.reversible(m),
        uom: m.uomCode,
      })),
    };
  }

  private reversible(m: Loaded) {
    const pending = m.reversals.filter((r) => r.status === 'PENDING').reduce((n, r) => n + Number(r.reversedQty), 0);
    return Math.max(0, this.consumed(m) - pending);
  }

  async reversals() {
    const rows = await this.prisma.materialReversal.findMany({
      orderBy: { id: 'desc' },
      include: { consumption: { select: { id: true, uomCode: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      reversalNo: r.reversalNo,
      executionNo: mexNo(r.consumption),
      consumptionNo: conNo(r.consumption),
      reversedQty: withUom(Number(r.reversedQty), r.consumption.uomCode),
      reason: r.reason,
      remarks: r.remarks,
      approvedBy: r.approvedBy,
      status: r.status,
    }));
  }

  async createReversal(d: any) {
    const m = await this.prisma.terminalJobMaterial.findUnique({ where: { id: Number(d.consumptionId) }, include });
    if (!m) throw new NotFoundException('Consumption not found');
    if (!REVERSAL_REASONS.includes(d.reason)) throw new BadRequestException('Select a reason.');
    const qty = Number(d.qty);
    if (!(qty > 0)) throw new BadRequestException('Enter the quantity to reverse.');
    if (qty > this.reversible(m)) throw new BadRequestException(`Only ${this.reversible(m)} can be reversed.`);

    const last = await this.prisma.materialReversal.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    return this.prisma.materialReversal.create({
      data: {
        reversalNo: `REV-${pad((last?.id ?? 0) + 1)}`,
        consumptionId: m.id,
        reversedQty: qty,
        reason: d.reason,
        remarks: d.remarks || null,
        createdBy: d.by ?? null,
      },
    });
  }

  async approveReversal(id: number, by?: string) {
    const reversal = await this.prisma.materialReversal.findUnique({ where: { id } });
    if (!reversal) throw new NotFoundException('Reversal not found');
    if (reversal.status !== 'PENDING') throw new BadRequestException('This has already been approved.');
    return this.prisma.materialReversal.update({ where: { id }, data: { status: 'APPROVED', approvedBy: by ?? null } });
  }

  removeReversal(id: number) {
    return this.prisma.materialReversal.delete({ where: { id } });
  }
}
