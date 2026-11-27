import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { FloorPlanItemKind } from '@prisma/client';

// Plant floor plan.
//
// The plan stores geometry only. Machine markers hold an `equipmentId` and
// nothing else about the asset — status, name and code are read live from the
// registry on every request, so a plan can never show a stale status.

export interface FloorPlanItemDto {
  kind: FloorPlanItemKind;
  label?: string | null;
  x: number;
  y: number;
  w?: number;
  h?: number;
  rotation?: number;
  color?: string | null;
  equipmentId?: number | null;
  z?: number;
}

export interface FloorPlanDto {
  name?: string;
  organizationUnitId?: number | null;
  width?: number;
  height?: number;
  gridSize?: number;
  backgroundImage?: string | null;
  backgroundOpacity?: number;
  status?: string;
  // Sent whole on save: what arrives replaces the canvas.
  items?: FloorPlanItemDto[];
}

// Which statuses count as actually producing, for the "running" figure.
const RUNNING = ['Running', 'InUse'];
const STOPPED = ['Down', 'Breakdown'];
const ATTENTION = ['Maintenance'];

const itemInclude = {
  equipment: {
    select: {
      id: true,
      equipmentCode: true,
      equipmentName: true,
      assetType: true,
      status: true,
      process: true,
      organizationUnit: { select: { id: true, unitCode: true, unitName: true } },
    },
  },
};

@Injectable()
export class FloorPlanService {
  constructor(private prisma: PrismaService) {}

