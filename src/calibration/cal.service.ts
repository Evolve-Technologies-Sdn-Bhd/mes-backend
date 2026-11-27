import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import * as V from './cal.options';

type Db = Prisma.TransactionClient | PrismaService;

const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const num = (v: unknown) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const bool = (v: unknown) => v === true || v === 'Yes' || v === 'true' || v === 1;
const when = (v: unknown) => (v ? new Date(String(v)) : null);
const day = (v: unknown) => (v ? new Date(String(v).slice(0, 10)) : null);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const code = (prefix: string, id: number, width = 3) => `${prefix}-${String(id).padStart(width, '0')}`;
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
// Readings carry their own precision; differences are kept to it.
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function need(d: Record<string, any>, keys: string[], where = '') {
  const missing = keys.filter((k) => text(d[k]) === null);
  if (missing.length) throw new BadRequestException(`${where}Missing: ${missing.join(', ')}.`);
}
function oneOf(value: unknown, options: string[], label: string) {
  if (!options.includes(String(value))) throw new BadRequestException(`Select ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}.`);
}
function number(value: unknown, label: string) {
  const n = num(value);
  if (n === null) throw new BadRequestException(`${label} is required.`);
  return n;
}

const today = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
};
// The date a calibration falls due again, by the plan's frequency.
function plus(date: Date, value: number, unit: string) {
  const d = new Date(date);
  if (unit === 'DAY') d.setUTCDate(d.getUTCDate() + value);
  if (unit === 'WEEK') d.setUTCDate(d.getUTCDate() + 7 * value);
  if (unit === 'MONTH') d.setUTCMonth(d.getUTCMonth() + value);
  if (unit === 'YEAR') d.setUTCFullYear(d.getUTCFullYear() + value);
  return d;
}
const judge = (error: number, min: number, max: number) => (error >= min && error <= max ? 'PASS' : 'FAIL');

@Injectable()
export class CalService {
  constructor(private prisma: PrismaService) {}

  private audit(db: Db, a: { recordId?: number | null; entityType: string; entityCode: string; eventType: string; previousValue?: string | null; newValue?: string | null; changedBy?: string | null; remarks?: string | null }) {
    return db.calAudit.create({ data: { ...a, remarks: a.remarks?.slice(0, 255) ?? null } });
  }

  // ── What the forms pick from ───────────────────────────────

  private async assets() {
    const rows = await this.prisma.equipment.findMany({ select: { id: true, equipmentCode: true, equipmentName: true, status: true }, orderBy: { equipmentCode: 'asc' } });
    return new Map(rows.map((e) => [e.id, e]));
  }

