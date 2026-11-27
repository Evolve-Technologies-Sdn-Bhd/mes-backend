import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface RejectDto {
  workOrderId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  machineId?: number | null;
  inspectorId?: number | null;
  reason?: string | null;
  quantity?: number;
  status?: string;
  photos?: string[];
  remarks?: string | null;
  recordedAt?: string | null;
}

export interface ScrapDto {
  workOrderId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  processStep?: string | null;
  inspectorId?: number | null;
  reason?: string | null;
  quantity?: number;
  status?: string;
  photos?: string[];
  remarks?: string | null;
  recordedAt?: string | null;
}

const woSelect = {
  select: { id: true, woNo: true, productCode: true, productName: true },
};
const userSelect = {
  select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
};

const rejectInclude = {
  workOrder: woSelect,
  machine: { select: { id: true, equipmentName: true, equipmentCode: true } },
  inspector: userSelect,
};
const scrapInclude = { workOrder: woSelect, inspector: userSelect };

@Injectable()
export class RejectScrapService {
  constructor(private prisma: PrismaService) {}

  // PREFIX-YYYYMMDD-#### based on how many were created today.
  private ymd() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  }
  private todayStart() {
    const s = new Date();
    s.setHours(0, 0, 0, 0);
    return s;
  }

  // ── Rejects ────────────────────────────────────────────────
  rejects() {
    return this.prisma.rejectRecord.findMany({
      include: rejectInclude,
      orderBy: { recordedAt: 'desc' },
    });
  }

  async createReject(data: RejectDto) {
    const count = await this.prisma.rejectRecord.count({
      where: { createdAt: { gte: this.todayStart() } },
    });
    return this.prisma.rejectRecord.create({
      data: {
        rejectNo: `RJ-${this.ymd()}-${String(count + 1).padStart(4, '0')}`,
        workOrderId: data.workOrderId ?? null,
        productCode: data.productCode ?? null,
        productName: data.productName ?? null,
        machineId: data.machineId ?? null,
        inspectorId: data.inspectorId ?? null,
        reason: data.reason ?? null,
        quantity: data.quantity ?? 0,
        status: data.status ?? 'Pending Review',
        photos: data.photos ?? [],
        remarks: data.remarks ?? null,
        ...(data.recordedAt ? { recordedAt: new Date(data.recordedAt) } : {}),
      },
      include: rejectInclude,
    });
  }

  updateReject(id: number, data: RejectDto) {
    return this.prisma.rejectRecord.update({
      where: { id },
      data: {
        ...(data.workOrderId !== undefined && { workOrderId: data.workOrderId }),
        ...(data.productCode !== undefined && { productCode: data.productCode }),
        ...(data.productName !== undefined && { productName: data.productName }),
        ...(data.machineId !== undefined && { machineId: data.machineId }),
        ...(data.inspectorId !== undefined && { inspectorId: data.inspectorId }),
        ...(data.reason !== undefined && { reason: data.reason }),
        ...(data.quantity !== undefined && { quantity: data.quantity }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.photos !== undefined && { photos: data.photos }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.recordedAt ? { recordedAt: new Date(data.recordedAt) } : {}),
      },
      include: rejectInclude,
    });
  }

  removeReject(id: number) {
    return this.prisma.rejectRecord.delete({ where: { id } });
  }

  // ── Scraps ─────────────────────────────────────────────────
  scraps() {
    return this.prisma.scrapRecord.findMany({
      include: scrapInclude,
      orderBy: { recordedAt: 'desc' },
    });
  }

  async createScrap(data: ScrapDto) {
    const count = await this.prisma.scrapRecord.count({
      where: { createdAt: { gte: this.todayStart() } },
    });
    return this.prisma.scrapRecord.create({
      data: {
        scrapNo: `SCR-${this.ymd()}-${String(count + 1).padStart(4, '0')}`,
        workOrderId: data.workOrderId ?? null,
        productCode: data.productCode ?? null,
        productName: data.productName ?? null,
        processStep: data.processStep ?? null,
        inspectorId: data.inspectorId ?? null,
        reason: data.reason ?? null,
        quantity: data.quantity ?? 0,
        status: data.status ?? 'Pending Disposal',
        photos: data.photos ?? [],
        remarks: data.remarks ?? null,
        ...(data.recordedAt ? { recordedAt: new Date(data.recordedAt) } : {}),
      },
      include: scrapInclude,
    });
  }

  updateScrap(id: number, data: ScrapDto) {
    return this.prisma.scrapRecord.update({
      where: { id },
      data: {
        ...(data.workOrderId !== undefined && { workOrderId: data.workOrderId }),
        ...(data.productCode !== undefined && { productCode: data.productCode }),
        ...(data.productName !== undefined && { productName: data.productName }),
        ...(data.processStep !== undefined && { processStep: data.processStep }),
        ...(data.inspectorId !== undefined && { inspectorId: data.inspectorId }),
        ...(data.reason !== undefined && { reason: data.reason }),
        ...(data.quantity !== undefined && { quantity: data.quantity }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.photos !== undefined && { photos: data.photos }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.recordedAt ? { recordedAt: new Date(data.recordedAt) } : {}),
      },
      include: scrapInclude,
    });
  }

  removeScrap(id: number) {
    return this.prisma.scrapRecord.delete({ where: { id } });
  }
}
