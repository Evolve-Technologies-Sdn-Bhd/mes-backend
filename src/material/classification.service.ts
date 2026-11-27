import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

// The three lookups behind Material Master > Classification Setup.
// Each keeps its own column names (categoryCode/categoryName, …) so the tables
// read the way the spec names them, and the frontend needs no field mapping.

export interface CategoryDto {
  categoryCode?: string;
  categoryName?: string;
  status?: string;
}
export interface GroupDto {
  groupCode?: string;
  groupName?: string;
  status?: string;
}
export interface TypeDto {
  typeCode?: string;
  typeName?: string;
  status?: string;
}

// `_count.materials` is what makes a row undeletable while it is in use.
const withUsage = { include: { _count: { select: { materials: true } } } };

@Injectable()
export class ClassificationService {
  constructor(private prisma: PrismaService) {}

  // ── Categories ─────────────────────────────────────────────
  categories() {
    return this.prisma.materialCategory.findMany({ ...withUsage, orderBy: { categoryName: 'asc' } });
  }
  createCategory(data: CategoryDto) {
    return this.prisma.materialCategory.create({ data: data as never });
  }
  updateCategory(id: number, data: CategoryDto) {
    return this.prisma.materialCategory.update({ where: { id }, data: data as never });
  }
  async removeCategory(id: number) {
    await this.assertUnused('category', await this.prisma.material.count({ where: { categoryId: id } }));
    return this.prisma.materialCategory.delete({ where: { id } });
  }

  // ── Groups ─────────────────────────────────────────────────
  groups() {
    return this.prisma.materialGroup.findMany({ ...withUsage, orderBy: { groupName: 'asc' } });
  }
  createGroup(data: GroupDto) {
    return this.prisma.materialGroup.create({ data: data as never });
  }
  updateGroup(id: number, data: GroupDto) {
    return this.prisma.materialGroup.update({ where: { id }, data: data as never });
  }
  async removeGroup(id: number) {
    await this.assertUnused('group', await this.prisma.material.count({ where: { groupId: id } }));
    return this.prisma.materialGroup.delete({ where: { id } });
  }

  // ── Types ──────────────────────────────────────────────────
  types() {
    return this.prisma.materialType.findMany({ ...withUsage, orderBy: { typeName: 'asc' } });
  }
  createType(data: TypeDto) {
    return this.prisma.materialType.create({ data: data as never });
  }
  updateType(id: number, data: TypeDto) {
    return this.prisma.materialType.update({ where: { id }, data: data as never });
  }
  async removeType(id: number) {
    await this.assertUnused('type', await this.prisma.material.count({ where: { typeId: id } }));
    return this.prisma.materialType.delete({ where: { id } });
  }

  // A classification still referenced by materials must not vanish from under
  // them — the FK is ON DELETE SET NULL, so they would silently lose it.
  private assertUnused(kind: string, inUse: number) {
    if (inUse > 0) {
      throw new BadRequestException(
        `This ${kind} is used by ${inUse} material${inUse === 1 ? '' : 's'}. Reassign them before deleting it.`,
      );
    }
    return Promise.resolve();
  }
}
