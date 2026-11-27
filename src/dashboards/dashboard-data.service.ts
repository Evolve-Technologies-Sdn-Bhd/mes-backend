import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ReportsService } from '../reports/reports.service';

// What a dashboard chart can be built from. Each source loads flat rows for a
// period — a date, some text fields to group by, some numbers to add up — and
// one generic query groups, splits, filters and totals them. Adding a source
// is adding an entry here; the chart builder lists whatever is here.

type Row = { date: Date | null; [k: string]: unknown };
type Range = { from: Date; to: Date } | null;
type Dim = { key: string; label: string };
// `better`: which way is good news, for colouring a change (none = neutral).
type Measure = { key: string; label: string; agg: 'count' | 'sum' | 'avg'; field?: string; unit?: string; better?: 'up' | 'down' };
type Source = {
  key: string;
  label: string;
  group: string;
  description: string;
  dateLabel: string;
  dims: Dim[];
  measures: Measure[];
  load: (r: Range) => Promise<Row[]>;
};

export type ChartQuery = {
  source: string;
  measure?: string;
  groupBy?: string | null;
  splitBy?: string | null;
  interval?: 'auto' | 'day' | 'week' | 'month';
  range?: string | { from?: string; to?: string };
  filters?: { dim: string; values: string[] }[];
  limit?: number;
  sort?: 'value' | 'label';
  compare?: boolean;
};