  list() {
    return this.prisma.floorPlan.findMany({
      include: {
        organizationUnit: { select: { id: true, unitCode: true, unitName: true } },
        _count: { select: { items: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number) {
    const plan = await this.prisma.floorPlan.findUnique({
      where: { id },
      include: {
        organizationUnit: { select: { id: true, unitCode: true, unitName: true } },
        items: { include: itemInclude, orderBy: { z: 'asc' } },
      },
    });
    if (!plan) throw new NotFoundException('Floor plan not found');
    return plan;
  }

  async create(data: FloorPlanDto) {
    const { items, ...rest } = data;
    const created = await this.prisma.floorPlan.create({
      data: { name: rest.name ?? 'Untitled plan', ...rest } as never,
    });
    if (items) await this.replaceItems(created.id, items);
    return this.findOne(created.id);
  }

  async update(id: number, data: FloorPlanDto) {
    await this.findOne(id);
    const { items, ...rest } = data;
    await this.prisma.floorPlan.update({ where: { id }, data: rest as never });
    // `items` absent means "canvas untouched" (e.g. renaming the plan); an empty
    // array means "the canvas is now empty", which is a real edit.
    if (items) await this.replaceItems(id, items);
    return this.findOne(id);
  }

  async remove(id: number) {
    await this.findOne(id);
    // Items cascade with the plan.
    return this.prisma.floorPlan.delete({ where: { id } });
  }

  // ── Analysis ───────────────────────────────────────────────
  // Everything here is derived at request time from the live asset registry and
  // the downtime log; nothing is cached on the plan.
  // `days` bounds the downtime figures to a recent window. Two reasons: lifetime
  // downtime isn't actionable for a hotspot view, and an event that was never
  // closed would otherwise accumulate forever — one stale record measured ~8700
  // hours and saturated the heatmap so every zone read solid red.
  async analysis(id: number, days = 30) {
    const plan = await this.findOne(id);
    const windowMs = days * 86_400_000;
    const since = new Date(Date.now() - windowMs);

    const markers = plan.items.filter((i) => i.kind === 'Machine' && i.equipment);
    const zones = plan.items.filter((i) => i.kind === 'Zone');

    // Status breakdown across every linked asset on the plan.
    const byStatus: Record<string, number> = {};
    for (const m of markers) {
      const s = m.equipment!.status;
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    }
    const total = markers.length;
    const running = markers.filter((m) => RUNNING.includes(m.equipment!.status)).length;
    const stopped = markers.filter((m) => STOPPED.includes(m.equipment!.status)).length;
    const attention = markers.filter((m) => ATTENTION.includes(m.equipment!.status)).length;

    // Downtime logged against the assets on this plan, clipped to the window.
    // An open event still counts up to now, so an in-progress stoppage shows.
    const equipmentIds = markers.map((m) => m.equipmentId!).filter(Boolean);
    const downtime = equipmentIds.length
      ? await this.prisma.downtimeEvent.findMany({
          // Anything that overlaps the window: started inside it, or started
          // earlier and is still open.
          where: {
            machineId: { in: equipmentIds },
            OR: [{ endTime: null }, { endTime: { gte: since } }],
          },
          select: { machineId: true, startTime: true, endTime: true, category: true },
        })
      : [];

    const now = Date.now();
    const hoursByEquipment: Record<number, number> = {};
    for (const d of downtime) {
      if (!d.machineId) continue;
      // Clip the event to the window so a long-running or never-closed event
      // contributes at most the window itself.
      const start = Math.max(d.startTime.getTime(), since.getTime());
      const end = Math.min(d.endTime ? d.endTime.getTime() : now, now);
      const hours = Math.max(0, (end - start) / 3_600_000);
      hoursByEquipment[d.machineId] = (hoursByEquipment[d.machineId] ?? 0) + hours;
    }

    // Roll the per-asset figures up to the zone each marker sits inside. A marker
    // belongs to a zone when its centre falls within the zone's rectangle —
    // geometry is the only thing relating them, since zones aren't org units.
    const zoneStats = zones.map((zone) => {
      const inside = markers.filter((m) => {
        const cx = m.x + m.w / 2;
        const cy = m.y + m.h / 2;
        return cx >= zone.x && cx <= zone.x + zone.w && cy >= zone.y && cy <= zone.y + zone.h;
      });
      return {
        id: zone.id,
        label: zone.label ?? 'Zone',
        x: zone.x,
        y: zone.y,
        w: zone.w,
        h: zone.h,
        machines: inside.length,
        running: inside.filter((m) => RUNNING.includes(m.equipment!.status)).length,
        downtimeHours:
          Math.round(
            inside.reduce((n, m) => n + (hoursByEquipment[m.equipmentId!] ?? 0), 0) * 10,
          ) / 10,
      };
    });

    // Markers that fall outside every zone still matter — they are on the plan.
    const unzoned = markers.filter(
      (m) =>
        !zones.some((z) => {
          const cx = m.x + m.w / 2;
          const cy = m.y + m.h / 2;
          return cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h;
        }),
    ).length;

    return {
      planId: plan.id,
      planName: plan.name,
      // Echoed back so the UI can label the figures with the window they cover.
      windowDays: days,
      total,
      running,
      stopped,
      attention,
      idle: total - running - stopped - attention,
      byStatus,
      zones: zoneStats,
      unzoned,
      downtimeHours:
        Math.round(Object.values(hoursByEquipment).reduce((a, b) => a + b, 0) * 10) / 10,
      perEquipment: markers.map((m) => ({
        itemId: m.id,
        equipmentId: m.equipmentId,
        code: m.equipment!.equipmentCode,
        name: m.equipment!.equipmentName,
        status: m.equipment!.status,
        downtimeHours: Math.round((hoursByEquipment[m.equipmentId!] ?? 0) * 10) / 10,
      })),
    };
  }

  // ── Helpers ────────────────────────────────────────────────
  // The canvas is saved whole rather than diffed: the editor already holds the
  // complete picture, and a replace keeps save atomic and ordering simple.
  private async replaceItems(floorPlanId: number, items: FloorPlanItemDto[]) {
    await this.prisma.floorPlanItem.deleteMany({ where: { floorPlanId } });
    if (!items.length) return;
    await this.prisma.floorPlanItem.createMany({
      data: items.map((i, index) => ({
        floorPlanId,
        kind: i.kind,
        label: i.label ?? null,
        x: Math.round(i.x),
        y: Math.round(i.y),
        w: Math.round(i.w ?? 100),
        h: Math.round(i.h ?? 80),
        rotation: i.rotation ?? 0,
        color: i.color ?? null,
        // Only machine markers carry an asset link, whatever the client sent.
        equipmentId: i.kind === 'Machine' ? (i.equipmentId ?? null) : null,
        z: i.z ?? index,
      })),
    });
  }
}
