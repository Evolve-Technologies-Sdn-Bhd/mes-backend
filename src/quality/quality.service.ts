import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import {
  ASSIGNMENT_TYPES,
  DATA_TYPES,
  EDITABLE,
  FREQUENCIES,
  PLAN_TYPES,
  REVIEW_STAGES,
  SAMPLING_METHODS,
  STAGE_TYPES,
} from './quality.options';

// The forms' on/off switches read Yes / No; the database keeps booleans.
const yes = (v: unknown) => v === true || v === 'Yes';
// Mandatory unless said otherwise, as the forms default it.
const mandatory = (v: unknown) => (v === undefined || v === null ? true : yes(v));
const yesNo = (v: boolean) => (v ? 'Yes' : 'No');
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const text = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
const date = (v: unknown) => (v ? new Date(String(v)) : null);
const pad = (n: number, width = 3) => String(n).padStart(width, '0');

const STAGE_SWITCHES = ['mandatory', 'requiredBeforeProduction', 'requiredBeforeCompletion', 'stopOnFailure'] as const;
const CHAR_SWITCHES = [
  'mandatory',
  'equipmentRequired',
  'specificAssetRequired',
  'calibrationRequired',
  'stopOperation',
  'createNcr',
  'createHold',
  'notificationRequired',
] as const;

const STAGE_PREFIX: Record<string, string> = { INCOMING: 'IN', IN_PROCESS: 'IP', FINAL: 'FG', REWORK: 'RE', RELEASE: 'REL' };

@Injectable()
export class QualityService {
  constructor(private prisma: PrismaService) {}

  // ── What the forms pick from ───────────────────────────────

