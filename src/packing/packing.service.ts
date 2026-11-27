import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface PackingDto {
  workOrderId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  packedById?: number | null;
  packageType?: string | null;
  qtyPacked?: number;
  labelStatus?: string; // Labeled | Pending | Rejected
  remarks?: string | null;
  packedAt?: string | null;
}

const include = {
  workOrder: {
    select: { id: true, woNo: true, productCode: true, productName: true, qtyRequested: true },
  },
  packedBy: {
    select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
  },
};

@Injectable()
export class PackingService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.packingEntry.findMany({ include, orderBy: { packedAt: 'desc' } });
  }

  findOne(id: number) {
    return this.prisma.packingEntry.findUnique({ where: { id }, include });
  }

  // PKG-YYYYMMDD-#### based on how many were created today.
  private async generatePackingNo() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const count = await this.prisma.packingEntry.count({ where: { createdAt: { gte: start } } });
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    return `PKG-${ymd}-${String(count + 1).padStart(4, '0')}`;
  }

  async create(data: PackingDto) {
    return this.prisma.packingEntry.create({
      data: {
        packingNo: await this.generatePackingNo(),
        workOrderId: data.workOrderId ?? null,
        productCode: data.productCode ?? null,
        productName: data.productName ?? null,
        packedById: data.packedById ?? null,
        packageType: data.packageType ?? null,
        qtyPacked: data.qtyPacked ?? 0,
        labelStatus: data.labelStatus ?? 'Pending',
        remarks: data.remarks ?? null,
        ...(data.packedAt ? { packedAt: new Date(data.packedAt) } : {}),
      },
      include,
    });
  }

  update(id: number, data: PackingDto) {
    return this.prisma.packingEntry.update({
      where: { id },
      data: {
        ...(data.workOrderId !== undefined && { workOrderId: data.workOrderId }),
        ...(data.productCode !== undefined && { productCode: data.productCode }),
        ...(data.productName !== undefined && { productName: data.productName }),
        ...(data.packedById !== undefined && { packedById: data.packedById }),
        ...(data.packageType !== undefined && { packageType: data.packageType }),
        ...(data.qtyPacked !== undefined && { qtyPacked: data.qtyPacked }),
        ...(data.labelStatus !== undefined && { labelStatus: data.labelStatus }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.packedAt !== undefined && data.packedAt
          ? { packedAt: new Date(data.packedAt) }
          : {}),
      },
      include,
    });
  }

  remove(id: number) {
    return this.prisma.packingEntry.delete({ where: { id } });
  }
}
