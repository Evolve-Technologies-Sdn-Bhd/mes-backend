import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface NotificationDto {
  userId: number;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  findForUser(userId: number) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  unreadCount(userId: number) {
    return this.prisma.notification.count({ where: { userId, isRead: false } });
  }

  create(data: NotificationDto) {
    return this.prisma.notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        title: data.title,
        body: data.body ?? null,
        link: data.link ?? null,
      },
    });
  }

  // Tell each of these people, once. The newer modules record people by full
  // name, so names are matched to active users; whoever made the change is
  // left out, since they already know. Never throws: a failed notice must not
  // undo the work that caused it.
  async notifyNames(names: (string | null | undefined)[], data: Omit<NotificationDto, 'userId'>, except?: string | null) {
    const wanted = [...new Set(names.map((n) => (n ?? '').trim()).filter((n) => n && n !== (except ?? '').trim()))];
    if (!wanted.length) return 0;
    try {
      const users = await this.prisma.user.findMany({ where: { isActive: true, fullName: { in: wanted } }, select: { id: true } });
      return this.notifyUsers(users.map((u) => u.id), data);
    } catch {
      return 0;
    }
  }

  async notifyUsers(ids: (number | null | undefined)[], data: Omit<NotificationDto, 'userId'>, exceptId?: number | null) {
    const wanted = [...new Set(ids.filter((id): id is number => !!id && id !== exceptId))];
    if (!wanted.length) return 0;
    try {
      const rows = wanted.map((userId) => ({ userId, type: data.type, title: data.title.slice(0, 200), body: data.body?.slice(0, 500) ?? null, link: data.link ?? null }));
      return (await this.prisma.notification.createMany({ data: rows })).count;
    } catch {
      return 0;
    }
  }

  markRead(id: number) {
    return this.prisma.notification.update({ where: { id }, data: { isRead: true } });
  }

  markAllRead(userId: number) {
    return this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  }

  remove(id: number) {
    return this.prisma.notification.delete({ where: { id } });
  }
}
