import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

// Production execution. A run = one operator working one process step of a work
// order on one machine. Kicked off by scanning the work order QR.
export interface StartRunDto {
  workOrderId?: number;
  woNo?: string; // what the QR encodes
  stepId?: number | null;
  machineId?: number | null;
  operatorId?: number | null;
  remarks?: string | null;
}
export interface UpdateRunDto {
  status?: string; // Running | Paused | Completed
  qtyGood?: number;
  qtyReject?: number;
  remarks?: string | null;
}

// What the operator submits: how much of each issued material was actually
// consumed. The balance is derived, never sent by the client.
export interface RunMaterialUsageDto {
  id: number;
  qtyUsed: number | string;
}

const runInclude = {
  workOrder: {
    select: {
      id: true,
      woNo: true,
      productCode: true,
      productName: true,
      qtyRequested: true,
      status: true,
      priority: true,
      customer: { select: { partnerName: true } },
    },
  },
  step: { select: { id: true, stepNo: true, processName: true } },
  machine: { select: { id: true, equipmentName: true, equipmentCode: true } },
  operator: { select: { id: true, fullName: true, avatar: true, avatarBg: true } },
  materials: { orderBy: { id: 'asc' as const } },
};

@Injectable()
export class ProductionService {
  constructor(private prisma: PrismaService) {}

  // Resolve a scanned QR (the work order number) into everything the operator
  // screen needs: the order, its process steps, and any run already going.
  async scan(code: string) {
    const woNo = (code || '').trim();
    if (!woNo) throw new BadRequestException('Empty code');

    const workOrder = await this.prisma.prodWorkOrder.findUnique({
      where: { woNo },
      include: {
        customer: { select: { partnerName: true } },
        steps: {
          orderBy: { stepNo: 'asc' },
          include: {
            machine: { select: { id: true, equipmentName: true, equipmentCode: true } },
            tool: { select: { id: true, equipmentName: true } },
          },
        },
        productionRuns: {
          orderBy: { startedAt: 'desc' },
          include: runInclude,
        },
      },
    });
    if (!workOrder) throw new NotFoundException(`Work order "${woNo}" not found`);

    const activeRun = workOrder.productionRuns.find((r) => r.status !== 'Completed') ?? null;
    const produced = workOrder.productionRuns.reduce((n, r) => n + r.qtyGood, 0);
    const rejected = workOrder.productionRuns.reduce((n, r) => n + r.qtyReject, 0);

    return { workOrder, activeRun, produced, rejected };
  }

