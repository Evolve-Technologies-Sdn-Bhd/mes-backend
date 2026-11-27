import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import {
  CapacityEngineService,
  dayKey,
  eachDay,
  hm,
  parseDay,
  startOfDay,
} from './capacity-engine.service';
import { SchedulerService, type Rule } from './scheduler.service';
import { ScheduleConflictService } from './schedule-conflict.service';
import {
  CAPACITY_UOMS,
  RESOURCE_TYPES,
  RULE_SETTINGS,
  WEEKDAYS,
} from './capacity.options';

// Capacity & Scheduling — the per-tab reads and writes.

const H = 3_600_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);
const trim = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

const CODES: Record<string, string> = {
  capacity_resources_resource_code_key: 'that Resource Code',
  production_schedules_schedule_no_key: 'that Schedule No',
};

@Injectable()
export class CapacityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: CapacityEngineService,
    private readonly scheduler: SchedulerService,
    private readonly conflicts: ScheduleConflictService,
  ) {}

  // The from/to the load tabs use: asked for, or suggested.
  async window(from?: string, to?: string) {
    if (from && to) return { from, to };
    return this.engine.suggestedWindow();
  }

  // ── Resource capacity ──────────────────────────────────────
  resources() {
    return this.prisma.capacityResource.findMany({
      orderBy: [{ displaySequence: 'asc' }, { resourceCode: 'asc' }],
      include: {
        orgUnit: { select: { id: true, unitCode: true, unitName: true } },
        equipment: {
          select: { id: true, equipmentCode: true, equipmentName: true },
        },
      },
    });
  }

  async createResource(d: any) {
    const data = await this.resourceData(d);
    return unique('resource', CODES, () =>
      this.prisma.capacityResource.create({ data }),
    );
  }

  async updateResource(id: number, d: any) {
    const row = await this.prisma.capacityResource.findUniqueOrThrow({
      where: { id },
    });
    const data = await this.resourceData({ ...row, ...d });
    return unique('resource', CODES, () =>
      this.prisma.capacityResource.update({ where: { id }, data }),
    );
  }

  async removeResource(id: number) {
    const used = await this.prisma.productionScheduleItem.count({
      where: { resourceId: id, schedule: { status: { not: 'CANCELLED' } } },
    });
    if (used)
      throw new BadRequestException(
        `It is on ${used} scheduled operation(s) — set it Inactive instead.`,
      );
    return this.prisma.capacityResource.delete({ where: { id } });
  }

  // The resource code is the asset's code where there is an asset, else the
  // organisation unit's — never typed.
  private async resourceData(d: any) {
    if (!RESOURCE_TYPES.includes(d.resourceType))
      throw new BadRequestException('Resource Type is required.');
    if (!d.orgUnitId)
      throw new BadRequestException('Organization Unit is required.');
    const needsAsset = ['MACHINE', 'TOOL'].includes(d.resourceType);
    if (needsAsset && !d.equipmentId)
      throw new BadRequestException(
        `A ${d.resourceType.toLowerCase()} resource needs its asset.`,
      );
    if (!(Number(d.standardCapacity) > 0))
      throw new BadRequestException(
        'Standard Capacity must be more than zero.',
      );
    if (!CAPACITY_UOMS.includes(d.capacityUom))
      throw new BadRequestException('Capacity UOM is required.');
    if (!d.effectiveFrom)
      throw new BadRequestException('Effective From is required.');
    if (d.effectiveTo && new Date(d.effectiveTo) < new Date(d.effectiveFrom))
      throw new BadRequestException('Effective To is before Effective From.');

    const asset = d.equipmentId
      ? await this.prisma.equipment.findUnique({
          where: { id: Number(d.equipmentId) },
        })
      : null;
    const unit = await this.prisma.organizationUnit.findUnique({
      where: { id: Number(d.orgUnitId) },
    });
    if (!unit)
      throw new BadRequestException('That organization unit no longer exists.');
    return {
      resourceCode: asset?.equipmentCode ?? unit.unitCode,
      resourceType: d.resourceType,
      orgUnitId: unit.id,
      equipmentId: asset?.id ?? null,
      standardCapacity: Number(d.standardCapacity),
      capacityUom: d.capacityUom,
      displaySequence: Number(d.displaySequence) || 1,
      effectiveFrom: toDate(d.effectiveFrom)!,
      effectiveTo: toDate(d.effectiveTo),
      status: d.status === 'Inactive' ? 'Inactive' : 'Active',
    };
  }

  // ── Capacity calendars ─────────────────────────────────────
  async calendars() {
    const rows = await this.prisma.capacityCalendar.findMany({
      orderBy: [{ availableFrom: 'asc' }, { resourceId: 'asc' }],
      include: { resource: { select: { id: true, resourceCode: true } } },
    });
    return rows.map((c) => ({
      ...c,
      workingHours: this.engine.dayCapacity(
        {
          ...c,
          maintenanceHours: 0,
          shutdownHours: 0,
          workingDays: WEEKDAYS.join(','),
        },
        startOfDay(c.availableFrom),
      ).net,
    }));
  }

  createCalendar(d: any) {
    return this.prisma.capacityCalendar.create({
      data: this.calendarData(d) as never,
    });
  }

  async updateCalendar(id: number, d: any) {
    const row = await this.prisma.capacityCalendar.findUniqueOrThrow({
      where: { id },
    });
    return this.prisma.capacityCalendar.update({
      where: { id },
      data: this.calendarData({ ...row, ...d }) as never,
    });
  }

  removeCalendar(id: number) {
    return this.prisma.capacityCalendar.delete({ where: { id } });
  }

  private calendarData(d: any) {
    if (!d.resourceId) throw new BadRequestException('Resource is required.');
    if (!trim(d.calendarName))
      throw new BadRequestException('Calendar Name is required.');
    if (!d.availableFrom || !d.availableTo)
      throw new BadRequestException(
        'Available From and Available To are required.',
      );
    if (new Date(d.availableTo) < new Date(d.availableFrom))
      throw new BadRequestException('Available To is before Available From.');
    const s = hm(d.shiftStart);
    const e = hm(d.shiftEnd);
    if (s == null || e == null)
      throw new BadRequestException('Working Hours need a start and an end.');
    if (e <= s)
      throw new BadRequestException(
        'Working Hours have to end after they start.',
      );
    const bs = hm(d.breakStart);
    const be = hm(d.breakEnd);
    if ((bs == null) !== (be == null))
      throw new BadRequestException(
        'Break Hours need both a start and an end.',
      );
    if (bs != null && be != null && (be <= bs || bs < s || be > e))
      throw new BadRequestException(
        'The break has to sit inside the working hours.',
      );
    const maint = Number(d.maintenanceHours ?? 0);
    const shut = Number(d.shutdownHours ?? 0);
    if (maint < 0 || shut < 0)
      throw new BadRequestException(
        'Maintenance and shutdown hours cannot be negative.',
      );
    const net =
      (e - s - (be != null && bs != null ? be - bs : 0)) / 60 - maint - shut;
    if (net < 0)
      throw new BadRequestException(
        'Maintenance and shutdown take more than the shift has.',
      );
    const days = (
      Array.isArray(d.workingDays)
        ? d.workingDays
        : String(d.workingDays ?? 'MON,TUE,WED,THU,FRI,SAT').split(',')
    )
      .map((x: string) => x.trim().toUpperCase())
      .filter((x: string) => WEEKDAYS.includes(x as never));
    if (!days.length)
      throw new BadRequestException('Pick at least one working day.');
    return {
      resourceId: Number(d.resourceId),
      calendarName: trim(d.calendarName),
      availableFrom: toDate(d.availableFrom),
      availableTo: toDate(d.availableTo),
      shiftStart: d.shiftStart,
      shiftEnd: d.shiftEnd,
      breakStart: d.breakStart || null,
      breakEnd: d.breakEnd || null,
      maintenanceHours: maint,
      shutdownHours: shut,
      workingDays: WEEKDAYS.filter((w) => days.includes(w)).join(','),
      remarks: d.remarks || null,
    };
  }

  // Gross, break, maintenance, shutdown and net per resource per working day.
  async availability(from?: string, to?: string) {
    const w = await this.window(from, to);
    const resources = await this.engine.activeResources();
    const cap = await this.engine.capacityMap(
      resources.map((r) => r.id),
      parseDay(w.from),
      parseDay(w.to),
    );
    const rows: any[] = [];
    for (const r of resources) {
      for (const d of eachDay(parseDay(w.from), parseDay(w.to))) {
        const c = cap.get(r.id)!.get(dayKey(d))!;
        if (!c.gross) continue;
        rows.push({
          id: rows.length + 1,
          resourceId: r.id,
          resourceCode: r.resourceCode,
          period: c.day,
          gross: c.gross,
          breakHours: c.breakHours,
          maintenance: c.maintenance,
          shutdown: c.shutdown,
          net: c.net,
        });
      }
    }
    return rows;
  }

  // ── Requirement & load ─────────────────────────────────────
  // One row per open operation: setup + run from the routing's standard time.
  async requirements() {
    const ops = await this.engine.openOperations();
    return ops.map((o) => ({
      id: o.id,
      requirementNo: `CR-${String(o.id).padStart(5, '0')}`,
      workOrderNo: o.workOrderNo,
      operationLabel: `${o.operationCode} ${o.operationName}`,
      resourceCode: o.resourceCode,
      setupHours: o.setupHours,
      runHours: o.runHours,
      requiredHours: o.requiredHours,
      uom: 'HOUR',
      plannedStart: o.plannedStart,
      material: o.material,
    }));
  }

  async load(from?: string, to?: string) {
    const w = await this.window(from, to);
    return this.engine.load(parseDay(w.from), parseDay(w.to));
  }

  // Every overloaded resource-day. Worked out from the load, so it is never
  // stale: one that is fixed simply stops being listed.
  async bottlenecks(from?: string, to?: string) {
    const rows = await this.load(from, to);
    const over = rows
      .filter((r: any) => r.status === 'OVERLOAD')
      .sort(
        (a: any, b: any) =>
          a.period.localeCompare(b.period) ||
          a.resourceCode.localeCompare(b.resourceCode),
      );
    return over.map((r: any, i: number) => {
      const overload = r2(r.required - r.available);
      return {
        id: i + 1,
        bottleneckNo: `BT-${String(i + 1).padStart(5, '0')}`,
        resourceCode: r.resourceCode,
        period: r.period,
        required: r.required,
        available: r.available,
        overload,
        severity:
          r.available > 0 && overload / r.available <= 0.2
            ? 'HIGH'
            : 'CRITICAL',
        status: 'OPEN',
      };
    });
  }

  // ── Scheduling rules ───────────────────────────────────────
  rules() {
    return this.prisma.schedulingRule.findMany({
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
    });
  }

  ruleSettings() {
    return Object.entries(RULE_SETTINGS).flatMap(([ruleType, settings]) =>
      settings.map((setting) => ({
        ruleType,
        setting,
        key: `${ruleType}|${setting}`,
      })),
    );
  }

  createRule(d: any) {
    return this.prisma.schedulingRule.create({ data: this.ruleData(d) });
  }

  async updateRule(id: number, d: any) {
    const row = await this.prisma.schedulingRule.findUniqueOrThrow({
      where: { id },
    });
    return this.prisma.schedulingRule.update({
      where: { id },
      data: this.ruleData({ ...row, ...d }),
    });
  }

  removeRule(id: number) {
    return this.prisma.schedulingRule.delete({ where: { id } });
  }

  private ruleData(d: any) {
    this.scheduler.validateRules([
      { ruleType: d.ruleType, setting: d.setting, priority: 1 },
    ]);
    if (!(Number(d.priority) >= 1))
      throw new BadRequestException('Priority must be 1 or more.');
    return {
      priority: Number(d.priority),
      ruleType: d.ruleType,
      setting: d.setting,
      status: d.status === 'Inactive' ? 'Inactive' : 'Active',
      remarks: d.remarks || null,
    };
  }

  // ── Schedules ──────────────────────────────────────────────
  async schedules() {
    const rows = await this.prisma.productionSchedule.findMany({
      orderBy: { scheduleNo: 'desc' },
      include: {
        plant: { select: { id: true, unitCode: true, unitName: true } },
        _count: { select: { items: true } },
        items: {
          select: {
            conflicts: { where: { status: 'OPEN' }, select: { id: true } },
          },
        },
      },
    });
    return rows.map(({ items, ...s }) => ({
      ...s,
      itemCount: s._count.items,
      openConflicts: items.reduce((n, i) => n + i.conflicts.length, 0),
    }));
  }

  async nextScheduleNo() {
    return {
      scheduleNo: await this.conflicts.nextNo(
        'productionSchedule',
        'scheduleNo',
        'SCH',
      ),
    };
  }

  // Open operations in a plant that could go into a schedule: not finished,
  // not already in a confirmed schedule, and in or near the horizon.
  async schedulable(plantId: number, start: string, end: string) {
    if (!plantId || !start || !end) return [];
    const hStart = parseDay(start);
    const hEnd = new Date(parseDay(end).getTime() + 24 * H);
    const ops = await this.engine.openOperations({ plantId });
    const confirmed = await this.prisma.productionScheduleItem.findMany({
      where: {
        schedule: { status: 'CONFIRMED' },
        operationId: { in: ops.map((o) => o.id) },
      },
      select: { operationId: true, schedule: { select: { scheduleNo: true } } },
    });
    const inSchedule = new Map(
      confirmed.map((c) => [c.operationId, c.schedule.scheduleNo]),
    );
    // Planned to start in the horizon, or due by its end — what is due has to
    // be scheduled even if it was planned later.
    return ops
      .filter(
        (o) =>
          !inSchedule.has(o.id) &&
          (o.plannedStart < hEnd || o.due < hEnd) &&
          o.due >= hStart,
      )
      .map((o) => ({
        id: o.id,
        workOrderNo: o.workOrderNo,
        operationCode: o.operationCode,
        operationName: o.operationName,
        sequence: o.sequence,
        resourceCode: o.resourceCode,
        requiredHours: o.requiredHours,
        material: o.material,
        due: o.due,
      }));
  }

  // The wizard's Capacity & Material Check and Generate Schedule steps.
  preview(d: any) {
    return this.scheduler.run(this.runInput(d));
  }

  private runInput(d: any, excludeScheduleId?: number) {
    if (!d.plantId) throw new BadRequestException('Plant is required.');
    if (!trim(d.name))
      throw new BadRequestException('Schedule Name is required.');
    if (!d.startDate || !d.endDate)
      throw new BadRequestException(
        'Schedule Start and Schedule End are required.',
      );
    return {
      plantId: Number(d.plantId),
      method: d.method,
      start: String(d.startDate).slice(0, 10),
      end: String(d.endDate).slice(0, 10),
      rules: (d.rules ?? []).map((r: any) => ({
        ruleType: r.ruleType,
        setting: r.setting,
        priority: Number(r.priority) || 1,
      })) as Rule[],
      operationIds: (d.operationIds ?? []).map(Number),
      excludeScheduleId,
    };
  }

  // Generates and stores a schedule as a draft, then looks for conflicts.
  // A capacity overload or material warning has to be accepted explicitly
  // ("Generate Anyway").
  async createSchedule(d: any) {
    const input = this.runInput(d);
    const result = await this.scheduler.run(input);
    if (!result.items.length)
      throw new BadRequestException(
        'Nothing could be scheduled — see the reasons on the check step.',
      );
    const warn =
      result.capacity.some((c) => c.result === 'OVERLOAD') ||
      result.material.some((m) => m.result !== 'OK');
    if (warn && !d.force)
      throw new BadRequestException(
        'The check found overloads or material warnings — use Generate Anyway to keep them.',
      );

    const schedule = await unique('schedule', CODES, () =>
      this.prisma.$transaction(async (tx) => {
        const s = await tx.productionSchedule.create({
          data: {
            scheduleNo: await this.conflicts.nextNo(
              'productionSchedule',
              'scheduleNo',
              'SCH',
              tx,
            ),
            plantId: input.plantId,
            name: trim(d.name) as string,
            method: input.method,
            startDate: parseDay(input.start),
            endDate: parseDay(input.end),
            rules: input.rules as never,
            status: 'DRAFT',
            createdBy: d.createdBy ?? null,
          },
        });
        for (const [i, it] of result.items.entries()) {
          await tx.productionScheduleItem.create({
            data: {
              itemNo: await this.conflicts.nextNo(
                'productionScheduleItem',
                'itemNo',
                'SI',
                tx,
              ),
              scheduleId: s.id,
              operationId: it.operationId,
              resourceId: it.resourceId,
              startAt: it.start,
              endAt: it.end,
              requiredHours: it.requiredHours,
              quantity: it.quantity,
              sequence: i + 1,
            },
          });
        }
        return s;
      }),
    );
    await this.conflicts.detect(schedule.id);
    return { ...schedule, unscheduled: result.unscheduled };
  }

  async updateSchedule(id: number, d: any) {
    const s = await this.prisma.productionSchedule.findUniqueOrThrow({
      where: { id },
    });
    return this.prisma.productionSchedule.update({
      where: { id },
      data: { name: trim(d.name) || s.name },
    });
  }

  // Confirming makes the schedule the plan: its times go onto the work
  // orders' operations. Every conflict has to be resolved or ignored first,
  // and no operation may already be in another confirmed schedule.
  async changeScheduleStatus(id: number, status: string) {
    const s = await this.prisma.productionSchedule.findUniqueOrThrow({
      where: { id },
      include: {
        items: {
          select: {
            operationId: true,
            conflicts: { where: { status: 'OPEN' }, select: { id: true } },
          },
        },
      },
    });
    if (s.status === status)
      throw new BadRequestException(`${s.scheduleNo} is already ${status}.`);
    if (status === 'CONFIRMED') {
      if (s.status !== 'DRAFT')
        throw new BadRequestException(
          `Only a draft schedule can be confirmed.`,
        );
      const open = s.items.reduce((n, i) => n + i.conflicts.length, 0);
      if (open)
        throw new BadRequestException(
          `${open} conflict(s) still open — resolve or ignore them first.`,
        );
      const taken = await this.prisma.productionScheduleItem.findFirst({
        where: {
          schedule: { status: 'CONFIRMED', id: { not: id } },
          operationId: { in: s.items.map((i) => i.operationId) },
        },
        include: { schedule: { select: { scheduleNo: true } } },
      });
      if (taken)
        throw new BadRequestException(
          `Some of its operations are already in confirmed schedule ${taken.schedule.scheduleNo}.`,
        );
      await this.prisma.productionSchedule.update({
        where: { id },
        data: { status: 'CONFIRMED' },
      });
      await this.conflicts.writeBackIfConfirmed(id);
      return this.prisma.productionSchedule.findUnique({ where: { id } });
    }
    if (status === 'CANCELLED')
      return this.prisma.productionSchedule.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
    throw new BadRequestException(`Unknown status ${status}.`);
  }

  async removeSchedule(id: number) {
    const s = await this.prisma.productionSchedule.findUniqueOrThrow({
      where: { id },
    });
    if (s.status === 'CONFIRMED')
      throw new BadRequestException(
        `${s.scheduleNo} is confirmed — cancel it instead.`,
      );
    return this.prisma.productionSchedule.delete({ where: { id } });
  }

  async detect(id: number) {
    const found = await this.conflicts.detect(id);
    return { found: found.length };
  }

  async items(scheduleId?: number) {
    return this.prisma.productionScheduleItem.findMany({
      where: scheduleId ? { scheduleId } : undefined,
      orderBy: [{ scheduleId: 'desc' }, { startAt: 'asc' }],
      include: {
        schedule: { select: { id: true, scheduleNo: true, status: true } },
        resource: { select: { id: true, resourceCode: true } },
        operation: {
          select: {
            operationCode: true,
            operationName: true,
            workOrder: { select: { workOrderNo: true } },
          },
        },
      },
    });
  }

  // The schedule board for one day: each active resource by the hour, with
  // what is on it from draft and confirmed schedules. A warning marks an hour
  // where two operations overlap on one resource.
  async board(date?: string) {
    const day = date
      ? parseDay(date)
      : startOfDay(new Date((await this.engine.suggestedWindow()).from));
    const resources = await this.engine.activeResources();
    const cap = await this.engine.capacityMap(
      resources.map((r) => r.id),
      day,
      day,
    );
    const dayA = day.getTime();
    const items = await this.prisma.productionScheduleItem.findMany({
      where: {
        schedule: { status: { in: ['DRAFT', 'CONFIRMED'] } },
        startAt: { lt: new Date(dayA + 24 * H) },
        endAt: { gt: day },
      },
      include: {
        schedule: { select: { scheduleNo: true, status: true } },
        operation: {
          select: {
            operationCode: true,
            workOrder: { select: { workOrderNo: true } },
          },
        },
      },
    });
    let first = 24;
    let last = 0;
    for (const r of resources) {
      for (const [a, b] of cap.get(r.id)!.get(dayKey(day))!.windows) {
        first = Math.min(first, new Date(a).getHours());
        last = Math.max(last, Math.ceil((b - dayA) / H));
      }
    }
    if (first >= last) [first, last] = [8, 17];
    const hours = Array.from({ length: last - first }, (_, i) => first + i);
    const rows = resources.map((r) => {
      const windows = cap.get(r.id)!.get(dayKey(day))!.windows;
      const cells = hours.map((h) => {
        const a = dayA + h * H;
        const b = a + H;
        const here = items.filter(
          (i) =>
            i.resourceId === r.id &&
            i.startAt.getTime() < b &&
            i.endAt.getTime() > a,
        );
        const working = windows.some(([x, y]) => x < b && a < y);
        return {
          hour: h,
          working,
          items: here.map((i) => ({
            label: `${i.operation.workOrder.workOrderNo} / ${i.operation.operationCode}`,
            schedule: i.schedule.scheduleNo,
            status: i.schedule.status,
          })),
          // Only two operations genuinely running at once is a warning; work
          // spanning a break or the night is normal and shows as off-shift.
          warning: here.some((x, i) =>
            here.some(
              (y, j) => j > i && x.startAt < y.endAt && y.startAt < x.endAt,
            ),
          ),
        };
      });
      return { resourceId: r.id, resourceCode: r.resourceCode, cells };
    });
    return { date: dayKey(day), hours, rows };
  }

  // ── Conflicts & history ────────────────────────────────────
  async conflictList() {
    const rows = await this.prisma.scheduleConflict.findMany({
      orderBy: [{ status: 'asc' }, { conflictNo: 'desc' }],
      include: {
        item: {
          select: {
            id: true,
            itemNo: true,
            startAt: true,
            endAt: true,
            requiredHours: true,
            quantity: true,
            schedule: { select: { id: true, scheduleNo: true, status: true } },
            resource: { select: { id: true, resourceCode: true } },
            operation: {
              select: {
                operationCode: true,
                operationName: true,
                workOrder: { select: { workOrderNo: true } },
              },
            },
          },
        },
      },
    });
    return rows.map((c) => ({
      ...c,
      itemLabel: `${c.item.operation.workOrder.workOrderNo} / ${c.item.operation.operationCode}`,
    }));
  }

  history() {
    return this.prisma.scheduleRescheduleHistory.findMany({
      orderBy: { changedAt: 'desc' },
      take: 500,
    });
  }
}
