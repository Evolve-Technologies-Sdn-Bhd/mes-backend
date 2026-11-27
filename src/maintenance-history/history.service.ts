import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { CalService } from '../calibration/cal.service';
import { nextDue } from '../preventive-maintenance/pm.service';
import * as V from './history.options';

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const when = (v: unknown) => (v ? new Date(String(v)) : null);
const day = (v: unknown) => (v ? new Date(String(v).slice(0, 10)) : null);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const pad = (id: number, width = 3) => String(id).padStart(width, '0');
const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const HOUR = 3_600_000;
const DAY = 86_400_000;
// BEARING_FAILURE → Bearing Failure.
const words = (s: string | null | undefined) =>
  s ? s.toLowerCase().split(/[_\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') : null;
const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const month = (d: Date) => d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
const today = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
};
const sameDay = (a: Date, b: Date) => a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);

// What a repair action is called once done to a component: Bearing Replacement.
const DONE: Record<string, string> = {
  REPAIR: 'Repair', REPLACE: 'Replacement', ADJUST: 'Adjustment', CLEAN: 'Cleaning', LUBRICATE: 'Lubrication', ALIGN: 'Alignment',
  CALIBRATE: 'Calibration', RESET: 'Reset', REFILL: 'Refill', MODIFY: 'Modification', OTHER: 'Work',
};
const RELATED = Object.fromEntries(V.RELATED_TYPES.map((t) => [t.value, t.label]));

function need(d: Record<string, any>, keys: string[]) {
  const missing = keys.filter((k) => text(d[k]) === null);
  if (missing.length) throw new BadRequestException(`Missing: ${missing.join(', ')}.`);
}
function oneOf(value: unknown, options: string[], label: string) {
  if (!options.includes(String(value))) throw new BadRequestException(`Select ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}.`);
}

type Order = Awaited<ReturnType<HistoryService['orders']>>[number];
type Failure = {
  assetId: number; requestId: number | null; requestNo: string | null; workOrderId: number | null; woNo: string | null;
  failureType: string; rootCause: string | null; severity: string | null; start: Date; end: Date | null; description: string | null;
};

@Injectable()
export class HistoryService {
  constructor(
    private prisma: PrismaService,
    private cal: CalService,
  ) {}

  // ── What the page picks from ───────────────────────────────

