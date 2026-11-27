import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

// Canonical module list for the permission matrix.
// Keep in sync with the frontend `src/constants/modules.ts`.
export const MODULES = [
  'dashboard',
  'workorder',
  'bom',
  'wip',
  'material',
  'machine',
  'maintenance',
  'quality',
  'packing',
  'reject',
  'reports',
  'settings',
];

export interface PermissionRow {
  module: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

@Injectable()
export class RolesService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.role.findMany({
      orderBy: { roleName: 'asc' },
      include: { _count: { select: { users: true } } },
    });
  }

  create(data: { roleName: string }) {
    return this.prisma.role.create({ data: { roleName: data.roleName } });
  }

  update(id: number, data: { roleName?: string }) {
    return this.prisma.role.update({ where: { id }, data });
  }

  // Cascade removes this role's permission rows (FK onDelete: Cascade).
  remove(id: number) {
    return this.prisma.role.delete({ where: { id } });
  }

  // Returns every module with the role's flags (defaults to false when unset).
  async getPermissions(roleId: number): Promise<PermissionRow[]> {
    const rows = await this.prisma.rolePermission.findMany({ where: { roleId } });
    const byModule = new Map(rows.map((r) => [r.module, r]));
    return MODULES.map((module) => {
      const r = byModule.get(module);
      return {
        module,
        canView: r?.canView ?? false,
        canCreate: r?.canCreate ?? false,
        canEdit: r?.canEdit ?? false,
        canDelete: r?.canDelete ?? false,
      };
    });
  }

  async setPermissions(roleId: number, permissions: PermissionRow[]) {
    await this.prisma.role.findUniqueOrThrow({ where: { id: roleId } });
    const ops = permissions
      .filter((p) => MODULES.includes(p.module))
      .map((p) =>
        this.prisma.rolePermission.upsert({
          where: { roleId_module: { roleId, module: p.module } },
          update: {
            canView: !!p.canView,
            canCreate: !!p.canCreate,
            canEdit: !!p.canEdit,
            canDelete: !!p.canDelete,
          },
          create: {
            roleId,
            module: p.module,
            canView: !!p.canView,
            canCreate: !!p.canCreate,
            canEdit: !!p.canEdit,
            canDelete: !!p.canDelete,
          },
        }),
      );
    await this.prisma.$transaction(ops);
    return this.getPermissions(roleId);
  }
}
