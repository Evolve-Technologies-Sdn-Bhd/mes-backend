import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

// Step-by-step walks through the system, shown on Home. Anyone can write one;
// each person ticks off steps for themselves.

type Step = { id: string; title: string; description: string | null; link: string | null };

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const MAX_STEPS = 20;

@Injectable()
export class GuidesService {
  constructor(private prisma: PrismaService) {}

  private steps(raw: unknown): Step[] {
    if (!Array.isArray(raw) || !raw.length) throw new BadRequestException('Add at least one step.');
    if (raw.length > MAX_STEPS) throw new BadRequestException(`A guide has at most ${MAX_STEPS} steps.`);
    const ids = new Set<string>();
    return raw.map((s: any, i: number) => {
      const title = text(s?.title, 120);
      if (!title) throw new BadRequestException(`Step ${i + 1} needs a title.`);
      const link = text(s?.link, 200);
      // Only pages inside the app: a guide never sends anyone off-site.
      if (link && (!link.startsWith('/') || link.startsWith('//'))) throw new BadRequestException(`Step ${i + 1}: pick a page in the system.`);
      let id = text(s?.id, 20) ?? `s${i + 1}`;
      while (ids.has(id)) id = `${id}x`;
      ids.add(id);
      return { id, title, description: text(s?.description, 300), link };
    });
  }

  private data(b: any) {
    const title = text(b.title, 120);
    if (!title) throw new BadRequestException('Give the guide a title.');
    return {
      title,
      description: text(b.description, 500),
      steps: this.steps(b.steps) as Prisma.InputJsonValue,
      audience: text(b.audience, 50),
      sortOrder: Number.isInteger(Number(b.sortOrder)) ? Number(b.sortOrder) : 0,
      isActive: b.isActive !== false,
    };
  }

  // The guides meant for this person (everyone's, and their role's), with how
  // far they have got.
  async forUser(userIdRaw: unknown) {
    const userId = Number(userIdRaw);
    const user = Number.isInteger(userId) && userId > 0
      ? await this.prisma.user.findUnique({ where: { id: userId }, select: { role: { select: { roleName: true } } } })
      : null;
    const role = user?.role?.roleName ?? null;
    const rows = await this.prisma.guide.findMany({
      where: { isActive: true, OR: [{ audience: null }, ...(role ? [{ audience: role }] : [])] },
      include: { progress: { where: { userId: user ? userId : -1 } } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map(({ progress, ...g }) => ({
      ...g,
      doneSteps: (progress[0]?.doneSteps as string[] | undefined) ?? [],
      dismissed: progress[0]?.dismissed ?? false,
    }));
  }

  // Every guide, for managing them.
  all() {
    return this.prisma.guide.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
  }

  create(b: any) {
    return this.prisma.guide.create({ data: { ...this.data(b), createdBy: text(b.by, 100) } });
  }

  async update(id: number, b: any) {
    if (!(await this.prisma.guide.findUnique({ where: { id } }))) throw new NotFoundException('That guide does not exist.');
    return this.prisma.guide.update({ where: { id }, data: this.data(b) });
  }

  async remove(id: number) {
    if (!(await this.prisma.guide.findUnique({ where: { id } }))) throw new NotFoundException('That guide does not exist.');
    await this.prisma.guide.delete({ where: { id } });
    return { ok: true };
  }

  async progress(id: number, b: any) {
    const userId = Number(b.userId);
    if (!Number.isInteger(userId) || userId <= 0) throw new BadRequestException('Sign in again: the request did not say who you are.');
    const g = await this.prisma.guide.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('That guide does not exist.');
    const known = new Set((g.steps as Step[]).map((s) => s.id));
    const existing = await this.prisma.guideProgress.findUnique({ where: { guideId_userId: { guideId: id, userId } } });
    const doneSteps: string[] = Array.isArray(b.doneSteps)
      ? [...new Set<string>(b.doneSteps.map(String))].filter((s) => known.has(s))
      : ((existing?.doneSteps as string[] | undefined) ?? []);
    const dismissed = typeof b.dismissed === 'boolean' ? b.dismissed : existing?.dismissed ?? false;
    const row = await this.prisma.guideProgress.upsert({
      where: { guideId_userId: { guideId: id, userId } },
      create: { guideId: id, userId, doneSteps, dismissed },
      update: { doneSteps, dismissed },
    });
    return { doneSteps: row.doneSteps, dismissed: row.dismissed };
  }
}
