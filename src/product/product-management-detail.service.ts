import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { ProductManagementService } from './product-management.service';
import { effectivityNeedsPlant, effectivityNeedsVariant } from './product-management.options';

// Per-tab writes for Product Management. Every row here hangs off a revision,
// so the Revision picker on each form is what ties it to a product — none of
// these forms needs a product picker of its own.

const toDate = (v?: string | null) => (v ? new Date(v) : null);

const CODES: Record<string, string> = {
  product_configurations_configuration_code_key: 'that Configuration Code',
  product_drawings_revision_id_drawing_number_drawing_revision_key:
    'that Drawing Number and Revision',
  product_approvals_revision_id_step_key: 'that approval step',
};

@Injectable()
export class ProductManagementDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly revisions: ProductManagementService,
  ) {}

  // A released revision is a promise something may already have been built to.
  // Changing what it points at silently would break that, so edits to its
  // engineering content are refused until it is suspended or superseded.
  private async assertEditable(revisionId: number) {
    const r = await this.prisma.productRevision.findUnique({
      where: { id: revisionId },
      select: { engineeringStatus: true, revisionNo: true },
    });
    if (!r) throw new BadRequestException('That revision no longer exists.');
    if (['Released', 'Obsolete'].includes(r.engineeringStatus)) {
      throw new BadRequestException(
        `Revision ${r.revisionNo} is ${r.engineeringStatus} — suspend it or clone a new revision before changing it.`,
      );
    }
  }

  // ── Configurations ─────────────────────────────────────────
  async createConfiguration(d: any) {
    if (!d.revisionId) throw new BadRequestException('A configuration has to belong to a revision.');
    await this.assertEditable(d.revisionId);
    return unique('configuration', CODES, () =>
      this.prisma.productConfiguration.create({ data: this.configurationData(d) as never }),
    );
  }

  async updateConfiguration(id: number, d: any) {
    const row = await this.prisma.productConfiguration.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(row.revisionId);
    return unique('configuration', CODES, () =>
      this.prisma.productConfiguration.update({
        where: { id },
        data: this.configurationData(d, true) as never,
      }),
    );
  }

  async removeConfiguration(id: number) {
    const row = await this.prisma.productConfiguration.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(row.revisionId);
    return this.prisma.productConfiguration.delete({ where: { id } });
  }

  private configurationData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { revisionId: d.revisionId }),
      ...set('configurationCode', d.configurationCode?.trim()),
      ...set('configurationName', d.configurationName?.trim()),
      ...set('status', d.status ?? 'Draft'),
      ...set('description', d.description ?? null),
      ...set('bomRevisionId', d.bomRevisionId ?? null),
      ...set('routingRevisionId', d.routingRevisionId ?? null),
      ...set('recipeRevisionId', d.recipeRevisionId ?? null),
      ...set('workInstructionRevisionId', d.workInstructionRevisionId ?? null),
      ...set('plantId', d.plantId ?? null),
      ...set('variantId', d.variantId ?? null),
    };
  }

  // ── Drawings ───────────────────────────────────────────────
  async createDrawing(d: any) {
    if (!d.revisionId) throw new BadRequestException('A drawing has to belong to a revision.');
    await this.assertEditable(d.revisionId);
    const row = await unique('drawing', CODES, () =>
      this.prisma.productDrawing.create({ data: this.drawingData(d) as never }),
    );
    if (row.isPrimary) await this.revisions.onePrimaryDrawing(row.revisionId, row.id);
    return row;
  }

  async updateDrawing(id: number, d: any) {
    const existing = await this.prisma.productDrawing.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(existing.revisionId);
    const row = await unique('drawing', CODES, () =>
      this.prisma.productDrawing.update({ where: { id }, data: this.drawingData(d, true) as never }),
    );
    if (row.isPrimary) await this.revisions.onePrimaryDrawing(row.revisionId, row.id);
    return row;
  }

  async removeDrawing(id: number) {
    const row = await this.prisma.productDrawing.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(row.revisionId);
    return this.prisma.productDrawing.delete({ where: { id } });
  }

  private drawingData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { revisionId: d.revisionId }),
      ...set('configurationId', d.configurationId ?? null),
      ...set('drawingNumber', d.drawingNumber?.trim()),
      ...set('drawingRevision', d.drawingRevision?.trim()),
      ...set('drawingType', d.drawingType ?? 'Product Drawing'),
      ...set('documentReference', d.documentReference ?? null),
      ...set('drawingTitle', d.drawingTitle?.trim()),
      ...set('bomRevisionId', d.bomRevisionId ?? null),
      ...set('routingRevisionId', d.routingRevisionId ?? null),
      ...set('recipeRevisionId', d.recipeRevisionId ?? null),
      ...set('workInstructionRevisionId', d.workInstructionRevisionId ?? null),
      ...set('isPrimary', !!d.isPrimary),
      ...set('effectiveFrom', toDate(d.effectiveFrom)),
      ...set('effectiveTo', toDate(d.effectiveTo)),
      ...set('status', d.status ?? 'Active'),
      ...set('remarks', d.remarks ?? null),
    };
  }

  // ── Effectivity ────────────────────────────────────────────
  async createEffectivity(d: any) {
    if (!d.revisionId) throw new BadRequestException('An effectivity has to belong to a revision.');
    await this.assertEditable(d.revisionId);
    this.assertEffectivityShape(d);
    return this.prisma.productEffectivity.create({ data: this.effectivityData(d) as never });
  }

  async updateEffectivity(id: number, d: any) {
    const existing = await this.prisma.productEffectivity.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(existing.revisionId);
    this.assertEffectivityShape({ ...existing, ...d });
    return this.prisma.productEffectivity.update({
      where: { id },
      data: this.effectivityData(d, true) as never,
    });
  }

  async removeEffectivity(id: number) {
    const row = await this.prisma.productEffectivity.findUniqueOrThrow({ where: { id } });
    await this.assertEditable(row.revisionId);
    return this.prisma.productEffectivity.delete({ where: { id } });
  }

  // The effectivity type decides which fields mean anything. A Plant rule
  // without a plant does not say where it applies.
  private assertEffectivityShape(d: any) {
    const type = d.effectivityType;
    if (effectivityNeedsPlant(type) && !d.plantId) {
      throw new BadRequestException(`A "${type}" effectivity needs a plant.`);
    }
    if (effectivityNeedsVariant(type) && !d.variantId) {
      throw new BadRequestException(`A "${type}" effectivity needs a product variant.`);
    }
    if (type === 'Date Range' && !d.effectiveFrom) {
      throw new BadRequestException('A "Date Range" effectivity needs a start date.');
    }
    const from = toDate(d.effectiveFrom);
    const to = toDate(d.effectiveTo);
    if (from && to && to < from) {
      throw new BadRequestException('Effective To is before Effective From.');
    }
  }

  private effectivityData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    const type = d.effectivityType;
    return {
      ...(partial ? {} : { revisionId: d.revisionId }),
      ...set('configurationId', d.configurationId ?? null),
      ...set('effectivityType', type),
      // Only the fields the type uses are kept, so a later type change cannot
      // leave a stale plant or variant behind.
      ...set('plantId', effectivityNeedsPlant(type) ? (d.plantId ?? null) : null),
      ...set('variantId', effectivityNeedsVariant(type) ? (d.variantId ?? null) : null),
      ...set('effectiveFrom', toDate(d.effectiveFrom)),
      ...set('effectiveTo', toDate(d.effectiveTo)),
      ...set('priority', Number(d.priority ?? 1)),
      ...set('status', d.status ?? 'Active'),
      ...set('remarks', d.remarks ?? null),
    };
  }

  // ── Approvals ──────────────────────────────────────────────
  async createApproval(d: any) {
    if (!d.revisionId) throw new BadRequestException('An approval step has to belong to a revision.');
    return unique('approval step', CODES, () =>
      this.prisma.productApproval.create({ data: this.approvalData(d) as never }),
    );
  }

  // Recording a decision is the one write that stays open on a revision under
  // review — that is the whole point of the step.
  async updateApproval(id: number, d: any) {
    const existing = await this.prisma.productApproval.findUniqueOrThrow({
      where: { id },
      include: { revision: { select: { id: true, engineeringStatus: true } } },
    });

    // Steps are decided in order: step 3 signing off before step 1 would make
    // the chain meaningless.
    if (d.decision && d.decision !== 'Pending' && existing.decision === 'Pending') {
      const earlier = await this.prisma.productApproval.findFirst({
        where: {
          revisionId: existing.revisionId,
          step: { lt: existing.step },
          decision: 'Pending',
        },
        orderBy: { step: 'asc' },
      });
      if (earlier) {
        throw new BadRequestException(
          `Step ${earlier.step} (${earlier.approverName}) has not been decided yet.`,
        );
      }
    }

    const row = await unique('approval step', CODES, () =>
      this.prisma.productApproval.update({
        where: { id },
        data: {
          ...this.approvalData(d, true),
          // Stamped by the server when a decision is actually made.
          ...(d.decision && d.decision !== 'Pending' ? { actionAt: new Date() } : {}),
        } as never,
      }),
    );

    await this.reflectApprovalOnRevision(existing.revisionId, existing.revision.engineeringStatus, d);
    return row;
  }

  removeApproval(id: number) {
    return this.prisma.productApproval.delete({ where: { id } });
  }

  // The approval chain drives the revision's status: a rejection sends it back
  // to Draft, and the last approval moves it to Approved. Done here rather than
  // left to someone remembering to change it by hand.
  private async reflectApprovalOnRevision(revisionId: number, status: string, d: any) {
    if (!d.decision || status === 'Released' || status === 'Obsolete') return;

    if (['Rejected', 'Returned for Revision'].includes(d.decision)) {
      if (status === 'Under Review') {
        await this.prisma.productRevision.update({
          where: { id: revisionId },
          data: { engineeringStatus: 'Draft' },
        });
        await this.revisions.recordHistory(
          revisionId, status, 'Draft', d.approverName,
          `${d.decision} at approval step.${d.comment ? ' ' + d.comment : ''}`,
        );
      }
      return;
    }

    const all = await this.prisma.productApproval.findMany({ where: { revisionId } });
    const complete = all.length > 0 && all.every((a) => ['Approved', 'Skipped'].includes(a.decision));
    if (complete && status === 'Under Review') {
      await this.prisma.productRevision.update({
        where: { id: revisionId },
        data: { engineeringStatus: 'Approved' },
      });
      await this.revisions.recordHistory(
        revisionId, status, 'Approved', d.approverName, 'All approval steps completed.',
      );
    }
  }

  private approvalData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { revisionId: d.revisionId }),
      ...set('step', Number(d.step ?? 1)),
      ...set('approverName', d.approverName?.trim()),
      ...set('approverRole', d.approverRole ?? null),
      ...set('decision', d.decision ?? 'Pending'),
      ...set('comment', d.comment ?? null),
    };
  }
}