const NONE = '(blank)';
const OTHER = 'Other';
// IN_PROGRESS → In Progress; WO_CREATED → WO Created
const ACRONYMS = new Set(['WO', 'PM', 'QA', 'QC', 'MR', 'NCR', 'OK']);
const words = (s: unknown) =>
  s === null || s === undefined || s === ''
    ? null
    : String(s).split('_').map((w) => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(' ');
const n = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, k: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
const between = (r: Range) => (r ? { gte: r.from, lte: r.to } : undefined);
const bucket = (m: Map<string, Row[]>, k: string, r: Row) => {
  const list = m.get(k);
  if (list) list.push(r);
  else m.set(k, [r]);
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// The periods a chart can cover, by key.
export const RANGES: { key: string; label: string }[] = [
  { key: 'd7', label: 'Last 7 days' },
  { key: 'd30', label: 'Last 30 days' },
  { key: 'd90', label: 'Last 90 days' },
  { key: 'mtd', label: 'This month' },
  { key: 'lm', label: 'Last month' },
  { key: 'ytd', label: 'This year' },
  { key: 'y1', label: 'Last 12 months' },
  { key: 'all', label: 'All time' },
];

export function resolveRange(range: ChartQuery['range'], now = new Date()): Range {
  const today = midnight(now);
  const end = new Date(today.getTime() + 86400000 - 1);
  if (range && typeof range === 'object') {
    const from = range.from ? new Date(`${range.from}T00:00:00`) : null;
    const to = range.to ? new Date(`${range.to}T23:59:59.999`) : end;
    if (!from || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('The date range is not valid.');
    if (from > to) throw new BadRequestException('The start date is after the end date.');
    return { from, to };
  }
  switch (range ?? 'd30') {
    case 'd7': return { from: addDays(today, -6), to: end };
    case 'd30': return { from: addDays(today, -29), to: end };
    case 'd90': return { from: addDays(today, -89), to: end };
    case 'mtd': return { from: new Date(today.getFullYear(), today.getMonth(), 1), to: end };
    case 'lm': return { from: new Date(today.getFullYear(), today.getMonth() - 1, 1), to: new Date(new Date(today.getFullYear(), today.getMonth(), 1).getTime() - 1) };
    case 'ytd': return { from: new Date(today.getFullYear(), 0, 1), to: end };
    case 'y1': return { from: new Date(today.getFullYear(), today.getMonth() - 11, 1), to: end };
    case 'all': return null;
    default: throw new BadRequestException('Unknown period.');
  }
}

@Injectable()
export class DashboardDataService {
  constructor(
    private prisma: PrismaService,
    private reports: ReportsService,
  ) {}

  private readonly sources: Source[] = [
    // ── Production ─────────────────────────────────────────────
    {
      key: 'production-output',
      label: 'Production output',
      group: 'Production',
      description: 'Quantities posted from the operator terminal, net of reversals and corrections.',
      dateLabel: 'Posted',
      dims: [
        { key: 'line', label: 'Line' }, { key: 'plant', label: 'Plant' }, { key: 'workCenter', label: 'Work center' },
        { key: 'product', label: 'Product' }, { key: 'workOrder', label: 'Work order' }, { key: 'shift', label: 'Shift' }, { key: 'status', label: 'Status' },
      ],
      measures: [
        { key: 'good', label: 'Good quantity', agg: 'sum', field: 'goodQty', better: 'up' },
        { key: 'total', label: 'Total output', agg: 'sum', field: 'totalOutput', better: 'up' },
        { key: 'reject', label: 'Reject quantity', agg: 'sum', field: 'rejectQty', better: 'down' },
        { key: 'scrap', label: 'Scrap quantity', agg: 'sum', field: 'scrapQty', better: 'down' },
        { key: 'count', label: 'Number of postings', agg: 'count' },
      ],
      load: async (r) => {
        const rows = await this.reports.productionOutput(r ? { from: ymd(r.from), to: ymd(r.to) } : {});
        return rows.map((x) => ({
          date: x.postedAt, line: x.lineName ?? x.line, plant: x.plantName ?? x.plant, workCenter: x.workCenter, product: x.productName,
          workOrder: x.woNo, shift: x.shift, status: x.status, goodQty: x.goodQty, totalOutput: x.totalOutput, rejectQty: x.rejectQty, scrapQty: x.scrapQty,
        }));
      },
    },
    {
      key: 'work-orders',
      label: 'Work orders',
      group: 'Production',
      description: "Planning's work orders, dated by their planned start.",
      dateLabel: 'Planned start',
      dims: [
        { key: 'status', label: 'Status' }, { key: 'priority', label: 'Priority' }, { key: 'type', label: 'Type' },
        { key: 'product', label: 'Product' }, { key: 'line', label: 'Line' }, { key: 'plant', label: 'Plant' },
      ],
      measures: [
        { key: 'count', label: 'Number of work orders', agg: 'count' },
        { key: 'qty', label: 'Planned quantity', agg: 'sum', field: 'plannedQty' },
      ],
      load: async (r) => {
        const rows = await this.prisma.plannedWorkOrder.findMany({
          where: { plannedStart: between(r) },
          select: {
            plannedStart: true, status: true, priority: true, workOrderType: true, plannedQty: true,
            product: { select: { productName: true } }, line: { select: { unitName: true } }, plant: { select: { unitName: true } },
          },
        });
        return rows.map((w) => ({
          date: w.plannedStart, status: w.status, priority: w.priority, type: w.workOrderType, product: w.product?.productName,
          line: w.line?.unitName, plant: w.plant?.unitName, plannedQty: n(w.plannedQty),
        }));
      },
    },
    {
      key: 'production-orders',
      label: 'Production orders',
      group: 'Production',
      description: 'Production orders, dated by their requested start.',
      dateLabel: 'Requested start',
      dims: [{ key: 'status', label: 'Status' }, { key: 'priority', label: 'Priority' }, { key: 'type', label: 'Type' }, { key: 'product', label: 'Product' }],
      measures: [
        { key: 'count', label: 'Number of orders', agg: 'count' },
        { key: 'qty', label: 'Planned quantity', agg: 'sum', field: 'plannedQty' },
      ],
      load: async (r) => {
        const rows = await this.prisma.productionOrder.findMany({
          where: { requestedStart: between(r) },
          select: { requestedStart: true, status: true, priority: true, orderType: true, plannedQty: true, product: { select: { productName: true } } },
        });
        return rows.map((o) => ({ date: o.requestedStart, status: o.status, priority: o.priority, type: o.orderType, product: o.product?.productName, plannedQty: n(o.plannedQty) }));
      },
    },
    {
      key: 'production-exceptions',
      label: 'Production exceptions',
      group: 'Production',
      description: 'Downtime, shortages, deviations, holds and missed targets raised during production.',
      dateLabel: 'Detected',
      dims: [
        { key: 'exceptionType', label: 'Exception type' }, { key: 'severity', label: 'Severity' }, { key: 'status', label: 'Status' },
        { key: 'sourceType', label: 'Raised from' }, { key: 'rootCause', label: 'Root cause' }, { key: 'impact', label: 'Impact' }, { key: 'line', label: 'Line' },
      ],
      measures: [
        { key: 'count', label: 'Number of exceptions', agg: 'count', better: 'down' },
        { key: 'resolution', label: 'Average time to resolve', agg: 'avg', field: 'resolutionMinutes', unit: ' min', better: 'down' },
      ],
      load: async (r) => {
        const rows = await this.reports.productionException(r ? { from: ymd(r.from), to: ymd(r.to) } : {});
        return rows.map((x) => ({
          date: x.detectedAt, exceptionType: x.exceptionType, severity: x.severity, status: x.status, sourceType: x.sourceType,
          rootCause: x.rootCause, impact: x.impact, line: x.line, resolutionMinutes: x.resolutionMinutes,
        }));
      },
    },
    // ── Quality ────────────────────────────────────────────────
    {
      key: 'rejects',
      label: 'Rejects',
      group: 'Quality',
      description: 'Rejected units recorded by inspectors.',
      dateLabel: 'Recorded',
      dims: [{ key: 'reason', label: 'Reason' }, { key: 'product', label: 'Product' }, { key: 'machine', label: 'Machine' }, { key: 'status', label: 'Status' }],
      measures: [
        { key: 'qty', label: 'Reject quantity', agg: 'sum', field: 'quantity', better: 'down' },
        { key: 'count', label: 'Number of records', agg: 'count', better: 'down' },
      ],
      load: async (r) => {
        const rows = await this.prisma.rejectRecord.findMany({
          where: { recordedAt: between(r) },
          select: { recordedAt: true, reason: true, productName: true, status: true, quantity: true, machine: { select: { equipmentName: true } } },
        });
        return rows.map((x) => ({ date: x.recordedAt, reason: x.reason, product: x.productName, machine: x.machine?.equipmentName, status: x.status, quantity: x.quantity }));
      },
    },
    {
      key: 'scraps',
      label: 'Scrap',
      group: 'Quality',
      description: 'Scrapped units recorded by inspectors.',
      dateLabel: 'Recorded',
      dims: [{ key: 'reason', label: 'Reason' }, { key: 'product', label: 'Product' }, { key: 'step', label: 'Process step' }, { key: 'status', label: 'Status' }],
      measures: [
        { key: 'qty', label: 'Scrap quantity', agg: 'sum', field: 'quantity', better: 'down' },
        { key: 'count', label: 'Number of records', agg: 'count', better: 'down' },
      ],
      load: async (r) => {
        const rows = await this.prisma.scrapRecord.findMany({
          where: { recordedAt: between(r) },
          select: { recordedAt: true, reason: true, productName: true, processStep: true, status: true, quantity: true },
        });
        return rows.map((x) => ({ date: x.recordedAt, reason: x.reason, product: x.productName, step: x.processStep, status: x.status, quantity: x.quantity }));
      },
    },
    // ── Maintenance ────────────────────────────────────────────
    {
      key: 'downtime',
      label: 'Downtime',
      group: 'Maintenance',
      description: 'Machine stoppages. One still running counts up to now.',
      dateLabel: 'Started',
      dims: [{ key: 'machine', label: 'Machine' }, { key: 'category', label: 'Category' }, { key: 'state', label: 'Still down?' }],
      measures: [
        { key: 'minutes', label: 'Minutes down', agg: 'sum', field: 'minutes', unit: ' min', better: 'down' },
        { key: 'count', label: 'Number of stoppages', agg: 'count', better: 'down' },
        { key: 'avg', label: 'Average stoppage', agg: 'avg', field: 'minutes', unit: ' min', better: 'down' },
      ],
      load: async (r) => {
        const rows = await this.prisma.downtimeEvent.findMany({
          where: { startTime: between(r) },
          select: { startTime: true, endTime: true, category: true, machine: { select: { equipmentName: true } } },
        });
        const now = Date.now();
        return rows.map((d) => ({
          date: d.startTime, machine: d.machine?.equipmentName, category: d.category, state: d.endTime ? 'Resolved' : 'Still down',
          minutes: r2(Math.max(0, (d.endTime?.getTime() ?? now) - d.startTime.getTime()) / 60000),
        }));
      },
    },
    {
      key: 'maintenance-requests',
      label: 'Maintenance requests',
      group: 'Maintenance',
      description: 'Repair and service requests, dated when raised.',
      dateLabel: 'Requested',
      dims: [{ key: 'status', label: 'Status' }, { key: 'type', label: 'Request type' }, { key: 'source', label: 'Raised from' }, { key: 'asset', label: 'Asset' }],
      measures: [{ key: 'count', label: 'Number of requests', agg: 'count', better: 'down' }],
      load: async (r) => {
        const rows = await this.prisma.maintenanceRequest.findMany({ where: { requestedAt: between(r) }, select: { requestedAt: true, status: true, requestType: true, sourceType: true, assetId: true } });
        const assets = await this.assetNames(rows.map((x) => x.assetId));
        return rows.map((x) => ({ date: x.requestedAt, status: words(x.status), type: words(x.requestType), source: words(x.sourceType), asset: x.assetId ? assets.get(x.assetId) : null }));
      },
    },
    {
      key: 'maintenance-work-orders',
      label: 'Maintenance work orders',
      group: 'Maintenance',
      description: 'Corrective and preventive work orders, dated by their planned start.',
      dateLabel: 'Planned start',
      dims: [{ key: 'status', label: 'Status' }, { key: 'type', label: 'Type' }, { key: 'priority', label: 'Priority' }, { key: 'asset', label: 'Asset' }, { key: 'source', label: 'Raised from' }],
      measures: [{ key: 'count', label: 'Number of work orders', agg: 'count' }],
      load: async (r) => {
        const rows = await this.prisma.maintenanceWorkOrder.findMany({ where: { plannedStart: between(r) }, select: { plannedStart: true, status: true, woType: true, priority: true, assetId: true, sourceType: true } });
        const assets = await this.assetNames(rows.map((x) => x.assetId));
        return rows.map((x) => ({ date: x.plannedStart, status: words(x.status), type: words(x.woType), priority: words(x.priority), asset: assets.get(x.assetId), source: words(x.sourceType) }));
      },
    },
    {
      key: 'calibration',
      label: 'Calibration records',
      group: 'Maintenance',
      description: 'Calibrations carried out, dated by calibration date.',
      dateLabel: 'Calibrated',
      dims: [{ key: 'result', label: 'Result' }, { key: 'status', label: 'Status' }, { key: 'service', label: 'Service type' }, { key: 'asset', label: 'Asset' }],
      measures: [{ key: 'count', label: 'Number of calibrations', agg: 'count' }],
      load: async (r) => {
        const rows = await this.prisma.calRecord.findMany({ where: { calibrationDate: between(r) }, select: { calibrationDate: true, technicalResult: true, status: true, serviceType: true, assetId: true } });
        const assets = await this.assetNames(rows.map((x) => x.assetId));
        return rows.map((x) => ({ date: x.calibrationDate, result: words(x.technicalResult), status: words(x.status), service: words(x.serviceType), asset: assets.get(x.assetId) }));
      },
    },
    // ── Materials ──────────────────────────────────────────────
    {
      key: 'requisitions',
      label: 'Material requisitions',
      group: 'Materials',
      description: 'Requests for material from the store, dated when requested.',
      dateLabel: 'Requested',
      dims: [{ key: 'status', label: 'Status' }, { key: 'department', label: 'Department' }, { key: 'requester', label: 'Requested by' }],
      measures: [{ key: 'count', label: 'Number of requisitions', agg: 'count' }],
      load: async (r) => {
        const rows = await this.prisma.materialRequisition.findMany({
          where: { requestedDate: between(r) },
          select: { requestedDate: true, status: true, department: { select: { departmentName: true } }, requestedBy: { select: { fullName: true } } },
        });
        return rows.map((x) => ({ date: x.requestedDate, status: x.status, department: x.department?.departmentName, requester: x.requestedBy?.fullName }));
      },
    },
  ];

  private async assetNames(ids: (number | null)[]) {
    const want = [...new Set(ids.filter((id): id is number => !!id))];
    if (!want.length) return new Map<number, string>();
    const rows = await this.prisma.equipment.findMany({ where: { id: { in: want } }, select: { id: true, equipmentName: true } });
    return new Map(rows.map((e) => [e.id, e.equipmentName]));
  }

  private source(key: string) {
    const s = this.sources.find((x) => x.key === key);
    if (!s) throw new NotFoundException('That data source does not exist.');
    return s;
  }

  // What the chart builder offers.
  catalog() {
    return {
      ranges: RANGES,
      sources: this.sources.map(({ load, ...s }) => s),
    };
  }

  // True when the source, measure and fields named all exist. Used to check a
  // dashboard's charts before they are saved.
  check(w: { source?: unknown; measure?: unknown; groupBy?: unknown; splitBy?: unknown }) {
    const s = this.sources.find((x) => x.key === w.source);
    if (!s) return 'its data source does not exist';
    if (w.measure && !s.measures.some((m) => m.key === w.measure)) return 'its measure does not exist';
    const dim = (k: unknown) => !k || k === 'date' || s.dims.some((d) => d.key === k);
    if (!dim(w.groupBy)) return 'its "group by" field does not exist';
    if (!dim(w.splitBy) || w.splitBy === 'date') return 'its "split by" field does not exist';
    return null;
  }

  // The values a field takes over the period, for the builder's filter.
  async values(q: { source: string; dim: string; range?: ChartQuery['range'] }) {
    const s = this.source(q.source);
    if (!s.dims.some((d) => d.key === q.dim)) throw new BadRequestException('That field does not exist.');
    const rows = await s.load(resolveRange(q.range ?? 'all'));
    const seen = new Map<string, number>();
    for (const r of rows) {
      const v = (r[q.dim] as string | null) ?? NONE;
      seen.set(v, (seen.get(v) ?? 0) + 1);
    }
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
  }

  async query(q: ChartQuery) {
    const s = this.source(q.source);
    const m = s.measures.find((x) => x.key === q.measure) ?? s.measures[0];
    const range = resolveRange(q.range);
    const groupBy = q.groupBy && q.groupBy !== 'none' ? q.groupBy : null;
    const splitBy = q.splitBy && q.splitBy !== 'none' && q.splitBy !== groupBy ? q.splitBy : null;
    const bad = this.check({ source: s.key, measure: m.key, groupBy, splitBy });
    if (bad) throw new BadRequestException(`This chart cannot be drawn: ${bad}.`);

    const filters = (q.filters ?? []).filter((f) => f && s.dims.some((d) => d.key === f.dim) && Array.isArray(f.values) && f.values.length);
    const keep = (r: Row) => filters.every((f) => f.values.includes(((r[f.dim] as string | null) ?? NONE) as string));
    const inRange = (r: Row) => !range || (!!r.date && r.date >= range.from && r.date <= range.to);
    const rows = (await s.load(range)).filter((r) => inRange(r) && keep(r));

    const value = (list: Row[]) => {
      if (m.agg === 'count') return list.length;
      const nums = list.map((r) => n(r[m.field!]));
      if (m.agg === 'avg') {
        const real = list.filter((r) => r[m.field!] !== null && r[m.field!] !== undefined);
        return real.length ? r2(real.reduce((t, r) => t + n(r[m.field!]), 0) / real.length) : 0;
      }
      return r2(nums.reduce((t, v) => t + v, 0));
    };
    const text = (r: Row, k: string) => ((r[k] as string | null) || NONE) as string;

    // Categories: periods when grouped by date, else the field's values.
    let categories: string[] = [];
    let keyOf: (r: Row) => string = () => 'all';
    let interval: 'day' | 'week' | 'month' | null = null;
    // Kept for lining the period before up against this one.
    let periodStart: ((d: Date) => Date) | null = null;
    let periodNext: ((d: Date) => Date) | null = null;
    let periodLabel: ((d: Date) => string) | null = null;
    if (groupBy === 'date') {
      const dates = rows.map((r) => r.date).filter((d): d is Date => !!d);
      const from = range?.from ?? (dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : midnight(new Date()));
      const to = range?.to ?? new Date();
      const days = (to.getTime() - from.getTime()) / 86400000;
      interval = q.interval && q.interval !== 'auto' ? q.interval : days <= 31 ? 'day' : days <= 190 ? 'week' : 'month';
      const start = (d: Date) => {
        if (interval === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
        if (interval === 'week') return addDays(midnight(d), -((d.getDay() + 6) % 7));
        return midnight(d);
      };
      const next = (d: Date) => (interval === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : addDays(d, interval === 'week' ? 7 : 1));
      const label = (d: Date) =>
        interval === 'month' ? d.toLocaleString('en-GB', { month: 'short', year: 'numeric' }) : d.toLocaleString('en-GB', { day: 'numeric', month: 'short' });
      [periodStart, periodNext, periodLabel] = [start, next, label];
      const labels = new Map<string, string>();
      for (let d = start(from), k = 0; d <= to && k < 400; d = next(d), k++) labels.set(ymd(d), label(d));
      categories = [...labels.values()];
      keyOf = (r) => (r.date ? labels.get(ymd(start(r.date))) ?? '' : '');
    } else if (groupBy) {
      keyOf = (r) => text(r, groupBy);
      const totals = new Map<string, Row[]>();
      for (const r of rows) bucket(totals, keyOf(r), r);
      categories = [...totals.keys()];
      if (q.sort === 'label') categories.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      else categories.sort((a, b) => value(totals.get(b)!) - value(totals.get(a)!));
      // The rest folded into "Other", so a long tail stays readable.
      const limit = Math.min(Math.max(Number(q.limit) || 12, 1), 50);
      if (categories.length > limit) {
        const shown = new Set(categories.slice(0, limit - 1));
        categories = [...categories.slice(0, limit - 1), OTHER];
        const base = keyOf;
        keyOf = (r) => (shown.has(base(r)) ? base(r) : OTHER);
      }
    }

    // Series: one per split value (the biggest eight, then "Other"), or one.
    let splits: string[] = [m.label];
    let splitOf: (r: Row) => string = () => m.label;
    if (splitBy) {
      const by = new Map<string, Row[]>();
      for (const r of rows) bucket(by, text(r, splitBy), r);
      splits = [...by.keys()].sort((a, b) => value(by.get(b)!) - value(by.get(a)!));
      splitOf = (r) => text(r, splitBy);
      if (splits.length > 8) {
        const shown = new Set(splits.slice(0, 7));
        splits = [...splits.slice(0, 7), OTHER];
        splitOf = (r) => (shown.has(text(r, splitBy)) ? text(r, splitBy) : OTHER);
      }
    }

    const cell = new Map<string, Row[]>();
    for (const r of rows) bucket(cell, `${splitOf(r)}\u0000${keyOf(r)}`, r);
    const series = splits.map((name) => ({
      name,
      data: (groupBy ? categories : ['all']).map((c) => value(cell.get(`${name}\u0000${c}`) ?? [])),
    }));

    // The same length of time just before: its total, for the change, and
    // over time it is drawn point for point against this period.
    let previous: number | null = null;
    let previousSeries: { name: string; categories: string[]; data: number[] } | null = null;
    if (q.compare && range) {
      const span = range.to.getTime() - range.from.getTime();
      const prev = { from: new Date(range.from.getTime() - span - 1), to: new Date(range.from.getTime() - 1) };
      const before = (await s.load(prev)).filter((r) => !!r.date && r.date >= prev.from && r.date <= prev.to && keep(r));
      previous = value(before);
      if (groupBy === 'date' && !splitBy && periodStart && periodNext && periodLabel) {
        const at = new Map<string, number>();
        const names: string[] = [];
        for (let d = periodStart(prev.from), k = 0; k < categories.length; d = periodNext(d), k++) {
          at.set(ymd(d), k);
          names.push(periodLabel(d));
        }
        const slots: Row[][] = categories.map(() => []);
        for (const r of before) {
          const k = at.get(ymd(periodStart(r.date!)));
          if (k !== undefined) slots[k].push(r);
        }
        previousSeries = { name: 'Previous period', categories: names, data: slots.map(value) };
      }
    }

    return {
      source: { key: s.key, label: s.label, dateLabel: s.dateLabel },
      measure: { key: m.key, label: m.label, unit: m.unit ?? '', better: m.better ?? null },
      groupBy: groupBy ? (groupBy === 'date' ? { key: 'date', label: s.dateLabel } : s.dims.find((d) => d.key === groupBy)) : null,
      splitBy: splitBy ? s.dims.find((d) => d.key === splitBy) : null,
      interval,
      range: range ? { from: range.from.toISOString(), to: range.to.toISOString() } : null,
      categories,
      series,
      total: value(rows),
      previous,
      previousSeries,
      rowCount: rows.length,
    };
  }
}
