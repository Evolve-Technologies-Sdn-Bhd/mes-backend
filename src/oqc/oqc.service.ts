import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface OqcDto {
  workOrderId?: number | null;
  productCode?: string | null;
  productName?: string | null;
  inspectorId?: number | null;
  parameters?: string[] | null;
  result?: string | null;
  photos?: string[] | null;
  remarks?: string | null;
  checkedAt?: string | null;
}

const include = {
  workOrder: { select: { id: true, woNo: true, productName: true, productCode: true } },
  inspector: {
    select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
  },
};

@Injectable()
export class OqcService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.oqcRecord.findMany({ include, orderBy: { checkedAt: 'desc' } });
  }

  findOne(id: number) {
    return this.prisma.oqcRecord.findUnique({ where: { id }, include });
  }

  // OQC-YYYYMMDD-#### (sequence resets per day)
  private async generateOqcNo(): Promise<string> {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const count = await this.prisma.oqcRecord.count({ where: { checkedAt: { gte: start } } });
    return `OQC-${ymd}-${String(count + 1).padStart(4, '0')}`;
  }

  async create(data: OqcDto) {
    const oqcNo = await this.generateOqcNo();
    return this.prisma.oqcRecord.create({
      data: {
        oqcNo,
        workOrderId: data.workOrderId ?? null,
        productCode: data.productCode ?? null,
        productName: data.productName ?? null,
        inspectorId: data.inspectorId ?? null,
        parameters: data.parameters ?? [],
        result: data.result ?? 'Pending',
        photos: data.photos ?? [],
        remarks: data.remarks ?? null,
        checkedAt: data.checkedAt ? new Date(data.checkedAt) : new Date(),
      },
      include,
    });
  }

  async update(id: number, data: OqcDto) {
    await this.prisma.oqcRecord.findUniqueOrThrow({ where: { id } });
    return this.prisma.oqcRecord.update({
      where: { id },
      data: {
        ...(data.workOrderId !== undefined && { workOrderId: data.workOrderId }),
        ...(data.productCode !== undefined && { productCode: data.productCode }),
        ...(data.productName !== undefined && { productName: data.productName }),
        ...(data.inspectorId !== undefined && { inspectorId: data.inspectorId }),
        ...(data.parameters !== undefined && { parameters: data.parameters ?? [] }),
        ...(data.result !== undefined && { result: data.result ?? 'Pending' }),
        ...(data.photos !== undefined && { photos: data.photos ?? [] }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.checkedAt !== undefined && { checkedAt: data.checkedAt ? new Date(data.checkedAt) : new Date() }),
      },
      include,
    });
  }

  remove(id: number) {
    return this.prisma.oqcRecord.delete({ where: { id } });
  }
}