  private async nextRunNo() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const count = await this.prisma.productionRun.count({ where: { createdAt: { gte: start } } });
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    return `RUN-${ymd}-${String(count + 1).padStart(4, '0')}`;
  }

  // Materials the store approved for this work order. Requisitions reference the
  // order by number (jobOrderId), and only approved ones have actually been
  // issued. Quantities start as issued / 0 used / full balance.
  private async issuedMaterials(woNo: string) {
    const reqs = await this.prisma.materialRequisition.findMany({
      where: { jobOrderId: woNo, status: 'Approved' },
      include: { items: true },
    });
    return reqs.flatMap((r) =>
      r.items.map((it) => ({
        materialId: it.materialId,
        materialCode: it.materialCode,
        materialName: it.materialName,
        uom: it.uom,
        qtyIssued: it.quantity,
        qtyUsed: 0,
        qtyBalance: it.quantity,
      })),
    );
  }

  async start(data: StartRunDto) {
    const workOrder = data.workOrderId
      ? await this.prisma.prodWorkOrder.findUnique({ where: { id: data.workOrderId } })
      : await this.prisma.prodWorkOrder.findUnique({ where: { woNo: (data.woNo || '').trim() } });
    if (!workOrder) throw new NotFoundException('Work order not found');

    // One live run per work order — resume instead of stacking duplicates.
    const existing = await this.prisma.productionRun.findFirst({
      where: { workOrderId: workOrder.id, status: { not: 'Completed' } },
    });
    if (existing) {
      return this.prisma.productionRun.update({
        where: { id: existing.id },
        data: { status: 'Running' },
        include: runInclude,
      });
    }

    const run = await this.prisma.productionRun.create({
      data: {
        runNo: await this.nextRunNo(),
        workOrderId: workOrder.id,
        stepId: data.stepId ?? null,
        machineId: data.machineId ?? null,
        operatorId: data.operatorId ?? null,
        remarks: data.remarks ?? null,
        status: 'Running',
        // Pre-load whatever the store issued for this order so the operator
        // only has to fill in what was used.
        materials: { create: await this.issuedMaterials(workOrder.woNo) },
      },
      include: runInclude,
    });

    // Starting work moves the order into production.
    if (workOrder.status !== 'In Progress') {
      await this.prisma.prodWorkOrder.update({
        where: { id: workOrder.id },
        data: { status: 'In Progress' },
      });
    }
    return run;
  }

  async update(id: number, data: UpdateRunDto) {
    const run = await this.prisma.productionRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Run not found');

    const completing = data.status === 'Completed' && run.status !== 'Completed';
    return this.prisma.productionRun.update({
      where: { id },
      data: {
        ...(data.status !== undefined && { status: data.status }),
        ...(data.qtyGood !== undefined && { qtyGood: data.qtyGood }),
        ...(data.qtyReject !== undefined && { qtyReject: data.qtyReject }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(completing && { endedAt: new Date() }),
      },
      include: runInclude,
    });
  }

  // Operator submits consumption. Balance is derived here (issued - used) and
  // clamped so a typo can't produce a negative return to store.
  async saveMaterials(runId: number, rows: RunMaterialUsageDto[]) {
    const run = await this.prisma.productionRun.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException('Run not found');

    const existing = await this.prisma.productionRunMaterial.findMany({ where: { runId } });
    const byId = new Map(existing.map((m) => [m.id, m]));

    await this.prisma.$transaction(
      (rows || [])
        .filter((r) => byId.has(r.id))
        .map((r) => {
          const row = byId.get(r.id)!;
          const issued = Number(row.qtyIssued) || 0;
          const used = Math.max(0, Math.min(Number(r.qtyUsed) || 0, issued));
          return this.prisma.productionRunMaterial.update({
            where: { id: r.id },
            data: { qtyUsed: used, qtyBalance: issued - used, recordedAt: new Date() },
          });
        }),
    );

    return this.prisma.productionRun.findUnique({ where: { id: runId }, include: runInclude });
  }

  // Flat consumption rows for the dashboard's Material Usage chart — the client
  // buckets them by day, the same shape the work-order chart consumes.
  async materialUsage() {
    const rows = await this.prisma.productionRunMaterial.findMany({
      where: { qtyUsed: { gt: 0 } },
      orderBy: { recordedAt: 'desc' },
      include: {
        run: {
          select: {
            runNo: true,
            workOrder: { select: { woNo: true, productName: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      recordedAt: r.recordedAt,
      materialName: r.materialName,
      materialCode: r.materialCode,
      uom: r.uom,
      qtyUsed: Number(r.qtyUsed),
      qtyIssued: Number(r.qtyIssued),
      qtyBalance: Number(r.qtyBalance),
      runNo: r.run?.runNo ?? null,
      woNo: r.run?.workOrder?.woNo ?? null,
      productName: r.run?.workOrder?.productName ?? null,
    }));
  }

  findAll(status?: string) {
    return this.prisma.productionRun.findMany({
      where: status ? { status } : {},
      include: runInclude,
      orderBy: { startedAt: 'desc' },
    });
  }

  remove(id: number) {
    return this.prisma.productionRun.delete({ where: { id } });
  }

  // The WIP board: every work order that is being worked on, with the step it
  // currently sits at and progress against the requested quantity.
  async wip() {
    const orders = await this.prisma.prodWorkOrder.findMany({
      where: { productionRuns: { some: {} } },
      include: {
        customer: { select: { partnerName: true } },
        steps: { orderBy: { stepNo: 'asc' }, select: { id: true, stepNo: true, processName: true } },
        productionRuns: { include: runInclude, orderBy: { startedAt: 'desc' } },
      },
      orderBy: { dateIssued: 'desc' },
    });

    return orders.map((wo) => {
      const runs = wo.productionRuns;
      const active = runs.find((r) => r.status !== 'Completed') ?? null;
      const qtyGood = runs.reduce((n, r) => n + r.qtyGood, 0);
      const qtyReject = runs.reduce((n, r) => n + r.qtyReject, 0);
      const target = wo.qtyRequested ?? 0;
      // A step is done once it has a completed run; the live run marks the current one.
      const doneStepIds = new Set(
        runs.filter((r) => r.status === 'Completed' && r.stepId).map((r) => r.stepId),
      );
      return {
        id: wo.id,
        woNo: wo.woNo,
        steps: wo.steps.map((s) => ({
          id: s.id,
          stepNo: s.stepNo,
          name: s.processName,
          completed: doneStepIds.has(s.id),
          inProgress: active?.stepId === s.id,
        })),
        productCode: wo.productCode,
        productName: wo.productName,
        customerName: wo.customer?.partnerName ?? null,
        priority: wo.priority,
        target,
        qtyGood,
        qtyReject,
        progress: target > 0 ? Math.min(100, Math.round((qtyGood / target) * 100)) : 0,
        totalSteps: wo.steps.length,
        currentStep: active?.step ?? null,
        status: active ? active.status : 'Completed',
        machine: active?.machine ?? null,
        operator: active?.operator ?? null,
        startedAt: runs[runs.length - 1]?.startedAt ?? null,
        activeRunId: active?.id ?? null,
        runs,
      };
    });
  }
}
