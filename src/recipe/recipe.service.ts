import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Recipe Management.
//
// Two rules do the real work here:
//
//   * An ingredient's percentage is DERIVED from its quantity over the
//     formula's total. Storing both as typed values means two numbers that must
//     agree, which is one number and a calculation.
//
//   * A numeric parameter's limits must be ordered
//     lower ≤ warning low ≤ target ≤ warning high ≤ upper. A window that is
//     inside out would pass validation on the floor and never alarm, so it is
//     refused here rather than saved.

const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const dec = (v?: number | string | null) => Number(num(v) ?? 0);
const round = (n: number) => Math.round(n * 10000) / 10000;

const CODES: Record<string, string> = {
  recipes_recipe_code_key: 'that Recipe Code',
  recipe_revisions_recipe_id_revision_no_key: 'that Revision No',
  recipe_process_steps_recipe_id_sequence_key: 'that Step Sequence',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };

const recipeInclude = {
  product: { select: { id: true, productCode: true, productName: true } },
  batchUom: uomPick,
  formulas: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      uom: uomPick,
      ingredients: {
        orderBy: { sequence: 'asc' as const },
        include: {
          material: { select: { id: true, materialCode: true, materialName: true } },
          uom: uomPick,
        },
      },
    },
  },
  processSteps: {
    orderBy: { sequence: 'asc' as const },
    include: {
      durationUom: uomPick,
      parameters: {
        orderBy: { sortOrder: 'asc' as const },
        include: {
          uom: uomPick,
          equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
        },
      },
    },
  },
  revisions: { orderBy: { createdAt: 'desc' as const }, include: { batchUom: uomPick } },
};

