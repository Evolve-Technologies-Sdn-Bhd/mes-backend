import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { DashboardDataService, RANGES } from './dashboard-data.service';
import { TEMPLATES } from './dashboard-templates';

// Who may do what with a board:
//   OWNER — everything, including sharing and deleting it
//   EDIT  — change its name and charts (shared with "can edit")
//   VIEW  — open it (shared with "can view", or visible to everyone)
type Access = 'OWNER' | 'EDIT' | 'VIEW';

const VISIBILITY = ['PRIVATE', 'EVERYONE'];
const SHARE_ACCESS = ['VIEW', 'EDIT'];
const CHART_TYPES = ['bar', 'hbar', 'line', 'area', 'matrix', 'radial', 'donut', 'honeycomb', 'waffle', 'petal', 'number', 'gauge', 'table'];
// Types that show one total, not grouped by anything.
const NO_GROUP = ['number', 'gauge'];
const INTERVALS = ['auto', 'day', 'week', 'month'];
const MAX_WIDGETS = 40;

const person = { select: { id: true, fullName: true, avatarBg: true } };
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown, lo: number, hi: number, fallback: number) => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.min(Math.max(x, lo), hi) : fallback;
};
const uid = (v: unknown) => {
  const x = Number(v);
  if (!Number.isInteger(x) || x <= 0) throw new BadRequestException('Sign in again: the request did not say who you are.');
  return x;
};

@Injectable()
export class DashboardsService {
  constructor(
    private prisma: PrismaService,
    private data: DashboardDataService,
    private notifications: NotificationsService,
  ) {}

  private access(d: { ownerId: number; visibility: string; shares: { userId: number; access: string }[] }, userId: number): Access | null {
    if (d.ownerId === userId) return 'OWNER';
    const s = d.shares.find((x) => x.userId === userId);
    if (s?.access === 'EDIT') return 'EDIT';
    if (s || d.visibility === 'EVERYONE') return 'VIEW';
    return null;
  }

  private async load(id: number) {
    const d = await this.prisma.dashboard.findUnique({
      where: { id },
      include: { owner: person, shares: { include: { user: person }, orderBy: { id: 'asc' } } },
    });
    if (!d) throw new NotFoundException('That dashboard does not exist, or it was deleted.');
    return d;
  }

  private async allowed(id: number, userId: number, need: Access[]) {
    const d = await this.load(id);
    const a = this.access(d, userId);
    if (!a) throw new ForbiddenException('This dashboard has not been shared with you.');
    if (!need.includes(a)) throw new ForbiddenException(a === 'VIEW' ? 'You can view this dashboard but not change it.' : 'Only the owner can do that.');
    return { d, a };
  }

