import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ExecutionService } from '../terminal/execution.service';
import * as V from './reports.options';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const p2 = (n: number) => String(n).padStart(2, '0');
const pad = (n: number, width = 5) => String(n).padStart(width, '0');
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (part: number, whole: number) => (whole > 0 ? r2((part / whole) * 100) : null);
const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const has = (value: string | null | undefined, needle: string | null) => !needle || (value ?? '').toLowerCase().includes(needle.toLowerCase());
// Local calendar day, the way the plant reads it.
const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const days = (from: Date, to: Date) => Math.floor((midnight(to).getTime() - midnight(from).getTime()) / DAY);
const shiftOf = (d: Date | null | undefined) => {
  if (!d) return null;
  const h = d.getHours();
  return V.SHIFTS.find((s) => (s.from < s.to ? h >= s.from && h < s.to : h >= s.from || h < s.to))?.code ?? null;
};
const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

export type Filters = {
  from?: string; to?: string; dateMode?: string;
  plantId?: number; lineId?: number; workCenterId?: number; productId?: number; categoryId?: number;
  workOrder?: string; productionOrder?: string; lot?: string;
  varianceType?: string; poStatus?: string; woStatus?: string; completionStatus?: string; delayReason?: string;
  adjustmentType?: string; reasonCode?: string; scope?: string; exceptionType?: string; rootCause?: string; impact?: string;
};
type Range = { from: Date; to: Date };
type Row = Record<string, any>;

const woInclude = {
  productionOrder: { select: { id: true, orderNo: true, status: true } },
  product: { select: { id: true, productCode: true, productName: true, categoryId: true, category: { select: { categoryName: true } } } },
  uom: { select: { uomCode: true } },
  operations: { select: { id: true, sequence: true, operationName: true, plannedQty: true }, orderBy: { sequence: 'asc' as const } },
  assignments: { select: { operationId: true, orgUnitId: true } },
  terminalJobs: {
    include: {
      terminal: { select: { workCenterId: true } },
      sessions: { include: { reversals: { orderBy: { id: 'asc' as const } }, confirmation: true, wipUnits: { select: { lotNo: true }, orderBy: { id: 'asc' as const } } }, orderBy: { scanIn: 'asc' as const } },
      events: { orderBy: { id: 'asc' as const } },
    },
  },
};
type Wo = Prisma.PlannedWorkOrderGetPayload<{ include: typeof woInclude }>;
type Job = Wo['terminalJobs'][number];
type Session = Job['sessions'][number];

