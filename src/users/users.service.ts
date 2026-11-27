import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import * as bcrypt from 'bcryptjs';

// Never expose passwordHash.
const userSelect = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  roleId: true,
  departmentId: true,
  isActive: true,
  themeColor: true,
  avatar: true,
  avatarBg: true,
  createdAt: true,
  role: { select: { id: true, roleName: true } },
  department: { select: { id: true, departmentName: true } },
};

export interface UserDto {
  username: string;
  email: string;
  fullName: string;
  password?: string;
  roleId: number;
  departmentId?: number | null;
  isActive?: boolean;
  themeColor?: string | null;
  avatar?: string | null;
  avatarBg?: string | null;
}

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.user.findMany({ select: userSelect, orderBy: { username: 'asc' } });
  }

  findOne(id: number) {
    return this.prisma.user.findUnique({ where: { id }, select: userSelect });
  }

  async create(data: UserDto) {
    const passwordHash = await bcrypt.hash(data.password || 'changeme123', 10);
    return this.prisma.user.create({
      data: {
        username: data.username,
        email: data.email,
        fullName: data.fullName,
        passwordHash,
        roleId: data.roleId,
        departmentId: data.departmentId ?? null,
        isActive: data.isActive ?? true,
      },
      select: userSelect,
    });
  }

  async update(id: number, data: Partial<UserDto>) {
    await this.prisma.user.findUniqueOrThrow({ where: { id } });
    const patch: Record<string, unknown> = {
      ...(data.username !== undefined && { username: data.username }),
      ...(data.email !== undefined && { email: data.email }),
      ...(data.fullName !== undefined && { fullName: data.fullName }),
      ...(data.roleId !== undefined && { roleId: data.roleId }),
      ...(data.departmentId !== undefined && { departmentId: data.departmentId }),
      ...(data.isActive !== undefined && { isActive: data.isActive }),
      ...(data.themeColor !== undefined && { themeColor: data.themeColor }),
      ...(data.avatar !== undefined && { avatar: data.avatar }),
      ...(data.avatarBg !== undefined && { avatarBg: data.avatarBg }),
    };
    // Only re-hash when a new password is actually provided.
    if (data.password) patch.passwordHash = await bcrypt.hash(data.password, 10);
    return this.prisma.user.update({ where: { id }, data: patch, select: userSelect });
  }

  remove(id: number) {
    return this.prisma.user.delete({ where: { id } });
  }
}
