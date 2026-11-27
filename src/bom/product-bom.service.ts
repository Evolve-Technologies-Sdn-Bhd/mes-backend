import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';
import { allowed, nodeKind } from './product-bom.options';

// Bill of Material (Product Engineering).
//
// Two rules shape this file:
//
//  1. Cost is DERIVED, never stored. A component keeps the unit cost it was
//     saved with — a snapshot, so a BOM costed in August does not silently
//     change when a price moves — but extended cost, the per-category totals
//     and the BOM total are all computed on read. Storing them would give the
//     same question two answers that drift apart.
//
//  2. The structure is a TREE, and a tree that contains itself is not a tree.
//     A component naming a product whose own BOM leads back here would recurse
//     forever, so the walk carries the path and stops.

const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const toDate = (v?: string | null) => (v ? new Date(v) : null);
const dec = (v: unknown) => (v == null ? 0 : Number(v));

const CODES: Record<string, string> = {
  product_boms_bom_code_key: 'that BOM Code',
  product_bom_revisions_bom_id_revision_no_key: 'that Revision No',
  product_bom_components_revision_id_sequence_key: 'that Sequence No',
  product_bom_alternatives_primary_revision_id_alternative_revision_id_key:
    'that pair of BOM revisions',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };
const productPick = { select: { id: true, productCode: true, productName: true } };
const unitPick = { select: { id: true, unitCode: true, unitName: true } };
const materialPick = { select: { id: true, materialCode: true, materialName: true } };

const componentInclude = {
  material: materialPick,
  product: productPick,
  uom: uomPick,
  scrap: true,
  effectivities: { include: { plant: unitPick } },
  substitutes: { include: { substituteMaterial: materialPick, substituteProduct: productPick } },
  recoveries: { include: { uom: uomPick } },
};

const revisionInclude = {
  baseUom: uomPick,
  plant: unitPick,
  components: { orderBy: { sequence: 'asc' as const }, include: componentInclude },
};

const bomInclude = {
  product: productPick,
  plant: unitPick,
  baseUom: uomPick,
  revisions: { orderBy: { createdAt: 'desc' as const }, include: revisionInclude },
};

// What one component costs, and how much of that is scrap.
//
// Extended cost = quantity x unit cost, plus whatever the scrap rule adds. The
// BOM Structure list shows the extended figure; the Cost Summary needs the two
// parts separately, so both come back.
export function componentCost(c: any) {
  const qty = dec(c.requiredQuantity);
  const unit = dec(c.unitCost);
  const base = qty * unit;

  let scrap = 0;
  if (c.scrap?.scrapMethod === 'PERCENTAGE') {
    scrap = base * (dec(c.scrap.scrapPercentage) / 100);
  } else if (c.scrap?.scrapMethod === 'FIXED_QUANTITY') {
    scrap = dec(c.scrap.fixedScrapQuantity) * unit;
  }

  return { base, scrap, extended: base + scrap };
}