  private summary(d: Awaited<ReturnType<DashboardsService['load']>> & { views?: { viewedAt: Date }[] }, userId: number) {
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      visibility: d.visibility,
      templateKey: d.templateKey,
      owner: d.owner,
      shares: d.shares.map((s) => ({ userId: s.userId, access: s.access, user: s.user })),
      chartCount: Array.isArray(d.widgets) ? d.widgets.length : 0,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      viewedAt: d.views?.[0]?.viewedAt ?? null,
      access: this.access(d, userId),
    };
  }

  // Every board the person can open: their own, those shared with them, and
  // those open to everyone.
  async list(userIdRaw: unknown) {
    const userId = uid(userIdRaw);
    const rows = await this.prisma.dashboard.findMany({
      where: { OR: [{ ownerId: userId }, { shares: { some: { userId } } }, { visibility: 'EVERYONE' }] },
      include: { owner: person, shares: { include: { user: person }, orderBy: { id: 'asc' } }, views: { where: { userId }, select: { viewedAt: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((d) => this.summary(d, userId));
  }

  templates() {
    // `preview`: where each chart sits and what kind it is, so the card can
    // draw the board in miniature.
    return TEMPLATES.map((t) => ({
      key: t.key,
      name: t.name,
      description: t.description,
      chartCount: t.widgets.length,
      preview: t.layout.map((l) => ({ ...l, type: t.widgets.find((w) => w.id === l.i)?.type ?? 'bar' })),
    }));
  }

  async get(id: number, userIdRaw: unknown) {
    const userId = uid(userIdRaw);
    const { d } = await this.allowed(id, userId, ['OWNER', 'EDIT', 'VIEW']);
    const viewedAt = new Date();
    await this.prisma.dashboardView.upsert({
      where: { dashboardId_userId: { dashboardId: id, userId } },
      create: { dashboardId: id, userId, viewedAt },
      update: { viewedAt },
    });
    return { ...this.summary({ ...d, views: [{ viewedAt }] }, userId), widgets: d.widgets ?? [], layout: d.layout ?? [] };
  }

  async create(b: any) {
    const userId = uid(b.userId);
    const name = text(b.name, 120);
    if (!name) throw new BadRequestException('Give the dashboard a name.');
    const t = b.templateKey ? TEMPLATES.find((x) => x.key === b.templateKey) : null;
    if (b.templateKey && !t) throw new BadRequestException('That template does not exist.');
    const visibility = VISIBILITY.includes(b.visibility) ? b.visibility : 'PRIVATE';
    const d = await this.prisma.dashboard.create({
      data: {
        name,
        description: text(b.description, 500),
        ownerId: userId,
        visibility,
        templateKey: t?.key ?? null,
        widgets: (t?.widgets ?? []) as Prisma.InputJsonValue,
        layout: (t?.layout ?? []) as Prisma.InputJsonValue,
      },
    });
    return this.get(d.id, userId);
  }

  // Charts are checked before they are kept: a known source, measure and
  // fields, a title, and sizes that fit the grid.
  private cleanWidgets(raw: unknown) {
    if (!Array.isArray(raw)) throw new BadRequestException('The charts were not sent as a list.');
    if (raw.length > MAX_WIDGETS) throw new BadRequestException(`A dashboard holds at most ${MAX_WIDGETS} charts.`);
    const ids = new Set<string>();
    return raw.map((w: any, i: number) => {
      const id = text(w?.id, 40) ?? `w${i + 1}`;
      if (ids.has(id)) throw new BadRequestException('Two charts have the same id.');
      ids.add(id);
      const title = text(w?.title, 120);
      if (!title) throw new BadRequestException(`Chart ${i + 1} needs a title.`);
      if (!CHART_TYPES.includes(w?.type)) throw new BadRequestException(`"${title}" has an unknown chart type.`);
      const bad = this.data.check(w);
      if (bad) throw new BadRequestException(`"${title}" cannot be saved: ${bad}.`);
      if (!w.measure) throw new BadRequestException(`"${title}" needs something to measure.`);
      if (!NO_GROUP.includes(w.type) && !w.groupBy) throw new BadRequestException(`"${title}" needs a "group by" field.`);
      const range =
        w.range && typeof w.range === 'object'
          ? { from: text(w.range.from, 10), to: text(w.range.to, 10) }
          : RANGES.some((r) => r.key === w.range) ? w.range : 'd30';
      const filters = (Array.isArray(w.filters) ? w.filters : [])
        .slice(0, 3)
        .filter((f: any) => text(f?.dim, 40) && Array.isArray(f.values) && f.values.length)
        .map((f: any) => ({ dim: text(f.dim, 40), values: f.values.slice(0, 50).map((v: unknown) => String(v).slice(0, 120)) }));
      return {
        id,
        title,
        description: text(w.description, 300),
        type: w.type,
        source: w.source,
        measure: w.measure,
        groupBy: NO_GROUP.includes(w.type) ? null : w.groupBy,
        splitBy: ['donut', 'honeycomb', 'waffle', 'petal', ...NO_GROUP].includes(w.type) ? null : text(w.splitBy, 40),
        interval: INTERVALS.includes(w.interval) ? w.interval : 'auto',
        range,
        filters,
        limit: int(w.limit, 1, 50, 12),
        sort: w.sort === 'label' ? 'label' : 'value',
        stacked: !!w.stacked,
        compare: w.compare !== false,
        // a colour or gradient name from the chart builder's swatches
        color: typeof w.color === 'string' && /^[a-z]{2,16}$/.test(w.color) ? w.color : null,
        // null: the default for the type (on for columns)
        average: typeof w.average === 'boolean' ? w.average : null,
        // a gauge's target: the amount at which it is full (none: the period before)
        target: w.type === 'gauge' && Number(w.target) > 0 && Number.isFinite(Number(w.target)) ? Number(w.target) : null,
      };
    });
  }

  private cleanLayout(raw: unknown, ids: Set<string>) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((l: any) => ids.has(String(l?.i)))
      .map((l: any) => ({ i: String(l.i), x: int(l.x, 0, 11, 0), y: int(l.y, 0, 1000, 0), w: int(l.w, 2, 12, 6), h: int(l.h, 2, 12, 4) }));
  }

  async update(id: number, b: any) {
    const userId = uid(b.userId);
    const { d, a } = await this.allowed(id, userId, ['OWNER', 'EDIT']);
    const data: Prisma.DashboardUpdateInput = {};
    if (b.name !== undefined) {
      const name = text(b.name, 120);
      if (!name) throw new BadRequestException('Give the dashboard a name.');
      data.name = name;
    }
    if (b.description !== undefined) data.description = text(b.description, 500);
    let widgets = Array.isArray(d.widgets) ? (d.widgets as { id: string }[]) : [];
    if (b.widgets !== undefined) {
      widgets = this.cleanWidgets(b.widgets);
      data.widgets = widgets as Prisma.InputJsonValue;
    }
    if (b.layout !== undefined || b.widgets !== undefined) {
      data.layout = this.cleanLayout(b.layout ?? d.layout, new Set(widgets.map((w) => w.id))) as Prisma.InputJsonValue;
    }
    if (b.visibility !== undefined) {
      if (a !== 'OWNER') throw new ForbiddenException('Only the owner changes who can see it.');
      if (!VISIBILITY.includes(b.visibility)) throw new BadRequestException('Unknown visibility.');
      data.visibility = b.visibility;
    }
    await this.prisma.dashboard.update({ where: { id }, data });
    const fresh = await this.load(id);
    return { ...this.summary(fresh, userId), widgets: fresh.widgets ?? [], layout: fresh.layout ?? [] };
  }

  async duplicate(id: number, b: any) {
    const userId = uid(b.userId);
    const { d } = await this.allowed(id, userId, ['OWNER', 'EDIT', 'VIEW']);
    const copy = await this.prisma.dashboard.create({
      data: {
        name: (text(b.name, 120) ?? `Copy of ${d.name}`).slice(0, 120),
        description: d.description,
        ownerId: userId,
        visibility: 'PRIVATE',
        templateKey: d.templateKey,
        widgets: (d.widgets ?? []) as Prisma.InputJsonValue,
        layout: (d.layout ?? []) as Prisma.InputJsonValue,
      },
    });
    return this.get(copy.id, userId);
  }

  async remove(id: number, userIdRaw: unknown) {
    const userId = uid(userIdRaw);
    await this.allowed(id, userId, ['OWNER']);
    await this.prisma.dashboard.delete({ where: { id } });
    return { ok: true };
  }

  // Replaces who it is shared with. People newly added hear about it.
  async share(id: number, b: any) {
    const userId = uid(b.userId);
    const { d } = await this.allowed(id, userId, ['OWNER']);
    const visibility = b.visibility === undefined ? d.visibility : b.visibility;
    if (!VISIBILITY.includes(visibility)) throw new BadRequestException('Unknown visibility.');
    const wanted = new Map<number, string>();
    for (const s of Array.isArray(b.shares) ? b.shares : []) {
      const who = Number(s?.userId);
      if (!Number.isInteger(who) || who <= 0 || who === d.ownerId) continue;
      wanted.set(who, SHARE_ACCESS.includes(s.access) ? s.access : 'VIEW');
    }
    const real = await this.prisma.user.findMany({ where: { id: { in: [...wanted.keys()] }, isActive: true }, select: { id: true } });
    const keep = new Set(real.map((u) => u.id));
    const before = new Set(d.shares.map((s) => s.userId));
    await this.prisma.$transaction([
      this.prisma.dashboardShare.deleteMany({ where: { dashboardId: id, userId: { notIn: [...keep] } } }),
      ...[...keep].map((who) =>
        this.prisma.dashboardShare.upsert({
          where: { dashboardId_userId: { dashboardId: id, userId: who } },
          create: { dashboardId: id, userId: who, access: wanted.get(who)! },
          update: { access: wanted.get(who)! },
        }),
      ),
      this.prisma.dashboard.update({ where: { id }, data: { visibility } }),
    ]);
    const added = [...keep].filter((who) => !before.has(who));
    if (added.length) {
      await this.notifications.notifyUsers(added, {
        type: 'dashboard',
        title: `${d.owner.fullName} shared "${d.name}" with you`,
        body: d.description ?? 'A dashboard is now on your Home.',
        link: `/dashboard/${id}`,
      });
    }
    const fresh = await this.load(id);
    return this.summary(fresh, userId);
  }
}
