import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { ProductBomService } from './product-bom.service';
import { allowed, type Feature } from './product-bom.options';

// Per-tab writes for the Bill of Material. Each tab of the module adds its own
// rows, so each has its own endpoints; the wizard's whole-payload create lives
// in ProductBomService alongside the reads.
//
// Every row below a BOM hangs off a component, and a component off a revision,
// so the BOM a row belongs to is always reachable — none of these forms needs a
// BOM picker of its own.

const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const toDate = (v?: string | null) => (v ? new Date(v) : null);

const CODES: Record<string, string> = {
  product_bom_components_revision_id_sequence_key: 'that Sequence No',
  product_bom_revisions_bom_id_revision_no_key: 'that Revision No',
  product_bom_scraps_component_id_key: 'that component',
  product_bom_alternatives_primary_revision_id_alternative_revision_id_key:
    'that pair of BOM revisions',
};

@Injectable()
export class ProductBomDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly boms: ProductBomService,
  ) {}

  // What kind of BOM a component sits in, so the feature matrix can be applied
  // to a row that only names a component.
  private async bomTypeOfComponent(componentId: number) {
    const c = await this.prisma.productBomComponent.findUnique({
      where: { id: componentId },
      select: { revision: { select: { bomId: true, bom: { select: { bomType: true } } } } },
    });
    if (!c) throw new BadRequestException('That component no longer exists.');
    return { bomType: c.revision.bom.bomType, bomId: c.revision.bomId };
  }

  private async assertFeature(componentId: number, feature: Feature, label: string) {
    const { bomType } = await this.bomTypeOfComponent(componentId);
    if (!allowed(feature, bomType)) {
      throw new BadRequestException(`A ${bomType} BOM does not carry ${label}.`);
    }
    return bomType;
  }

  // ── Components ─────────────────────────────────────────────
  async createComponent(d: any) {
    if (!d.revisionId) throw new BadRequestException('A component has to belong to a BOM revision.');
    const revision = await this.prisma.productBomRevision.findUnique({
      where: { id: d.revisionId },
      select: { bom: { select: { bomType: true } } },
    });
    if (!revision) throw new BadRequestException('That BOM revision no longer exists.');
    if (d.componentType === 'PRODUCT' && !allowed('subComponents', revision.bom.bomType)) {
      throw new BadRequestException(
        `A ${revision.bom.bomType} BOM does not take sub-assembly components.`,
      );
    }
    return unique('component', CODES, () =>
      this.prisma.productBomComponent.create({ data: this.componentData(d) as never }),
    );
  }

  updateComponent(id: number, d: any) {
    return unique('component', CODES, () =>
      this.prisma.productBomComponent.update({ where: { id }, data: this.componentData(d, true) as never }),
    );
  }

  removeComponent(id: number) {
    // Scrap, effectivity, substitute and recovery rows cascade with it.
    return this.prisma.productBomComponent.delete({ where: { id } });
  }

  private componentData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    const isMaterial = d.componentType === 'MATERIAL';
    return {
      ...(partial ? {} : { revisionId: d.revisionId }),
      ...set('sequence', Number(d.sequence ?? 10)),
      ...set('componentType', d.componentType ?? 'MATERIAL'),
      // Only the reference matching the type is kept, so a row cannot claim to
      // be both a material and a product.
      ...set('materialId', isMaterial ? (d.materialId ?? null) : null),
      ...set('productId', isMaterial ? null : (d.productId ?? null)),
      ...set('componentName', d.componentName?.trim() || 'Component'),
      ...set('description', d.description ?? null),
      ...set('requiredQuantity', num(d.requiredQuantity) ?? 0),
      ...set('uomId', d.uomId ?? null),
      ...set('issueMethod', d.issueMethod ?? 'Manual Issue'),
      ...set('mandatory', d.mandatory !== false),
      ...set('costSource', d.costSource ?? null),
      ...set('costVersion', d.costVersion ?? null),
      ...set('unitCost', num(d.unitCost)),
      ...set('currency', d.currency ?? null),
      ...set('costEffectiveDate', toDate(d.costEffectiveDate)),
    };
  }

  // ── Scrap ──────────────────────────────────────────────────
  // One rule per component — a component cannot lose two different amounts of
  // itself, so adding a second edits the first.
  async createScrap(d: any) {
    if (!d.componentId) throw new BadRequestException('Pick the component this scrap rule is for.');
    await this.assertFeature(d.componentId, 'scrap', 'component scrap');
    return this.prisma.productBomScrap.upsert({
      where: { componentId: d.componentId },
      create: this.scrapData(d) as never,
      update: this.scrapData(d, true) as never,
    });
  }

  updateScrap(id: number, d: any) {
    return this.prisma.productBomScrap.update({ where: { id }, data: this.scrapData(d, true) as never });
  }

  removeScrap(id: number) {
    return this.prisma.productBomScrap.delete({ where: { id } });
  }

  private scrapData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    const method = d.scrapMethod ?? 'PERCENTAGE';
    return {
      ...(partial ? {} : { componentId: d.componentId }),
      ...set('scrapMethod', method),
      // Only the column the method uses is kept; the other is cleared so a
      // later method change cannot leave a stale number behind.
      ...set('scrapPercentage', method === 'PERCENTAGE' ? num(d.scrapPercentage) : null),
      ...set('fixedScrapQuantity', method === 'FIXED_QUANTITY' ? num(d.fixedScrapQuantity) : null),
    };
  }

  // ── Effectivity ────────────────────────────────────────────
  async createEffectivity(d: any) {
    if (!d.componentId) throw new BadRequestException('Pick the component this applies to.');
    await this.assertFeature(d.componentId, 'effectivity', 'component effectivity');
    return this.prisma.productBomEffectivity.create({ data: this.effectivityData(d) as never });
  }
  updateEffectivity(id: number, d: any) {
    return this.prisma.productBomEffectivity.update({ where: { id }, data: this.effectivityData(d, true) as never });
  }
  removeEffectivity(id: number) {
    return this.prisma.productBomEffectivity.delete({ where: { id } });
  }
  private effectivityData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { componentId: d.componentId }),
      ...set('plantId', d.plantId ?? null),
      ...set('productVariant', d.productVariant ?? null),
      ...set('effectiveFrom', toDate(d.effectiveFrom)),
      ...set('effectiveTo', toDate(d.effectiveTo)),
      ...set('status', d.status ?? 'Active'),
    };
  }

  // ── Substitute ─────────────────────────────────────────────
  async createSubstitute(d: any) {
    if (!d.componentId) throw new BadRequestException('Pick the component being substituted.');
    await this.assertFeature(d.componentId, 'substitute', 'component substitutes');
    return this.prisma.productBomSubstitute.create({ data: (await this.substituteData(d)) as never });
  }
  async updateSubstitute(id: number, d: any) {
    return this.prisma.productBomSubstitute.update({
      where: { id },
      data: (await this.substituteData(d, true)) as never,
    });
  }
  removeSubstitute(id: number) {
    return this.prisma.productBomSubstitute.delete({ where: { id } });
  }
  private async substituteData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    // The name is stored so the row still reads if the substitute is retired.
    let name = d.substituteName?.trim();
    if (!name) {
      if (d.substituteMaterialId) {
        const m = await this.prisma.material.findUnique({
          where: { id: d.substituteMaterialId },
          select: { materialName: true },
        });
        name = m?.materialName;
      } else if (d.substituteProductId) {
        const p = await this.prisma.product.findUnique({
          where: { id: d.substituteProductId },
          select: { productName: true },
        });
        name = p?.productName;
      }
    }
    return {
      ...(partial ? {} : { componentId: d.componentId }),
      ...set('substituteMaterialId', d.substituteMaterialId ?? null),
      ...set('substituteProductId', d.substituteProductId ?? null),
      ...set('substituteName', name ?? 'Substitute'),
      ...set('priority', Number(d.priority ?? 1)),
      ...set('substitutionRatio', num(d.substitutionRatio) ?? 1),
      ...set('approvalRequired', d.approvalRequired !== false),
      ...set('status', d.status ?? 'Active'),
    };
  }

  // ── Alternatives ───────────────────────────────────────────
  // A whole alternative BOM revision used in place of the primary one.
  async createAlternative(d: any) {
    const { primaryRevisionId, alternativeRevisionId } = await this.resolveAlternative(d);
    return unique('alternative', CODES, () =>
      this.prisma.productBomAlternative.create({
        data: {
          primaryRevisionId,
          alternativeRevisionId,
          priority: Number(d.priority ?? 1),
          usageCondition: d.usageCondition ?? null,
          status: d.status ?? 'Active',
        },
      }),
    );
  }

  async updateAlternative(id: number, d: any) {
    const existing = await this.prisma.productBomAlternative.findUniqueOrThrow({ where: { id } });
    const { primaryRevisionId, alternativeRevisionId } = await this.resolveAlternative({
      primaryRevisionId: d.primaryRevisionId ?? existing.primaryRevisionId,
      alternativeRevisionId: d.alternativeRevisionId ?? existing.alternativeRevisionId,
    });
    return unique('alternative', CODES, () =>
      this.prisma.productBomAlternative.update({
        where: { id },
        data: {
          primaryRevisionId,
          alternativeRevisionId,
          ...(d.priority !== undefined && { priority: Number(d.priority) }),
          ...(d.usageCondition !== undefined && { usageCondition: d.usageCondition }),
          ...(d.status !== undefined && { status: d.status }),
        },
      }),
    );
  }

  removeAlternative(id: number) {
    return this.prisma.productBomAlternative.delete({ where: { id } });
  }

  private async resolveAlternative(d: any) {
    const primaryRevisionId = Number(d.primaryRevisionId);
    const alternativeRevisionId = Number(d.alternativeRevisionId);
    if (!primaryRevisionId || !alternativeRevisionId) {
      throw new BadRequestException('An alternative needs both a primary and an alternative revision.');
    }
    // A revision cannot be its own alternative — that says nothing.
    if (primaryRevisionId === alternativeRevisionId) {
      throw new BadRequestException('A BOM revision cannot be an alternative to itself.');
    }
    const rows = await this.prisma.productBomRevision.findMany({
      where: { id: { in: [primaryRevisionId, alternativeRevisionId] } },
      select: { id: true, bom: { select: { bomType: true, productId: true } } },
    });
    if (rows.length !== 2) throw new BadRequestException('One of those BOM revisions no longer exists.');

    const primary = rows.find((r) => r.id === primaryRevisionId)!;
    if (!allowed('alternative', primary.bom.bomType)) {
      throw new BadRequestException(`A ${primary.bom.bomType} BOM does not take alternatives.`);
    }
    // An alternative is a different way to build the SAME product. Two BOMs for
    // different products are not alternatives to each other.
    const alt = rows.find((r) => r.id === alternativeRevisionId)!;
    if (primary.bom.productId && alt.bom.productId && primary.bom.productId !== alt.bom.productId) {
      throw new BadRequestException('An alternative has to build the same product as the primary BOM.');
    }
    return { primaryRevisionId, alternativeRevisionId };
  }

  // ── Recovery ───────────────────────────────────────────────
  // What comes back out when the input component is taken apart.
  async createRecovery(d: any) {
    if (!d.componentId) throw new BadRequestException('Pick the component being recovered from.');
    await this.assertFeature(d.componentId, 'recovery', 'a recovery configuration');
    return this.prisma.productBomRecovery.create({ data: this.recoveryData(d) as never });
  }
  updateRecovery(id: number, d: any) {
    return this.prisma.productBomRecovery.update({ where: { id }, data: this.recoveryData(d, true) as never });
  }
  removeRecovery(id: number) {
    return this.prisma.productBomRecovery.delete({ where: { id } });
  }
  private recoveryData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { componentId: d.componentId }),
      ...set('outputClassification', d.outputClassification),
      ...set('expectedQuantity', num(d.expectedQuantity) ?? 0),
      ...set('uomId', d.uomId ?? null),
      ...set('recoveryPercentage', num(d.recoveryPercentage)),
      ...set('inspectionRequired', !!d.inspectionRequired),
      ...set('dispositionRule', d.dispositionRule),
      ...set('destination', d.destination ?? null),
    };
  }

  // ── Revisions ──────────────────────────────────────────────
  async createRevision(d: any) {
    if (!d.bomId) throw new BadRequestException('A revision has to belong to a BOM.');
    const row = await unique('BOM revision', CODES, () =>
      this.prisma.productBomRevision.create({ data: this.revisionData(d) as never }),
    );
    await this.boms.syncCurrentRevision(row.bomId);
    return row;
  }

  async updateRevision(id: number, d: any) {
    const before = await this.prisma.productBomRevision.findUniqueOrThrow({ where: { id } });
    const row = await unique('BOM revision', CODES, () =>
      this.prisma.productBomRevision.update({ where: { id }, data: this.revisionData(d, true) as never }),
    );
    await this.boms.syncCurrentRevision(row.bomId);
    // A revision changing status is the thing the Approval & History tab shows.
    if (d.status && d.status !== before.status) {
      await this.boms.recordHistory(row.bomId, before.status, d.status, {
        revisionNo: row.revisionNo,
        changedBy: d.changedBy,
        remarks: d.remarks,
      });
    }
    return row;
  }

  async removeRevision(id: number) {
    const row = await this.prisma.productBomRevision.delete({ where: { id } });
    await this.boms.syncCurrentRevision(row.bomId);
    return row;
  }

  private revisionData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { bomId: d.bomId }),
      ...set('revisionNo', d.revisionNo?.trim()),
      ...set('baseQuantity', num(d.baseQuantity) ?? 1),
      ...set('baseUomId', d.baseUomId ?? null),
      ...set('plantId', d.plantId ?? null),
      ...set('status', d.status ?? 'Draft'),
      ...set('approvalStatus', d.approvalStatus ?? 'Pending'),
      ...set('description', d.description ?? null),
      ...set('effectiveFrom', toDate(d.effectiveFrom)),
      ...set('effectiveTo', toDate(d.effectiveTo)),
      ...set('isCurrent', !!d.isCurrent),
      ...set('createdBy', d.createdBy ?? null),
    };
  }
}