  async options(kind: string) {
    if (kind === 'assets') return [...(await this.assets()).values()].map((e) => ({ value: e.id, label: `${e.equipmentCode} ${e.equipmentName}`, code: e.equipmentCode }));
    if (kind === 'users') return (await this.prisma.user.findMany({ where: { isActive: true }, select: { fullName: true }, orderBy: { fullName: 'asc' } })).map((u) => ({ value: u.fullName, label: u.fullName }));
    if (kind === 'uoms') return (await this.prisma.unitOfMeasure.findMany({ where: { status: 'Active' }, select: { uomCode: true }, orderBy: { uomCode: 'asc' } })).map((u) => ({ value: u.uomCode, label: u.uomCode }));
    if (kind === 'suppliers') {
      const rows = await this.prisma.businessPartner.findMany({ where: { status: 'Active', classes: { some: { classType: { in: ['Supplier', 'ServiceProvider', 'Subcontractor'] } } } }, select: { id: true, partnerName: true }, orderBy: { partnerName: 'asc' } });
      return rows.map((p) => ({ value: p.id, label: p.partnerName }));
    }
    if (kind === 'plans') {
      const rows = await this.prisma.calPlan.findMany({ orderBy: { planCode: 'asc' } });
      return rows.map((p) => ({ value: p.id, label: `${p.planCode} ${p.planName}`, status: p.status, assetId: p.assetId, calibrationType: p.calibrationType }));
    }
    if (kind === 'points') {
      const rows = await this.prisma.calPoint.findMany({ orderBy: [{ planId: 'asc' }, { seq: 'asc' }] });
      return rows.map((p) => ({ value: p.id, label: `${p.pointName} (${Number(p.nominal)} ${p.uom})`, planId: p.planId, pointName: p.pointName, nominal: Number(p.nominal), uom: p.uom, toleranceMin: Number(p.toleranceMin), toleranceMax: Number(p.toleranceMax), standardRequirement: p.standardRequirement, standardAssetId: p.standardAssetId }));
    }
    if (kind === 'records') {
      const rows = await this.prisma.calRecord.findMany({ orderBy: { id: 'desc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.recordNo} · ${ymd(r.calibrationDate)} · ${r.technicalResult} · ${r.status}`, planId: r.planId, status: r.status, technicalResult: r.technicalResult }));
    }
    if (kind === 'failures') {
      const rows = await this.prisma.calFailure.findMany({ orderBy: { id: 'desc' } });
      return rows.map((f) => ({ value: f.id, label: `${code('CF', f.id)} · ${f.failureType} · ${f.status}`, status: f.status }));
    }
    throw new NotFoundException();
  }

  // ── Plans ──────────────────────────────────────────────────

  private async plan(id: number) {
    const p = await this.prisma.calPlan.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Calibration plan not found');
    return p;
  }

  async plans() {
    const [rows, asset] = await Promise.all([this.prisma.calPlan.findMany({ include: { _count: { select: { points: true } } }, orderBy: { planCode: 'asc' } }), this.assets()]);
    return rows.map(({ _count, ...p }) => ({
      ...p,
      asset: asset.get(p.assetId)?.equipmentCode ?? null,
      revision: `Rev ${p.revisionNo}`,
      procedureCode: code('PROC', p.id),
      temperatureMin: num(p.temperatureMin), temperatureMax: num(p.temperatureMax), humidityMin: num(p.humidityMin), humidityMax: num(p.humidityMax),
      pointCount: _count.points,
    }));
  }

  async detail(id: number) {
    const p = await this.prisma.calPlan.findUnique({ where: { id }, include: { points: { orderBy: { seq: 'asc' } } } });
    if (!p) throw new NotFoundException('Calibration plan not found');
    return {
      ...p,
      effectiveDate: ymd(p.effectiveDate),
      procedureCode: code('PROC', p.id),
      temperatureMin: num(p.temperatureMin), temperatureMax: num(p.temperatureMax), humidityMin: num(p.humidityMin), humidityMax: num(p.humidityMax),
      points: p.points.map((x) => ({ ...x, key: `p${x.id}`, nominal: Number(x.nominal), toleranceMin: Number(x.toleranceMin), toleranceMax: Number(x.toleranceMax) })),
    };
  }

  private parsePlan(d: any) {
    need(d, ['planName', 'assetId', 'calibrationType', 'frequencyValue', 'frequencyUnit', 'revisionNo', 'effectiveDate', 'status']);
    oneOf(d.calibrationType, V.CALIBRATION_TYPES, 'calibration type');
    oneOf(d.frequencyUnit, V.FREQUENCY_UNITS, 'frequency unit');
    oneOf(d.status, V.PLAN_STATUSES, 'plan status');
    const frequencyValue = number(d.frequencyValue, 'Frequency value');
    if (frequencyValue < 1 || !Number.isInteger(frequencyValue)) throw new BadRequestException('Frequency value is a whole number from 1.');
    const points = arr(d.points).map((p, i) => {
      const at = `Point ${i + 1}: `;
      need(p, ['pointName', 'uom', 'standardRequirement'], at);
      oneOf(p.standardRequirement, V.STANDARD_REQUIREMENTS, 'standard requirement');
      const tolMin = number(p.toleranceMin, `${at}Tolerance min`);
      const tolMax = number(p.toleranceMax, `${at}Tolerance max`);
      if (tolMin > tolMax) throw new BadRequestException(`${at}tolerance min is above tolerance max.`);
      if (p.standardRequirement === 'REQUIRED' && !num(p.standardAssetId)) throw new BadRequestException(`${at}a required standard names its standard asset.`);
      return { seq: number(p.seq ?? i + 1, `${at}Sequence`), pointName: String(p.pointName).trim(), nominal: number(p.nominal, `${at}Nominal value`), uom: String(p.uom), toleranceMin: tolMin, toleranceMax: tolMax, standardRequirement: p.standardRequirement, standardAssetId: num(p.standardAssetId), remarks: text(p.remarks) };
    });
    if (!points.length) throw new BadRequestException('Add at least one calibration point.');
    if (new Set(points.map((p) => p.seq)).size !== points.length) throw new BadRequestException('Two points share a sequence number.');
    need(d, ['procedureName', 'procedureRevision', 'documentReference', 'temperatureUnit'], 'Procedure: ');
    oneOf(d.temperatureUnit, V.TEMPERATURE_UNITS, 'temperature unit');
    const range = (lo: unknown, hi: unknown, label: string) => {
      const a = number(lo, `Minimum ${label}`);
      const b = number(hi, `Maximum ${label}`);
      if (a > b) throw new BadRequestException(`Minimum ${label} is above the maximum.`);
      return [a, b];
    };
    const [temperatureMin, temperatureMax] = range(d.temperatureMin, d.temperatureMax, 'temperature');
    const [humidityMin, humidityMax] = range(d.humidityMin, d.humidityMax, 'humidity');
    return {
      plan: {
        planName: String(d.planName).trim(), assetId: Number(d.assetId), calibrationType: d.calibrationType, frequencyValue, frequencyUnit: d.frequencyUnit,
        revisionNo: number(d.revisionNo, 'Revision no.'), effectiveDate: day(d.effectiveDate)!, status: d.status, description: text(d.description),
        procedureName: String(d.procedureName).trim(), procedureRevision: String(d.procedureRevision).trim(), documentReference: String(d.documentReference).trim(),
        temperatureMin, temperatureMax, temperatureUnit: d.temperatureUnit, humidityMin, humidityMax, stabilizationMinutes: number(d.stabilizationMinutes, 'Stabilization time'),
      },
      points,
    };
  }

  // An active plan always has its next calibration scheduled.
  private async firstSchedule(db: Db, p: { id: number; assetId: number; status: string; effectiveDate: Date }) {
    if (p.status !== 'ACTIVE') return;
    if (await db.calSchedule.count({ where: { planId: p.id, recordId: null } })) return;
    if (await db.calRecord.count({ where: { planId: p.id } })) return;
    await db.calSchedule.create({ data: { planId: p.id, assetId: p.assetId, scheduledDate: new Date(p.effectiveDate.getTime() - 7 * 86_400_000), dueDate: p.effectiveDate, remarks: 'First calibration' } });
  }

  async savePlan(d: any, id?: number, by?: string | null) {
    const { plan, points } = this.parsePlan(d);
    if (id) await this.plan(id);
    return this.prisma.$transaction(async (tx) => {
      let p;
      if (id) {
        // Points still listed are updated in place, so results keep pointing at
        // them; a point with results can't be dropped.
        const used = new Set((await tx.calResult.findMany({ where: { record: { planId: id } }, select: { pointId: true } })).map((r) => r.pointId));
        const mine = new Set((await tx.calPoint.findMany({ where: { planId: id }, select: { id: true } })).map((x) => x.id));
        const keep = arr(d.points).map((x) => num(x.id)).filter((x) => x && mine.has(x)) as number[];
        if ([...used].some((u) => !keep.includes(u))) throw new BadRequestException('A point with recorded results cannot be removed.');
        await tx.calPoint.deleteMany({ where: { planId: id, id: { notIn: keep } } });
        p = await tx.calPlan.update({ where: { id }, data: plan });
        for (const [i, pt] of points.entries()) {
          const existing = num(arr(d.points)[i].id);
          if (existing && keep.includes(existing)) await tx.calPoint.update({ where: { id: existing }, data: pt });
          else await tx.calPoint.create({ data: { ...pt, planId: id } });
        }
      } else {
        const codes = await tx.calPlan.findMany({ where: { planCode: { startsWith: 'CP-' } }, select: { planCode: true } });
        const planCode = code('CP', Math.max(0, ...codes.map((c) => Number(c.planCode.slice(3)) || 0)) + 1);
        p = await tx.calPlan.create({ data: { ...plan, planCode, createdBy: by ?? null } });
        await tx.calPoint.createMany({ data: points.map((pt) => ({ ...pt, planId: p.id })) });
      }
      await this.firstSchedule(tx, p);
      return p;
    });
  }

  async removePlan(id: number) {
    const p = await this.plan(id);
    if (await this.prisma.calRecord.count({ where: { planId: id } })) throw new BadRequestException(`${p.planCode} has calibration records; make it inactive instead.`);
    return this.prisma.calPlan.delete({ where: { id } });
  }

  async points(planId?: number) {
    const [rows, asset] = await Promise.all([this.prisma.calPoint.findMany({ where: planId ? { planId } : {}, include: { plan: { select: { planCode: true } } }, orderBy: [{ planId: 'asc' }, { seq: 'asc' }] }), this.assets()]);
    return rows.map(({ plan, ...p }) => {
      const s = p.standardAssetId ? asset.get(p.standardAssetId) : null;
      return {
        ...p, planCode: plan.planCode, pointCode: `P${String(p.seq).padStart(2, '0')}`, pointNo: code('CPP', p.id),
        nominal: Number(p.nominal), toleranceMin: Number(p.toleranceMin), toleranceMax: Number(p.toleranceMax),
        standardAsset: s?.equipmentCode ?? null, standard: s ? `${s.equipmentCode} ${s.equipmentName}` : null,
      };
    });
  }

  // Where each plan's asset stands: its last good calibration, when the next
  // is due, and whether it is overdue.
  async control(planId?: number) {
    const [plans, asset] = await Promise.all([
      this.prisma.calPlan.findMany({ where: planId ? { id: planId } : {}, include: { records: { orderBy: { calibrationDate: 'desc' } }, schedules: { where: { recordId: null }, orderBy: { dueDate: 'asc' } } }, orderBy: { planCode: 'asc' } }),
      this.assets(),
    ]);
    const now = today();
    return plans.map((p) => {
      const decided = p.records.filter((r) => ['APPROVED', 'CLOSED', 'REJECTED'].includes(r.status));
      const lastPass = decided.find((r) => r.status === 'APPROVED' && r.technicalResult === 'PASS');
      const latest = decided[0];
      const nextDue = p.schedules[0]?.dueDate ?? (lastPass ? plus(lastPass.calibrationDate, p.frequencyValue, p.frequencyUnit) : p.effectiveDate);
      const overdueDays = Math.max(0, Math.floor((now.getTime() - nextDue.getTime()) / 86_400_000));
      const status =
        latest && latest !== lastPass && latest.technicalResult !== 'PASS' ? 'Failed'
        : overdueDays > 0 ? 'Overdue'
        : lastPass ? 'Valid'
        : 'Not Calibrated';
      return {
        id: p.id, planCode: p.planCode, planStatus: p.status, asset: asset.get(p.assetId)?.equipmentCode ?? null,
        calibrationStatus: status, lastCalibrationDate: lastPass?.calibrationDate ?? null, nextDueDate: nextDue, overdueDays, recordCount: p.records.length,
      };
    });
  }

  // ── Schedules ──────────────────────────────────────────────

  async schedules(planId?: number) {
    const [rows, asset, records] = await Promise.all([
      this.prisma.calSchedule.findMany({ where: planId ? { planId } : {}, include: { plan: { select: { planCode: true } } }, orderBy: { dueDate: 'desc' } }),
      this.assets(),
      this.prisma.calRecord.findMany({ select: { id: true, recordNo: true } }),
    ]);
    const recordNo = new Map(records.map((r) => [r.id, r.recordNo]));
    const now = today();
    return rows.map(({ plan, ...s }) => ({
      ...s, scheduleNo: code('SCH', s.id), planCode: plan.planCode, asset: asset.get(s.assetId)?.equipmentCode ?? null,
      recordNo: s.recordId ? recordNo.get(s.recordId) ?? null : null,
      status: s.recordId ? 'COMPLETED' : s.dueDate < now ? 'OVERDUE' : 'PLANNED',
    }));
  }

  private async scheduleData(d: any) {
    need(d, ['planId', 'scheduledDate', 'dueDate']);
    const p = await this.plan(Number(d.planId));
    if (p.status === 'INACTIVE') throw new BadRequestException(`${p.planCode} is inactive.`);
    const scheduledDate = when(d.scheduledDate)!;
    const dueDate = when(d.dueDate)!;
    if (dueDate < scheduledDate) throw new BadRequestException('The due date is before the scheduled date.');
    let recordId: number | null = null;
    if (num(d.recordId)) {
      const r = await this.prisma.calRecord.findUnique({ where: { id: Number(d.recordId) } });
      if (!r || r.planId !== p.id) throw new BadRequestException('That record is for another plan.');
      recordId = r.id;
      if (!when(d.completionDate)) throw new BadRequestException('A completed schedule has its completion date.');
    }
    return { planId: p.id, assetId: num(d.assetId) ?? p.assetId, scheduledDate, dueDate, recordId, completionDate: recordId ? when(d.completionDate) : null, remarks: text(d.remarks) };
  }
  async createSchedule(d: any) {
    return this.prisma.calSchedule.create({ data: await this.scheduleData(d) });
  }
  async updateSchedule(id: number, d: any) {
    const s = await this.prisma.calSchedule.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Schedule not found');
    return this.prisma.calSchedule.update({ where: { id }, data: await this.scheduleData({ ...s, ...d }) });
  }
  async removeSchedule(id: number) {
    const s = await this.prisma.calSchedule.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Schedule not found');
    if (s.recordId) throw new BadRequestException('A completed schedule stays with its record.');
    return this.prisma.calSchedule.delete({ where: { id } });
  }

  // ── Records ────────────────────────────────────────────────

  private async record(id: number) {
    const r = await this.prisma.calRecord.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Calibration record not found');
    return r;
  }

  async records(planId?: number) {
    const [rows, asset, partners] = await Promise.all([
      this.prisma.calRecord.findMany({ where: planId ? { planId } : {}, include: { plan: { select: { planCode: true } } }, orderBy: { id: 'desc' } }),
      this.assets(),
      this.prisma.businessPartner.findMany({ select: { id: true, partnerName: true } }),
    ]);
    const partner = new Map(partners.map((p) => [p.id, p.partnerName]));
    return rows.map(({ plan, ...r }) => ({
      ...r, planCode: plan.planCode, asset: asset.get(r.assetId)?.equipmentCode ?? null,
      provider: r.providerId ? partner.get(r.providerId) ?? null : r.serviceType === 'INTERNAL' ? 'Internal Technician' : null,
      actualTemperature: Number(r.actualTemperature), actualHumidity: Number(r.actualHumidity),
    }));
  }

  // One calibration, whole: what was done, against which standards, and what
  // each point read before and after adjustment. The result follows the points.
  async createRecord(d: any) {
    need(d, ['planId', 'calibrationDate', 'serviceType', 'technicalResult', 'performedBy', 'startTime', 'endTime', 'temperatureUnit']);
    const p = await this.plan(Number(d.planId));
    if (p.status !== 'ACTIVE') throw new BadRequestException(`${p.planCode} is ${p.status}; calibrate against an active plan.`);
    if (num(d.assetId) && Number(d.assetId) !== p.assetId) throw new BadRequestException(`${p.planCode} is for another asset.`);
    oneOf(d.serviceType, V.SERVICE_TYPES, 'service type');
    oneOf(d.technicalResult, V.TECHNICAL_RESULTS, 'technical result');
    oneOf(d.temperatureUnit, V.TEMPERATURE_UNITS, 'temperature unit');
    if (d.serviceType === 'EXTERNAL' && !num(d.providerId)) throw new BadRequestException('An external calibration names its provider.');
    const calibrationDate = day(d.calibrationDate)!;
    const startTime = when(d.startTime)!;
    const endTime = when(d.endTime)!;
    if (endTime < startTime) throw new BadRequestException('The end time is before the start time.');
    const temperature = number(d.actualTemperature, 'Actual temperature');
    const humidity = number(d.actualHumidity, 'Actual humidity');

    const standards = arr(d.standards).map((s, i) => {
      need(s, ['standardAssetId', 'certificateNo', 'expiryDate', 'verificationStatus'], `Standard ${i + 1}: `);
      oneOf(s.verificationStatus, V.STANDARD_STATUSES, 'verification status');
      const expiryDate = day(s.expiryDate)!;
      // A certificate past its expiry on the day can't be called valid.
      if (s.verificationStatus === 'VALID' && expiryDate < calibrationDate) throw new BadRequestException(`Standard ${i + 1}: its certificate expired on ${ymd(expiryDate)}.`);
      return { standardAssetId: Number(s.standardAssetId), certificateNo: String(s.certificateNo).trim(), expiryDate, verificationStatus: s.verificationStatus, remarks: text(s.remarks) };
    });

    const points = await this.prisma.calPoint.findMany({ where: { planId: p.id } });
    const results = arr(d.results).map((r, i) => {
      const at = `Result ${i + 1}: `;
      const pt = points.find((x) => x.id === Number(r.pointId));
      if (!pt) throw new BadRequestException(`${at}pick one of the plan's calibration points.`);
      const nominal = Number(pt.nominal);
      const min = Number(pt.toleranceMin);
      const max = Number(pt.toleranceMax);
      const asFound = number(r.asFound, `${at}As-found reading`);
      const asFoundError = round(asFound - nominal);
      const asFoundResult = judge(asFoundError, min, max);
      const adjusted = bool(r.adjustmentRequired);
      let left: { asLeft: number; asLeftError: number; asLeftResult: string; asLeftUncertainty: number | null } | null = null;
      if (adjusted) {
        oneOf(r.adjustmentType, V.ADJUSTMENT_TYPES, 'adjustment type');
        need(r, ['adjustedBy'], at);
        const asLeft = number(r.asLeft, `${at}As-left reading`);
        const asLeftError = round(asLeft - nominal);
        left = { asLeft, asLeftError, asLeftResult: judge(asLeftError, min, max), asLeftUncertainty: num(r.asLeftUncertainty) };
      }
      return {
        pointId: pt.id, pointName: pt.pointName, nominal, uom: pt.uom, toleranceMin: min, toleranceMax: max,
        asFound, asFoundError, asFoundResult, uncertainty: number(r.uncertainty ?? 0, `${at}Uncertainty`),
        adjustmentRequired: adjusted, adjustmentType: adjusted ? r.adjustmentType : null, adjustmentDescription: adjusted ? text(r.adjustmentDescription) : null, adjustedBy: adjusted ? text(r.adjustedBy) : null,
        asLeft: left?.asLeft ?? null, asLeftError: left?.asLeftError ?? null, asLeftResult: left?.asLeftResult ?? null, asLeftUncertainty: left?.asLeftUncertainty ?? null,
        finalResult: left?.asLeftResult ?? asFoundResult,
      };
    });
    if (new Set(results.map((r) => r.pointId)).size !== results.length) throw new BadRequestException('A point is recorded twice.');

    // The technical result has to agree with what was measured and how.
    const failed = results.filter((r) => r.finalResult === 'FAIL');
    if (d.technicalResult === 'PASS') {
      const missing = points.filter((x) => x.standardRequirement === 'REQUIRED' && !results.some((r) => r.pointId === x.id));
      if (failed.length) throw new BadRequestException(`${failed.map((r) => r.pointName).join(', ')} out of tolerance; the result is FAIL.`);
      if (!results.length || missing.length) throw new BadRequestException(`Record every required point before passing${missing.length ? `: ${missing.map((x) => x.pointName).join(', ')}` : ''}.`);
      if (standards.some((s) => s.verificationStatus !== 'VALID')) throw new BadRequestException('A pass needs every reference standard valid.');
      const off = temperature < Number(p.temperatureMin) || temperature > Number(p.temperatureMax) || humidity < Number(p.humidityMin) || humidity > Number(p.humidityMax);
      if (off) throw new BadRequestException(`Conditions were outside the procedure (${Number(p.temperatureMin)}–${Number(p.temperatureMax)} ${p.temperatureUnit}, ${Number(p.humidityMin)}–${Number(p.humidityMax)} %RH).`);
    }
    if (d.technicalResult !== 'FAIL' && failed.length && d.technicalResult !== 'INDETERMINATE') throw new BadRequestException('A point failed; the result is FAIL.');

    const by = String(d.performedBy);
    return this.prisma.$transaction(async (tx) => {
      const nos = await tx.calRecord.findMany({ where: { recordNo: { startsWith: 'CR-' } }, select: { recordNo: true } });
      const recordNo = code('CR', Math.max(0, ...nos.map((n) => Number(n.recordNo.slice(3)) || 0)) + 1);
      const r = await tx.calRecord.create({
        data: {
          recordNo, planId: p.id, assetId: p.assetId, calibrationDate, serviceType: d.serviceType, providerId: d.serviceType === 'EXTERNAL' ? num(d.providerId) : null,
          technicalResult: d.technicalResult, status: 'SUBMITTED', remarks: text(d.remarks), performedBy: by, startTime, endTime,
          actualTemperature: temperature, temperatureUnit: d.temperatureUnit, actualHumidity: humidity, executionNotes: text(d.executionNotes), createdBy: text(d.by) ?? by,
        },
      });
      await tx.calStandard.createMany({ data: standards.map((s) => ({ ...s, recordId: r.id })) });
      for (const res of results) {
        const row = await tx.calResult.create({ data: { ...res, recordId: r.id } });
        if (res.finalResult === 'FAIL') await this.audit(tx, { recordId: r.id, entityType: 'Calibration Result', entityCode: code('CRP', row.id), eventType: 'Result Created', newValue: 'FAIL', changedBy: by, remarks: `${res.pointName} out of tolerance` });
      }
      await this.audit(tx, { recordId: r.id, entityType: 'Calibration Record', entityCode: recordNo, eventType: 'Status Change', previousValue: 'DRAFT', newValue: 'SUBMITTED', changedBy: by, remarks: 'Record submitted' });
      // It fulfils the plan's earliest open schedule.
      const open = await tx.calSchedule.findFirst({ where: { planId: p.id, recordId: null }, orderBy: { dueDate: 'asc' } });
      if (open) await tx.calSchedule.update({ where: { id: open.id }, data: { recordId: r.id, completionDate: calibrationDate } });
      // A failed calibration is assessed: since when could measurements be wrong?
      if (d.technicalResult === 'FAIL') {
        const lastGood = await tx.calRecord.findFirst({ where: { planId: p.id, status: 'APPROVED', technicalResult: 'PASS' }, orderBy: { calibrationDate: 'desc' } });
        const f = await tx.calFailure.create({
          data: {
            recordId: r.id, failureType: 'OUT_OF_TOLERANCE', severity: 'HIGH', description: failed.length ? `${failed.map((x) => x.pointName).join(', ')} out of tolerance` : 'Calibration failed',
            impactScope: 'MEASUREMENT_RESULTS', affectedFrom: lastGood?.calibrationDate ?? p.effectiveDate, affectedTo: calibrationDate, riskLevel: 'HIGH',
            impactAssessment: 'Review measurements since the last valid calibration', assessedBy: by, status: 'UNDER_ASSESSMENT',
          },
        });
        await this.audit(tx, { recordId: r.id, entityType: 'Calibration Failure', entityCode: code('CF', f.id), eventType: 'Failure Created', newValue: code('CAL-FAIL', f.id), changedBy: by, remarks: 'Failure record created' });
      }
      return r;
    });
  }

  async removeRecord(id: number) {
    const r = await this.record(id);
    if (r.status !== 'SUBMITTED') throw new BadRequestException(`${r.recordNo} is ${r.status}; it stands.`);
    return this.prisma.$transaction(async (tx) => {
      await tx.calSchedule.updateMany({ where: { recordId: id }, data: { recordId: null, completionDate: null } });
      await tx.calAudit.deleteMany({ where: { recordId: id } });
      return tx.calRecord.delete({ where: { id } });
    });
  }

  async executions(planId?: number) {
    const [rows, asset] = await Promise.all([this.prisma.calRecord.findMany({ where: planId ? { planId } : {}, include: { standards: true }, orderBy: { id: 'desc' } }), this.assets()]);
    return rows.map((r) => ({
      id: r.id, executionNo: code('CEX', r.id), recordNo: r.recordNo, performedBy: r.performedBy, startTime: r.startTime, endTime: r.endTime,
      actualTemperature: Number(r.actualTemperature), temperatureUnit: r.temperatureUnit, actualHumidity: Number(r.actualHumidity), executionNotes: r.executionNotes,
      standardAsset: r.standards.map((s) => asset.get(s.standardAssetId)?.equipmentCode).join(', ') || null,
      standardCertificate: r.standards.map((s) => s.certificateNo).join(', ') || null,
      standardExpiry: r.standards.length ? r.standards.map((s) => s.expiryDate).sort((a, b) => a.getTime() - b.getTime())[0] : null,
      standardStatus: r.standards.map((s) => s.verificationStatus).join(', ') || null,
    }));
  }

  async results(planId?: number) {
    const rows = await this.prisma.calResult.findMany({ where: planId ? { record: { planId } } : {}, include: { record: { select: { recordNo: true } } }, orderBy: { id: 'desc' } });
    const n = (v: Prisma.Decimal | null) => (v === null ? null : Number(v));
    return rows.map(({ record, ...r }) => ({
      ...r, resultNo: code('CRP', r.id), recordNo: record.recordNo,
      nominal: Number(r.nominal), toleranceMin: Number(r.toleranceMin), toleranceMax: Number(r.toleranceMax), asFound: Number(r.asFound), asFoundError: Number(r.asFoundError),
      uncertainty: Number(r.uncertainty), asLeft: n(r.asLeft), asLeftError: n(r.asLeftError), asLeftUncertainty: n(r.asLeftUncertainty),
    }));
  }

  // ── Certificates ───────────────────────────────────────────

  async certificates(planId?: number) {
    const rows = await this.prisma.calCertificate.findMany({ where: planId ? { record: { planId } } : {}, include: { record: { select: { recordNo: true } } }, orderBy: { id: 'desc' } });
    return rows.map(({ record, ...c }) => ({ ...c, certificateRef: code('CCRT', c.id), recordNo: record.recordNo, fileReference: (c.files as { name: string }[] | null)?.map((f) => f.name).join(', ') ?? null }));
  }

  async createCertificate(d: any) {
    need(d, ['recordId', 'certificateType', 'issuedDate', 'verificationStatus', 'verifiedBy']);
    const r = await this.record(Number(d.recordId));
    if (r.status === 'CLOSED') throw new BadRequestException(`${r.recordNo} is closed.`);
    oneOf(d.certificateType, V.CERTIFICATE_TYPES, 'certificate type');
    oneOf(d.verificationStatus, V.CERTIFICATE_STATUSES, 'verification status');
    return this.prisma.$transaction(async (tx) => {
      const year = new Date().getFullYear();
      const nos = await tx.calCertificate.findMany({ where: { certificateNo: { startsWith: `CERT-${year}-` } }, select: { certificateNo: true } });
      const certificateNo = `CERT-${year}-${String(Math.max(0, ...nos.map((n) => Number(n.certificateNo.split('-')[2]) || 0)) + 1).padStart(3, '0')}`;
      const c = await tx.calCertificate.create({
        data: { recordId: r.id, certificateNo, certificateType: d.certificateType, issuedDate: when(d.issuedDate)!, verificationStatus: d.verificationStatus, verifiedBy: String(d.verifiedBy), files: arr(d.files).length ? arr(d.files) : Prisma.JsonNull },
      });
      await this.audit(tx, { recordId: r.id, entityType: 'Certificate', entityCode: certificateNo, eventType: 'Certificate Added', newValue: d.verificationStatus, changedBy: String(d.verifiedBy) });
      return c;
    });
  }

  async removeCertificate(id: number) {
    const c = await this.prisma.calCertificate.findUnique({ where: { id }, include: { record: true } });
    if (!c) throw new NotFoundException('Certificate not found');
    if (c.record.status !== 'SUBMITTED') throw new BadRequestException(`${c.record.recordNo} is ${c.record.status}; its certificate stands.`);
    return this.prisma.calCertificate.delete({ where: { id } });
  }

  // ── Review: approval and label ─────────────────────────────

  // One row per record: its latest review and its label.
  async approvals(planId?: number) {
    const rows = await this.prisma.calRecord.findMany({ where: planId ? { planId } : {}, include: { approvals: { orderBy: { id: 'desc' }, take: 1 }, labels: true }, orderBy: { id: 'desc' } });
    const now = new Date();
    return rows.map((r) => {
      const a = r.approvals[0];
      const l = r.labels[0];
      const labelStatus = l ? (l.status === 'ACTIVE' && l.validUntil && l.validUntil < now ? 'EXPIRED' : l.status) : null;
      return {
        id: r.id, recordNo: r.recordNo, recordStatus: r.status, technicalResult: r.technicalResult,
        approvalLevel: a?.level ?? 'TECHNICAL_REVIEW', approver: a?.approver ?? null, decision: a?.decision ?? 'PENDING', decisionDate: a?.decidedAt ?? null, comments: a?.comments ?? null,
        labelId: l?.id ?? null, labelNo: l ? code('CAL-LBL', l.id) : null, labelStatus, labelIssuedDate: l?.issuedDate ?? null, labelValidUntil: l?.validUntil ?? null, issuedBy: l?.issuedBy ?? null,
      };
    });
  }

  async decide(id: number, decision: 'approve' | 'reject', b: { by?: string; comments?: string }) {
    const r = await this.record(id);
    if (r.status !== 'SUBMITTED') throw new BadRequestException(`${r.recordNo} is ${r.status}; it has been reviewed.`);
    const by = text(b.by);
    if (!by) throw new BadRequestException('Say who reviewed it.');
    const approved = decision === 'approve';
    if (!approved && !text(b.comments)) throw new BadRequestException('Give the reason for rejecting.');
    // An outside calibration is proven by its verified certificate.
    if (approved && r.serviceType === 'EXTERNAL' && !(await this.prisma.calCertificate.count({ where: { recordId: id, verificationStatus: 'VERIFIED' } }))) {
      throw new BadRequestException(`${r.recordNo} is external; add its verified certificate first.`);
    }
    const next = approved ? 'APPROVED' : 'REJECTED';
    return this.prisma.$transaction(async (tx) => {
      await tx.calApproval.create({ data: { recordId: id, level: 'TECHNICAL_REVIEW', approver: by, decision: next, comments: text(b.comments) } });
      const row = await tx.calRecord.update({ where: { id }, data: { status: next } });
      await this.audit(tx, { recordId: id, entityType: 'Calibration Record', entityCode: r.recordNo, eventType: 'Approval', previousValue: 'SUBMITTED', newValue: next, changedBy: by, remarks: text(b.comments) ?? (approved ? 'Technical review completed' : null) });
      if (!approved) await tx.calLabel.updateMany({ where: { recordId: id }, data: { status: 'VOID' } });
      // A good calibration sets the next one.
      if (approved && r.technicalResult === 'PASS') {
        const p = (await tx.calPlan.findUnique({ where: { id: r.planId } }))!;
        if (p.status === 'ACTIVE' && !(await tx.calSchedule.count({ where: { planId: p.id, recordId: null } }))) {
          const due = plus(r.calibrationDate, p.frequencyValue, p.frequencyUnit);
          await tx.calSchedule.create({ data: { planId: p.id, assetId: p.assetId, scheduledDate: new Date(due.getTime() - 7 * 86_400_000), dueDate: due, remarks: `Next after ${r.recordNo}` } });
        }
      }
      return row;
    });
  }

  // A label shows the asset fit to use until its next calibration. Only an
  // approved pass is labelled active; the asset's earlier label is superseded.
  async createLabel(d: any) {
    need(d, ['recordId', 'status', 'issuedDate', 'issuedBy']);
    oneOf(d.status, V.LABEL_STATUSES, 'label status');
    const r = await this.record(Number(d.recordId));
    if (r.status === 'SUBMITTED') throw new BadRequestException(`${r.recordNo} is not yet reviewed.`);
    const good = r.status === 'APPROVED' && r.technicalResult === 'PASS';
    if (d.status === 'ACTIVE' && !good) throw new BadRequestException(`${r.recordNo} is not an approved pass; its label can't be active.`);
    if (await this.prisma.calLabel.count({ where: { recordId: r.id } })) throw new BadRequestException(`${r.recordNo} already has its label.`);
    const p = await this.plan(r.planId);
    const validUntil = d.status === 'ACTIVE' ? (when(d.validUntil) ?? plus(r.calibrationDate, p.frequencyValue, p.frequencyUnit)) : when(d.validUntil);
    const by = String(d.issuedBy);
    return this.prisma.$transaction(async (tx) => {
      if (d.status === 'ACTIVE') await tx.calLabel.updateMany({ where: { assetId: r.assetId, status: 'ACTIVE' }, data: { status: 'SUPERSEDED' } });
      const l = await tx.calLabel.create({ data: { recordId: r.id, assetId: r.assetId, status: d.status, issuedDate: when(d.issuedDate)!, validUntil, issuedBy: by } });
      await this.audit(tx, { recordId: r.id, entityType: 'Label', entityCode: code('CAL-LBL', l.id), eventType: 'Label Issued', newValue: d.status, changedBy: by });
      return l;
    });
  }

  // ── Failures and corrective actions ────────────────────────

  async failures(planId?: number) {
    const rows = await this.prisma.calFailure.findMany({ where: planId ? { record: { planId } } : {}, include: { record: { select: { recordNo: true } }, _count: { select: { actions: true } } }, orderBy: { id: 'desc' } });
    return rows.map(({ record, _count, ...f }) => ({ ...f, failureNo: code('CF', f.id), failureCode: code('CAL-FAIL', f.id), recordNo: record.recordNo, actionCount: _count.actions }));
  }

  private failureData(d: any) {
    need(d, ['recordId', 'failureType', 'severity', 'impactScope', 'affectedFrom', 'riskLevel', 'assessedBy', 'status']);
    oneOf(d.failureType, V.FAILURE_TYPES, 'failure type');
    oneOf(d.severity, V.SEVERITIES, 'severity');
    oneOf(d.impactScope, V.IMPACT_SCOPES, 'impact scope');
    oneOf(d.riskLevel, V.RISK_LEVELS, 'risk level');
    oneOf(d.status, V.FAILURE_STATUSES, 'failure status');
    const affectedFrom = when(d.affectedFrom)!;
    const affectedTo = when(d.affectedTo);
    if (affectedTo && affectedTo < affectedFrom) throw new BadRequestException('Affected To is before Affected From.');
    return {
      recordId: Number(d.recordId), failureType: d.failureType, severity: d.severity, description: text(d.description), impactScope: d.impactScope, affectedFrom, affectedTo,
      riskLevel: d.riskLevel, impactAssessment: text(d.impactAssessment), assessedBy: String(d.assessedBy), status: d.status,
    };
  }

  // A failure is settled only when its actions are; a rejected record closes
  // when all its failures are settled.
  private async settle(db: Db, f: { id: number; recordId: number; status: string }, by: string | null) {
    if (V.FAILURE_SETTLED.includes(f.status)) {
      const open = await db.calCorrectiveAction.count({ where: { failureId: f.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } } });
      if (open) throw new BadRequestException(`${open} corrective action${open > 1 ? 's are' : ' is'} still open.`);
    }
    const r = await db.calRecord.findUnique({ where: { id: f.recordId } });
    const unsettled = await db.calFailure.count({ where: { recordId: f.recordId, status: { notIn: V.FAILURE_SETTLED } } });
    if (r?.status === 'REJECTED' && !unsettled) {
      await db.calRecord.update({ where: { id: r.id }, data: { status: 'CLOSED' } });
      await this.audit(db, { recordId: r.id, entityType: 'Calibration Record', entityCode: r.recordNo, eventType: 'Status Change', previousValue: 'REJECTED', newValue: 'CLOSED', changedBy: by, remarks: 'Failures resolved' });
    }
  }

  async createFailure(d: any) {
    const data = this.failureData(d);
    const r = await this.record(data.recordId);
    if (r.status === 'CLOSED') throw new BadRequestException(`${r.recordNo} is closed.`);
    return this.prisma.$transaction(async (tx) => {
      const f = await tx.calFailure.create({ data });
      await this.audit(tx, { recordId: r.id, entityType: 'Calibration Failure', entityCode: code('CF', f.id), eventType: 'Failure Created', newValue: code('CAL-FAIL', f.id), changedBy: data.assessedBy });
      await this.settle(tx, f, data.assessedBy);
      return f;
    });
  }

  async updateFailure(id: number, d: any) {
    const f = await this.prisma.calFailure.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('Failure not found');
    const data = this.failureData({ ...f, ...d });
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.calFailure.update({ where: { id }, data });
      if (row.status !== f.status) await this.audit(tx, { recordId: row.recordId, entityType: 'Calibration Failure', entityCode: code('CF', id), eventType: 'Status Change', previousValue: f.status, newValue: row.status, changedBy: data.assessedBy });
      await this.settle(tx, row, data.assessedBy);
      return row;
    });
  }

