import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface DepartmentDto {
  departmentName: string;
  description?: string | null;
}

@Injectable()
export class DepartmentsService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.department.findMany({
      orderBy: { departmentName: 'asc' },
      // Usage counts across every module that references a department, so the UI
      // can show what's linked and warn before deleting.
      include: { _count: { select: { users: true, equipment: true } } },
    });
  }

  create(data: DepartmentDto) {
    return this.prisma.department.create({
      data: { departmentName: data.departmentName, description: data.description ?? null },
    });
  }

  update(id: number, data: Partial<DepartmentDto>) {
    const patch: Record<string, unknown> = {
      ...(data.departmentName !== undefined && { departmentName: data.departmentName }),
      ...(data.description !== undefined && { description: data.description }),
    };
    return this.prisma.department.update({ where: { id }, data: patch });
  }

  // Fails if users are still assigned (FK restrict) — surfaced as an error to the UI.
  remove(id: number) {
    return this.prisma.department.delete({ where: { id } });
  }
}