// The report groups and their reports. Generating checks the key against this.
const REPORTS: Record<string, { group: string; name: string }> = {
  'production-output': { group: 'production-output', name: 'Production Output Report' },
  'target-variance': { group: 'production-output', name: 'Production Target & Variance Report' },
  'order-progress': { group: 'production-output', name: 'Production Order & Work Order Progress Report' },
  'completion-delay': { group: 'production-output', name: 'Production Completion & Delay Report' },
  'reversal-correction': { group: 'production-output', name: 'Production Reversal & Correction Report' },
  'production-exception': { group: 'production-output', name: 'Production Exception Report' },
};

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private execution: ExecutionService,
  ) {}

  // ── The organisation, read by unit type ────────────────────

  private async org() {
    const units = await this.prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, unitName: true, parentId: true, status: true, type: { select: { typeName: true } } } });
    const byId = new Map(units.map((u) => [u.id, u]));
    const kind = (u: (typeof units)[number]) => {
      const t = u.type.typeName.toLowerCase();
      return t.includes('plant') ? 'plant' : t.includes('line') ? 'line' : t.includes('work cent') ? 'workCenter' : t.includes('company') ? 'company' : 'other';
    };
    // The nearest unit of a kind at or above this one.
    const up = (id: number | null | undefined, k: string) => {
      for (let u = id ? byId.get(id) : undefined; u; u = u.parentId ? byId.get(u.parentId) : undefined) if (kind(u) === k) return u;
      return undefined;
    };
    const name = (id: number | null | undefined) => (id ? byId.get(id)?.unitName ?? null : null);
    const code = (id: number | null | undefined) => (id ? byId.get(id)?.unitCode ?? null : null);
    return { units, byId, kind, up, name, code };
  }

  async options() {
    const [o, products, categories] = await Promise.all([
      this.org(),
      this.prisma.product.findMany({ select: { id: true, productCode: true, productName: true, categoryId: true }, orderBy: { productCode: 'asc' } }),
      this.prisma.productCategory.findMany({ select: { id: true, categoryName: true }, orderBy: { categoryName: 'asc' } }),
    ]);
    const of = (k: string) => o.units.filter((u) => o.kind(u) === k).sort((a, b) => a.unitCode.localeCompare(b.unitCode));
    return {
      plants: of('plant').map((u) => ({ value: u.id, label: `${u.unitCode} ${u.unitName}`, name: u.unitName })),
      lines: of('line').map((u) => ({ value: u.id, label: `${u.unitCode} ${u.unitName}`, name: u.unitName, plantId: o.up(u.id, 'plant')?.id ?? null })),
      workCenters: of('workCenter').map((u) => ({ value: u.id, label: `${u.unitCode} ${u.unitName}`, name: u.unitName, lineId: o.up(u.id, 'line')?.id ?? null, plantId: o.up(u.id, 'plant')?.id ?? null })),
      products: products.map((p) => ({ value: p.id, label: `${p.productCode} ${p.productName}`, categoryId: p.categoryId })),
      categories: categories.map((c) => ({ value: c.id, label: c.categoryName })),
      reasonCodes: await this.reasonCodes(),
    };
  }

  private async reasonCodes() {
    const [a, b, c] = await Promise.all([
      this.prisma.outputReversal.findMany({ select: { reason: true }, distinct: ['reason'] }),
      this.prisma.materialReversal.findMany({ select: { reason: true }, distinct: ['reason'] }),
      this.prisma.executionCorrection.findMany({ select: { reason: true }, distinct: ['reason'] }),
    ]);
    return [...new Set([...a, ...b, ...c].map((r) => r.reason))].sort();
  }

  // ── Shared loading and filtering ───────────────────────────

  private range(f: Filters): Range {
    const from = text(f.from) ? new Date(`${f.from}T00:00:00`) : new Date(2000, 0, 1);
    const to = text(f.to) ? new Date(`${f.to}T23:59:59.999`) : new Date(2100, 0, 1);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new BadRequestException('The date range is not valid.');
    if (from > to) throw new BadRequestException('The start date is after the end date.');
    return { from, to };
  }
  private inRange = (d: Date | null | undefined, r: Range) => !!d && d >= r.from && d <= r.to;

  private async load() {
    const [wos, o, corrections] = await Promise.all([
      this.prisma.plannedWorkOrder.findMany({ include: woInclude, orderBy: { id: 'asc' } }),
      this.org(),
      this.prisma.executionCorrection.findMany({ orderBy: { id: 'asc' } }),
    ]);
    return { wos, o, corrections };
  }
  private finalOp = (w: Wo) => w.operations[w.operations.length - 1];
  private applied = (s: Session) => s.reversals.filter((r) => r.status === 'APPLIED').reduce((n, r) => n + Number(r.qty), 0);
  private postedAt = (s: Session) => s.scanOut ?? s.scanIn;

  // The work centres a work order ran or was planned on.
  private workCenters(w: Wo, operationId?: number) {
    const fromJobs = w.terminalJobs.filter((j) => !operationId || j.operationId === operationId).map((j) => j.terminal.workCenterId).filter((x): x is number => !!x);
    const planned = w.assignments.filter((a) => !operationId || a.operationId === operationId).map((a) => a.orgUnitId).filter((x): x is number => !!x);
    return [...new Set(fromJobs.length ? fromJobs : planned)];
  }

  // Filters that look at the work order itself.
  private woMatches(w: Wo, f: Filters, o: Awaited<ReturnType<ReportsService['org']>>) {
    if (num(f.plantId) && w.plantId !== Number(f.plantId)) return false;
    if (num(f.lineId) && w.lineId !== Number(f.lineId)) return false;
    if (num(f.productId) && w.productId !== Number(f.productId)) return false;
    if (num(f.categoryId) && w.product.categoryId !== Number(f.categoryId)) return false;
    if (!has(w.workOrderNo, text(f.workOrder))) return false;
    if (!has(w.productionOrder.orderNo, text(f.productionOrder))) return false;
    if (num(f.workCenterId)) {
      const wcs = this.workCenters(w);
      if (!wcs.some((id) => id === Number(f.workCenterId) || o.up(id, 'workCenter')?.id === Number(f.workCenterId))) return false;
    }
    return true;
  }

  private woBase(w: Wo, o: Awaited<ReturnType<ReportsService['org']>>, operationId?: number) {
    const wcs = this.workCenters(w, operationId);
    return {
      plant: o.code(w.plantId), plantName: o.name(w.plantId), line: o.code(w.lineId), lineName: o.name(w.lineId),
      workCenter: wcs.map((id) => o.code(id)).join(', ') || null,
      poNo: w.productionOrder.orderNo, woNo: w.workOrderNo,
      productCode: w.product.productCode, productName: w.product.productName, category: w.product.category?.categoryName ?? null,
      uom: w.uom?.uomCode ?? null,
    };
  }

  // Corrections to a job's good quantity, as deltas dated when made.
  private goodCorrections(corrections: { recordRef: string; entity: string; field: string; recordedValue: string; correctedValue: string; createdAt: Date; reason: string }[], jobId: number, field = 'goodQty') {
    return corrections
      .filter((c) => c.entity === 'quantity' && c.recordRef === `QTY-${pad(jobId)}` && c.field === field && num(c.correctedValue) !== null)
      .map((c) => ({ at: c.createdAt, delta: Number(c.correctedValue) - (num(c.recordedValue) ?? 0), reason: c.reason }));
  }

  // What a work order has finished: good output of its last operation, net of
  // applied reversals and corrections, and when that operation last finished.
  private progress(w: Wo, corrections: Parameters<ReportsService['goodCorrections']>[0]) {
    const last = this.finalOp(w);
    const jobs = last ? w.terminalJobs.filter((j) => j.operationId === last.id) : [];
    const sessions = jobs.flatMap((j) => j.sessions);
    const completed = sessions.reduce((n, s) => n + Number(s.outputQty) - this.applied(s), 0) + jobs.flatMap((j) => this.goodCorrections(corrections, j.id)).reduce((n, c) => n + c.delta, 0);
    const reversed = sessions.reduce((n, s) => n + this.applied(s), 0);
    const planned = Number(w.plannedQty);
    const started = w.terminalJobs.map((j) => j.startedAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    const done = w.status === 'Completed' || (planned > 0 && completed >= planned);
    const finishedAt = done ? jobs.map((j) => j.completedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? w.updatedAt ?? null : null;
    return { planned, completed: r2(completed), reversed: r2(reversed), started, done, finishedAt };
  }

  // ── Production Output ──────────────────────────────────────

  // One row per output posted, with the job's rejects and scrap laid on the
  // output they happened during, and corrections as rows of their own.
  async productionOutput(f: Filters) {
    const r = this.range(f);
    const { wos, o, corrections } = await this.load();
    const rows: Row[] = [];
    for (const w of wos) {
      if (!this.woMatches(w, f, o)) continue;
      for (const j of w.terminalJobs) {
        const wc = j.terminal.workCenterId;
        if (num(f.workCenterId) && wc !== Number(f.workCenterId)) continue;
        const op = w.operations.find((x) => x.id === j.operationId);
        const base = { ...this.woBase(w, o, j.operationId), workCenter: o.code(wc), operation: op ? `${op.sequence} - ${op.operationName}` : null };
        const outputs = j.sessions.filter((s) => Number(s.outputQty) > 0);
        const rowOf = new Map<number, Row>();
        for (const s of outputs) {
          const reversed = this.applied(s);
          const good = Number(s.outputQty) - reversed;
          const at = this.postedAt(s);
          const row = {
            ...base, id: `S${s.id}`, postedAt: at, shift: shiftOf(at), lotNo: s.wipUnits[0]?.lotNo ?? null,
            goodQty: r2(good), rejectQty: 0, scrapQty: 0, reversedQty: r2(reversed),
            status: good <= 0 ? 'Reversed' : s.confirmation?.result === 'CONFIRMED' ? 'Confirmed' : 'Posted',
          };
          rowOf.set(s.id, row);
          rows.push(row);
        }
        for (const l of this.execution.losses(j)) {
          const e = j.events.find((x) => x.id === l.id)!;
          const t = e.createdAt.getTime();
          const during = outputs.find((s) => s.scanIn.getTime() <= t && (s.scanOut ?? new Date()).getTime() >= t);
          const nearest = during ?? [...outputs].sort((a, b) => Math.abs(this.postedAt(a).getTime() - t) - Math.abs(this.postedAt(b).getTime() - t))[0];
          let row = nearest ? rowOf.get(nearest.id) : undefined;
          if (!row) {
            row = { ...base, id: `E${e.id}`, postedAt: e.createdAt, shift: shiftOf(e.createdAt), lotNo: null, goodQty: 0, rejectQty: 0, scrapQty: 0, reversedQty: 0, status: 'Posted' };
            rows.push(row);
          }
          row.rejectQty = r2(row.rejectQty + l.rejectQty);
          row.scrapQty = r2(row.scrapQty + l.scrapQty);
        }
        for (const [field, key] of [['goodQty', 'goodQty'], ['rejectQty', 'rejectQty'], ['scrapQty', 'scrapQty']] as const) {
          for (const c of this.goodCorrections(corrections, j.id, field)) {
            if (!c.delta) continue;
            rows.push({ ...base, id: `C${field}${j.id}-${c.at.getTime()}`, postedAt: c.at, shift: shiftOf(c.at), lotNo: null, goodQty: 0, rejectQty: 0, scrapQty: 0, reversedQty: 0, [key]: r2(c.delta), status: 'Corrected' });
          }
        }
      }
    }
    return rows
      .filter((x) => this.inRange(x.postedAt, r) && has(x.lotNo, text(f.lot)))
      .map((x): Row => ({ ...x, totalOutput: r2(x.goodQty + x.rejectQty + x.scrapQty) }))
      .sort((a, b) => a.postedAt.getTime() - b.postedAt.getTime());
  }

  // ── Target & Variance ──────────────────────────────────────

  // The periods a date range falls into, by date mode, cut to the range.
  private buckets(r: Range, mode?: string) {
    const out: { key: string; label: string; start: Date; end: Date }[] = [];
    const seen = new Map<string, (typeof out)[number]>();
    const cap = 3700;
    for (let d = midnight(r.from), k = 0; d <= r.to && k < cap; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), k++) {
      let start: Date;
      let end: Date;
      let label: string;
      if (mode === 'Weekly') {
        start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
        end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
        label = `Week of ${ymd(start)}`;
      } else if (mode === 'Monthly') {
        start = new Date(d.getFullYear(), d.getMonth(), 1);
        end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        label = start.toLocaleString('en-GB', { month: 'short', year: 'numeric' });
      } else if (mode === 'Yearly') {
        start = new Date(d.getFullYear(), 0, 1);
        end = new Date(d.getFullYear() + 1, 0, 1);
        label = String(d.getFullYear());
      } else {
        start = d;
        end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
        label = ymd(d);
      }
      const key = ymd(start);
      if (seen.has(key)) continue;
      const b = { key, label, start: start < r.from ? r.from : start, end: end > r.to ? r.to : end };
      seen.set(key, b);
      out.push(b);
    }
    return out;
  }

  // A work order's planned quantity spread evenly over its planned window; the
  // actual is the good output of its last operation in each period.
  private async targetRows(f: Filters) {
    const r = this.range(f);
    if (!text(f.from) || !text(f.to)) throw new BadRequestException('Pick the period to report on.');
    const { wos, o, corrections } = await this.load();
    const buckets = this.buckets(r, f.dateMode);
    const rows: Row[] = [];
    for (const w of wos) {
      if (!V.TARGET_WO_STATUSES.includes(w.status) || !this.woMatches(w, f, o)) continue;
      const last = this.finalOp(w);
      const jobs = last ? w.terminalJobs.filter((j) => j.operationId === last.id) : [];
      const outputs = jobs.flatMap((j) => j.sessions.filter((s) => Number(s.outputQty) > 0).map((s) => ({ at: this.postedAt(s), qty: Number(s.outputQty) - this.applied(s) })));
      const deltas = jobs.flatMap((j) => this.goodCorrections(corrections, j.id)).map((c) => ({ at: c.at, qty: c.delta }));
      const p0 = w.plannedStart.getTime();
      const p1 = w.plannedEnd.getTime();
      const planned = Number(w.plannedQty);
      for (const b of buckets) {
        const b0 = b.start.getTime();
        const b1 = b.end.getTime();
        const target = p1 > p0 ? (planned * overlap(b0, b1, p0, p1)) / (p1 - p0) : p1 >= b0 && p1 < b1 ? planned : 0;
        const mine = [...outputs, ...deltas].filter((x) => x.at.getTime() >= b0 && x.at.getTime() < b1);
        const actual = mine.reduce((n, x) => n + x.qty, 0);
        if (target <= 0 && actual === 0) continue;
        const byShift = new Map<string, number>();
        for (const x of outputs.filter((x) => x.at.getTime() >= b0 && x.at.getTime() < b1)) byShift.set(shiftOf(x.at)!, (byShift.get(shiftOf(x.at)!) ?? 0) + x.qty);
        const shift = [...byShift.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? null;
        const t = r2(target);
        const a = r2(actual);
        const variance = r2(a - t);
        rows.push({
          ...this.woBase(w, o, last?.id), id: `${w.id}-${b.key}`, workOrderId: w.id, productionDate: b.start, period: b.label, periodEnd: b.end, shift,
          targetQty: t, actualQty: a, varianceQty: variance, achievement: pct(a, t), shortfallQty: r2(Math.max(0, -variance)),
          targetStatus: a >= t ? 'Achieved' : 'Below Target', varianceType: variance < 0 ? 'Shortfall' : variance > 0 ? 'Overproduction' : 'On Target',
          woDone: w.status === 'Completed',
        });
      }
    }
    return rows.sort((a, b) => a.productionDate.getTime() - b.productionDate.getTime() || a.woNo.localeCompare(b.woNo));
  }
  async targetVariance(f: Filters) {
    return (await this.targetRows(f)).filter((x) => !text(f.varianceType) || x.varianceType === f.varianceType);
  }

  // ── Order progress ─────────────────────────────────────────

  private woProgress(w: Wo, p: ReturnType<ReportsService['progress']>, now: Date) {
    if (p.done) return 'Completed';
    if (now > w.plannedEnd) return 'Overdue';
    return p.started ? 'In Progress' : 'Not Started';
  }

  async orderProgress(f: Filters) {
    const r = this.range(f);
    const { wos, o, corrections } = await this.load();
    const now = new Date();
    const rows: Row[] = [];
    for (const w of wos) {
      if (V.EXCLUDED_WO_STATUSES.includes(w.status) || !this.woMatches(w, f, o)) continue;
      if (text(f.poStatus) && w.productionOrder.status !== f.poStatus) continue;
      const p = this.progress(w, corrections);
      const active = overlap(r.from.getTime(), r.to.getTime(), w.plannedStart.getTime(), w.plannedEnd.getTime()) > 0 || this.inRange(p.started, r) || this.inRange(p.finishedAt, r);
      if (!active) continue;
      const status = this.woProgress(w, p, now);
      if (text(f.woStatus) && status !== f.woStatus) continue;
      rows.push({
        ...this.woBase(w, o, this.finalOp(w)?.id), id: w.id, poStatus: w.productionOrder.status, workOrderStatus: w.status,
        plannedDate: w.plannedStart, dueDate: w.plannedEnd, shift: shiftOf(p.started ?? w.plannedStart),
        plannedQty: p.planned, completedQty: p.completed, reversedQty: p.reversed, outstandingQty: r2(Math.max(0, p.planned - p.completed)),
        completionPct: pct(p.completed, p.planned), woStatus: status,
        // max(0, today − planned completion date) while it is still open.
        daysOverdue: p.done ? null : Math.max(0, days(w.plannedEnd, now)) || null,
        actualStart: p.started, actualCompletion: p.finishedAt,
      });
    }
    return rows.sort((a, b) => a.poNo.localeCompare(b.poNo) || a.woNo.localeCompare(b.woNo));
  }

  // ── Completion & delay ─────────────────────────────────────

  // What held a work order up longest: its downtime, waiting and holds.
  private delayReason(w: Wo, holds: { workOrderId: number; createdAt: Date; clearedAt: Date | null }[], now: Date) {
    const total = new Map<string, number>();
    const add = (reason: string, from: Date, to: Date | null) => total.set(reason, (total.get(reason) ?? 0) + Math.max(0, (to ?? now).getTime() - from.getTime()));
    const waiting: Record<string, string> = {
      Material: 'Material Shortage', Warehouse: 'Material Shortage', 'Quality / QC': 'Quality Issue', Maintenance: 'Machine Downtime', Tool: 'Machine Downtime',
      'Mould / Die': 'Machine Downtime', Supervisor: 'Manpower Shortage', 'Previous Operation': 'Previous Operation Delay', Engineering: 'Engineering Issue', 'Production Planning': 'Planning Issue',
    };
    const downtime: Record<string, string> = { 'Material Shortage': 'Material Shortage', 'Quality Issue': 'Quality Issue', 'Operator / Personnel': 'Manpower Shortage', Waiting: 'Planning Issue' };
    for (const e of w.terminalJobs.flatMap((j) => j.events)) {
      const d = (e.details ?? {}) as Record<string, any>;
      if (e.eventType === 'DOWNTIME') add(downtime[d.category] ?? 'Machine Downtime', e.createdAt, e.closedAt);
      if (e.eventType === 'WAITING') add(waiting[d.waitingFor] ?? 'Other', e.createdAt, e.closedAt);
    }
    for (const h of holds.filter((x) => x.workOrderId === w.id)) add('Quality Issue', h.createdAt, h.clearedAt);
    return [...total.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  async completionDelay(f: Filters) {
    const r = this.range(f);
    const [{ wos, o, corrections }, holds] = await Promise.all([this.load(), this.prisma.dispatchHold.findMany({ select: { workOrderId: true, createdAt: true, clearedAt: true } })]);
    const now = new Date();
    const rows: Row[] = [];
    for (const w of wos) {
      // Orders falling due in the period.
      if (V.EXCLUDED_WO_STATUSES.includes(w.status) || !this.inRange(w.plannedEnd, r) || !this.woMatches(w, f, o)) continue;
      const p = this.progress(w, corrections);
      const late = p.done && p.finishedAt ? Math.max(0, days(w.plannedEnd, p.finishedAt)) : 0;
      const overdue = !p.done && now > w.plannedEnd;
      const status = p.done ? (p.finishedAt && p.finishedAt > w.plannedEnd ? 'Completed Late' : 'Completed On Time') : overdue ? 'Open Overdue' : p.started ? 'In Progress' : 'Not Started';
      const delayDays = status === 'Completed Late' ? Math.max(1, late) : overdue ? Math.max(1, days(w.plannedEnd, now)) : null;
      const delayed = status === 'Completed Late' || status === 'Open Overdue';
      const reason = delayed ? this.delayReason(w, holds, now) ?? (!p.started ? 'Not Started' : p.started > w.plannedStart ? 'Late Start' : 'Other') : null;
      if (text(f.completionStatus) && status !== f.completionStatus) continue;
      if (text(f.delayReason) && reason !== f.delayReason) continue;
      rows.push({
        ...this.woBase(w, o, this.finalOp(w)?.id), id: w.id, plannedCompletion: w.plannedEnd, actualCompletion: p.finishedAt,
        plannedQty: p.planned, completedQty: p.completed, completionPct: pct(p.completed, p.planned), completionStatus: status, delayDays,
        shift: shiftOf(p.started ?? w.plannedStart), plannedStart: w.plannedStart, actualStart: p.started, delayReason: reason,
      });
    }
    return rows.sort((a, b) => a.plannedCompletion.getTime() - b.plannedCompletion.getTime());
  }

  // ── Reversal & correction ──────────────────────────────────

  async reversalCorrection(f: Filters) {
    const r = this.range(f);
    const { wos, o } = await this.load();
    const [materialRevs, corrections] = await Promise.all([
      this.prisma.materialReversal.findMany({ include: { consumption: { include: { material: { select: { materialCode: true, materialName: true } }, job: { select: { workOrderId: true, terminal: { select: { workCenterId: true } } } } } } }, orderBy: { id: 'asc' } }),
      this.prisma.executionCorrection.findMany({ include: { job: { select: { workOrderId: true, terminal: { select: { workCenterId: true } } } } }, orderBy: { id: 'asc' } }),
    ]);
    const woById = new Map(wos.map((w) => [w.id, w]));
    const approval = (s: string) => (s === 'APPLIED' || s === 'APPROVED' ? 'Approved' : s === 'REJECTED' ? 'Rejected' : 'Pending Approval');
    const rows: Row[] = [];
    const base = (w: Wo, wc: number | null) => ({ ...this.woBase(w, o), workCenter: o.code(wc), product: `${w.product.productCode} · ${w.product.productName}` });

    for (const w of wos) {
      for (const j of w.terminalJobs) {
        for (const s of j.sessions) {
          let before = Number(s.outputQty);
          for (const rev of s.reversals) {
            const qty = Number(rev.qty);
            const after = before - qty;
            rows.push({
              ...base(w, j.terminal.workCenterId), id: `O${rev.id}`, adjustmentId: `OREV-${pad(rev.id)}`, scope: 'Output', adjustmentDate: rev.createdAt,
              adjustmentType: qty >= before ? 'Full Reversal' : 'Quantity Decrease', qtyBefore: r2(before), qtyAfter: r2(Math.max(0, after)), qtyChange: r2(-qty),
              reason: rev.reason, remarks: rev.remarks, approvalStatus: approval(rev.status), postingStatus: rev.status === 'APPLIED' ? 'Posted' : 'Not Posted',
              createdBy: rev.createdBy, approvedBy: rev.approvedBy, workOrderId: w.id,
            });
            if (rev.status === 'APPLIED') before = after;
          }
        }
      }
    }
    const consumed = new Map<number, number>();
    for (const m of materialRevs) {
      const w = woById.get(m.consumption.job.workOrderId);
      if (!w) continue;
      const before = consumed.get(m.consumptionId) ?? Number(m.consumption.recordedQty);
      const qty = Number(m.reversedQty);
      rows.push({
        ...base(w, m.consumption.job.terminal.workCenterId), id: `M${m.id}`, adjustmentId: m.reversalNo, scope: 'Material Consumption', adjustmentDate: m.createdAt,
        product: `${m.consumption.material.materialCode} · ${m.consumption.material.materialName}`,
        adjustmentType: qty >= before ? 'Full Reversal' : 'Quantity Decrease', qtyBefore: r2(before), qtyAfter: r2(Math.max(0, before - qty)), qtyChange: r2(-qty),
        reason: m.reason, remarks: m.remarks, approvalStatus: approval(m.status), postingStatus: m.status === 'APPROVED' ? 'Posted' : 'Not Posted',
        createdBy: m.createdBy, approvedBy: m.approvedBy, workOrderId: w.id,
      });
      if (m.status === 'APPROVED') consumed.set(m.consumptionId, before - qty);
    }
    const QTY_FIELDS = ['goodQty', 'rejectQty', 'scrapQty', 'completedQty', 'totalOutput'];
    for (const c of corrections) {
      const w = woById.get(c.job.workOrderId);
      if (!w) continue;
      const quantity = QTY_FIELDS.includes(c.field) && num(c.recordedValue) !== null && num(c.correctedValue) !== null;
      const change = quantity ? Number(c.correctedValue) - Number(c.recordedValue) : null;
      rows.push({
        ...base(w, c.job.terminal.workCenterId), id: `C${c.id}`, adjustmentId: c.correctionNo, scope: 'Execution Record', adjustmentDate: c.createdAt,
        adjustmentType: change === null || change === 0 ? 'Other Correction' : change > 0 ? 'Quantity Increase' : 'Quantity Decrease',
        qtyBefore: quantity ? r2(Number(c.recordedValue)) : null, qtyAfter: quantity ? r2(Number(c.correctedValue)) : null, qtyChange: change === null ? null : r2(change),
        field: c.field, recordedValue: c.recordedValue, correctedValue: c.correctedValue,
        reason: c.reason, remarks: c.remarks, approvalStatus: 'Approved', postingStatus: 'Posted', createdBy: c.approvedBy, approvedBy: c.approvedBy, workOrderId: w.id,
      });
    }
    return rows
      .filter((x) => {
        const w = woById.get(x.workOrderId)!;
        if (!this.inRange(x.adjustmentDate, r) || !this.woMatches(w, { ...f, workCenterId: undefined }, o)) return false;
        if (num(f.workCenterId) && x.workCenter !== o.code(Number(f.workCenterId))) return false;
        if (text(f.adjustmentType) && x.adjustmentType !== f.adjustmentType) return false;
        if (text(f.reasonCode) && x.reason !== f.reasonCode) return false;
        if (text(f.scope) && x.scope !== f.scope) return false;
        return true;
      })
      .sort((a, b) => a.adjustmentDate.getTime() - b.adjustmentDate.getTime());
  }

  // ── Exceptions ─────────────────────────────────────────────

  // Everything that disrupted production, from wherever it was recorded.
  async productionException(f: Filters) {
    const r = this.range(f);
    const { wos, o } = await this.load();
    const [events, holds, wipHolds, dispatchEx, targets] = await Promise.all([
      this.prisma.terminalEvent.findMany({
        where: { eventType: { in: ['DOWNTIME', 'WAITING', 'PROBLEM', 'INSPECTION', 'QUALITY_HOLD'] } },
        include: { terminal: { select: { workCenterId: true } } },
        orderBy: { id: 'asc' },
      }),
      this.prisma.dispatchHold.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.wipHold.findMany({ include: { wip: { select: { workOrderId: true, workCenter: true } } }, orderBy: { id: 'asc' } }),
      this.prisma.dispatchException.findMany({ include: { item: { select: { operation: { select: { workOrderId: true } } } } }, orderBy: { id: 'asc' } }),
      this.targetRows({ ...f, dateMode: 'Daily', varianceType: undefined, from: f.from ?? ymd(new Date(Date.now() - 30 * DAY)), to: f.to ?? ymd(new Date()) }),
    ]);
    const woById = new Map(wos.map((w) => [w.id, w]));
    const now = new Date();
    const sevOf = (s: unknown) => {
      const v = String(s ?? '').toLowerCase();
      return v === 'critical' ? 'Critical' : v === 'high' || v === 'major' || v === 'urgent' ? 'High' : v === 'medium' ? 'Medium' : v === 'minor' || v === 'low' ? 'Low' : 'Medium';
    };
    const rows: Row[] = [];
    const push = (x: { key: string; workOrderId: number | null; workCenterId?: number | null; detectedAt: Date; sourceType: string; sourceRef: string; exceptionType: string; severity: string; description: string | null; status: string; resolvedAt: Date | null; rootCause: string; impact: string }) => {
      const w = x.workOrderId ? woById.get(x.workOrderId) : undefined;
      const wc = x.workCenterId ?? null;
      const resolution = x.resolvedAt && ['Resolved', 'Closed'].includes(x.status) ? Math.max(0, x.resolvedAt.getTime() - x.detectedAt.getTime()) : null;
      rows.push({
        id: x.key, exceptionId: `EXC-${x.key}`, detectedAt: x.detectedAt, sourceType: x.sourceType, sourceRef: x.sourceRef,
        poNo: w?.productionOrder.orderNo ?? null, woNo: w?.workOrderNo ?? null, workOrderId: w?.id ?? null,
        plant: w ? o.code(w.plantId) : o.code(o.up(wc, 'plant')?.id), line: w ? o.code(w.lineId) : o.code(o.up(wc, 'line')?.id), workCenter: o.code(wc),
        productCode: w?.product.productCode ?? null, exceptionType: x.exceptionType, severity: x.severity, description: x.description, status: x.status,
        dueDate: new Date(x.detectedAt.getTime() + (V.EXCEPTION_SLA_HOURS[x.severity] ?? 24) * HOUR), resolvedAt: resolution === null ? null : x.resolvedAt,
        resolutionMinutes: resolution === null ? null : Math.round(resolution / 60_000), rootCause: x.rootCause, impact: x.impact,
      });
    };

    const DOWNTIME_ROOT: Record<string, string> = {
      'Equipment Failure': 'Equipment', 'Tool Failure': 'Equipment', 'Mould / Die Failure': 'Equipment', Maintenance: 'Equipment', 'Utility Failure': 'Equipment',
      'Material Shortage': 'Material', 'Quality Issue': 'Quality', 'Setup / Changeover': 'Process', 'Operator / Personnel': 'Human Error', Waiting: 'Planning',
    };
    const PROBLEM_TYPE: Record<string, string> = { Machine: 'Machine Downtime', 'Tool / Mould': 'Machine Downtime', Material: 'Material Shortage', Process: 'Process Deviation' };
    const PROBLEM_ROOT: Record<string, string> = { Machine: 'Equipment', 'Tool / Mould': 'Equipment', Material: 'Material', Quality: 'Quality', Process: 'Process' };
    const IMPACT: Record<string, string> = { 'No Impact': 'No Direct Impact', 'Reduced Output': 'Reduced Output', 'Production Delayed': 'Delayed', 'Production Stopped': 'Stopped' };
    const holdByRef = new Map(events.filter((e) => e.eventType === 'QUALITY_HOLD').map((e) => [`QC-${pad(e.id)}`, e]));

    for (const e of events) {
      const d = (e.details ?? {}) as Record<string, any>;
      const at = { workOrderId: e.workOrderId, workCenterId: e.terminal.workCenterId, detectedAt: e.createdAt };
      if (e.eventType === 'DOWNTIME') {
        push({ ...at, key: `D${pad(e.id)}`, sourceType: 'Downtime Event', sourceRef: `DTE-${pad(e.id)}`, exceptionType: d.category === 'Material Shortage' ? 'Material Shortage' : 'Machine Downtime',
          severity: sevOf(d.severity), description: [d.category, d.reason].filter(Boolean).join(': ') || e.reason, status: e.status === 'OPEN' ? 'Open' : 'Resolved', resolvedAt: e.closedAt,
          rootCause: DOWNTIME_ROOT[d.category] ?? 'Other', impact: 'Stopped' });
      }
      if (e.eventType === 'WAITING' && ['Material', 'Warehouse'].includes(d.waitingFor)) {
        push({ ...at, key: `W${pad(e.id)}`, sourceType: 'Material Request', sourceRef: `WAIT-${pad(e.id)}`, exceptionType: 'Material Shortage', severity: sevOf(d.priority),
          description: d.reason ?? 'Waiting for material', status: e.status === 'OPEN' ? 'Open' : 'Resolved', resolvedAt: e.closedAt, rootCause: 'Material', impact: 'Delayed' });
      }
      if (e.eventType === 'PROBLEM') {
        push({ ...at, key: `P${pad(e.id)}`, sourceType: 'Problem Report', sourceRef: `PRB-${pad(e.id)}`, exceptionType: PROBLEM_TYPE[d.category] ?? 'Other', severity: sevOf(d.severity),
          description: [d.problemType, d.immediateAction && d.immediateAction !== 'None' ? d.immediateAction : null].filter(Boolean).join(' — ') || e.reason,
          // Reported and actioned at the terminal; nothing tracks it further.
          status: 'Closed', resolvedAt: null, rootCause: PROBLEM_ROOT[d.category] ?? 'Other', impact: IMPACT[d.impact] ?? 'Other' });
      }
      if (e.eventType === 'INSPECTION' && d.overallResult === 'Fail') {
        const passed = events.find((x) => x.eventType === 'INSPECTION' && x.jobId === e.jobId && x.id > e.id && ((x.details ?? {}) as Record<string, any>).overallResult === 'Pass');
        const failed = ((d.characteristics ?? []) as Record<string, any>[]).filter((c) => String(c.result ?? '').toLowerCase() === 'fail').map((c) => c.characteristic);
        push({ ...at, key: `I${pad(e.id)}`, sourceType: 'Process Parameter', sourceRef: `INS-${pad(e.id)}`, exceptionType: 'Process Deviation', severity: 'High',
          description: failed.length ? `Out of specification: ${failed.join(', ')}` : `${d.inspectionType ?? 'Inspection'} failed`,
          status: passed ? 'Resolved' : 'Open', resolvedAt: passed?.createdAt ?? null, rootCause: 'Process', impact: 'Quality Risk' });
      }
    }
    for (const h of holds) {
      const src = h.reference ? holdByRef.get(h.reference) : undefined;
      const d = (src?.details ?? {}) as Record<string, any>;
      push({ key: `H${pad(h.id)}`, workOrderId: h.workOrderId, workCenterId: src?.terminal.workCenterId ?? null, detectedAt: h.createdAt, sourceType: 'Quality Hold', sourceRef: h.holdNo,
        exceptionType: 'Quality Hold', severity: src ? sevOf(d.severity) : h.holdType === 'NCR_HOLD' ? 'Critical' : 'High', description: h.reason, status: h.status === 'CLEARED' ? 'Resolved' : 'Open',
        resolvedAt: h.clearedAt, rootCause: 'Quality', impact: d.scope && /Entire/.test(d.scope) ? 'Stopped' : 'Quality Risk' });
    }
    for (const h of wipHolds) {
      push({ key: `U${pad(h.id)}`, workOrderId: h.wip.workOrderId, detectedAt: h.createdAt, sourceType: 'WIP Hold', sourceRef: `WH-${pad(h.id)}`, exceptionType: 'Quality Hold', severity: sevOf(h.severity),
        description: [h.reason, h.description].filter(Boolean).join(': '), status: h.status === 'RELEASED' ? 'Resolved' : h.status === 'UNDER_INVESTIGATION' ? 'In Progress' : 'Open',
        resolvedAt: h.releasedAt, rootCause: 'Quality', impact: 'Quality Risk' });
    }
    const DX: Record<string, [string, string, string]> = {
      MATERIAL_SHORTAGE: ['Material Shortage', 'Material', 'Delayed'], QUALITY_HOLD: ['Quality Hold', 'Quality', 'Quality Risk'], RESOURCE_UNAVAILABLE: ['Machine Downtime', 'Equipment', 'Delayed'],
      TOOL_UNAVAILABLE: ['Machine Downtime', 'Equipment', 'Delayed'], OPERATOR_UNAVAILABLE: ['Other', 'Human Error', 'Delayed'], WORK_ORDER_NOT_RELEASED: ['Other', 'Planning', 'Delayed'],
      PREVIOUS_OPERATION_INCOMPLETE: ['Other', 'Planning', 'Delayed'], WORK_INSTRUCTION_MISSING: ['Other', 'Process', 'Delayed'],
    };
    for (const x of dispatchEx) {
      const [type, root, impact] = DX[x.exceptionType] ?? ['Other', 'Other', 'Other'];
      push({ key: `X${pad(x.id)}`, workOrderId: x.item.operation.workOrderId, detectedAt: x.detectedAt, sourceType: 'Dispatch Check', sourceRef: x.exceptionNo, exceptionType: type, severity: sevOf(x.severity),
        description: x.message ?? x.reason, status: x.status === 'RESOLVED' ? 'Resolved' : x.status === 'IGNORED' ? 'Closed' : 'Open', resolvedAt: x.resolvedAt, rootCause: root, impact });
    }
    for (const t of targets) {
      // Only days that are over can have fallen short.
      if (t.periodEnd > now || !(t.targetQty > 0) || (t.achievement ?? 0) >= V.OUTPUT_BELOW_TARGET_PCT) continue;
      const a = t.achievement ?? 0;
      push({ key: `O${pad(t.workOrderId)}-${ymd(t.productionDate)}`, workOrderId: t.workOrderId, detectedAt: t.periodEnd, sourceType: 'Production Output', sourceRef: `${t.woNo} / ${ymd(t.productionDate)}`,
        exceptionType: 'Output Below Target', severity: a < 50 ? 'High' : a < 75 ? 'Medium' : 'Low', description: `Output ${t.actualQty} of ${t.targetQty} target (${a}%)`,
        status: t.woDone ? 'Closed' : 'Open', resolvedAt: null, rootCause: 'Other', impact: 'Reduced Output' });
    }

    return rows
      .filter((x) => {
        if (!this.inRange(x.detectedAt, r)) return false;
        const w = x.workOrderId ? woById.get(x.workOrderId) : undefined;
        const woFilter = [f.productId, f.categoryId, f.workOrder, f.productionOrder].some((v) => text(v));
        if (w ? !this.woMatches(w, { ...f, plantId: undefined, lineId: undefined, workCenterId: undefined }, o) : woFilter) return false;
        if (num(f.plantId) && x.plant !== o.code(Number(f.plantId))) return false;
        if (num(f.lineId) && x.line !== o.code(Number(f.lineId))) return false;
        if (num(f.workCenterId) && x.workCenter !== o.code(Number(f.workCenterId))) return false;
        if (text(f.exceptionType) && x.exceptionType !== f.exceptionType) return false;
        if (text(f.rootCause) && x.rootCause !== f.rootCause) return false;
        if (text(f.impact) && x.impact !== f.impact) return false;
        return true;
      })
      .sort((a, b) => a.detectedAt.getTime() - b.detectedAt.getTime());
  }

  // ── Generation and history ─────────────────────────────────

  private async company() {
    const root = await this.prisma.organizationUnit.findFirst({ where: { parentId: null }, orderBy: { id: 'asc' }, select: { unitName: true } });
    return root?.unitName ?? 'Company Name';
  }

  private rows(key: string, f: Filters) {
    switch (key) {
      case 'production-output': return this.productionOutput(f);
      case 'target-variance': return this.targetVariance(f);
      case 'order-progress': return this.orderProgress(f);
      case 'completion-delay': return this.completionDelay(f);
      case 'reversal-correction': return this.reversalCorrection(f);
      case 'production-exception': return this.productionException(f);
      default: throw new NotFoundException('Report not found');
    }
  }

  // Works the report out and numbers the run.
  async generate(key: string, b: { filters?: Filters; filterSummary?: unknown; by?: string }) {
    const report = REPORTS[key];
    if (!report) throw new NotFoundException('Report not found');
    const filters = b.filters ?? {};
    const [rows, companyName] = await Promise.all([this.rows(key, filters), this.company()]);
    const generation = await this.prisma.$transaction(async (tx) => {
      const g = await tx.reportGeneration.create({
        data: {
          // Placeholder until the id is known; fits ref_no's 20 characters.
          refNo: `T${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, groupKey: report.group, reportKey: key, reportName: report.name,
          filters: filters as Prisma.InputJsonValue, filterSummary: (b.filterSummary ?? Prisma.JsonNull) as Prisma.InputJsonValue, rowCount: rows.length, generatedBy: text(b.by),
        },
      });
      return tx.reportGeneration.update({ where: { id: g.id }, data: { refNo: `REF${pad(g.id)}` } });
    });
    return { generation: { id: generation.id, refNo: generation.refNo, generatedAt: generation.generatedAt, generatedBy: generation.generatedBy }, companyName, rows };
  }

  async generation(refNo: string) {
    const g = await this.prisma.reportGeneration.findUnique({ where: { refNo } });
    if (!g) throw new NotFoundException('Report run not found');
    return g;
  }

  async logOutput(id: number, b: { format?: string; view?: string; by?: string }) {
    if (!V.OUTPUT_FORMATS.includes(String(b.format))) throw new BadRequestException('Unknown output format.');
    if (!(await this.prisma.reportGeneration.findUnique({ where: { id } }))) throw new NotFoundException('Report run not found');
    return this.prisma.reportOutput.create({ data: { generationId: id, format: String(b.format), view: b.view === 'VISUALIZATION' ? 'VISUALIZATION' : 'DETAIL', printedBy: text(b.by) } });
  }

  async history() {
    const rows = await this.prisma.reportOutput.findMany({ include: { generation: true }, orderBy: { id: 'desc' } });
    return rows.map((x) => ({
      id: x.id, refNo: x.generation.refNo, groupKey: x.generation.groupKey, reportKey: x.generation.reportKey, reportName: x.generation.reportName,
      format: x.format, view: x.view, printedBy: x.printedBy, printedAt: x.printedAt, rowCount: x.generation.rowCount,
      generatedBy: x.generation.generatedBy, generatedAt: x.generation.generatedAt,
      parameters: ((x.generation.filterSummary ?? []) as { label: string; value: string }[]).map((p) => `${p.label}: ${p.value}`).join('; ') || null,
    }));
  }
}
