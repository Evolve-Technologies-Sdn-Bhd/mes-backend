import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import {
  canTransition,
  USABLE_REFERENCE_STATUSES,
  PRODUCIBLE_PRODUCT_STATUSES,
  type ValidationIssue,
} from './product-management.options';

// Product Management — the engineering definition of a product, revision by
// revision.
//
// The rule that matters here is RELEASE VALIDATION. A revision is a promise
// that a particular BOM, routing, recipe and work instruction agree with each
// other and with a drawing. Releasing it without checking that would let the
// shop floor build to a routing still under review. So Approved → Released runs
// nine checks and refuses with the list of what failed, rather than storing a
// revision nobody can actually build.
//
// Everything the Product Revisions list shows beyond the revision's own columns
// — Plant, Effective From, Primary Configuration, Primary Drawing — is derived
// from the rows below it, never stored twice.

const toDate = (v?: string | Date | null) => (v ? new Date(v) : null);

const CODES: Record<string, string> = {
  product_revisions_product_id_revision_no_key: 'that Revision Number for this product',
  product_configurations_configuration_code_key: 'that Configuration Code',
  product_drawings_revision_id_drawing_number_drawing_revision_key:
    'that Drawing Number and Revision',
  product_approvals_revision_id_step_key: 'that approval step',
};

const productPick = { select: { id: true, productCode: true, productName: true, status: true } };
const unitPick = { select: { id: true, unitCode: true, unitName: true } };
const variantPick = { select: { id: true, variantCode: true, variantName: true } };

// Each engineering reference is read the same way: its number and its status.
// The status is what release validation tests.
const bomRevPick = {
  select: {
    id: true,
    revisionNo: true,
    status: true,
    bom: { select: { id: true, bomCode: true, bomName: true } },
  },
};
const routingRevPick = {
  select: {
    id: true,
    revisionNo: true,
    status: true,
    routing: { select: { id: true, routingCode: true, routingName: true } },
  },
};
const recipeRevPick = {
  select: {
    id: true,
    revisionNo: true,
    status: true,
    recipe: { select: { id: true, recipeCode: true, recipeName: true } },
  },
};
const instructionRevPick = {
  select: {
    id: true,
    revisionNo: true,
    status: true,
    workInstruction: { select: { id: true, instructionCode: true, instructionName: true } },
  },
};

const configurationInclude = {
  bomRevision: bomRevPick,
  routingRevision: routingRevPick,
  recipeRevision: recipeRevPick,
  workInstructionRevision: instructionRevPick,
  plant: unitPick,
  variant: variantPick,
};

const revisionInclude = {
  product: productPick,
  configurations: { orderBy: { id: 'asc' as const }, include: configurationInclude },
  drawings: { orderBy: [{ isPrimary: 'desc' as const }, { id: 'asc' as const }] },
  effectivities: {
    orderBy: [{ priority: 'asc' as const }, { id: 'asc' as const }],
    include: { plant: unitPick, variant: variantPick, configuration: { select: { id: true, configurationCode: true } } },
  },
  approvals: { orderBy: { step: 'asc' as const } },
};