@Injectable()
export class RecipeService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.recipe.findMany({ orderBy: { recipeCode: 'asc' }, include: recipeInclude });
  }

  findOne(id: number) {
    return this.prisma.recipe.findUnique({ where: { id }, include: recipeInclude });
  }

  // ── The flat views each tab reads ──────────────────────────
  // The Formula tab shows ingredients, not formulas — a recipe normally has
  // one — so the formula is flattened away and its name carried along.
  async ingredients(recipeId?: number) {
    const rows = await this.prisma.recipeIngredient.findMany({
      where: recipeId ? { formula: { recipeId } } : undefined,
      orderBy: [{ formula: { sortOrder: 'asc' } }, { sequence: 'asc' }],
      include: {
        material: { select: { id: true, materialCode: true, materialName: true } },
        uom: uomPick,
        formula: {
          select: {
            id: true,
            formulaName: true,
            totalQuantity: true,
            recipe: { select: { id: true, recipeCode: true } },
          },
        },
      },
    });
    return rows;
  }

  processSteps(recipeId?: number) {
    return this.prisma.recipeProcessStep.findMany({
      where: recipeId ? { recipeId } : undefined,
      orderBy: [{ recipeId: 'asc' }, { sequence: 'asc' }],
      include: {
        durationUom: uomPick,
        recipe: { select: { id: true, recipeCode: true } },
        _count: { select: { parameters: true } },
      },
    });
  }

  parameters(recipeId?: number) {
    return this.prisma.recipeParameter.findMany({
      where: recipeId ? { step: { recipeId } } : undefined,
      orderBy: [{ step: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        uom: uomPick,
        equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
        step: {
          select: {
            id: true,
            sequence: true,
            stepName: true,
            recipe: { select: { id: true, recipeCode: true } },
          },
        },
      },
    });
  }

  revisions(recipeId?: number) {
    return this.prisma.recipeRevision.findMany({
      where: recipeId ? { recipeId } : undefined,
      orderBy: [{ recipeId: 'asc' }, { createdAt: 'desc' }],
      include: { batchUom: uomPick, recipe: { select: { id: true, recipeCode: true } } },
    });
  }

  events(recipeId?: number) {
    return this.prisma.recipeEvent.findMany({
      where: recipeId ? { recipeId } : undefined,
      orderBy: { occurredAt: 'desc' },
      take: 500,
      include: { recipe: { select: { id: true, recipeCode: true } } },
    });
  }

  // ── Writes ─────────────────────────────────────────────────
  async create(data: any) {
    this.assertValid(data);
    const created = await unique('recipe', CODES, () =>
      this.prisma.recipe.create({ data: this.scalars(data, true) as never }),
    );
    await this.replaceDetails(created.id, data);
    await this.syncCurrentRevision(created.id);
    await this.event(created.id, null, created.lifecycleStatus, 'Created');
    return this.findOne(created.id);
  }

  async update(id: number, data: any) {
    this.assertValid(data);
    const before = await this.prisma.recipe.findUniqueOrThrow({ where: { id } });
    await unique('recipe', CODES, () =>
      this.prisma.recipe.update({ where: { id }, data: this.scalars(data) as never }),
    );
    await this.replaceDetails(id, data);
    await this.syncCurrentRevision(id);

    const after = await this.prisma.recipe.findUniqueOrThrow({ where: { id } });
    if (before.lifecycleStatus !== after.lifecycleStatus) {
      await this.event(id, before.lifecycleStatus, after.lifecycleStatus, data.changeReason ?? null);
    }
    return this.findOne(id);
  }

  remove(id: number) {
    return this.prisma.recipe.delete({ where: { id } });
  }

  private scalars(d: any, creating = false) {
    const set = <T>(key: string, value: T) => (d[key] !== undefined || creating ? { [key]: value } : {});
    return {
      ...set('recipeCode', d.recipeCode),
      ...set('recipeName', d.recipeName),
      ...set('productId', d.productId ?? null),
      ...set('recipeType', d.recipeType),
      ...set('description', d.description ?? null),
      ...set('lifecycleStatus', d.lifecycleStatus ?? 'Draft'),
    };
  }

  // A parameter window that is inside out would never alarm. Checked before
  // anything is written, so a bad file or form cannot half-apply.
  private assertValid(d: any) {
    for (const step of d.processSteps ?? []) {
      for (const p of step.parameters ?? []) {
        if (p.parameterType !== 'Numeric') continue;
        const target = num(p.targetValue);
        const lower = num(p.lowerLimit);
        const upper = num(p.upperLimit);
        const wLow = num(p.warningLower);
        const wHigh = num(p.warningUpper);
        const where = `${p.parameterName ?? 'A parameter'} on step ${step.sequence ?? '?'}`;

        if (lower != null && upper != null && lower > upper) {
          throw new BadRequestException(`${where}: the lower limit is above the upper limit.`);
        }
        if (target != null && lower != null && target < lower) {
          throw new BadRequestException(`${where}: the target is below the lower limit.`);
        }
        if (target != null && upper != null && target > upper) {
          throw new BadRequestException(`${where}: the target is above the upper limit.`);
        }
        // Warnings sit inside the hard limits — that is the whole point of
        // having both.
        if (wLow != null && lower != null && wLow < lower) {
          throw new BadRequestException(`${where}: the warning low is outside the lower limit.`);
        }
        if (wHigh != null && upper != null && wHigh > upper) {
          throw new BadRequestException(`${where}: the warning high is outside the upper limit.`);
        }
        if (wLow != null && wHigh != null && wLow > wHigh) {
          throw new BadRequestException(`${where}: the warning low is above the warning high.`);
        }
      }
    }
  }

  private async replaceDetails(recipeId: number, d: any) {
    if (d.formulas) {
      await this.prisma.recipeFormula.deleteMany({ where: { recipeId } });
      const formulas = (d.formulas as any[]).filter((f) => f.formulaName?.trim());
      for (const [i, f] of formulas.entries()) {
        const total = dec(f.totalQuantity);
        const created = await this.prisma.recipeFormula.create({
          data: {
            recipeId,
            formulaName: f.formulaName.trim(),
            totalQuantity: total,
            uomId: f.uomId ?? null,
            sortOrder: i,
          },
        });

        const rows = (f.ingredients ?? []).filter((x: any) => x.materialId);
        if (!rows.length) continue;
        await this.prisma.recipeIngredient.createMany({
          data: rows.map((x: any, j: number) => {
            const qty = dec(x.requiredQuantity);
            return {
              formulaId: created.id,
              sequence: Number(x.sequence ?? (j + 1) * 10),
              materialId: x.materialId,
              requiredQuantity: qty,
              // Derived, never taken from the client — the percentage and the
              // quantity cannot disagree if only one of them is stored.
              percentage: total > 0 ? round((qty / total) * 100) : null,
              uomId: x.uomId ?? null,
              mandatory: x.mandatory !== false,
            };
          }),
        });
      }
    }

    if (d.processSteps) {
      await this.prisma.recipeProcessStep.deleteMany({ where: { recipeId } });
      const seen = new Set<number>();
      const steps = (d.processSteps as any[]).filter((s) => {
        const seq = Number(s.sequence);
        if (!s.stepCode?.trim() || !Number.isFinite(seq) || seen.has(seq)) return false;
        seen.add(seq);
        return true;
      });

      for (const s of steps) {
        const step = await this.prisma.recipeProcessStep.create({
          data: {
            recipeId,
            sequence: Number(s.sequence),
            stepCode: s.stepCode.trim(),
            stepName: s.stepName?.trim() || s.stepCode.trim(),
            expectedDuration: num(s.expectedDuration),
            durationUomId: s.durationUomId ?? null,
            mandatory: s.mandatory !== false,
            status: s.status ?? 'Active',
          },
        });

        const params = (s.parameters ?? []).filter((p: any) => p.parameterName?.trim());
        if (!params.length) continue;
        await this.prisma.recipeParameter.createMany({
          data: params.map((p: any, j: number) => {
            const numeric = p.parameterType === 'Numeric';
            return {
              stepId: step.id,
              parameterName: p.parameterName.trim(),
              parameterType: p.parameterType ?? 'Numeric',
              // The limits only mean anything on a numeric parameter; keeping
              // them on a Boolean would be a window nothing is measured against.
              targetValue: numeric ? num(p.targetValue) : null,
              lowerLimit: numeric ? num(p.lowerLimit) : null,
              upperLimit: numeric ? num(p.upperLimit) : null,
              warningLower: numeric ? num(p.warningLower) : null,
              warningUpper: numeric ? num(p.warningUpper) : null,
              uomId: numeric ? (p.uomId ?? null) : null,
              textValue: numeric ? null : (p.textValue ?? null),
              equipmentId: p.equipmentId ?? null,
              machineParameter: p.machineParameter ?? null,
              sortOrder: j,
            };
          }),
        });
      }
    }

    if (d.revisions) {
      await this.prisma.recipeRevision.deleteMany({ where: { recipeId } });
      const seen = new Set<string>();
      const rows = (d.revisions as any[]).filter((r) => {
        const no = r.revisionNo?.trim();
        if (!no || seen.has(no)) return false;
        seen.add(no);
        return true;
      });
      if (rows.length) {
        await this.prisma.recipeRevision.createMany({
          data: rows.map((r) => ({
            recipeId,
            revisionNo: r.revisionNo.trim(),
            description: r.description ?? null,
            createdBy: r.createdBy ?? null,
            status: r.status ?? 'Draft',
            isCurrent: !!r.isCurrent,
            batchSize: num(r.batchSize),
            batchUomId: r.batchUomId ?? null,
          })),
        });
      }
    }
  }

  // The recipe's revision, status and batch size all mirror the current
  // revision. The revision owns them; these follow, so the list can never show
  // a batch size the released revision does not have.
  private async syncCurrentRevision(recipeId: number) {
    const revisions = await this.prisma.recipeRevision.findMany({
      where: { recipeId },
      orderBy: { createdAt: 'desc' },
    });
    if (!revisions.length) {
      await this.prisma.recipe.update({
        where: { id: recipeId },
        data: { currentRevision: null, revisionStatus: null, batchSize: null, batchUomId: null },
      });
      return;
    }

    const current = revisions.find((r) => r.isCurrent) ?? revisions[0];
    await this.prisma.recipeRevision.updateMany({
      where: { recipeId, id: { not: current.id } },
      data: { isCurrent: false },
    });
    await this.prisma.recipeRevision.update({ where: { id: current.id }, data: { isCurrent: true } });
    await this.prisma.recipe.update({
      where: { id: recipeId },
      data: {
        currentRevision: current.revisionNo,
        revisionStatus: current.status,
        batchSize: current.batchSize,
        batchUomId: current.batchUomId,
      },
    });
  }

  private event(recipeId: number, previousStatus: string | null, newStatus: string, reason: string | null) {
    return this.prisma.recipeEvent.create({
      data: { recipeId, previousStatus, newStatus, changedBy: 'System', reason },
    });
  }
}
