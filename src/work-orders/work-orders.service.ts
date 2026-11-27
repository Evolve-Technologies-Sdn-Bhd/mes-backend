import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface StepInput {
  stepNo?: number;
  processName: string;
  machineId?: number | null;
  toolId?: number | null;
  remark?: string | null;
}

export interface WorkOrderDto {
  priority?: string | null;
  customerId?: number | null;
  createdById?: number | null;
  status?: string | null;
  bomListId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  drawingRevId?: number | null;
  drawingRevNo?: string | null;
  poReference?: string | null;
  qtyRequested?: number | null;
  qtyAvailable?: number | null;
  balanceToProduce?: number | null;
  length?: number | null;
  width?: number | null;
  thickness?: number | null;
  cavity?: number | null;
  weightPerShot?: number | null;
  stripWeight?: number | null;
  processTemplate?: string | null;
  cycleTime?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  remarks?: string | null;
  steps?: StepInput[];
}

const include = {
  createdBy: {
    select: {
      id: true,
      fullName: true,
      username: true,
      avatar: true,
      avatarBg: true,
    },
  },
  customer: { select: { id: true, partnerCode: true, partnerName: true } },
  bomList: { select: { id: true, bomNo: true, bomName: true } },
  steps: {
    include: {
      machine: { select: { id: true, equipmentName: true, equipmentCode: true } },
      tool: { select: { id: true, equipmentName: true, equipmentCode: true } },
    },
    orderBy: { stepNo: 'asc' as const },
  },
};

@Injectable()
export class WorkOrdersService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.prodWorkOrder.findMany({ orderBy: { createdAt: 'desc' }, include });
  }

  findOne(id: number) {
    return this.prisma.prodWorkOrder.findUnique({ where: { id }, include });
  }

  // WO-YYYYMMDD-#### (sequence resets per day)
  private async generateWoNo(): Promise<string> {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const count = await this.prisma.prodWorkOrder.count({ where: { createdAt: { gte: start } } });
    return `WO-${ymd}-${String(count + 1).padStart(4, '0')}`;
  }

  private headerData(data: WorkOrderDto) {
    return {
      priority: data.priority ?? null,
      customerId: data.customerId ?? null,
      status: data.status ?? 'Issued',
      bomListId: data.bomListId ?? null,
      productCode: data.productCode ?? null,
      productName: data.productName ?? null,
      drawingRevId: data.drawingRevId ?? null,
      drawingRevNo: data.drawingRevNo ?? null,
      poReference: data.poReference ?? null,
      qtyRequested: data.qtyRequested ?? null,
      qtyAvailable: data.qtyAvailable ?? null,
      balanceToProduce: data.balanceToProduce ?? null,
      length: data.length ?? null,
      width: data.width ?? null,
      thickness: data.thickness ?? null,
      cavity: data.cavity ?? null,
      weightPerShot: data.weightPerShot ?? null,
      stripWeight: data.stripWeight ?? null,
      processTemplate: data.processTemplate ?? null,
      cycleTime: data.cycleTime ?? null,
      startDate: data.startDate ? new Date(data.startDate) : null,
      endDate: data.endDate ? new Date(data.endDate) : null,
      remarks: data.remarks ?? null,
    };
  }

  private stepRows(workOrderId: number, steps: StepInput[] = []) {
    return steps.map((s, i) => ({
      workOrderId,
      stepNo: s.stepNo ?? i + 1,
      processName: s.processName,
      machineId: s.machineId ?? null,
      toolId: s.toolId ?? null,
      remark: s.remark ?? null,
    }));
  }

  async create(data: WorkOrderDto) {
    const woNo = await this.generateWoNo();
    return this.prisma.$transaction(async (tx) => {
      const wo = await tx.prodWorkOrder.create({
        data: { woNo, createdById: data.createdById ?? null, ...this.headerData(data) },
      });
      if (data.steps?.length) {
        await tx.prodWorkOrderStep.createMany({ data: this.stepRows(wo.id, data.steps) });
      }
      return tx.prodWorkOrder.findUnique({ where: { id: wo.id }, include });
    });
  }

  async update(id: number, data: WorkOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.prodWorkOrder.update({
        where: { id },
        data: { ...(data.createdById !== undefined && { createdById: data.createdById }), ...this.headerData(data) },
      });
      if (data.steps !== undefined) {
        await tx.prodWorkOrderStep.deleteMany({ where: { workOrderId: id } });
        if (data.steps.length) await tx.prodWorkOrderStep.createMany({ data: this.stepRows(id, data.steps) });
      }
      return tx.prodWorkOrder.findUnique({ where: { id }, include });
    });
  }

  remove(id: number) {
    return this.prisma.prodWorkOrder.delete({ where: { id } });
  }

  // Compare each BOM material's required-per-unit against current stock and work
  // out how many finished units the stock can currently make.
  async stockCheck(bomListId: number) {
    const bom = await this.prisma.bomList.findUnique({
      where: { id: bomListId },
      include: { parts: { include: { material: true } } },
    });
    if (!bom) return { materials: [], qtyAvailable: 0 };

    const byMaterial = new Map<number, { materialCode: string; materialName: string; perUnit: number; stock: number }>();
    for (const p of bom.parts) {
      if (!p.materialId || !p.material) continue;
      const perUnit = Number(p.quantity) || 0;
      const existing = byMaterial.get(p.materialId);
      if (existing) existing.perUnit += perUnit;
      else
        byMaterial.set(p.materialId, {
          materialCode: p.material.materialCode,
          materialName: p.material.materialName,
          perUnit,
          stock: Number(p.material.quantity ?? 0),
        });
    }

    const materials = [...byMaterial.values()].map((m) => ({
      ...m,
      canMake: m.perUnit > 0 ? Math.floor(m.stock / m.perUnit) : null,
    }));
    const producible = materials.map((m) => m.canMake).filter((v): v is number => v != null);
    const qtyAvailable = producible.length ? Math.min(...producible) : 0;
    return { materials, qtyAvailable };
  }

  listProcessTemplates() {
    return this.prisma.processTemplate.findMany({
      orderBy: { name: 'asc' },
      include: { steps: { orderBy: { stepNo: 'asc' } } },
    });
  }
}
