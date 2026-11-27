import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface DowntimeDto {
  machineId: number;
  startTime: string;
  endTime?: string | null;
  category?: string | null;
  cause?: string | null;
  reportedBy: number;
  photo?: string | null; // data URL of the evidence image
  productionBatchId?: number | null;
}

// Machine (with its department) + the reporter, so the UI can show names and the
// machine's department without extra lookups.
const include = {
  machine: { include: { department: true } },
  reporter: {
    select: { id: true, fullName: true, username: true, avatar: true, avatarBg: true },
  },
};

@Injectable()
export class DowntimeService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.downtimeEvent.findMany({ include, orderBy: { startTime: 'desc' } });
  }

  findOne(id: number) {
    return this.prisma.downtimeEvent.findUnique({ where: { id }, include });
  }

  create(data: DowntimeDto) {
    return this.prisma.downtimeEvent.create({
      data: {
        machineId: data.machineId,
        startTime: new Date(data.startTime),
        endTime: data.endTime ? new Date(data.endTime) : null,
        category: data.category ?? null,
        cause: data.cause ?? null,
        reportedBy: data.reportedBy,
        photo: data.photo ?? null,
        productionBatchId: data.productionBatchId ?? null,
      },
      include,
    });
  }

  async update(id: number, data: Partial<DowntimeDto>) {
    await this.prisma.downtimeEvent.findUniqueOrThrow({ where: { id } });
    return this.prisma.downtimeEvent.update({
      where: { id },
      data: {
        ...(data.machineId !== undefined && { machineId: data.machineId }),
        ...(data.startTime !== undefined && { startTime: new Date(data.startTime) }),
        ...(data.endTime !== undefined && { endTime: data.endTime ? new Date(data.endTime) : null }),
        ...(data.category !== undefined && { category: data.category }),
        ...(data.cause !== undefined && { cause: data.cause }),
        ...(data.reportedBy !== undefined && { reportedBy: data.reportedBy }),
        ...(data.photo !== undefined && { photo: data.photo }),
        ...(data.productionBatchId !== undefined && { productionBatchId: data.productionBatchId }),
      },
      include,
    });
  }

  remove(id: number) {
    return this.prisma.downtimeEvent.delete({ where: { id } });
  }
}