  async removeFailure(id: number) {
    const f = await this.prisma.calFailure.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('Failure not found');
    if (await this.prisma.calCorrectiveAction.count({ where: { failureId: id } })) throw new BadRequestException('Corrective actions refer to this failure.');
    return this.prisma.calFailure.delete({ where: { id } });
  }

  async actions(planId?: number) {
    const rows = await this.prisma.calCorrectiveAction.findMany({ where: planId ? { failure: { record: { planId } } } : {}, include: { failure: { select: { record: { select: { recordNo: true } } } } }, orderBy: { id: 'desc' } });
    return rows.map(({ failure, ...a }) => ({ ...a, actionNo: code('CCA', a.id), failureNo: code('CF', a.failureId), recordNo: failure.record.recordNo, evidenceReference: (a.evidence as { name: string }[] | null)?.map((f) => f.name).join(', ') ?? null }));
  }

  private actionData(d: any) {
    need(d, ['failureId', 'actionType', 'assignedTo', 'targetDate', 'status']);
    oneOf(d.actionType, V.ACTION_TYPES, 'action type');
    oneOf(d.status, V.ACTION_STATUSES, 'action status');
    const done = d.status === 'COMPLETED';
    return {
      failureId: Number(d.failureId), actionType: d.actionType, description: text(d.description), assignedTo: String(d.assignedTo), targetDate: when(d.targetDate)!,
      completedDate: done ? (when(d.completedDate) ?? new Date()) : when(d.completedDate), evidence: arr(d.evidence).length ? arr(d.evidence) : Prisma.JsonNull, status: d.status,
    };
  }