  async options(kind: string) {
    if (kind === 'products') {
      const rows = await this.prisma.product.findMany({ select: { id: true, productCode: true, productName: true }, orderBy: { productCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.productCode} ${r.productName}` }));
    }
    if (kind === 'materials') {
      const rows = await this.prisma.material.findMany({ select: { id: true, materialCode: true, materialName: true }, orderBy: { materialCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.materialCode} ${r.materialName}` }));
    }
    if (kind === 'operations') {
      const rows = await this.prisma.plannedWorkOrderOperation.findMany({
        select: { operationCode: true, operationName: true },
        distinct: ['operationCode'],
        orderBy: { operationCode: 'asc' },
      });
      return rows.map((r) => ({ value: r.operationCode, label: `${r.operationCode} ${r.operationName}` }));
    }
    if (kind === 'work-centers') {
      const rows = await this.prisma.organizationUnit.findMany({ where: { status: 'Active' }, select: { id: true, unitCode: true, unitName: true }, orderBy: { unitCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.unitCode} ${r.unitName}` }));
    }
    if (kind === 'assets') {
      const rows = await this.prisma.equipment.findMany({ select: { id: true, equipmentCode: true, equipmentName: true }, orderBy: { equipmentCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.equipmentCode} ${r.equipmentName}` }));
    }
    if (kind === 'uoms') {
      const rows = await this.prisma.unitOfMeasure.findMany({ select: { uomCode: true }, orderBy: { uomCode: 'asc' } });
      return rows.map((r) => ({ value: r.uomCode, label: r.uomCode }));
    }
    if (kind === 'plans') {
      const rows = await this.prisma.qualityPlan.findMany({ select: { id: true, planCode: true, planName: true }, orderBy: { planCode: 'asc' } });
      return rows.map((r) => ({ value: r.id, label: `${r.planCode} ${r.planName}` }));
    }
    if (kind === 'stages') {
      const rows = await this.prisma.qualityStage.findMany({
        select: { id: true, stageCode: true, stageName: true, plan: { select: { planCode: true } } },
        orderBy: [{ planId: 'asc' }, { sequence: 'asc' }],
      });
      return rows.map((r) => ({ value: r.id, label: `${r.plan.planCode} · ${r.stageCode} ${r.stageName}` }));
    }
    throw new NotFoundException();
  }

  // ── Plans ──────────────────────────────────────────────────

  // "Product / PROD001", read off whatever the plan is assigned to.
  private async appliesTo(p: { assignmentType: string; productId: number | null; materialId: number | null; workCenterId: number | null; operationCode: string | null }) {
    const product = p.productId ? await this.prisma.product.findUnique({ where: { id: p.productId }, select: { productCode: true } }) : null;
    const material = p.materialId ? await this.prisma.material.findUnique({ where: { id: p.materialId }, select: { materialCode: true } }) : null;
    const unit = p.workCenterId ? await this.prisma.organizationUnit.findUnique({ where: { id: p.workCenterId }, select: { unitCode: true } }) : null;
    const target = {
      Product: product?.productCode,
      Material: material?.materialCode,
      Operation: p.operationCode,
      'Work Center': unit?.unitCode,
      'Product + Operation': [product?.productCode, p.operationCode].filter(Boolean).join(' / '),
    }[p.assignmentType];
    return `${p.assignmentType} / ${target ?? '-'}`;
  }

  // An approved plan whose date has come takes effect, the first time anyone looks.
  private async promote() {
    const due = await this.prisma.qualityPlan.findMany({ where: { status: 'APPROVED', effectiveFrom: { lte: new Date() } } });
    for (const p of due) await this.move(p, 'EFFECTIVE', 'Effective date reached', 'System');
  }

  async plans() {
    await this.promote();
    const rows = await this.prisma.qualityPlan.findMany({ orderBy: { id: 'desc' } });
    return Promise.all(rows.map(async (p) => ({ ...p, appliesTo: await this.appliesTo(p) })));
  }

  private planData(d: any) {
    for (const key of ['planCode', 'planName', 'planType', 'assignmentType', 'revisionNo', 'effectiveFrom']) {
      if (!text(d[key])) throw new BadRequestException(`Missing: ${key}.`);
    }
    if (!PLAN_TYPES.includes(d.planType)) throw new BadRequestException('Select a plan type.');
    if (!ASSIGNMENT_TYPES.includes(d.assignmentType)) throw new BadRequestException('Select an assignment type.');
    const t = d.assignmentType;
    const needs = { product: ['Product', 'Product + Operation'].includes(t), material: t === 'Material', workCenter: t === 'Work Center', operation: ['Operation', 'Product + Operation'].includes(t) };
    if (needs.product && !d.productId) throw new BadRequestException('Select the product.');
    if (needs.material && !d.materialId) throw new BadRequestException('Select the material.');
    if (needs.workCenter && !d.workCenterId) throw new BadRequestException('Select the work centre.');
    if (needs.operation && !text(d.operationCode)) throw new BadRequestException('Select the operation.');
    if (d.effectiveTo && new Date(d.effectiveTo) < new Date(d.effectiveFrom)) throw new BadRequestException('Effective To is before Effective From.');
    return {
      planCode: String(d.planCode).trim(),
      planName: String(d.planName).trim(),
      planType: d.planType,
      description: text(d.description),
      assignmentType: t,
      // Only what the assignment type uses is kept.
      productId: needs.product ? Number(d.productId) : null,
      materialId: needs.material ? Number(d.materialId) : null,
      workCenterId: needs.workCenter ? Number(d.workCenterId) : null,
      operationCode: needs.operation ? String(d.operationCode) : null,
      revisionNo: d.revisionNo,
      revisionDescription: text(d.revisionDescription),
      effectiveFrom: date(d.effectiveFrom)!,
      effectiveTo: date(d.effectiveTo),
    };
  }

  async createPlan(d: any) {
    const data = this.planData(d);
    if (await this.prisma.qualityPlan.findUnique({ where: { planCode: data.planCode } })) throw new BadRequestException(`${data.planCode} already exists.`);
    return this.prisma.qualityPlan.create({ data: { ...data, owner: text(d.owner) ?? text(d.by) } });
  }

  private async plan(id: number) {
    const p = await this.prisma.qualityPlan.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Quality plan not found');
    return p;
  }

  async updatePlan(id: number, d: any) {
    const p = await this.plan(id);
    if (!EDITABLE.includes(p.status)) throw new BadRequestException(`A plan in ${p.status} can't be edited.`);
    const data = this.planData({ ...p, ...d });
    if (data.planCode !== p.planCode && (await this.prisma.qualityPlan.findUnique({ where: { planCode: data.planCode } }))) {
      throw new BadRequestException(`${data.planCode} already exists.`);
    }
    return this.prisma.qualityPlan.update({ where: { id }, data });
  }

  async removePlan(id: number) {
    const p = await this.plan(id);
    if (!EDITABLE.includes(p.status)) throw new BadRequestException('Only a draft or rejected plan can be deleted.');
    return this.prisma.qualityPlan.delete({ where: { id } });
  }

  private async move(p: { id: number; status: string; revisionNo: string }, next: string, reason: string, by?: string | null) {
    await this.prisma.qualityPlanHistory.create({
      data: { planId: p.id, revisionNo: p.revisionNo, previousStatus: p.status, newStatus: next, reason, changedBy: by ?? null },
    });
    return this.prisma.qualityPlan.update({ where: { id: p.id }, data: { status: next } });
  }

  // The checks a plan must pass before anyone reviews it.
  private async checks(planId: number) {
    const p = await this.prisma.qualityPlan.findUniqueOrThrow({ where: { id: planId }, include: { stages: { include: { characteristics: true } } } });
    const chars = p.stages.flatMap((s) => s.characteristics);
    const numeric = chars.filter((c) => c.dataType === 'NUMBER');
    const loose = numeric.filter((c) => c.lowerLimit === null && c.upperLimit === null && c.target === null);
    const noAsset = chars.filter((c) => c.specificAssetRequired && !c.assetId);
    const noEquipment = chars.filter((c) => c.equipmentRequired && !c.equipmentType);
    const target = await this.appliesTo(p);
    const result = (n: number, fail = true) => (n === 0 ? 'PASS' : fail ? 'FAIL' : 'WARNING');
    return [
      { validation: 'Configuration Check', issues: p.description ? 0 : 1, result: p.description ? 'PASS' : 'WARNING', details: p.description ? null : 'No description.' },
      { validation: 'Inspection Setup', issues: p.stages.length ? (chars.length ? 0 : 1) : 1, result: !p.stages.length ? 'FAIL' : chars.length ? 'PASS' : 'FAIL', details: !p.stages.length ? 'No inspection stages.' : chars.length ? null : 'No characteristics.' },
      { validation: 'Criteria Check', issues: loose.length, result: result(loose.length), details: loose.length ? `No limits on ${loose.map((c) => c.code).join(', ')}.` : null },
      { validation: 'Equipment Check', issues: noAsset.length + noEquipment.length, result: result(noAsset.length + noEquipment.length, false), details: noAsset.length || noEquipment.length ? `Equipment not specified on ${[...noAsset, ...noEquipment].map((c) => c.code).join(', ')}.` : null },
      { validation: 'Applicability Check', issues: target.endsWith('-') ? 1 : 0, result: target.endsWith('-') ? 'FAIL' : 'PASS', details: target.endsWith('-') ? 'What the plan applies to no longer exists.' : null },
    ];
  }

  async submit(id: number, by?: string) {
    let p = await this.plan(id);
    if (!EDITABLE.includes(p.status)) throw new BadRequestException(`A plan in ${p.status} can't be submitted.`);
    p = await this.move(p, 'VALIDATION', 'Submitted', by);

    const results = await this.checks(id);
    await this.prisma.qualityValidation.createMany({ data: results.map((r) => ({ planId: id, revisionNo: p.revisionNo, ...r })) });
    if (results.some((r) => r.result === 'FAIL')) {
      const failed = results.filter((r) => r.result === 'FAIL').map((r) => r.validation).join(', ');
      return this.move(p, 'DRAFT', `Validation failed: ${failed}`, 'System');
    }
    await this.prisma.qualityApproval.create({ data: { planId: id, revisionNo: p.revisionNo, reviewStage: REVIEW_STAGES[0] } });
    return this.move(p, 'PENDING_REVIEW', 'Validation passed', 'System');
  }

  // ── Approval & History ─────────────────────────────────────

  async validations() {
    const rows = await this.prisma.qualityValidation.findMany({ orderBy: { id: 'desc' }, include: { plan: { select: { planCode: true } } } });
    return rows.map((r) => ({ ...r, planCode: r.plan.planCode }));
  }

  async approvals() {
    const rows = await this.prisma.qualityApproval.findMany({ orderBy: { id: 'desc' }, include: { plan: true } });
    return Promise.all(rows.map(async (r) => ({ ...r, planCode: r.plan.planCode, planType: r.plan.planType, appliesTo: await this.appliesTo(r.plan), plan: undefined })));
  }

  // Technical review passes to QA approval; QA approval approves the plan. A
  // rejection at either sends it back to be fixed.
  async decide(id: number, decision: 'APPROVED' | 'REJECTED', by?: string, remarks?: string) {
    const a = await this.prisma.qualityApproval.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Approval not found');
    if (a.decision !== 'PENDING') throw new BadRequestException('This has already been decided.');
    await this.prisma.qualityApproval.update({ where: { id }, data: { decision, reviewer: by ?? null, remarks: remarks ?? null, decidedAt: new Date() } });

    const p = await this.plan(a.planId);
    if (decision === 'REJECTED') return this.move(p, 'REJECTED', `${a.reviewStage} rejected`, by);
    if (a.reviewStage === REVIEW_STAGES[0]) {
      await this.prisma.qualityApproval.create({ data: { planId: p.id, revisionNo: p.revisionNo, reviewStage: REVIEW_STAGES[1] } });
      return this.move(p, 'PENDING_APPROVAL', 'Technical review completed', by);
    }
    const approved = await this.move(p, 'APPROVED', 'QA approved', by);
    await this.promote();
    return approved;
  }

  async history() {
    const rows = await this.prisma.qualityPlanHistory.findMany({ orderBy: { id: 'desc' }, include: { plan: { select: { planCode: true } } } });
    return rows.map((r) => ({ ...r, planCode: r.plan.planCode }));
  }

  // ── What the floor reads ───────────────────────────────────

  // Effective plans, for pickers on the floor.
  async effectivePlans() {
    await this.promote();
    const rows = await this.prisma.qualityPlan.findMany({ where: { status: 'EFFECTIVE' }, orderBy: { planCode: 'asc' } });
    return rows.map((p) => ({ value: p.planCode, label: `${p.planCode} ${p.planName} (${p.revisionNo})` }));
  }

  // The one effective plan that covers this work, most specific first: product
  // and operation, then operation, product, work centre. Null when none does.
  async applicable(ctx: { productId?: number | null; operationCode?: string | null; workCenterId?: number | null }) {
    await this.promote();
    const today = new Date();
    const candidates = await this.prisma.qualityPlan.findMany({
      where: {
        status: 'EFFECTIVE',
        effectiveFrom: { lte: today },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date(today.toDateString()) } }],
      },
      include: { stages: { where: { status: 'Active' }, orderBy: { sequence: 'asc' }, include: { characteristics: { where: { status: 'Active' }, orderBy: { id: 'asc' } } } } },
      orderBy: { effectiveFrom: 'desc' },
    });
    const pick =
      candidates.find((p) => p.assignmentType === 'Product + Operation' && p.productId === ctx.productId && p.operationCode === ctx.operationCode) ??
      candidates.find((p) => p.assignmentType === 'Operation' && p.operationCode === ctx.operationCode) ??
      candidates.find((p) => p.assignmentType === 'Product' && p.productId === ctx.productId) ??
      candidates.find((p) => p.assignmentType === 'Work Center' && ctx.workCenterId && p.workCenterId === ctx.workCenterId);
    if (!pick) return null;

    return {
      id: pick.id,
      planCode: pick.planCode,
      planName: pick.planName,
      revisionNo: pick.revisionNo,
      stages: pick.stages.map((st) => ({
        id: st.id,
        stageCode: st.stageCode,
        stageName: st.stageName,
        stageType: st.stageType,
        mandatory: st.mandatory,
        sampleSize: st.sampleSize,
        sampleRule: this.stageRule(st),
        frequency: this.frequencyLabel(st),
        requiredBeforeProduction: st.requiredBeforeProduction,
        requiredBeforeCompletion: st.requiredBeforeCompletion,
        stopOnFailure: st.stopOnFailure,
        characteristics: st.characteristics.map((c) => ({
          id: c.id,
          characteristic: c.name,
          code: c.code,
          specification: this.criteria(c),
          dataType: c.dataType,
          criteriaType: c.criteriaType,
          target: num(c.target),
          lowerLimit: num(c.lowerLimit),
          upperLimit: num(c.upperLimit),
          uomCode: c.uomCode,
          expectedResult: c.expectedResult,
          allowedResults: (c.allowedResults as string[] | null) ?? null,
          criticality: c.criticality,
          mandatory: c.mandatory,
          stopOperation: c.stopOperation,
          createHold: c.createHold,
          createNcr: c.createNcr,
          notificationRequired: c.notificationRequired,
          reactionAction: c.reactionAction,
        })),
      })),
    };
  }

  // ── Stages ─────────────────────────────────────────────────

  // Read once, so the setup of an approved plan can't change under it.
  private async editablePlan(planId: number) {
    const p = await this.plan(planId);
    if (!EDITABLE.includes(p.status)) throw new BadRequestException(`${p.planCode} is ${p.status}; its setup can only change while it is a draft.`);
    return p;
  }

  private stageRule(s: { samplingMethod: string; sampleSize: number | null; samplePercentage: Prisma.Decimal | null; aql: Prisma.Decimal | null; inspectionLevel: string | null; acceptanceNo: number | null; rejectionNo: number | null }) {
    if (s.samplingMethod === '100_PERCENT') return '100%';
    if (s.samplingMethod === 'FIXED_QUANTITY') return `${s.sampleSize ?? '-'} pcs`;
    if (s.samplingMethod === 'PERCENTAGE') return `${Number(s.samplePercentage ?? 0)}%`;
    return `AQL ${Number(s.aql ?? 0)} / Level ${s.inspectionLevel ?? '-'} / Ac ${s.acceptanceNo ?? '-'} / Re ${s.rejectionNo ?? '-'}`;
  }

  private frequencyLabel(s: { frequency: string; frequencyInterval: number | null }) {
    if (s.frequency === 'Periodic') return `Every ${s.frequencyInterval ?? '-'} Hours`;
    if (s.frequency === 'Every X Units') return `Every ${s.frequencyInterval ?? '-'} Units`;
    return s.frequency;
  }

  async stages(planId: number) {
    const rows = await this.prisma.qualityStage.findMany({ where: { planId }, orderBy: { sequence: 'asc' } });
    return rows.map((s) => ({
      ...s,
      ...Object.fromEntries(STAGE_SWITCHES.map((k) => [k, yesNo(s[k])])),
      samplePercentage: num(s.samplePercentage),
      aql: num(s.aql),
      sampleRule: this.stageRule(s),
      frequencyLabel: this.frequencyLabel(s),
    }));
  }

  private stageData(d: any) {
    for (const key of ['stageName', 'stageType', 'sequence', 'samplingMethod', 'frequency']) {
      if (text(d[key]) === null) throw new BadRequestException(`Missing: ${key}.`);
    }
    if (!STAGE_TYPES.includes(d.stageType)) throw new BadRequestException('Select a stage type.');
    if (!SAMPLING_METHODS.includes(d.samplingMethod)) throw new BadRequestException('Select a sampling method.');
    if (!FREQUENCIES.includes(d.frequency)) throw new BadRequestException('Select an inspection frequency.');
    const m = d.samplingMethod;
    if (m === 'FIXED_QUANTITY' && !(Number(d.sampleSize) > 0)) throw new BadRequestException('Enter the sample size.');
    if (m === 'PERCENTAGE' && !(Number(d.samplePercentage) > 0)) throw new BadRequestException('Enter the sample percentage.');
    if (m === 'AQL' && [d.aql, d.inspectionLevel, d.acceptanceNo, d.rejectionNo].some((v) => text(v) === null)) {
      throw new BadRequestException('AQL needs its level, acceptance and rejection numbers.');
    }
    const interval = ['Periodic', 'Every X Units'].includes(d.frequency);
    if (interval && !(Number(d.frequencyInterval) > 0)) throw new BadRequestException('Enter the frequency interval.');
    return {
      stageName: String(d.stageName).trim(),
      stageType: d.stageType,
      sequence: Number(d.sequence),
      samplingMethod: m,
      sampleSize: m === 'FIXED_QUANTITY' ? Number(d.sampleSize) : null,
      samplePercentage: m === 'PERCENTAGE' ? Number(d.samplePercentage) : null,
      aql: m === 'AQL' ? Number(d.aql) : null,
      inspectionLevel: m === 'AQL' ? d.inspectionLevel : null,
      acceptanceNo: m === 'AQL' ? Number(d.acceptanceNo) : null,
      rejectionNo: m === 'AQL' ? Number(d.rejectionNo) : null,
      frequency: d.frequency,
      frequencyInterval: interval ? Number(d.frequencyInterval) : null,
      ...Object.fromEntries(STAGE_SWITCHES.map((k) => [k, yes(d[k])])),
      mandatory: mandatory(d.mandatory),
      status: text(d.status) ?? 'Active',
    };
  }

  async createStage(planId: number, d: any) {
    await this.editablePlan(planId);
    const data = this.stageData(d);
    const prefix = STAGE_PREFIX[data.stageType];
    const count = await this.prisma.qualityStage.count({ where: { stageCode: { startsWith: `STG-${prefix}-` } } });
    return this.prisma.qualityStage.create({ data: { ...data, planId, stageCode: `STG-${prefix}-${pad(count + 1)}` } });
  }

  async updateStage(planId: number, id: number, d: any) {
    await this.editablePlan(planId);
    const s = await this.prisma.qualityStage.findFirst({ where: { id, planId } });
    if (!s) throw new NotFoundException('Stage not found');
    return this.prisma.qualityStage.update({ where: { id }, data: this.stageData({ ...s, ...d }) });
  }

  async removeStage(planId: number, id: number) {
    await this.editablePlan(planId);
    const s = await this.prisma.qualityStage.findFirst({ where: { id, planId } });
    if (!s) throw new NotFoundException('Stage not found');
    return this.prisma.qualityStage.delete({ where: { id } });
  }

  // ── Characteristics ────────────────────────────────────────

  private criteria(c: { dataType: string; criteriaType: string | null; target: Prisma.Decimal | null; lowerLimit: Prisma.Decimal | null; upperLimit: Prisma.Decimal | null; uomCode: string | null; expectedResult: string | null; allowedResults: Prisma.JsonValue; acceptanceRule: string | null }) {
    const u = c.uomCode ? ` ${c.uomCode}` : '';
    if (c.dataType === 'NUMBER') {
      const lo = num(c.lowerLimit);
      const hi = num(c.upperLimit);
      const t = num(c.target);
      if (c.criteriaType === 'MINIMUM') return `≥ ${lo}${u}`;
      if (c.criteriaType === 'MAXIMUM') return `≤ ${hi}${u}`;
      if (c.criteriaType === 'TARGET' || c.criteriaType === 'EXACT_VALUE') return `${t}${u}`;
      return `${lo}–${hi}${u}`;
    }
    if (c.dataType === 'LIST') return ((c.allowedResults as string[]) ?? []).join(' / ');
    if (c.dataType === 'TEXT') return c.acceptanceRule ?? 'Manual Review';
    return c.expectedResult ?? '-';
  }

  async characteristics(stageId: number) {
    const rows = await this.prisma.qualityCharacteristic.findMany({
      where: { stageId },
      include: { stage: { select: { stageName: true } } },
      orderBy: { id: 'asc' },
    });
    return rows.map((c) => ({
      ...c,
      ...Object.fromEntries(CHAR_SWITCHES.map((k) => [k, yesNo(c[k])])),
      target: num(c.target),
      lowerLimit: num(c.lowerLimit),
      upperLimit: num(c.upperLimit),
      stageName: c.stage.stageName,
      criteria: this.criteria(c),
      stage: undefined,
    }));
  }

  private charData(d: any) {
    for (const key of ['code', 'name', 'dataType', 'measurementType', 'criticality', 'methodType']) {
      if (text(d[key]) === null) throw new BadRequestException(`Missing: ${key}.`);
    }
    if (!DATA_TYPES.includes(d.dataType)) throw new BadRequestException('Select a data type.');
    const t = d.dataType;
    if (t === 'NUMBER') {
      if (!d.criteriaType || !d.uomCode) throw new BadRequestException('A number needs its criteria type and unit.');
      const need = { RANGE: ['lowerLimit', 'upperLimit'], MINIMUM: ['lowerLimit'], MAXIMUM: ['upperLimit'], TARGET: ['target'], EXACT_VALUE: ['target'] }[d.criteriaType as string] ?? [];
      const missing = need.filter((k) => num(d[k]) === null);
      if (missing.length) throw new BadRequestException(`Missing: ${missing.join(', ')}.`);
      if (d.criteriaType === 'RANGE' && Number(d.lowerLimit) > Number(d.upperLimit)) throw new BadRequestException('The lower limit is above the upper limit.');
    }
    if (['PASS_FAIL', 'BOOLEAN'].includes(t) && !text(d.expectedResult)) throw new BadRequestException('Enter the expected result.');
    const allowed = Array.isArray(d.allowedResults) ? d.allowedResults : String(d.allowedResults ?? '').split(',').map((v) => v.trim()).filter(Boolean);
    if (t === 'LIST' && !allowed.length) throw new BadRequestException('Enter the allowed results.');
    if (yes(d.equipmentRequired) && !text(d.equipmentType)) throw new BadRequestException('Select the equipment type.');
    if (yes(d.specificAssetRequired) && !d.assetId) throw new BadRequestException('Select the asset.');
    return {
      code: String(d.code).trim().toUpperCase(),
      name: String(d.name).trim(),
      dataType: t,
      measurementType: d.measurementType,
      criticality: d.criticality,
      criteriaType: t === 'NUMBER' ? d.criteriaType : null,
      target: t === 'NUMBER' ? num(d.target) : null,
      lowerLimit: t === 'NUMBER' ? num(d.lowerLimit) : null,
      upperLimit: t === 'NUMBER' ? num(d.upperLimit) : null,
      uomCode: t === 'NUMBER' ? d.uomCode : null,
      acceptanceRule: text(d.acceptanceRule),
      expectedResult: ['PASS_FAIL', 'BOOLEAN'].includes(t) ? text(d.expectedResult) : null,
      allowedResults: t === 'LIST' ? allowed : Prisma.JsonNull,
      methodType: d.methodType,
      procedure: text(d.procedure),
      equipmentType: yes(d.equipmentRequired) ? text(d.equipmentType) : null,
      assetId: yes(d.specificAssetRequired) ? Number(d.assetId) : null,
      failureCondition: text(d.failureCondition),
      reactionAction: text(d.reactionAction),
      ...Object.fromEntries(CHAR_SWITCHES.map((k) => [k, yes(d[k])])),
      mandatory: mandatory(d.mandatory),
      status: text(d.status) ?? 'Active',
    };
  }

  private async editableStage(stageId: number) {
    const s = await this.prisma.qualityStage.findUnique({ where: { id: stageId } });
    if (!s) throw new NotFoundException('Stage not found');
    await this.editablePlan(s.planId);
    return s;
  }

  async createCharacteristic(stageId: number, d: any) {
    await this.editableStage(stageId);
    const data = this.charData(d);
    if (await this.prisma.qualityCharacteristic.findUnique({ where: { stageId_code: { stageId, code: data.code } } })) {
      throw new BadRequestException(`${data.code} is already on this stage.`);
    }
    return this.prisma.qualityCharacteristic.create({ data: { ...data, stageId } });
  }

  async updateCharacteristic(stageId: number, id: number, d: any) {
    await this.editableStage(stageId);
    const c = await this.prisma.qualityCharacteristic.findFirst({ where: { id, stageId } });
    if (!c) throw new NotFoundException('Characteristic not found');
    return this.prisma.qualityCharacteristic.update({ where: { id }, data: this.charData({ ...c, ...Object.fromEntries(CHAR_SWITCHES.map((k) => [k, c[k]])), ...d }) });
  }

  async removeCharacteristic(stageId: number, id: number) {
    await this.editableStage(stageId);
    const c = await this.prisma.qualityCharacteristic.findFirst({ where: { id, stageId } });
    if (!c) throw new NotFoundException('Characteristic not found');
    return this.prisma.qualityCharacteristic.delete({ where: { id } });
  }
}