@Injectable()
export class ProductBomService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Reads ──────────────────────────────────────────────────
  async findAll() {
    const rows = await this.prisma.productBom.findMany({
      orderBy: { bomCode: 'asc' },
      include: {
        product: productPick,
        plant: unitPick,
        baseUom: uomPick,
        revisions: {
          orderBy: { createdAt: 'desc' },
          include: { components: { include: { scrap: true } } },
        },
      },
    });
    return rows.map((b) => {
      const current = this.pickCurrent(b.revisions);
      return {
        ...b,
        revisions: undefined,
        componentCount: current?.components.length ?? 0,
        revisionCount: b.revisions.length,
        totalCost: current ? this.summarise(current.components).totalBomCost : 0,
      };
    });
  }

  async findOne(id: number) {
    const bom = await this.prisma.productBom.findUniqueOrThrow({
      where: { id },
      include: bomInclude,
    });
    const current = this.pickCurrent(bom.revisions);
    return {
      ...bom,
      currentRevisionRow: current ?? null,
      costSummary: current ? this.summarise(current.components) : null,
    };
  }

  // Every tab below the BOM List reads a flat list narrowed by `?bomId=`.
  private revScope(bomId?: number, revisionId?: number) {
    if (revisionId) return { revisionId };
    if (bomId) return { revision: { bomId } };
    return undefined;
  }

  async components(bomId?: number, revisionId?: number) {
    const rows = await this.prisma.productBomComponent.findMany({
      where: this.revScope(bomId, revisionId),
      orderBy: [{ revisionId: 'asc' }, { sequence: 'asc' }],
      include: {
        ...componentInclude,
        revision: { select: { id: true, revisionNo: true, bom: { select: { id: true, bomCode: true, bomType: true } } } },
      },
    });
    // Scrap % and extended cost are shown on the BOM Structure list but owned
    // by the rows behind it — derived here so the browser never recomputes.
    return rows.map((c) => {
      const cost = componentCost(c);
      return {
        ...c,
        scrapPercentage: c.scrap?.scrapMethod === 'PERCENTAGE' ? Number(c.scrap.scrapPercentage) : 0,
        scrapMethod: c.scrap?.scrapMethod ?? null,
        extendedCost: Number(cost.extended.toFixed(2)),
        baseCost: Number(cost.base.toFixed(2)),
      };
    });
  }

  revisions(bomId?: number) {
    return this.prisma.productBomRevision.findMany({
      where: bomId ? { bomId } : undefined,
      orderBy: [{ bomId: 'asc' }, { createdAt: 'desc' }],
      include: {
        baseUom: uomPick,
        plant: unitPick,
        bom: { select: { id: true, bomCode: true, bomName: true, bomType: true } },
        _count: { select: { components: true } },
      },
    });
  }

  alternatives(bomId?: number) {
    return this.prisma.productBomAlternative.findMany({
      where: bomId ? { primaryRevision: { bomId } } : undefined,
      orderBy: [{ priority: 'asc' }, { id: 'asc' }],
      include: {
        primaryRevision: { include: { bom: { select: { id: true, bomCode: true, bomName: true } } } },
        alternativeRevision: { include: { bom: { select: { id: true, bomCode: true, bomName: true } } } },
      },
    });
  }

  substitutes(bomId?: number) {
    return this.prisma.productBomSubstitute.findMany({
      where: bomId ? { component: { revision: { bomId } } } : undefined,
      orderBy: [{ componentId: 'asc' }, { priority: 'asc' }],
      include: {
        substituteMaterial: materialPick,
        substituteProduct: productPick,
        component: {
          select: {
            id: true, componentName: true, sequence: true,
            revision: { select: { id: true, revisionNo: true, bom: { select: { id: true, bomCode: true } } } },
          },
        },
      },
    });
  }

  scraps(bomId?: number) {
    return this.prisma.productBomScrap.findMany({
      where: bomId ? { component: { revision: { bomId } } } : undefined,
      orderBy: { componentId: 'asc' },
      include: { component: { select: { id: true, componentName: true, sequence: true } } },
    });
  }

  effectivities(bomId?: number) {
    return this.prisma.productBomEffectivity.findMany({
      where: bomId ? { component: { revision: { bomId } } } : undefined,
      orderBy: { componentId: 'asc' },
      include: {
        plant: unitPick,
        component: { select: { id: true, componentName: true, sequence: true } },
      },
    });
  }

  recoveries(bomId?: number) {
    return this.prisma.productBomRecovery.findMany({
      where: bomId ? { component: { revision: { bomId } } } : undefined,
      orderBy: { componentId: 'asc' },
      include: {
        uom: uomPick,
        component: {
          select: {
            id: true, componentName: true, sequence: true,
            revision: { select: { id: true, revisionNo: true, bom: { select: { id: true, bomCode: true } } } },
          },
        },
      },
    });
  }

  history(bomId?: number) {
    return this.prisma.productBomHistory.findMany({
      where: bomId ? { bomId } : undefined,
      orderBy: { changedAt: 'desc' },
      include: { bom: { select: { id: true, bomCode: true, bomName: true, bomType: true } } },
    });
  }

  // ── Cost summary ───────────────────────────────────────────
  // The categories hold the un-scrapped cost and scrap is its own line, so the
  // four add up to the total rather than double-counting it.
  summarise(components: any[]) {
    let materialCost = 0;
    let packagingCost = 0;
    let subAssemblyCost = 0;
    let scrapCost = 0;
    let currency = 'MYR';
    let costEffectiveDate: Date | null = null;

    for (const c of components) {
      const { base, scrap } = componentCost(c);
      scrapCost += scrap;
      if (c.componentType === 'PACKAGING') packagingCost += base;
      else if (c.componentType === 'MATERIAL') materialCost += base;
      else subAssemblyCost += base;

      if (c.currency) currency = c.currency;
      const d = c.costEffectiveDate ? new Date(c.costEffectiveDate) : null;
      if (d && (!costEffectiveDate || d > costEffectiveDate)) costEffectiveDate = d;
    }

    const r = (n: number) => Number(n.toFixed(2));
    return {
      materialCost: r(materialCost),
      packagingCost: r(packagingCost),
      subAssemblyCost: r(subAssemblyCost),
      scrapCost: r(scrapCost),
      totalBomCost: r(materialCost + packagingCost + subAssemblyCost + scrapCost),
      currency,
      costEffectiveDate,
    };
  }

  async costSummary(id: number) {
    const bom = await this.prisma.productBom.findUniqueOrThrow({
      where: { id },
      include: { revisions: { orderBy: { createdAt: 'desc' }, include: { components: { include: { scrap: true } } } } },
    });
    const current = this.pickCurrent(bom.revisions);
    return this.summarise(current?.components ?? []);
  }

  // ── Hierarchy ──────────────────────────────────────────────
  // The multi-level view. A component of type PRODUCT descends into that
  // product's own BOM, which is what makes the structure more than one level
  // deep. No child id is stored for this — it is looked up, so a sub-assembly
  // gaining its own BOM shows up here without anything being re-saved.
  async tree(id: number) {
    const boms = await this.prisma.productBom.findMany({
      include: {
        product: productPick,
        baseUom: uomPick,
        revisions: {
          orderBy: { createdAt: 'desc' },
          include: { components: { orderBy: { sequence: 'asc' }, include: { material: materialPick, product: productPick, uom: uomPick, scrap: true } } },
        },
      },
    });

    const byId = new Map(boms.map((b) => [b.id, b]));
    // Which BOM describes a given product, so a PRODUCT component can descend.
    const byProduct = new Map<number, number>();
    for (const b of boms) if (b.productId && !byProduct.has(b.productId)) byProduct.set(b.productId, b.id);

    const root = byId.get(id);
    if (!root) throw new BadRequestException('That BOM no longer exists.');

    const stats = {
      totalNodes: 0,
      maxLevel: 0,
      uniqueParts: new Set<string>(),
      stdCost: 0,
      breakdown: {} as Record<string, number>,
      cycles: [] as string[],
    };
    const bump = (kind: string) => (stats.breakdown[kind] = (stats.breakdown[kind] ?? 0) + 1);

    let seq = 0;
    const build = (bomId: number, level: number, multiplier: number, path: number[]): any => {
      const bom = byId.get(bomId);
      if (!bom) return null;
      const rev = this.pickCurrent(bom.revisions);

      const children: any[] = [];
      for (const c of rev?.components ?? []) {
        const childBomId = c.productId ? byProduct.get(c.productId) : undefined;
        // A BOM that leads back to one already on this path would recurse
        // forever. It is reported rather than drawn, and the branch stops.
        const loops = childBomId !== undefined && path.includes(childBomId);
        if (loops) stats.cycles.push(`${bom.bomCode} → ${c.componentName}`);

        const qty = dec(c.requiredQuantity) * multiplier;
        const kind = nodeKind(c.componentType, childBomId !== undefined && !loops);
        const key = c.materialId ? `M${c.materialId}` : c.productId ? `P${c.productId}` : `N${c.componentName}`;

        stats.totalNodes += 1;
        stats.uniqueParts.add(key);
        stats.maxLevel = Math.max(stats.maxLevel, level + 1);
        bump(kind);
        stats.stdCost += componentCost(c).extended * multiplier;

        children.push({
          id: `c${c.id}-${seq++}`,
          componentId: c.id,
          name: c.componentName,
          code: c.material?.materialCode ?? c.product?.productCode ?? null,
          kind,
          componentType: c.componentType,
          quantity: Number(qty.toFixed(4)),
          uom: c.uom?.symbol ?? null,
          level: level + 1,
          loops,
          children:
            childBomId !== undefined && !loops
              ? (build(childBomId, level + 1, qty, [...path, childBomId])?.children ?? [])
              : [],
        });
      }

      return {
        id: `b${bom.id}-${seq++}`,
        bomId: bom.id,
        name: bom.bomName,
        code: bom.bomCode,
        kind: 'Finished Good' as const,
        revision: rev?.revisionNo ?? null,
        quantity: multiplier,
        uom: bom.baseUom?.symbol ?? null,
        level,
        children,
      };
    };

    const node = build(id, 0, 1, [id]);
    stats.totalNodes += 1; // the root itself
    bump('Finished Good');
    stats.uniqueParts.add(`B${id}`);

    return {
      root: node,
      stats: {
        totalNodes: stats.totalNodes,
        maxLevel: stats.maxLevel,
        uniqueParts: stats.uniqueParts.size,
        stdCost: Number(stats.stdCost.toFixed(2)),
        currency: root.revisions[0]?.components?.[0]?.currency ?? 'MYR',
        breakdown: stats.breakdown,
        cycles: stats.cycles,
      },
    };
  }

  // Which BOMs consume a part — the other direction of the same structure, so
  // it reads the same rows rather than keeping an index of its own.
  async whereUsed(materialId?: number, productId?: number) {
    if (!materialId && !productId) {
      throw new BadRequestException('Pick a material or a product to look up.');
    }
    const rows = await this.prisma.productBomComponent.findMany({
      where: { ...(materialId ? { materialId } : {}), ...(productId ? { productId } : {}) },
      include: {
        uom: uomPick,
        revision: {
          include: { bom: { select: { id: true, bomCode: true, bomName: true, bomType: true, lifecycleStatus: true } } },
        },
      },
      orderBy: { id: 'asc' },
    });
    return rows.map((c) => ({
      componentId: c.id,
      bom: c.revision.bom,
      revisionNo: c.revision.revisionNo,
      sequence: c.sequence,
      requiredQuantity: c.requiredQuantity,
      uom: c.uom,
    }));
  }

  // ── Writes ─────────────────────────────────────────────────
  // The Add BOM wizard sends the whole thing at once: the BOM, its first
  // revision, the components and their rules. Sent whole; absent means leave
  // alone.
  async create(data: any) {
    this.assertTypeAllows(data);
    const created = await unique('BOM', CODES, () =>
      this.prisma.productBom.create({ data: this.scalars(data, true) as never }),
    );
    await this.replaceDetails(created.id, data);
    await this.syncCurrentRevision(created.id);
    await this.recordHistory(created.id, null, data.lifecycleStatus ?? 'Draft', data);
    return this.findOne(created.id);
  }

  async update(id: number, data: any) {
    this.assertTypeAllows(data);
    const before = await this.prisma.productBom.findUniqueOrThrow({ where: { id } });
    await unique('BOM', CODES, () =>
      this.prisma.productBom.update({ where: { id }, data: this.scalars(data) as never }),
    );
    await this.replaceDetails(id, data);
    await this.syncCurrentRevision(id);
    if (data.lifecycleStatus && data.lifecycleStatus !== before.lifecycleStatus) {
      await this.recordHistory(id, before.lifecycleStatus, data.lifecycleStatus, data);
    }
    return this.findOne(id);
  }

  remove(id: number) {
    return this.prisma.productBom.delete({ where: { id } });
  }

  // The feature matrix, enforced. Hiding a block on the form is a courtesy;
  // this is what actually stops a disassembly BOM carrying scrap rules.
  private assertTypeAllows(d: any) {
    const type = d.bomType;
    if (!type) return;
    const components: any[] = Array.isArray(d.components) ? d.components : [];
    const has = (pick: (c: any) => boolean) => components.some(pick);

    if (has((c) => c.scrapMethod) && !allowed('scrap', type)) {
      throw new BadRequestException(`A ${type} BOM does not carry component scrap.`);
    }
    if (has((c) => (c.recoveries ?? []).length) && !allowed('recovery', type)) {
      throw new BadRequestException(
        `A recovery configuration only applies to a Disassembly BOM, not a ${type} one.`,
      );
    }
    if (has((c) => c.componentType === 'PRODUCT') && !allowed('subComponents', type)) {
      throw new BadRequestException(`A ${type} BOM does not take sub-assembly components.`);
    }
  }

  private scalars(d: any, creating = false) {
    const set = <T>(key: string, value: T) => (d[key] !== undefined || creating ? { [key]: value } : {});
    return {
      ...set('bomCode', d.bomCode?.trim()),
      ...set('bomName', d.bomName?.trim()),
      ...set('productId', d.productId ?? null),
      ...set('description', d.description ?? null),
      ...set('bomType', d.bomType ?? 'Manufacturing'),
      ...set('lifecycleStatus', d.lifecycleStatus ?? 'Draft'),
    };
  }

  // The wizard's Revision step arrives as loose fields rather than a list, so
  // one revision is upserted by number. Nothing is deleted: editing a BOM must
  // not throw away the revisions it already has.
  private async replaceDetails(bomId: number, d: any) {
    const revisionNo = d.revisionNo?.trim();
    if (!revisionNo) return;

    const row = {
      baseQuantity: num(d.baseQuantity) ?? 1,
      baseUomId: d.baseUomId ?? null,
      plantId: d.plantId ?? null,
      status: d.revisionStatus ?? d.status ?? 'Draft',
      approvalStatus: d.approvalStatus ?? 'Pending',
      description: d.revisionDescription ?? null,
      effectiveFrom: toDate(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      isCurrent: true,
    };
    const revision = await unique('BOM revision', CODES, () =>
      this.prisma.productBomRevision.upsert({
        where: { bomId_revisionNo: { bomId, revisionNo } },
        update: row,
        create: { bomId, revisionNo, ...row },
      }),
    );

    if (Array.isArray(d.components)) {
      await this.replaceComponents(revision.id, d.components);
    }
  }

  private async replaceComponents(revisionId: number, incoming: any[]) {
    // Cascades to each component's scrap, effectivity, substitute and recovery
    // rows, so the whole block is replaced together rather than half-updated.
    await this.prisma.productBomComponent.deleteMany({ where: { revisionId } });

    const seenSeq = new Set<number>();
    let fallback = 10;
    for (const c of incoming) {
      let seq = Number(c.sequence);
      if (!Number.isFinite(seq) || seenSeq.has(seq)) {
        while (seenSeq.has(fallback)) fallback += 10;
        seq = fallback;
      }
      seenSeq.add(seq);

      const component = await this.prisma.productBomComponent.create({
        data: {
          revisionId,
          sequence: seq,
          componentType: c.componentType ?? 'MATERIAL',
          materialId: c.componentType === 'MATERIAL' ? (c.materialId ?? null) : null,
          productId: c.componentType === 'MATERIAL' ? null : (c.productId ?? null),
          componentName: c.componentName?.trim() || 'Component',
          description: c.description ?? null,
          requiredQuantity: num(c.requiredQuantity) ?? 0,
          uomId: c.uomId ?? null,
          issueMethod: c.issueMethod ?? 'Manual Issue',
          mandatory: c.mandatory !== false,
          costSource: c.costSource ?? null,
          costVersion: c.costVersion ?? null,
          unitCost: num(c.unitCost),
          currency: c.currency ?? null,
          costEffectiveDate: toDate(c.costEffectiveDate),
        } as never,
      });

      if (c.scrapMethod) {
        await this.prisma.productBomScrap.create({
          data: {
            componentId: component.id,
            scrapMethod: c.scrapMethod,
            scrapPercentage: c.scrapMethod === 'PERCENTAGE' ? num(c.scrapPercentage) : null,
            fixedScrapQuantity: c.scrapMethod === 'FIXED_QUANTITY' ? num(c.fixedScrapQuantity) : null,
          },
        });
      }
      for (const e of c.effectivities ?? []) {
        await this.prisma.productBomEffectivity.create({
          data: {
            componentId: component.id,
            plantId: e.plantId ?? null,
            productVariant: e.productVariant ?? null,
            effectiveFrom: toDate(e.effectiveFrom),
            effectiveTo: toDate(e.effectiveTo),
            status: e.status ?? 'Active',
          },
        });
      }
      for (const su of c.substitutes ?? []) {
        await this.prisma.productBomSubstitute.create({
          data: {
            componentId: component.id,
            substituteMaterialId: su.substituteMaterialId ?? null,
            substituteProductId: su.substituteProductId ?? null,
            substituteName: su.substituteName?.trim() || 'Substitute',
            priority: Number(su.priority ?? 1),
            substitutionRatio: num(su.substitutionRatio) ?? 1,
            approvalRequired: su.approvalRequired !== false,
            status: su.status ?? 'Active',
          },
        });
      }
      for (const r of c.recoveries ?? []) {
        await this.prisma.productBomRecovery.create({
          data: {
            componentId: component.id,
            outputClassification: r.outputClassification,
            expectedQuantity: num(r.expectedQuantity) ?? 0,
            uomId: r.uomId ?? null,
            recoveryPercentage: num(r.recoveryPercentage),
            inspectionRequired: !!r.inspectionRequired,
            dispositionRule: r.dispositionRule,
            destination: r.destination ?? null,
          },
        });
      }
    }
  }

  // The BOM's revision, plant, quantity, dates and statuses all mirror the
  // current revision — the revision owns them, these follow.
  async syncCurrentRevision(bomId: number) {
    const revisions = await this.prisma.productBomRevision.findMany({
      where: { bomId },
      orderBy: { createdAt: 'desc' },
    });
    if (!revisions.length) {
      await this.prisma.productBom.update({
        where: { id: bomId },
        data: { currentRevision: null, effectiveFrom: null, effectiveTo: null },
      });
      return;
    }
    const current = this.pickCurrent(revisions)!;
    await this.prisma.productBomRevision.updateMany({
      where: { bomId, id: { not: current.id } },
      data: { isCurrent: false },
    });
    await this.prisma.productBomRevision.update({ where: { id: current.id }, data: { isCurrent: true } });
    await this.prisma.productBom.update({
      where: { id: bomId },
      data: {
        currentRevision: current.revisionNo,
        plantId: current.plantId,
        baseQuantity: current.baseQuantity,
        baseUomId: current.baseUomId,
        effectiveFrom: current.effectiveFrom,
        effectiveTo: current.effectiveTo,
        status: current.status,
        approvalStatus: current.approvalStatus,
      },
    });
  }

  private pickCurrent<T extends { isCurrent: boolean }>(revisions: T[]): T | undefined {
    return revisions.find((r) => r.isCurrent) ?? revisions[0];
  }

  // Append-only: written by the server on a status change, never typed.
  async recordHistory(bomId: number, previous: string | null, next: string, d: any = {}) {
    const bom = await this.prisma.productBom.findUnique({
      where: { id: bomId },
      select: { bomType: true, currentRevision: true },
    });
    await this.prisma.productBomHistory.create({
      data: {
        bomId,
        revisionNo: d.revisionNo ?? bom?.currentRevision ?? null,
        bomType: bom?.bomType ?? null,
        previousStatus: previous,
        newStatus: next,
        changedBy: d.changedBy ?? null,
        remarks: d.remarks ?? null,
      },
    });
  }
}
