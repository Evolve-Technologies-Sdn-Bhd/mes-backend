import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface RequisitionItemDto {
  materialId?: number | null;
  materialName: string;
  materialCode?: string | null;
  quantity: number | string;
  uom?: string | null;
  stockQty?: number | string | null;
}

export interface RequisitionDto {
  status?: 'Draft' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  requestedById: number;
  departmentId?: number | null;
  jobOrderId?: string | null;
  requestedDate: string;
  items?: RequisitionItemDto[];
}

const include = {
  requestedBy: { select: { id: true, fullName: true, username: true } },
  department: { select: { id: true, departmentName: true } },
  items: true,
};

@Injectable()
export class MaterialRequisitionsService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.materialRequisition.findMany({ orderBy: { createdAt: 'desc' }, include });
  }

  findOne(id: number) {
    return this.prisma.materialRequisition.findUnique({ where: { id }, include });
  }

  // MRQ + YYMMDD + zero-padded per-day sequence, e.g. MRQ260710001.
  private async nextRequisitionNo(): Promise<string> {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const prefix = `MRQ${yy}${mm}${dd}`;
    const count = await this.prisma.materialRequisition.count({
      where: { requisitionNo: { startsWith: prefix } },
    });
    return `${prefix}${String(count + 1).padStart(3, '0')}`;
  }

  private mapItems(items: RequisitionItemDto[] = []) {
    return items
      .filter((it) => it.materialName)
      .map((it) => ({
        materialId: it.materialId ?? null,
        materialName: it.materialName,
        materialCode: it.materialCode ?? null,
        quantity: it.quantity ?? 0,
        uom: it.uom ?? null,
        stockQty: it.stockQty ?? null,
      }));
  }

  async create(dto: RequisitionDto) {
    const requisitionNo = await this.nextRequisitionNo();
    return this.prisma.materialRequisition.create({
      data: {
        requisitionNo,
        status: dto.status ?? 'Draft',
        requestedById: dto.requestedById,
        departmentId: dto.departmentId ?? null,
        jobOrderId: dto.jobOrderId ?? null,
        requestedDate: new Date(dto.requestedDate),
        items: { create: this.mapItems(dto.items) },
      },
      include,
    });
  }

  async update(id: number, dto: Partial<RequisitionDto>) {
    await this.prisma.materialRequisition.findUniqueOrThrow({ where: { id } });
    const data: Record<string, unknown> = {
      ...(dto.status !== undefined && { status: dto.status }),
      ...(dto.departmentId !== undefined && { departmentId: dto.departmentId }),
      ...(dto.jobOrderId !== undefined && { jobOrderId: dto.jobOrderId }),
      ...(dto.requestedDate !== undefined && { requestedDate: new Date(dto.requestedDate) }),
    };
    // Replace the full item set when items are supplied.
    if (dto.items !== undefined) {
      await this.prisma.materialRequisitionItem.deleteMany({ where: { requisitionId: id } });
      data.items = { create: this.mapItems(dto.items) };
    }
    return this.prisma.materialRequisition.update({ where: { id }, data, include });
  }

  remove(id: number) {
    // Items cascade-delete via the FK.
    return this.prisma.materialRequisition.delete({ where: { id } });
  }
}
