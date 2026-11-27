import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface IpqcDto {
  workOrderId?: number | null;
  machineId?: number | null;
  qcType?: string | null;
  inspectorId?: number | null;
  result?: string | null;
  remarks?: string | null;
  photo?: string | null;
  checkedAt?: string | null;
}

const include = {
  workOrder: { select: { id: true, woNo: true, productName: true } },
  machine: { select: { id: true, equipmentName: true, equipmentCode: true } },
  inspector: {
    select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
  },
};

@Injectable()
export class IpqcService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.ipqcRecord.findMany({ include, orderBy: { checkedAt: 'desc' } });
  }

  findOne(id: number) {
    return this.prisma.ipqcRecord.findUnique({ where: { id }, include });
  }

  // IPQC-YYYYMMDD-#### (sequence resets per day)
  private async generateIpqcNo(): Promise<string> {
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const count = await this.prisma.ipqcRecord.count({ where: { checkedAt: { gte: start } } });
    return `IPQC-${ymd}-${String(count + 1).padStart(4, '0')}`;
  }

  async create(data: IpqcDto) {
    const ipqcNo = await this.generateIpqcNo();
    return this.prisma.ipqcRecord.create({
      data: {
        ipqcNo,
        workOrderId: data.workOrderId ?? null,
        machineId: data.machineId ?? null,
        qcType: data.qcType ?? null,
        inspectorId: data.inspectorId ?? null,
        result: data.result ?? 'Pending',
        remarks: data.remarks ?? null,
        photo: data.photo ?? null,
        checkedAt: data.checkedAt ? new Date(data.checkedAt) : new Date(),
      },
      include,
    });
  }

  async update(id: number, data: IpqcDto) {
    await this.prisma.ipqcRecord.findUniqueOrThrow({ where: { id } });
    return this.prisma.ipqcRecord.update({
      where: { id },
      data: {
        ...(data.workOrderId !== undefined && { workOrderId: data.workOrderId }),
        ...(data.machineId !== undefined && { machineId: data.machineId }),
        ...(data.qcType !== undefined && { qcType: data.qcType }),
        ...(data.inspectorId !== undefined && { inspectorId: data.inspectorId }),
        ...(data.result !== undefined && { result: data.result ?? 'Pending' }),
        ...(data.remarks !== undefined && { remarks: data.remarks }),
        ...(data.photo !== undefined && { photo: data.photo }),
        ...(data.checkedAt !== undefined && { checkedAt: data.checkedAt ? new Date(data.checkedAt) : new Date() }),
      },
      include,
    });
  }

  remove(id: number) {
    return this.prisma.ipqcRecord.delete({ where: { id } });
  }
}