  async createAction(d: any) {
    const data = this.actionData(d);
    const f = await this.prisma.calFailure.findUnique({ where: { id: data.failureId } });
    if (!f) throw new BadRequestException('Select the failure.');
    if (V.FAILURE_SETTLED.includes(f.status)) throw new BadRequestException(`${code('CF', f.id)} is ${f.status}.`);
    return this.prisma.calCorrectiveAction.create({ data });
  }

  async updateAction(id: number, d: any) {
    const a = await this.prisma.calCorrectiveAction.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Corrective action not found');
    return this.prisma.calCorrectiveAction.update({ where: { id }, data: this.actionData({ ...a, ...d }) });
  }

  async removeAction(id: number) {
    const a = await this.prisma.calCorrectiveAction.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Corrective action not found');
    if (a.status === 'COMPLETED') throw new BadRequestException('A completed action stands.');
    return this.prisma.calCorrectiveAction.delete({ where: { id } });
  }

  async auditTrail(planId?: number) {
    const ids = planId ? (await this.prisma.calRecord.findMany({ where: { planId }, select: { id: true } })).map((r) => r.id) : null;
    const [rows, records] = await Promise.all([
      this.prisma.calAudit.findMany({ where: ids ? { recordId: { in: ids } } : {}, orderBy: { id: 'desc' } }),
      this.prisma.calRecord.findMany({ select: { id: true, recordNo: true } }),
    ]);
    const recordNo = new Map(records.map((r) => [r.id, r.recordNo]));
    return rows.map((a) => ({ ...a, recordNo: a.recordId ? recordNo.get(a.recordId) ?? null : null }));
  }
}
