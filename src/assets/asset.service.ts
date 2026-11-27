import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AssetStatus, AssetType } from '@prisma/client';

// A4 Asset Registry.
//
// One registry for machines, moulds and tools. `assetType` says which kind a row
// is and `parentId` carries the mounting relationship that used to be the
// machines>moulds / machines>tools foreign keys.

export interface EquipmentDto {
  equipmentCode?: string;
  equipmentName?: string;
  assetType?: AssetType;
  process?: string | null;
  organizationUnitId?: number | null;
  manufacturer?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  oeeTracked?: boolean;
  downtimeTracked?: boolean;
  parentId?: number | null;
  status?: AssetStatus;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  departmentId?: number | null;
  location?: string | null;
  purchaseDate?: string | null;
  capacity?: number | null;
  remarks?: string | null;
}

const include = {
  organizationUnit: {
    select: { id: true, unitCode: true, unitName: true },
  },
  department: { select: { id: true, departmentName: true } },
  parent: { select: { id: true, equipmentCode: true, equipmentName: true, assetType: true } },
  _count: { select: { children: true } },
};

@Injectable()
export class AssetService {
  constructor(private prisma: PrismaService) {}

  // ── List view ──────────────────────────────────────────────
  findAll(assetType?: AssetType) {
    return this.prisma.equipment.findMany({
      where: assetType ? { assetType } : undefined,
      include,
      orderBy: [{ assetType: 'asc' }, { equipmentCode: 'asc' }],
    });
  }

  async findOne(id: number) {
    const row = await this.prisma.equipment.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException('Equipment not found');
    return row;
  }

  // ── Hierarchy view ─────────────────────────────────────────
  // Assembled in memory for the same reason as the organization tree: nesting
  // `include` would cap the depth, and the registry is arbitrary depth now.
  async tree() {
    const rows = await this.prisma.equipment.findMany({
      include: {
        organizationUnit: { select: { id: true, unitCode: true, unitName: true } },
        _count: { select: { children: true } },
      },
      orderBy: [{ parentId: 'asc' }, { equipmentCode: 'asc' }],
    });

    type Node = (typeof rows)[number] & { children: Node[] };
    const byId = new Map<number, Node>();
    for (const row of rows) byId.set(row.id, { ...row, children: [] });

    const roots: Node[] = [];
    for (const node of byId.values()) {
      const parent = node.parentId != null ? byId.get(node.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  // ── Writes ─────────────────────────────────────────────────
  create(data: EquipmentDto) {
    return this.prisma.equipment.create({ data: this.normalize(data) as never, include });
  }

  async update(id: number, data: EquipmentDto) {
    await this.findOne(id);
    if (data.parentId != null) await this.assertParentIsSafe(id, data.parentId);
    return this.prisma.equipment.update({
      where: { id },
      data: this.normalize(data) as never,
      include,
    });
  }

  // Deleting a parent would silently re-root its children (the FK is
  // ON DELETE SET NULL), so make the caller deal with them first.
  async remove(id: number) {
    const row = await this.prisma.equipment.findUnique({
      where: { id },
      include: { _count: { select: { children: true } } },
    });
    if (!row) throw new NotFoundException('Equipment not found');
    if (row._count.children > 0) {
      throw new BadRequestException(
        `This asset has ${row._count.children} sub-asset${row._count.children === 1 ? '' : 's'} mapped to it. Reassign them first.`,
      );
    }
    return this.prisma.equipment.delete({ where: { id } });
  }

  // ── Helpers ────────────────────────────────────────────────
  private normalize(data: EquipmentDto) {
    const out: Record<string, unknown> = { ...data };
    for (const key of ["purchaseDate", "effectiveFrom", "effectiveTo"] as const) {
      if (data[key] === undefined) continue;
      const v = data[key];
      out[key] = v ? new Date(v) : null;
    }
    return out;
  }

  // Same cycle guard as the organization tree: a loop would make the branch
  // vanish from the hierarchy view rather than error.
  private async assertParentIsSafe(id: number, parentId: number) {
    if (id === parentId) {
      throw new BadRequestException('An asset cannot be mounted on itself.');
    }
    const rows = await this.prisma.equipment.findMany({ select: { id: true, parentId: true } });
    const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));

    let cursor: number | null | undefined = parentId;
    const seen = new Set<number>();
    while (cursor != null) {
      if (cursor === id) {
        throw new BadRequestException(
          'That parent sits underneath this asset — it would create a loop.',
        );
      }
      if (seen.has(cursor)) break;
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
  }
}