@Injectable()
export class ProductManagementService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ──────────────────────────────────────────────────
  async revisions() {
    const rows = await this.prisma.productRevision.findMany({
      orderBy: [{ productId: 'asc' }, { createdAt: 'desc' }],
      include: revisionInclude,
    });
    return rows.map((r) => this.decorate(r));
  }

  async revision(id: number) {
    const row = await this.prisma.productRevision.findUniqueOrThrow({
      where: { id },
      include: revisionInclude,
    });
    return { ...this.decorate(row), validation: await this.validate(id) };
  }

  // Primary configuration, primary drawing, plant and effective date all live
  // on the rows below the revision. They are resolved here so the list reads
  // without the browser having to walk the tree.
  private decorate(r: any) {
    const primaryConfig =
      r.configurations.find((c: any) => c.status === 'Active') ?? r.configurations[0] ?? null;
    const primaryDrawing = r.drawings.find((d: any) => d.isPrimary) ?? null;
    // The effectivity that wins is the lowest priority number among active ones.
    const lead =
      [...r.effectivities].filter((e: any) => e.status === 'Active').sort((a: any, b: any) => a.priority - b.priority)[0] ??
      r.effectivities[0] ??
      null;

    return {
      ...r,
      primaryConfiguration: primaryConfig?.configurationCode ?? null,
      primaryConfigurationId: primaryConfig?.id ?? null,
      primaryDrawing: primaryDrawing
        ? `${primaryDrawing.drawingNumber} ${primaryDrawing.drawingRevision}`.trim()
        : null,
      effectiveFrom: lead?.effectiveFrom ?? null,
      effectiveTo: lead?.effectiveTo ?? null,
      plant: lead?.plant ?? primaryConfig?.plant ?? null,
      configurationCount: r.configurations.length,
      drawingCount: r.drawings.length,
      // Where the approval chain has got to, so the list can show it without a
      // second request.
      approvalSummary: this.approvalSummary(r.approvals),
    };
  }

  private approvalSummary(approvals: any[]) {
    if (!approvals.length) return { total: 0, decided: 0, complete: false, blocked: false };
    const decided = approvals.filter((a) => a.decision !== 'Pending').length;
    const blocked = approvals.some((a) => ['Rejected', 'Returned for Revision'].includes(a.decision));
    const complete = approvals.every((a) => ['Approved', 'Skipped'].includes(a.decision));
    return { total: approvals.length, decided, complete, blocked };
  }

  configurations(revisionId?: number) {
    return this.prisma.productConfiguration.findMany({
      where: revisionId ? { revisionId } : undefined,
      orderBy: [{ revisionId: 'asc' }, { id: 'asc' }],
      include: {
        ...configurationInclude,
        revision: {
          select: { id: true, revisionNo: true, engineeringStatus: true, product: productPick },
        },
      },
    });
  }

  drawings(revisionId?: number) {
    return this.prisma.productDrawing.findMany({
      where: revisionId ? { revisionId } : undefined,
      orderBy: [{ revisionId: 'asc' }, { isPrimary: 'desc' }, { id: 'asc' }],
      include: {
        configuration: { select: { id: true, configurationCode: true } },
        bomRevision: bomRevPick,
        routingRevision: routingRevPick,
        recipeRevision: recipeRevPick,
        workInstructionRevision: instructionRevPick,
        revision: { select: { id: true, revisionNo: true, product: productPick } },
      },
    });
  }

  async effectivities(revisionId?: number) {
    const rows = await this.prisma.productEffectivity.findMany({
      where: revisionId ? { revisionId } : undefined,
      orderBy: [{ revisionId: 'asc' }, { priority: 'asc' }],
      include: {
        plant: unitPick,
        variant: variantPick,
        configuration: { select: { id: true, configurationCode: true } },
        revision: {
          select: { id: true, revisionNo: true, engineeringStatus: true, product: productPick },
        },
      },
    });
    // Release Status on this tab is the revision's status — the effectivity does
    // not have one of its own, it inherits what the revision is.
    return rows.map((e) => ({ ...e, releaseStatus: e.revision.engineeringStatus }));
  }

  approvals(revisionId?: number) {
    return this.prisma.productApproval.findMany({
      where: revisionId ? { revisionId } : undefined,
      orderBy: [{ revisionId: 'asc' }, { step: 'asc' }],
      include: {
        revision: { select: { id: true, revisionNo: true, product: productPick } },
      },
    });
  }

  history(revisionId?: number) {
    return this.prisma.productStatusHistory.findMany({
      where: revisionId ? { revisionId } : undefined,
      orderBy: { changedAt: 'desc' },
      include: {
        revision: { select: { id: true, revisionNo: true, product: productPick } },
      },
    });
  }

  // ── Release validation ─────────────────────────────────────
  // The nine checks. Run on demand so the form can show them before anyone
  // presses Release, and again inside the transition so the answer cannot go
  // stale between looking and acting.
  async validate(revisionId: number): Promise<{ ok: boolean; issues: ValidationIssue[] }> {
    const r = await this.prisma.productRevision.findUniqueOrThrow({
      where: { id: revisionId },
      include: revisionInclude,
    });

    const issues: ValidationIssue[] = [];
    const add = (check: string, ok: boolean, message: string) => issues.push({ check, ok, message });

    // 1. At least one valid configuration.
    const usableConfigs = r.configurations.filter((c) =>
      ['Approved', 'Active'].includes(c.status),
    );
    add(
      'configuration',
      usableConfigs.length > 0,
      usableConfigs.length
        ? `${usableConfigs.length} valid configuration${usableConfigs.length === 1 ? '' : 's'}.`
        : r.configurations.length
          ? 'No configuration is Approved or Active yet.'
          : 'No configuration has been defined.',
    );

    // 2–4. The engineering references each configuration names. A reference
    // still in draft or under review is not something to build to.
    const refCheck = (
      key: 'bomRevision' | 'routingRevision' | 'recipeRevision' | 'workInstructionRevision',
      label: string,
      required: boolean,
    ) => {
      const named = usableConfigs.filter((c: any) => c[key]);
      if (!named.length) {
        add(
          key,
          !required,
          required ? `No ${label} revision is referenced.` : `No ${label} revision — not required.`,
        );
        return;
      }
      const bad = named.filter((c: any) => !USABLE_REFERENCE_STATUSES.includes(c[key].status));
      add(
        key,
        bad.length === 0,
        bad.length
          ? bad
              .map((c: any) => `${label} ${c[key].revisionNo} is still ${c[key].status}.`)
              .join(' ')
          : `${label} revision valid.`,
      );
    };

    refCheck('bomRevision', 'BOM', true);
    refCheck('routingRevision', 'Routing', true);
    // A recipe is only required where a configuration actually names one —
    // a machined part has no recipe and should not be blocked for lacking one.
    refCheck('recipeRevision', 'Recipe', false);
    refCheck('workInstructionRevision', 'Work Instruction', false);

    // 5. Primary drawing exists.
    const primary = r.drawings.find((d) => d.isPrimary && d.status === 'Active');
    add(
      'drawing',
      !!primary,
      primary
        ? `Primary drawing ${primary.drawingNumber} ${primary.drawingRevision}.`
        : r.drawings.length
          ? 'No drawing is marked primary.'
          : 'Primary drawing is missing.',
    );

    // 6. Effectivity defined.
    const activeEff = r.effectivities.filter((e) => e.status === 'Active');
    add(
      'effectivity',
      activeEff.length > 0,
      activeEff.length ? `${activeEff.length} active effectivity rule.` : 'No effectivity is defined.',
    );

    // 7. Approval completed.
    const summary = this.approvalSummary(r.approvals);
    add(
      'approval',
      summary.total > 0 && summary.complete,
      summary.total === 0
        ? 'No approval steps have been set up.'
        : summary.blocked
          ? 'An approver rejected or returned this revision.'
          : summary.complete
            ? 'All approval steps completed.'
            : `${summary.total - summary.decided} approval step(s) still pending.`,
    );

    // 8. No overlapping active revision — two released revisions covering the
    // same plant and variant at the same time would leave production without a
    // single answer to "what do I build".
    const overlaps = await this.findOverlaps(r);
    add(
      'overlap',
      overlaps.length === 0,
      overlaps.length
        ? `Revision ${overlaps.join(', ')} is already released over the same plant and dates.`
        : 'No overlapping active revision.',
    );

    // 9. Product status allows production.
    add(
      'product',
      PRODUCIBLE_PRODUCT_STATUSES.includes(r.product.status),
      PRODUCIBLE_PRODUCT_STATUSES.includes(r.product.status)
        ? `Product is ${r.product.status}.`
        : `Product is ${r.product.status}, which does not allow production.`,
    );

    return { ok: issues.every((i) => i.ok), issues };
  }

  // Two revisions of the same product clash when a released one covers the same
  // plant and variant over dates that run into each other. A null end date means
  // open-ended, so it overlaps anything that starts after it.
  private async findOverlaps(r: any): Promise<string[]> {
    const others = await this.prisma.productRevision.findMany({
      where: {
        productId: r.productId,
        id: { not: r.id },
        engineeringStatus: 'Released',
      },
      include: { effectivities: true },
    });

    const mine = r.effectivities.filter((e: any) => e.status === 'Active');
    const clashes = new Set<string>();

    for (const other of others) {
      for (const theirs of other.effectivities.filter((e: any) => e.status === 'Active')) {
        for (const ours of mine) {
          const samePlant =
            !ours.plantId || !theirs.plantId || ours.plantId === theirs.plantId;
          const sameVariant =
            !ours.variantId || !theirs.variantId || ours.variantId === theirs.variantId;
          if (!samePlant || !sameVariant) continue;

          const aFrom = ours.effectiveFrom?.getTime() ?? -Infinity;
          const aTo = ours.effectiveTo?.getTime() ?? Infinity;
          const bFrom = theirs.effectiveFrom?.getTime() ?? -Infinity;
          const bTo = theirs.effectiveTo?.getTime() ?? Infinity;
          if (aFrom <= bTo && bFrom <= aTo) clashes.add(other.revisionNo);
        }
      }
    }
    return [...clashes];
  }

  // ── Status transitions ─────────────────────────────────────
  async changeStatus(id: number, next: string, by?: string, remarks?: string) {
    const current = await this.prisma.productRevision.findUniqueOrThrow({ where: { id } });
    if (current.engineeringStatus === next) {
      throw new BadRequestException(`This revision is already ${next}.`);
    }
    if (!canTransition(current.engineeringStatus, next)) {
      throw new BadRequestException(
        `A ${current.engineeringStatus} revision cannot go straight to ${next}.`,
      );
    }

    // Releasing is the one transition with a gate. Re-run rather than trusting
    // what the form was shown: the references may have moved since.
    if (next === 'Released') {
      const { ok, issues } = await this.validate(id);
      if (!ok) {
        const failed = issues.filter((i) => !i.ok);
        throw new BadRequestException({
          message: `Cannot release revision — ${failed.length} validation issue${failed.length === 1 ? '' : 's'} found.`,
          issues: failed,
        });
      }
    }

    const updated = await this.prisma.productRevision.update({
      where: { id },
      data: {
        engineeringStatus: next,
        ...(next === 'Released' ? { releasedAt: new Date() } : {}),
      },
    });
    await this.recordHistory(id, current.engineeringStatus, next, by, remarks);

    // A released revision supersedes the one it replaced — leaving both released
    // would be the overlap check 8 refuses.
    if (next === 'Released' && current.currentReleasedRevision) {
      await this.supersede(current.productId, current.currentReleasedRevision, id);
    }
    return updated;
  }

  private async supersede(productId: number, revisionNo: string, exceptId: number) {
    const prior = await this.prisma.productRevision.findFirst({
      where: { productId, revisionNo, id: { not: exceptId }, engineeringStatus: 'Released' },
    });
    if (!prior) return;
    await this.prisma.productRevision.update({
      where: { id: prior.id },
      data: { engineeringStatus: 'Obsolete' },
    });
    await this.prisma.productConfiguration.updateMany({
      where: { revisionId: prior.id, status: 'Active' },
      data: { status: 'Superseded' },
    });
    await this.recordHistory(prior.id, 'Released', 'Obsolete', 'System', 'Superseded by a newer revision.');
  }

  async recordHistory(
    revisionId: number,
    previous: string | null,
    next: string,
    changedBy?: string,
    remarks?: string,
  ) {
    await this.prisma.productStatusHistory.create({
      data: {
        revisionId,
        previousStatus: previous,
        newStatus: next,
        changedBy: changedBy ?? null,
        remarks: remarks ?? null,
      },
    });
  }

  // ── Writes ─────────────────────────────────────────────────
  // The Add Engineering Revision wizard sends the whole thing: the revision,
  // its configuration, its drawing and its effectivity. Sent whole; absent
  // means leave alone.
  async create(data: any) {
    if (!data.productId) throw new BadRequestException('A revision has to belong to a product.');
    if (!data.revisionNo?.trim()) throw new BadRequestException('New Revision Number is required.');

    const created = await unique('revision', CODES, () =>
      this.prisma.productRevision.create({ data: this.scalars(data, true) as never }),
    );
    await this.replaceDetails(created.id, data);
    await this.recordHistory(created.id, null, created.engineeringStatus, data.createdBy, 'Revision created.');
    return this.revision(created.id);
  }

  async update(id: number, data: any) {
    const before = await this.prisma.productRevision.findUniqueOrThrow({ where: { id } });
    // Status is moved by the workflow, not by editing the form — otherwise the
    // release gate could be stepped around with a plain save.
    await unique('revision', CODES, () =>
      this.prisma.productRevision.update({ where: { id }, data: this.scalars(data) as never }),
    );
    await this.replaceDetails(id, data);
    void before;
    return this.revision(id);
  }

  remove(id: number) {
    return this.prisma.productRevision.delete({ where: { id } });
  }

  // "Clone Revision" from the row menu: the same engineering content under a
  // new number, back in Draft. Copying rather than referencing, because the new
  // revision is free to diverge from the moment it exists.
  async clone(id: number, revisionNo: string, by?: string) {
    if (!revisionNo?.trim()) throw new BadRequestException('The new revision needs a number.');
    const source = await this.prisma.productRevision.findUniqueOrThrow({
      where: { id },
      include: { configurations: true, drawings: true, effectivities: true, approvals: true },
    });

    const created = await unique('revision', CODES, () =>
      this.prisma.productRevision.create({
        data: {
          productId: source.productId,
          revisionNo: revisionNo.trim(),
          currentReleasedRevision: source.revisionNo,
          revisionType: source.revisionType,
          description: source.description,
          changeReference: source.changeReference,
          reasonForRevision: source.reasonForRevision,
          remarks: source.remarks,
          engineeringStatus: 'Draft',
          createdBy: by ?? null,
        },
      }),
    );

    for (const c of source.configurations) {
      await this.prisma.productConfiguration.create({
        data: {
          revisionId: created.id,
          // The code has to be unique, so the clone gets its own.
          configurationCode: `${c.configurationCode}-${revisionNo.trim()}`.slice(0, 40),
          configurationName: c.configurationName,
          status: 'Draft',
          description: c.description,
          bomRevisionId: c.bomRevisionId,
          routingRevisionId: c.routingRevisionId,
          recipeRevisionId: c.recipeRevisionId,
          workInstructionRevisionId: c.workInstructionRevisionId,
          plantId: c.plantId,
          variantId: c.variantId,
        },
      });
    }
    for (const d of source.drawings) {
      await this.prisma.productDrawing.create({
        data: {
          revisionId: created.id,
          drawingNumber: d.drawingNumber,
          drawingRevision: d.drawingRevision,
          drawingType: d.drawingType,
          documentReference: d.documentReference,
          drawingTitle: d.drawingTitle,
          bomRevisionId: d.bomRevisionId,
          routingRevisionId: d.routingRevisionId,
          recipeRevisionId: d.recipeRevisionId,
          workInstructionRevisionId: d.workInstructionRevisionId,
          isPrimary: d.isPrimary,
          effectiveFrom: d.effectiveFrom,
          effectiveTo: d.effectiveTo,
          status: d.status,
          remarks: d.remarks,
        },
      });
    }
    for (const e of source.effectivities) {
      await this.prisma.productEffectivity.create({
        data: {
          revisionId: created.id,
          effectivityType: e.effectivityType,
          plantId: e.plantId,
          variantId: e.variantId,
          effectiveFrom: e.effectiveFrom,
          effectiveTo: e.effectiveTo,
          priority: e.priority,
          status: e.status,
          remarks: e.remarks,
        },
      });
    }
    // Approvals are copied as a fresh, undecided chain — the previous
    // revision's sign-offs say nothing about this one.
    for (const a of source.approvals) {
      await this.prisma.productApproval.create({
        data: {
          revisionId: created.id,
          step: a.step,
          approverName: a.approverName,
          approverRole: a.approverRole,
          decision: 'Pending',
        },
      });
    }

    await this.recordHistory(created.id, null, 'Draft', by, `Cloned from ${source.revisionNo}.`);
    return this.revision(created.id);
  }

  private scalars(d: any, creating = false) {
    const set = <T>(key: string, value: T) => (d[key] !== undefined || creating ? { [key]: value } : {});
    return {
      ...(creating ? { productId: d.productId } : {}),
      ...set('revisionNo', d.revisionNo?.trim()),
      ...set('currentReleasedRevision', d.currentReleasedRevision ?? null),
      ...set('revisionType', d.revisionType ?? 'Engineering Change'),
      ...set('description', d.description ?? null),
      ...set('changeReference', d.changeReference ?? null),
      ...set('reasonForRevision', d.reasonForRevision ?? null),
      ...set('remarks', d.remarks ?? null),
      // Assigned by the system, as the form says. Only set on create.
      ...(creating ? { engineeringStatus: 'Draft', createdBy: d.createdBy ?? null } : {}),
    };
  }

  // The wizard's three later steps arrive as loose fields rather than lists, so
  // one of each is upserted. Nothing is deleted: editing must not throw away
  // configurations or drawings added on the tabs.
  private async replaceDetails(revisionId: number, d: any) {
    if (d.configurationCode?.trim()) {
      const existing = await this.prisma.productConfiguration.findUnique({
        where: { configurationCode: d.configurationCode.trim() },
      });
      const row = {
        configurationName: d.configurationName?.trim() || d.configurationCode.trim(),
        status: d.configurationStatus ?? 'Draft',
        description: d.configurationDescription ?? null,
        bomRevisionId: d.bomRevisionId ?? null,
        routingRevisionId: d.routingRevisionId ?? null,
        recipeRevisionId: d.recipeRevisionId ?? null,
        workInstructionRevisionId: d.workInstructionRevisionId ?? null,
        plantId: d.plantId ?? null,
        variantId: d.variantId ?? null,
      };
      if (existing && existing.revisionId !== revisionId) {
        throw new BadRequestException(
          `Configuration code ${d.configurationCode} already belongs to another revision.`,
        );
      }
      if (existing) {
        await this.prisma.productConfiguration.update({ where: { id: existing.id }, data: row });
      } else {
        await this.prisma.productConfiguration.create({
          data: { revisionId, configurationCode: d.configurationCode.trim(), ...row },
        });
      }
    }

    if (d.drawingNumber?.trim()) {
      const drawingRevision = d.drawingRevision?.trim() || 'A';
      const row = {
        drawingType: d.drawingType ?? 'Product Drawing',
        documentReference: d.documentReference ?? null,
        drawingTitle: d.drawingTitle?.trim() || d.drawingNumber.trim(),
        bomRevisionId: d.drawingBomRevisionId ?? d.bomRevisionId ?? null,
        routingRevisionId: d.drawingRoutingRevisionId ?? d.routingRevisionId ?? null,
        recipeRevisionId: d.drawingRecipeRevisionId ?? d.recipeRevisionId ?? null,
        workInstructionRevisionId:
          d.drawingWorkInstructionRevisionId ?? d.workInstructionRevisionId ?? null,
        isPrimary: d.isPrimary !== false,
        effectiveFrom: toDate(d.drawingEffectiveFrom ?? d.effectiveFrom),
        effectiveTo: toDate(d.drawingEffectiveTo ?? d.effectiveTo),
        status: d.drawingStatus ?? 'Active',
        remarks: d.drawingRemarks ?? null,
      };
      const drawing = await unique('drawing', CODES, () =>
        this.prisma.productDrawing.upsert({
          where: {
            revisionId_drawingNumber_drawingRevision: {
              revisionId,
              drawingNumber: d.drawingNumber.trim(),
              drawingRevision,
            },
          },
          create: { revisionId, drawingNumber: d.drawingNumber.trim(), drawingRevision, ...row },
          update: row,
        }),
      );
      if (row.isPrimary) await this.onePrimaryDrawing(revisionId, drawing.id);
    }

    if (d.effectivityType) {
      await this.prisma.productEffectivity.create({
        data: {
          revisionId,
          effectivityType: d.effectivityType,
          plantId: d.effectivityPlantId ?? d.plantId ?? null,
          variantId: d.effectivityVariantId ?? d.variantId ?? null,
          effectiveFrom: toDate(d.effectivityFrom ?? d.effectiveFrom),
          effectiveTo: toDate(d.effectivityTo ?? d.effectiveTo),
          priority: Number(d.priority ?? 1),
          status: d.effectivityStatus ?? 'Active',
          remarks: d.effectivityRemarks ?? null,
        },
      });
    }
  }

  // "Primary" answers which drawing the Product Revisions list shows and which
  // one release validation looks for, so it can only be true for one.
  async onePrimaryDrawing(revisionId: number, keepId: number) {
    await this.prisma.productDrawing.updateMany({
      where: { revisionId, id: { not: keepId } },
      data: { isPrimary: false },
    });
  }
}