  private async assets() {
    const rows = await this.prisma.equipment.findMany({
      select: { id: true, equipmentCode: true, equipmentName: true, status: true, assetType: true, effectiveFrom: true, purchaseDate: true },
      orderBy: { equipmentCode: 'asc' },
    });
    return new Map(rows.map((e) => [e.id, e]));
  }
  private async suppliers() {
    const rows = await this.prisma.businessPartner.findMany({ select: { id: true, partnerName: true } });
    return new Map(rows.map((p) => [p.id, p.partnerName]));
  }
  private async materials(ids: number[]) {
    const rows = ids.length ? await this.prisma.material.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, materialCode: true, materialName: true } }) : [];
    return new Map(rows.map((m) => [m.id, m]));
  }

  async options(kind: string) {
    if (kind === 'assets') {
      const rows = await this.prisma.equipment.findMany({ where: { assetType: { not: 'Tool' } }, select: { id: true, equipmentCode: true, equipmentName: true }, orderBy: { equipmentCode: 'asc' } });
      return rows.map((e) => ({ value: e.id, label: `${e.equipmentCode} ${e.equipmentName}`, code: e.equipmentCode }));
    }
    if (kind === 'suppliers') {
      const rows = await this.prisma.businessPartner.findMany({
        where: { status: 'Active', classes: { some: { classType: { in: ['Supplier', 'ServiceProvider', 'Subcontractor'] } } } },
        select: { id: true, partnerName: true },
        orderBy: { partnerName: 'asc' },
      });
      return rows.map((p) => ({ value: p.id, label: p.partnerName }));
    }
    if (kind === 'work-orders') {
      const [rows, asset] = await Promise.all([this.prisma.maintenanceWorkOrder.findMany({ orderBy: { id: 'desc' } }), this.assets()]);
      return rows.map((w) => ({ value: w.id, label: `${w.woNo} · ${asset.get(w.assetId)?.equipmentCode ?? ''} · ${w.status}`, assetId: w.assetId, status: w.status }));
    }
    if (kind === 'related') return this.related();
    throw new NotFoundException();
  }

  // Every record a document can be filed against, with the asset it is for.
  private async related(): Promise<{ type: string; value: number; label: string; assetId: number | null }[]> {
    {
      const [requests, orders, plans, planAssets, records, claims] = await Promise.all([
        this.prisma.maintenanceRequest.findMany({ select: { id: true, requestNo: true, title: true, assetId: true }, orderBy: { id: 'desc' } }),
        this.prisma.maintenanceWorkOrder.findMany({ select: { id: true, woNo: true, woType: true, assetId: true }, orderBy: { id: 'desc' } }),
        this.prisma.pmPlan.findMany({ select: { id: true, planCode: true, planName: true } }),
        this.prisma.pmPlanAsset.findMany({ select: { planId: true, assetId: true }, distinct: ['planId', 'assetId'] }),
        this.prisma.calRecord.findMany({ select: { id: true, recordNo: true, assetId: true, technicalResult: true }, orderBy: { id: 'desc' } }),
        this.prisma.maintenanceWarrantyClaim.findMany({ orderBy: { id: 'desc' } }),
      ]);
      const plan = new Map(plans.map((p) => [p.id, p]));
      return [
        ...requests.map((r) => ({ type: 'MAINTENANCE_REQUEST', value: r.id, label: `${r.requestNo} ${r.title}`, assetId: r.assetId })),
        ...orders.map((w) => ({ type: 'MAINTENANCE_WORK_ORDER', value: w.id, label: `${w.woNo} · ${w.woType}`, assetId: w.assetId })),
        ...planAssets.map((a) => ({ type: 'PM_PLAN', value: a.planId, label: `${plan.get(a.planId)?.planCode} ${plan.get(a.planId)?.planName}`, assetId: a.assetId })),
        ...records.map((r) => ({ type: 'CALIBRATION_RECORD', value: r.id, label: `${r.recordNo} · ${r.technicalResult}`, assetId: r.assetId })),
        ...claims.map((c) => ({ type: 'WARRANTY_CLAIM', value: c.id, label: `${this.claimNo(c)} · ${c.status}`, assetId: c.assetId })),
      ];
    }
  }

  // ── Shared loading ─────────────────────────────────────────

  orders(assetId?: number) {
    return this.prisma.maintenanceWorkOrder.findMany({
      where: assetId ? { assetId } : {},
      include: {
        closure: true,
        handovers: { orderBy: { handoverAt: 'desc' } },
        repairs: { orderBy: { id: 'asc' } },
        diagnoses: { orderBy: { diagnosedAt: 'asc' } },
        tests: { orderBy: { testedAt: 'desc' } },
        labour: { orderBy: { startTime: 'asc' } },
        materialUsage: { orderBy: { id: 'asc' } },
        measurements: { orderBy: { id: 'asc' } },
        events: { select: { id: true, startTime: true } },
        tasks: { orderBy: { seq: 'asc' }, take: 1 },
      },
      orderBy: { id: 'asc' },
    });
  }
  private vendorServices(orderIds?: number[]) {
    return this.prisma.mwoVendorService.findMany({ where: orderIds ? { workOrderId: { in: orderIds } } : {}, orderBy: { serviceDate: 'asc' } });
  }
  private claimNo(c: { id: number; claimDate: Date }) {
    return `WC-${c.claimDate.getUTCFullYear()}-${pad(c.id)}`;
  }

  // When an order handed the asset back: the accepted handover, else closure.
  private finishedAt(w: Order) {
    const back = w.handovers.find((h) => V.HANDED_BACK.includes(h.status));
    if (back) return back.handoverAt;
    if (w.closure && w.closure.result !== 'CANCELLED') return w.closedAt ?? w.closure.closedAt;
    return null;
  }

  // Every failure of an asset: breakdown and corrective requests, and orders
  // that found one (a diagnosis) without such a request. Oldest first.
  private async failures(assetId?: number, loaded?: Order[]): Promise<Failure[]> {
    const [requests, orders] = await Promise.all([
      this.prisma.maintenanceRequest.findMany({
        where: { ...(assetId ? { assetId } : { assetId: { not: null } }) },
        include: { assessments: { orderBy: { id: 'desc' }, take: 1 }, history: { where: { newStatus: 'RESOLVED' }, orderBy: { createdAt: 'asc' }, take: 1 } },
      }),
      loaded ? Promise.resolve(loaded) : this.orders(assetId),
    ]);
    const byId = new Map(requests.map((r) => [r.id, r]));
    const order = new Map(orders.map((w) => [w.id, w]));
    const failing = requests.filter((r) => V.FAILURE_REQUEST_TYPES.includes(r.requestType) && !V.NOT_A_FAILURE.includes(r.status));
    const counted = new Set(failing.map((r) => r.id));

    const out: Failure[] = failing.map((r) => {
      const w = (r.workOrderId ? order.get(r.workOrderId) : undefined) ?? orders.find((o) => o.requestId === r.id);
      const dx = w?.diagnoses[0];
      return {
        assetId: r.assetId!,
        requestId: r.id, requestNo: r.requestNo, workOrderId: w?.id ?? null, woNo: w?.woNo ?? null,
        failureType: dx?.failureMode ?? words(r.failureCode) ?? words(r.symptomCode)!,
        rootCause: dx?.rootCause ?? null,
        severity: r.assessments[0]?.priority ?? w?.priority ?? null,
        start: r.breakdownStartedAt ?? r.requestedAt,
        end: (w && this.finishedAt(w)) ?? r.history[0]?.createdAt ?? null,
        description: r.title,
      };
    });
    for (const w of orders) {
      if (!w.diagnoses.length || (w.requestId && counted.has(w.requestId)) || w.status === 'CANCELLED') continue;
      const dx = w.diagnoses[0];
      const r = w.requestId ? byId.get(w.requestId) : undefined;
      out.push({
        assetId: w.assetId, requestId: r?.id ?? null, requestNo: r?.requestNo ?? null, workOrderId: w.id, woNo: w.woNo,
        failureType: dx.failureMode, rootCause: dx.rootCause, severity: r?.assessments[0]?.priority ?? w.priority,
        start: dx.diagnosedAt, end: this.finishedAt(w), description: dx.notes ?? null,
      });
    }
    return out.sort((a, b) => a.assetId - b.assetId || a.start.getTime() - b.start.getTime());
  }

  // ── Asset history ──────────────────────────────────────────

  async timeline(assetId?: number) {
    const [requests, orders, records, claims, plans, asset] = await Promise.all([
      this.prisma.maintenanceRequest.findMany({ where: assetId ? { assetId } : { assetId: { not: null } } }),
      this.orders(assetId),
      this.prisma.calRecord.findMany({ where: assetId ? { assetId } : {} }),
      this.prisma.maintenanceWarrantyClaim.findMany({ where: assetId ? { assetId } : {} }),
      this.prisma.pmPlan.findMany({ select: { id: true, planCode: true, planName: true } }),
      this.assets(),
    ]);
    const plan = new Map(plans.map((p) => [p.id, p]));
    const code = (id: number | null) => (id ? asset.get(id)?.equipmentCode ?? null : null);
    const rows = [
      ...requests.map((r) => ({ id: `MR-${r.id}`, assetId: r.assetId, date: r.requestedAt, event: 'Maintenance Request', referenceNo: r.requestNo, summary: r.title, status: r.status })),
      ...orders.map((w) => {
        const pm = w.pmPlanId ? plan.get(w.pmPlanId) : undefined;
        const event = pm || w.woType === 'PREVENTIVE' ? 'Preventive Maintenance' : w.woType === 'INSPECTION' ? 'Inspection' : 'Maintenance Work Order';
        const repaired = w.repairs.map((x) => `${x.component} ${DONE[x.actionType]?.toLowerCase() ?? ''}`.trim()).join(', ');
        const summary = w.closure?.summary || (pm ? `${pm.planCode} ${pm.planName}` : null) || repaired || w.tasks[0]?.task || words(w.woType);
        return { id: `MWO-${w.id}`, assetId: w.assetId, date: w.closedAt ?? w.actualStart ?? w.plannedStart, event, referenceNo: w.woNo, summary, status: w.status };
      }),
      ...records.map((r) => ({ id: `CR-${r.id}`, assetId: r.assetId, date: r.calibrationDate, event: 'Calibration', referenceNo: r.recordNo, summary: `Calibration ${r.technicalResult}`, status: r.status })),
      ...claims.map((c) => ({ id: `WC-${c.id}`, assetId: c.assetId, date: c.claimDate, event: 'Warranty Claim', referenceNo: this.claimNo(c), summary: c.description, status: c.status })),
    ];
    return rows.map((r) => ({ ...r, asset: code(r.assetId) })).sort((a, b) => b.date.getTime() - a.date.getTime());
  }

  async failureHistory(assetId?: number) {
    const [list, asset] = await Promise.all([this.failures(assetId), this.assets()]);
    return list
      .map((f, i) => ({
        id: i + 1, asset: asset.get(f.assetId)?.equipmentCode ?? null, failureType: f.failureType, rootCause: f.rootCause ?? 'Not diagnosed',
        date: f.start, severity: f.severity, requestNo: f.requestNo, woNo: f.woNo, description: f.description,
        downtimeHours: f.end ? r1((f.end.getTime() - f.start.getTime()) / HOUR) : null, restoredAt: f.end,
      }))
      .reverse();
  }

  async repairHistory(assetId?: number) {
    const [orders, asset] = await Promise.all([this.orders(assetId), this.assets()]);
    const material = await this.materials(orders.flatMap((w) => w.repairs.map((x) => x.materialId).filter((m): m is number => !!m)));
    return orders
      .flatMap((w) =>
        w.repairs.map((x) => ({
          id: x.id, asset: asset.get(w.assetId)?.equipmentCode ?? null,
          repairAction: `${x.component} ${DONE[x.actionType] ?? words(x.actionType)}`,
          partReplaced: x.materialId ? material.get(x.materialId)?.materialName ?? null : null,
          testResult: w.tests[0]?.result ?? (w.testRequired ? 'NOT_TESTED' : 'NOT_REQUIRED'),
          date: x.completedAt ?? w.closedAt ?? w.actualStart, woNo: w.woNo, status: x.status, completedBy: x.completedBy, description: x.description,
        })),
      )
      .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
  }

  // ── Costs ──────────────────────────────────────────────────

  // Rates in force on a date: labour by the role booked, parts by material.
  // The standard figure is preferred where there are several.
  private async rates() {
    const [labour, material] = await Promise.all([
      this.prisma.labourCost.findMany({ where: { status: 'Active' }, orderBy: { effectiveFrom: 'desc' } }),
      this.prisma.materialCost.findMany({ where: { status: 'Active' }, orderBy: { effectiveFrom: 'desc' } }),
    ]);
    const inForce = (r: { effectiveFrom: Date; effectiveTo: Date | null }, at: Date) => r.effectiveFrom.getTime() <= at.getTime() && (!r.effectiveTo || r.effectiveTo.getTime() + DAY > at.getTime());
    const best = <T extends { effectiveFrom: Date; effectiveTo: Date | null }>(rows: T[], at: Date, standard: (r: T) => boolean) => {
      const live = rows.filter((r) => inForce(r, at));
      return live.find(standard) ?? live[0] ?? null;
    };
    return {
      labour: (role: string, at: Date) => best(labour.filter((r) => norm(r.roleSkill) === norm(role) || norm(r.labourRateCode) === norm(role)), at, (r) => r.rateType === 'Standard'),
      material: (id: number, at: Date) => best(material.filter((r) => r.materialId === id), at, (r) => r.costType === 'Standard'),
    };
  }

  // Each line that cost something on each order: parts used, labour booked
  // and vendor services, priced where a rate is known.
  private async lines(assetId?: number, loaded?: Order[]) {
    const orders = loaded ?? (await this.orders(assetId));
    const [vendors, rate, supplier] = await Promise.all([this.vendorServices(orders.map((w) => w.id)), this.rates(), this.suppliers()]);
    const material = await this.materials(orders.flatMap((w) => w.materialUsage.map((m) => m.materialId)));
    const lines: {
      id: string; kind: 'MATERIAL' | 'LABOUR' | 'VENDOR'; workOrderId: number; woNo: string; assetId: number; type: string; description: string;
      qty: number; uom: string; date: Date; amount: number | null; currency: string; missing: string | null; raw?: Record<string, unknown>;
    }[] = [];
    const order = new Map(orders.map((w) => [w.id, w]));
    for (const w of orders) {
      const at = w.actualStart ?? w.plannedStart;
      for (const m of w.materialUsage) {
        const used = Number(m.usedQty);
        if (used <= 0) continue;
        const name = material.get(m.materialId)?.materialName ?? `Material ${m.materialId}`;
        const cost = rate.material(m.materialId, at);
        lines.push({
          id: `M${m.id}`, kind: 'MATERIAL', workOrderId: w.id, woNo: w.woNo, assetId: w.assetId, type: words(m.category)!, description: name,
          qty: used, uom: m.uomCode, date: at, amount: cost ? r2(used * Number(cost.costAmount)) : null, currency: cost?.currency ?? 'MYR',
          missing: cost ? null : `No cost for ${name}`,
        });
      }
      for (const l of w.labour) {
        const hours = Number(l.hours);
        const cost = rate.labour(l.role, l.startTime);
        lines.push({
          id: `L${l.id}`, kind: 'LABOUR', workOrderId: w.id, woNo: w.woNo, assetId: w.assetId, type: 'Labour', description: `${l.employee} — ${hours} hours`,
          qty: hours, uom: 'HR', date: l.startTime, amount: cost ? r2(hours * Number(cost.standardRate)) : null, currency: cost?.currency ?? 'MYR',
          missing: cost ? null : `No labour rate for ${words(l.role)}`,
        });
      }
    }
    for (const v of vendors) {
      const w = order.get(v.workOrderId)!;
      lines.push({
        id: `V${v.id}`, kind: 'VENDOR', workOrderId: w.id, woNo: w.woNo, assetId: w.assetId, type: 'Vendor Service',
        description: `${supplier.get(v.supplierId) ?? 'Vendor'} — ${v.description}`, qty: Number(v.qty), uom: v.uom, date: v.serviceDate,
        amount: Number(v.amount), currency: v.currency, missing: null,
        raw: { workOrderId: v.workOrderId, supplierId: v.supplierId, serviceDescription: v.description, uom: v.uom, serviceDate: v.serviceDate, invoiceRef: v.invoiceRef, files: v.files ?? [], vendorAmount: Number(v.amount), currency: v.currency },
      });
    }
    return lines;
  }

  async parts(assetId?: number) {
    const [lines, asset] = await Promise.all([this.lines(assetId), this.assets()]);
    return lines
      .map(({ raw, ...l }) => ({ ...l, ...raw, qty: l.qty, asset: asset.get(l.assetId)?.equipmentCode ?? null, quantity: `${l.qty} ${l.uom}`, editable: l.kind === 'VENDOR' }))
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  }

  async costs(assetId?: number) {
    const orders = await this.orders(assetId);
    const [lines, asset] = await Promise.all([this.lines(assetId, orders), this.assets()]);
    return orders
      .filter((w) => w.status !== 'CANCELLED')
      .map((w) => {
        const mine = lines.filter((l) => l.workOrderId === w.id);
        // Only MYR is added up; anything else is named rather than converted.
        const sum = (kind: string) => r2(mine.filter((l) => l.kind === kind && l.amount !== null && l.currency === 'MYR').reduce((s, l) => s + l.amount!, 0));
        const notes = [
          ...new Set([
            ...mine.map((l) => l.missing).filter(Boolean),
            ...mine.filter((l) => l.amount !== null && l.currency !== 'MYR').map((l) => `${l.currency} ${l.amount} not converted`),
          ]),
        ];
        const labourCost = sum('LABOUR');
        const sparePartCost = sum('MATERIAL');
        const vendorCost = sum('VENDOR');
        return {
          id: w.id, woNo: w.woNo, asset: asset.get(w.assetId)?.equipmentCode ?? null, woType: w.woType, status: w.status, date: w.closedAt ?? w.actualStart ?? w.plannedStart,
          labourCost, sparePartCost, vendorCost, totalCost: r2(labourCost + sparePartCost + vendorCost), currency: 'MYR', notes: notes.join('; ') || null,
        };
      })
      .reverse();
  }

  // ── Vendor services (the Vendor rows of Parts / Labour / Vendor) ─

  private async parseVendor(d: any) {
    need(d, ['workOrderId', 'supplierId', 'serviceDescription', 'qty', 'uom', 'vendorAmount', 'serviceDate']);
    const w = await this.prisma.maintenanceWorkOrder.findUnique({ where: { id: Number(d.workOrderId) } });
    if (!w) throw new BadRequestException('Select a maintenance work order.');
    if (w.status === 'CANCELLED') throw new BadRequestException(`${w.woNo} is cancelled; nothing can be charged to it.`);
    const qty = num(d.qty);
    const amount = num(d.vendorAmount);
    if (!qty || qty <= 0) throw new BadRequestException('Quantity is above zero.');
    if (amount === null || amount < 0) throw new BadRequestException('Amount cannot be negative.');
    const currency = text(d.currency) ?? 'MYR';
    oneOf(currency, V.CURRENCIES, 'currency');
    return {
      workOrderId: w.id, supplierId: Number(d.supplierId), description: String(d.serviceDescription).trim().slice(0, 200), qty, uom: String(d.uom).slice(0, 20),
      amount, currency, serviceDate: when(d.serviceDate)!, invoiceRef: text(d.invoiceRef), files: arr(d.files).length ? arr(d.files) : Prisma.JsonNull,
    };
  }
  private vendorId(id: string) {
    const m = /^V(\d+)$/.exec(id);
    if (!m) throw new BadRequestException('Parts and labour are recorded on the work order; only vendor services are changed here.');
    return Number(m[1]);
  }
  async createVendor(d: any) {
    return this.prisma.mwoVendorService.create({ data: { ...(await this.parseVendor(d)), createdBy: text(d.by) } });
  }
  async updateVendor(id: string, d: any) {
    const vid = this.vendorId(id);
    if (!(await this.prisma.mwoVendorService.findUnique({ where: { id: vid } }))) throw new NotFoundException('Vendor service not found');
    return this.prisma.mwoVendorService.update({ where: { id: vid }, data: await this.parseVendor(d) });
  }
  async removeVendor(id: string) {
    const vid = this.vendorId(id);
    await this.prisma.mwoVendorService.delete({ where: { id: vid } }).catch(() => {
      throw new NotFoundException('Vendor service not found');
    });
    return { ok: true };
  }

  // ── Reliability & condition ────────────────────────────────

  // The same failure on the same asset more than once in the window.
  async repeats(assetId?: number) {
    const [list, asset] = await Promise.all([this.failures(assetId), this.assets()]);
    const since = new Date(today());
    since.setUTCMonth(since.getUTCMonth() - V.REPEAT_WINDOW_MONTHS);
    const groups = new Map<string, Failure[]>();
    for (const f of list.filter((x) => x.start >= since)) {
      const key = `${f.assetId}|${norm(f.failureType)}`;
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    return [...groups.values()]
      .filter((g) => g.length > 1)
      .map((g, i) => {
        const first = g[0].start;
        const last = g[g.length - 1].start;
        const period = first.getUTCFullYear() === last.getUTCFullYear()
          ? `${month(first)}${sameDay(first, last) || month(first) === month(last) ? '' : `–${month(last)}`} ${last.getUTCFullYear()}`
          : `${month(first)} ${first.getUTCFullYear()}–${month(last)} ${last.getUTCFullYear()}`;
        return {
          id: i + 1, asset: asset.get(g[0].assetId)?.equipmentCode ?? null, failureType: g[0].failureType, occurrenceCount: g.length, period,
          status: g.length >= V.REPEAT_WARNING_COUNT ? 'WARNING' : 'NORMAL', records: g.map((f) => f.requestNo ?? f.woNo).join(', '), lastOccurred: last,
        };
      })
      .sort((a, b) => b.occurrenceCount - a.occurrenceCount);
  }

  // Each failure with the time since the last one was put right (TBF) and how
  // long it took to put right (TTR); MTBF and MTTR are the means to date. The
  // first failure counts from when the asset went into service, if known.
  private async reliabilityRows(assetId?: number, loaded?: Order[]) {
    const [list, asset] = await Promise.all([this.failures(assetId, loaded), this.assets()]);
    const out = [];
    const byAsset = new Map<number, Failure[]>();
    for (const f of list) byAsset.set(f.assetId, [...(byAsset.get(f.assetId) ?? []), f]);
    for (const [aid, fails] of byAsset) {
      const e = asset.get(aid);
      const inService = e?.effectiveFrom ?? e?.purchaseDate ?? null;
      const tbfs: number[] = [];
      const ttrs: number[] = [];
      let upSince: Date | null = inService;
      for (const f of fails) {
        const tbf = upSince && f.start > upSince ? (f.start.getTime() - upSince.getTime()) / HOUR : null;
        const ttr = f.end ? Math.max(0, (f.end.getTime() - f.start.getTime()) / HOUR) : null;
        if (tbf !== null) tbfs.push(tbf);
        if (ttr !== null) ttrs.push(ttr);
        const mtbf = tbfs.length ? tbfs.reduce((s, n) => s + n, 0) / tbfs.length : null;
        const mttr = ttrs.length ? ttrs.reduce((s, n) => s + n, 0) / ttrs.length : null;
        out.push({
          assetId: aid, asset: e?.equipmentCode ?? null, requestNo: f.requestNo, woNo: f.woNo, failureType: f.failureType, failedAt: f.start, restoredAt: f.end,
          tbf: tbf === null ? null : r1(tbf), ttr: ttr === null ? null : r1(ttr),
          mtbf: mtbf === null ? null : r1(mtbf), mttr: mttr === null ? null : r1(mttr),
          failureRate: mtbf ? Math.round((1 / mtbf) * 1e5) / 1e5 : null,
          availability: mtbf !== null && mttr !== null && mtbf + mttr > 0 ? r2((mtbf / (mtbf + mttr)) * 100) : null,
        });
        // Up again once repaired; still down if not.
        upSince = f.end ?? null;
      }
    }
    return out;
  }
  async reliability(assetId?: number) {
    return (await this.reliabilityRows(assetId)).map((r, i) => ({ id: i + 1, ...r })).reverse();
  }

  // Planned = due (past its late tolerance) or already done; compliance is
  // done ÷ planned. Due dates come from each active plan's schedule and from
  // the orders raised, so a date never raised still counts as missed.
  private async pmRows(assetId?: number) {
    const now = today();
    const [plans, orders, asset] = await Promise.all([
      this.prisma.pmPlan.findMany({ include: { schedule: true, assets: { select: { assetId: true } } } }),
      this.prisma.maintenanceWorkOrder.findMany({ where: { pmPlanId: { not: null }, status: { not: 'CANCELLED' }, ...(assetId ? { assetId } : {}) } }),
      this.assets(),
    ]);
    type Due = { planId: number; assetId: number; due: Date; order?: (typeof orders)[number] };
    const dues = new Map<string, Due>();
    const key = (p: number, a: number, d: Date) => `${p}|${a}|${d.toISOString().slice(0, 10)}`;
    for (const p of plans) {
      if (p.status !== 'ACTIVE' || !p.schedule) continue;
      const assets = [...new Set(p.assets.map((a) => a.assetId))].filter((a) => !assetId || a === assetId);
      const start = p.effectiveFrom > p.schedule.startDate ? p.effectiveFrom : p.schedule.startDate;
      let from = start;
      for (let k = 0; k < 2000; k++) {
        const d = nextDue(p.schedule, from);
        if (!d || d > now || (p.effectiveTo && d > p.effectiveTo)) break;
        for (const a of assets) dues.set(key(p.id, a, d), { planId: p.id, assetId: a, due: d });
        from = new Date(d.getTime() + DAY);
      }
    }
    for (const w of orders) {
      const due = w.pmDueDate ?? new Date(Date.UTC(w.plannedStart.getUTCFullYear(), w.plannedStart.getUTCMonth(), w.plannedStart.getUTCDate()));
      const k = key(w.pmPlanId!, w.assetId, due);
      dues.set(k, { ...(dues.get(k) ?? { planId: w.pmPlanId!, assetId: w.assetId, due }), order: w });
    }
    const plan = new Map(plans.map((p) => [p.id, p]));
    return { dues: [...dues.values()], plan, asset, now };
  }
  async pmCompliance(assetId?: number) {
    const { dues, plan, asset, now } = await this.pmRows(assetId);
    type Due = (typeof dues)[number];
    const groups = new Map<string, Due[]>();
    for (const d of dues) {
      const k = `${d.planId}|${d.assetId}|${d.due.getUTCFullYear()}`;
      groups.set(k, [...(groups.get(k) ?? []), d]);
    }
    return [...groups.entries()]
      .map(([k, g], i) => {
        const p = plan.get(g[0].planId);
        const late = (p?.lateTolerance ?? 0) * DAY;
        const done = g.filter((d) => d.order && V.ORDER_DONE.includes(d.order.status));
        const overdue = g.filter((d) => !done.includes(d) && d.due.getTime() + late < now.getTime());
        const planned = done.length + overdue.length;
        return {
          id: i + 1, key: k, asset: asset.get(g[0].assetId)?.equipmentCode ?? null, year: g[0].due.getUTCFullYear(), planCode: p?.planCode ?? null, planName: p?.planName ?? null,
          plannedPm: planned, completedPm: done.length, overduePm: overdue.length, upcomingPm: g.length - planned,
          compliance: planned ? r1((done.length / planned) * 100) : null,
          lastCompleted: done.map((d) => d.order!.closedAt ?? d.due).sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
        };
      })
      .sort((a, b) => b.year - a.year || String(a.asset).localeCompare(String(b.asset)) || String(a.planCode).localeCompare(String(b.planCode)));
  }

  // Readings taken on work orders, oldest first per asset and parameter, with
  // the change since the previous one.
  async condition(assetId?: number) {
    const [orders, asset] = await Promise.all([this.orders(assetId), this.assets()]);
    const rows = orders.flatMap((w) => {
      const at = new Map(w.events.map((e) => [e.id, e.startTime]));
      return w.measurements.map((m) => {
        const reading = Number(m.beforeValue ?? m.afterValue);
        const lo = Number(m.lowerLimit);
        const hi = Number(m.upperLimit);
        return {
          id: m.id, woNo: w.woNo, woType: w.woType, assetId: w.assetId, asset: asset.get(w.assetId)?.equipmentCode ?? null,
          date: (m.eventId ? at.get(m.eventId) : null) ?? w.actualStart ?? w.plannedStart,
          parameter: m.measurement, reading, afterWork: m.beforeValue !== null ? Number(m.afterValue) : null, unit: m.uom,
          lowerLimit: lo, upperLimit: hi, condition: reading >= lo && reading <= hi ? 'NORMAL' : 'ALERT',
          change: null as number | null, trend: null as string | null,
        };
      });
    });
    rows.sort((a, b) => a.date.getTime() - b.date.getTime());
    const last = new Map<string, number>();
    for (const r of rows) {
      const k = `${r.assetId}|${norm(r.parameter)}`;
      const prev = last.get(k);
      if (prev !== undefined) {
        r.change = Math.round((r.reading - prev) * 1e4) / 1e4;
        r.trend = r.change > 0 ? 'RISING' : r.change < 0 ? 'FALLING' : 'STEADY';
      }
      last.set(k, r.reading);
    }
    return rows.reverse();
  }

  // ── Warranty claims ────────────────────────────────────────

  async warranty(assetId?: number) {
    const [rows, asset, supplier, orders] = await Promise.all([
      this.prisma.maintenanceWarrantyClaim.findMany({ where: assetId ? { assetId } : {}, orderBy: { claimDate: 'desc' } }),
      this.assets(),
      this.suppliers(),
      this.prisma.maintenanceWorkOrder.findMany({ select: { id: true, woNo: true } }),
    ]);
    const wo = new Map(orders.map((w) => [w.id, w.woNo]));
    return rows.map((c) => ({
      ...c, claimNo: this.claimNo(c), asset: asset.get(c.assetId)?.equipmentCode ?? null, vendor: supplier.get(c.supplierId) ?? null,
      woNo: c.workOrderId ? wo.get(c.workOrderId) ?? null : null, claimAmount: num(c.claimAmount), files: c.files ?? [],
      date: c.decisionDate ?? c.claimDate,
    }));
  }
  private async parseClaim(d: any) {
    need(d, ['assetId', 'supplierId', 'claimDate', 'description', 'status']);
    oneOf(d.status, V.WARRANTY_STATUSES, 'claim status');
    const assetId = Number(d.assetId);
    if (!(await this.prisma.equipment.findUnique({ where: { id: assetId } }))) throw new BadRequestException('Select an asset.');
    const workOrderId = num(d.workOrderId);
    if (workOrderId) {
      const w = await this.prisma.maintenanceWorkOrder.findUnique({ where: { id: workOrderId } });
      if (!w) throw new BadRequestException('Select a maintenance work order.');
      if (w.assetId !== assetId) throw new BadRequestException(`${w.woNo} is for another asset.`);
    }
    const amount = num(d.claimAmount);
    if (amount !== null && amount < 0) throw new BadRequestException('Claim amount cannot be negative.');
    const currency = text(d.currency) ?? 'MYR';
    oneOf(currency, V.CURRENCIES, 'currency');
    const claimDate = day(d.claimDate)!;
    const decided = d.status !== 'SUBMITTED';
    const decisionDate = decided ? day(d.decisionDate) ?? today() : null;
    if (decisionDate && decisionDate < claimDate) throw new BadRequestException('The decision date is before the claim date.');
    if (d.status === 'REJECTED' && !text(d.decisionRemarks)) throw new BadRequestException('Say why the claim was rejected.');
    return {
      assetId, workOrderId, supplierId: Number(d.supplierId), claimDate, component: text(d.component), description: String(d.description).trim().slice(0, 255),
      claimAmount: amount, currency, status: String(d.status), decisionDate, decisionRemarks: decided ? text(d.decisionRemarks) : null,
      files: arr(d.files).length ? arr(d.files) : Prisma.JsonNull,
    };
  }
  async createClaim(d: any) {
    return this.prisma.maintenanceWarrantyClaim.create({ data: { ...(await this.parseClaim(d)), createdBy: text(d.by) } });
  }
  async updateClaim(id: number, d: any) {
    if (!(await this.prisma.maintenanceWarrantyClaim.findUnique({ where: { id } }))) throw new NotFoundException('Warranty claim not found');
    return this.prisma.maintenanceWarrantyClaim.update({ where: { id }, data: await this.parseClaim(d) });
  }
  async removeClaim(id: number) {
    const c = await this.prisma.maintenanceWarrantyClaim.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Warranty claim not found');
    if (c.status !== 'SUBMITTED') throw new BadRequestException(`${this.claimNo(c)} is ${c.status.toLowerCase()}; a decided claim is kept.`);
    await this.prisma.maintenanceWarrantyClaim.delete({ where: { id } });
    return { ok: true };
  }

  // ── Documents ──────────────────────────────────────────────

  // Every file held against an asset's maintenance records, plus the ones
  // uploaded here. Each row names where the file lives so it can be opened.
  private async files(assetId?: number) {
    const where = assetId ? { assetId } : {};
    const [docs, requests, orders, records, claims] = await Promise.all([
      this.prisma.maintenanceDocument.findMany({ where }),
      this.prisma.maintenanceRequest.findMany({ where: assetId ? { assetId } : { assetId: { not: null } }, select: { id: true, requestNo: true, assetId: true, troubleshooting: { select: { id: true, attachments: true, performedAt: true, performedBy: true } } } }),
      this.prisma.maintenanceWorkOrder.findMany({ where, select: { id: true, woNo: true, woType: true, assetId: true, diagnoses: { select: { id: true, evidence: true, diagnosedAt: true, diagnosedBy: true } }, tests: { select: { id: true, evidence: true, testedAt: true, testedBy: true } } } }),
      this.prisma.calRecord.findMany({ where, select: { id: true, recordNo: true, assetId: true, certificates: { select: { id: true, files: true, issuedDate: true, verifiedBy: true } }, failures: { select: { actions: { select: { id: true, evidence: true, completedDate: true, assignedTo: true } } } } } }),
      this.prisma.maintenanceWarrantyClaim.findMany({ where }),
    ]);
    const vendors = await this.vendorServices(orders.map((w) => w.id));
    const order = new Map(orders.map((w) => [w.id, w]));
    type File = { name: string; dataUrl?: string };
    const out: { id: string; assetId: number; documentName: string; documentType: string; relatedType: string; relatedNo: string | null; uploadedAt: Date | null; uploadedBy: string | null; file: File; source: string; remarks?: string | null }[] = [];
    const add = (src: string, id: number, list: unknown, base: Omit<(typeof out)[number], 'id' | 'documentName' | 'file' | 'source'>) =>
      arr(list).forEach((f: File, i) => f?.name && out.push({ ...base, id: `${src}-${id}-${i}`, documentName: f.name, file: f, source: src }));
    const woType = (w: { woType: string }) => (w.woType === 'INSPECTION' ? 'Inspection Record' : 'Maintenance Work Order');

    for (const d of docs) {
      const f = d.file as File;
      out.push({ id: String(d.id), assetId: d.assetId, documentName: d.documentName, documentType: d.documentType, relatedType: RELATED[d.relatedType] ?? d.relatedType, relatedNo: null, uploadedAt: d.uploadedAt, uploadedBy: d.uploadedBy, file: f, source: 'DOC', remarks: d.remarks });
    }
    for (const r of requests) for (const t of r.troubleshooting) add('mrt', t.id, t.attachments, { assetId: r.assetId!, documentType: 'EVIDENCE', relatedType: 'Maintenance Request', relatedNo: r.requestNo, uploadedAt: t.performedAt, uploadedBy: t.performedBy });
    for (const w of orders) {
      for (const x of w.diagnoses) add('dx', x.id, x.evidence, { assetId: w.assetId, documentType: 'EVIDENCE', relatedType: woType(w), relatedNo: w.woNo, uploadedAt: x.diagnosedAt, uploadedBy: x.diagnosedBy });
      for (const x of w.tests) add('test', x.id, x.evidence, { assetId: w.assetId, documentType: w.woType === 'INSPECTION' ? 'INSPECTION_REPORT' : 'TEST_REPORT', relatedType: woType(w), relatedNo: w.woNo, uploadedAt: x.testedAt, uploadedBy: x.testedBy });
    }
    for (const v of vendors) {
      const w = order.get(v.workOrderId)!;
      add('vs', v.id, v.files, { assetId: w.assetId, documentType: 'SERVICE_REPORT', relatedType: woType(w), relatedNo: w.woNo, uploadedAt: v.createdAt, uploadedBy: v.createdBy });
    }
    for (const r of records) {
      for (const c of r.certificates) add('cert', c.id, c.files, { assetId: r.assetId, documentType: 'CERTIFICATE', relatedType: 'Calibration Record', relatedNo: r.recordNo, uploadedAt: c.issuedDate, uploadedBy: c.verifiedBy });
      for (const a of r.failures.flatMap((f) => f.actions)) add('cca', a.id, a.evidence, { assetId: r.assetId, documentType: 'EVIDENCE', relatedType: 'Calibration Record', relatedNo: r.recordNo, uploadedAt: a.completedDate, uploadedBy: a.assignedTo });
    }
    for (const c of claims) add('wc', c.id, c.files, { assetId: c.assetId, documentType: 'WARRANTY_DOCUMENT', relatedType: 'Warranty Record', relatedNo: this.claimNo(c), uploadedAt: c.createdAt, uploadedBy: c.createdBy });
    return { out, docs };
  }

  async documents(assetId?: number) {
    const [{ out, docs }, asset, related] = await Promise.all([this.files(assetId), this.assets(), this.related()]);
    const label = new Map(related.map((r) => [`${r.type}|${r.value}`, r.label.split(' ')[0]]));
    const doc = new Map(docs.map((d) => [String(d.id), d]));
    return out
      .map(({ file, ...d }) => {
        const own = doc.get(d.id);
        return {
          ...d, asset: asset.get(d.assetId)?.equipmentCode ?? null, uploaded: d.source === 'DOC',
          relatedNo: own ? (own.relatedId ? label.get(`${own.relatedType}|${own.relatedId}`) ?? null : asset.get(own.assetId)?.equipmentCode ?? null) : d.relatedNo,
          hasFile: !!file?.dataUrl,
        };
      })
      .sort((a, b) => (b.uploadedAt?.getTime() ?? 0) - (a.uploadedAt?.getTime() ?? 0));
  }

  async file(ref: string) {
    const { out } = await this.files();
    const hit = out.find((d) => d.id === ref);
    if (!hit?.file?.dataUrl) throw new NotFoundException('File not found');
    return { name: hit.file.name, dataUrl: hit.file.dataUrl };
  }

  // One document per file attached.
  async createDocuments(d: any) {
    need(d, ['assetId', 'documentType', 'relatedType']);
    oneOf(d.documentType, V.DOCUMENT_TYPES, 'document type');
    oneOf(d.relatedType, V.RELATED_TYPES.map((t) => t.value), 'related record type');
    const assetId = Number(d.assetId);
    if (!(await this.prisma.equipment.findUnique({ where: { id: assetId } }))) throw new BadRequestException('Select an asset.');
    const relatedId = d.relatedType === 'ASSET' ? null : num(d.relatedId);
    if (d.relatedType !== 'ASSET') {
      if (!relatedId) throw new BadRequestException('Select the related record.');
      const hit = (await this.related()).find((r) => r.type === d.relatedType && r.value === relatedId);
      if (!hit) throw new BadRequestException('The related record was not found.');
      if (hit.assetId !== assetId) throw new BadRequestException(`${hit.label.split(' ')[0]} is for another asset.`);
    }
    const files = arr(d.file).filter((f) => f?.name && f?.dataUrl);
    if (!files.length) throw new BadRequestException('Attach the document.');
    const name = text(d.documentName);
    await this.prisma.maintenanceDocument.createMany({
      data: files.map((f) => ({
        assetId, documentType: d.documentType, relatedType: d.relatedType, relatedId, file: f, remarks: text(d.remarks)?.slice(0, 255) ?? null, uploadedBy: text(d.by),
        documentName: (files.length === 1 && name ? name : f.name).slice(0, 150),
      })),
    });
    return { created: files.length };
  }
  async removeDocument(id: string) {
    if (!/^\d+$/.test(id)) throw new BadRequestException('This file belongs to its record; remove it there.');
    await this.prisma.maintenanceDocument.delete({ where: { id: Number(id) } }).catch(() => {
      throw new NotFoundException('Document not found');
    });
    return { ok: true };
  }

  // ── Snapshot ───────────────────────────────────────────────

  // Where each asset with any maintenance record stands today.
  async snapshot(assetId?: number) {
    const orders = await this.orders(assetId);
    const yearAgo = new Date(today().getTime() - 365 * DAY);
    const [asset, requests, reliability, pm, plans, control, lines, claims, calPlans] = await Promise.all([
      this.assets(),
      this.prisma.maintenanceRequest.findMany({ where: assetId ? { assetId } : { assetId: { not: null } }, select: { assetId: true, status: true } }),
      this.reliabilityRows(assetId, orders),
      this.pmRows(assetId),
      this.prisma.pmPlan.findMany({ where: { status: 'ACTIVE' }, include: { schedule: true, assets: { select: { assetId: true } } } }),
      this.cal.control(),
      this.lines(assetId, orders),
      this.prisma.maintenanceWarrantyClaim.findMany({ where: assetId ? { assetId } : {}, select: { assetId: true, status: true } }),
      this.prisma.calPlan.findMany({ select: { id: true, assetId: true } }),
    ]);
    const calAsset = new Map(calPlans.map((p) => [p.id, p.assetId]));
    const ids = new Set<number>([
      ...orders.map((w) => w.assetId), ...requests.map((r) => r.assetId!), ...plans.flatMap((p) => p.assets.map((a) => a.assetId)),
      ...calPlans.map((p) => p.assetId), ...claims.map((c) => c.assetId),
    ]);
    if (assetId) [...ids].forEach((i) => i !== assetId && ids.delete(i));
    const from = today();
    const order = new Map(orders.map((w) => [w.id, w]));
    return [...ids]
      .map((aid) => {
        const e = asset.get(aid);
        const rel = reliability.filter((r) => r.assetId === aid);
        const latest = rel[rel.length - 1];
        const dues = pm.dues.filter((d) => d.assetId === aid);
        const done = dues.filter((d) => d.order && V.ORDER_DONE.includes(d.order.status)).length;
        const overdue = dues.filter((d) => !(d.order && V.ORDER_DONE.includes(d.order.status)) && d.due.getTime() + (pm.plan.get(d.planId)?.lateTolerance ?? 0) * DAY < pm.now.getTime()).length;
        const nextPm = plans
          .filter((p) => p.schedule && p.assets.some((a) => a.assetId === aid))
          .map((p) => nextDue(p.schedule!, from))
          .filter((d): d is Date => !!d)
          .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
        const cal = control.filter((c) => calAsset.get(c.id) === aid && c.planStatus === 'ACTIVE');
        const calWorst = ['Failed', 'Overdue', 'Not Calibrated', 'Valid'].find((s) => cal.some((c) => c.calibrationStatus === s)) ?? null;
        const nextCal = cal.map((c) => c.nextDueDate).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
        const cost = lines.filter((l) => l.assetId === aid && l.amount !== null && l.currency === 'MYR' && l.date >= yearAgo && order.get(l.workOrderId)?.status !== 'CANCELLED');
        return {
          id: aid, asset: e?.equipmentCode ?? null, assetName: e?.equipmentName ?? null, assetStatus: e?.status ?? null,
          openRequests: requests.filter((r) => r.assetId === aid && !V.REQUEST_CLOSED.includes(r.status)).length,
          openWorkOrders: orders.filter((w) => w.assetId === aid && !V.ORDER_OPEN_EXCLUDED.includes(w.status)).length,
          failures12m: rel.filter((r) => r.failedAt >= yearAgo).length,
          lastFailure: latest?.failedAt ?? null,
          mtbf: latest?.mtbf ?? null, mttr: latest?.mttr ?? null, availability: latest?.availability ?? null,
          pmCompliance: done + overdue ? r1((done / (done + overdue)) * 100) : null, overduePm: overdue, nextPmDue: nextPm,
          calibrationStatus: calWorst, nextCalibrationDue: nextCal,
          cost12m: r2(cost.reduce((s, l) => s + l.amount!, 0)),
          openWarrantyClaims: claims.filter((c) => c.assetId === aid && c.status === 'SUBMITTED').length,
        };
      })
      .sort((a, b) => String(a.asset).localeCompare(String(b.asset)));
  }
}
