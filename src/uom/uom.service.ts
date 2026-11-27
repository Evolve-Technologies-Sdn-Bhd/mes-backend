import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { UomConversionScope, UomDimension } from '@prisma/client';

// Codes and symbols are unique, and a conversion is unique per from/to/scope.
// Left alone, Prisma's P2002 surfaces as a bare 500 — so every write goes
// through here and comes back as something the form can actually show.
// On MySQL, P2002 reports the INDEX name rather than the field names, so the
// map is keyed by index. Anything unmapped falls back to a tidied-up version of
// the index name rather than printing it raw.
const CONSTRAINT_MESSAGES: Record<string, string> = {
  units_of_measure_uom_code_key: 'that UoM Code',
  units_of_measure_name_key: 'that UoM Name',
  units_of_measure_symbol_key: 'that Symbol',
  uom_categories_category_code_key: 'that Category Code',
  uom_conversions_from_uom_id_to_uom_id_conversion_scope_key:
    'the same From and To units at that scope',
};

function describeConstraint(target: unknown): string {
  const names = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  const mapped = CONSTRAINT_MESSAGES[names[0]];
  if (mapped) return mapped;
  // e.g. "units_of_measure_uom_code_key" -> "that uom code"
  const tidied = names[0]
    .replace(/_key$/, '')
    .replace(/^(units_of_measure|uom_categories|uom_conversions|uom_assignments)_/, '')
    .replace(/_/g, ' ')
    .trim();
  return tidied ? `that ${tidied}` : 'those values';
}

async function unique<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new BadRequestException(
        `Another ${what} already uses ${describeConstraint(e.meta?.target)}.`,
      );
    }
    throw e;
  }
}

// Unit of Measure.
//
// Four resources behind the page's four tabs:
//   categories  — the physical dimension a family of units measures
//   units       — how a unit is written, rounded and which category it is in
//   conversions — factor/offset between two units, optionally scoped
//   assignments — which unit an entity actually uses for a given purpose

export interface UomCategoryDto {
  categoryCode?: string;
  categoryName?: string;
  dimension?: UomDimension;
  description?: string | null;
  status?: string;
}

export interface UnitDto {
  uomCode?: string;
  name?: string;
  symbol?: string;
  categoryId?: number | null;
  isBaseUom?: boolean;
  description?: string | null;
  decimalPlaces?: number;
  minIncrement?: number | string | null;
  roundingRule?: string;
  status?: string;
}

export interface ConversionDto {
  fromUomId?: number;
  toUomId?: number;
  scope?: UomConversionScope;
  factor?: number | string;
  offset?: number | string;
  formula?: string | null;
  status?: string;
}

export interface AssignmentDto {
  entityType?: string;
  entityId?: number | null;
  entityName?: string;
  uomId?: number;
  usageType?: string;
  isDefault?: boolean;
  formula?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  status?: string;
}

const unitInclude = {
  category: {
    select: { id: true, categoryCode: true, categoryName: true, dimension: true },
  },
  _count: { select: { conversionsFrom: true, conversionsTo: true, assignments: true } },
};

const conversionInclude = {
  fromUnit: { select: { id: true, uomCode: true, name: true, symbol: true, categoryId: true } },
  toUnit: { select: { id: true, uomCode: true, name: true, symbol: true, categoryId: true } },
};

const assignmentInclude = {
  uom: { select: { id: true, uomCode: true, name: true, symbol: true } },
};

@Injectable()
export class UomService {
  constructor(private prisma: PrismaService) {}

  // ── Categories ─────────────────────────────────────────────
  // `baseUom` is flattened out of the filtered relation so the category list can
  // show which unit everything else in the family converts against.
  async categories() {
    const rows = await this.prisma.uomCategory.findMany({
      include: {
        _count: { select: { units: true } },
        units: {
          where: { isBaseUom: true },
          select: { id: true, uomCode: true, name: true, symbol: true, status: true },
          take: 1,
        },
      },
      orderBy: { categoryName: 'asc' },
    });
    return rows.map(({ units, ...category }) => ({ ...category, baseUom: units[0] ?? null }));
  }

  createCategory(data: UomCategoryDto) {
    return unique('category', () => this.prisma.uomCategory.create({ data: data as never }));
  }

  async updateCategory(id: number, data: UomCategoryDto) {
    await this.mustFindCategory(id);
    return unique('category', () =>
      this.prisma.uomCategory.update({ where: { id }, data: data as never }),
    );
  }

  // A category with units under it would leave them uncategorised (the FK is
  // ON DELETE SET NULL), so make the caller move them first.
  async removeCategory(id: number) {
    const row = await this.prisma.uomCategory.findUnique({
      where: { id },
      include: { _count: { select: { units: true } } },
    });
    if (!row) throw new NotFoundException('UoM category not found');
    if (row._count.units > 0) {
      throw new BadRequestException(
        `${row._count.units} unit${row._count.units === 1 ? ' is' : 's are'} in this category. Move them first.`,
      );
    }
    return this.prisma.uomCategory.delete({ where: { id } });
  }

  // ── Units ──────────────────────────────────────────────────
  findAllUnits() {
    return this.prisma.unitOfMeasure.findMany({
      include: unitInclude,
      orderBy: [{ name: 'asc' }],
    });
  }

  async findOneUnit(id: number) {
    const row = await this.prisma.unitOfMeasure.findUnique({ where: { id }, include: unitInclude });
    if (!row) throw new NotFoundException('Unit not found');
    return row;
  }

  async createUnit(data: UnitDto) {
    // The insert and the demotion of the previous base go together, or a failed
    // demotion would leave the category with two bases.
    const row = await unique('unit', () =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.unitOfMeasure.create({
          data: this.normalizeUnit(data) as never,
        });
        await this.demoteOtherBases(tx, created.id, created.categoryId, data.isBaseUom);
        return created;
      }),
    );
    return this.findOneUnit(row.id);
  }

  async updateUnit(id: number, data: UnitDto) {
    const current = await this.findOneUnit(id);
    const categoryId = data.categoryId !== undefined ? data.categoryId : current.categoryId;

    // Rule: a base unit still in use cannot be retired. Everything in its
    // category is defined relative to it, so switching it off silently breaks
    // every conversion that hangs off it.
    if (this.isBeingDeactivated(current.status, data.status)) {
      await this.assertBaseCanBeDeactivated(current);
    }

    await unique('unit', () =>
      this.prisma.$transaction(async (tx) => {
        await tx.unitOfMeasure.update({ where: { id }, data: this.normalizeUnit(data) as never });
        await this.demoteOtherBases(tx, id, categoryId, data.isBaseUom);
      }),
    );
    return this.findOneUnit(id);
  }

  // Rule: a unit that has been used on a document is history — deleting it
  // would leave those rows pointing at a unit that no longer exists. Those can
  // only be deactivated. Units never used are still deletable.
  async removeUnit(id: number) {
    const row = await this.prisma.unitOfMeasure.findUnique({
      where: { id },
      include: { _count: { select: { assignments: true } } },
    });
    if (!row) throw new NotFoundException('Unit not found');

    const history = await this.transactionUsage(row.symbol);
    if (history.total > 0) {
      throw new BadRequestException(
        `${row.name} is used on ${history.summary}. Records that have been used cannot be deleted — set the status to Inactive instead.`,
      );
    }
    if (row._count.assignments > 0) {
      throw new BadRequestException(
        `This unit is used by ${row._count.assignments} assignment${row._count.assignments === 1 ? '' : 's'}. Remove them first.`,
      );
    }
    await this.prisma.uomConversion.deleteMany({
      where: { OR: [{ fromUomId: id }, { toUomId: id }] },
    });
    return this.prisma.unitOfMeasure.delete({ where: { id } });
  }

  // ── Conversions ────────────────────────────────────────────
  findAllConversions() {
    return this.prisma.uomConversion.findMany({
      include: conversionInclude,
      orderBy: [{ scope: 'asc' }, { id: 'asc' }],
    });
  }

  async createConversion(data: ConversionDto) {
    this.assertConversionIsSane(data.fromUomId, data.toUomId);
    return unique('conversion', () =>
      this.prisma.uomConversion.create({
        data: this.normalizeConversion(data) as never,
        include: conversionInclude,
      }),
    );
  }

  async updateConversion(id: number, data: ConversionDto) {
    const current = await this.prisma.uomConversion.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Conversion not found');
    this.assertConversionIsSane(
      data.fromUomId ?? current.fromUomId,
      data.toUomId ?? current.toUomId,
    );
    return unique('conversion', () =>
      this.prisma.uomConversion.update({
        where: { id },
        data: this.normalizeConversion(data) as never,
        include: conversionInclude,
      }),
    );
  }

  removeConversion(id: number) {
    return this.prisma.uomConversion.delete({ where: { id } });
  }

  // ── Assignments ────────────────────────────────────────────
  findAllAssignments(entityType?: string) {
    return this.prisma.uomAssignment.findMany({
      where: entityType ? { entityType } : undefined,
      include: assignmentInclude,
      orderBy: [{ entityType: 'asc' }, { entityName: 'asc' }, { usageType: 'asc' }],
    });
  }

  async createAssignment(data: AssignmentDto) {
    const row = await this.prisma.uomAssignment.create({
      data: this.normalizeAssignment(data) as never,
      include: assignmentInclude,
    });
    await this.enforceSingleDefault(row);
    return row;
  }

  async updateAssignment(id: number, data: AssignmentDto) {
    const existing = await this.prisma.uomAssignment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Assignment not found');
    const row = await this.prisma.uomAssignment.update({
      where: { id },
      data: this.normalizeAssignment(data) as never,
      include: assignmentInclude,
    });
    await this.enforceSingleDefault(row);
    return row;
  }

  removeAssignment(id: number) {
    return this.prisma.uomAssignment.delete({ where: { id } });
  }

  // ── Convert ────────────────────────────────────────────────
  // Applies `to = from * factor + offset`, so temperature scales work too.
  async convert(fromSymbol: string, toSymbol: string, value: number, scope?: UomConversionScope) {
    const [from, to] = await Promise.all([
      this.prisma.unitOfMeasure.findUnique({ where: { symbol: fromSymbol } }),
      this.prisma.unitOfMeasure.findUnique({ where: { symbol: toSymbol } }),
    ]);
    if (!from || !to) throw new NotFoundException('Unit symbol not found.');

    // A scoped rate wins over the global one; fall back so callers that do not
    // care about scope keep working.
    const conv =
      (scope &&
        (await this.prisma.uomConversion.findFirst({
          where: { fromUomId: from.id, toUomId: to.id, scope, status: 'Active' },
        }))) ||
      (await this.prisma.uomConversion.findFirst({
        where: { fromUomId: from.id, toUomId: to.id, scope: 'Global', status: 'Active' },
      }));

    if (!conv) {
      throw new NotFoundException(`No conversion defined from "${fromSymbol}" to "${toSymbol}".`);
    }
    const factor = Number(conv.factor);
    const offset = Number(conv.offset);
    return {
      from: fromSymbol,
      to: toSymbol,
      input: value,
      result: value * factor + offset,
      factor,
      offset,
      scope: conv.scope,
    };
  }

  // ── Helpers ────────────────────────────────────────────────
  private async mustFindCategory(id: number) {
    const row = await this.prisma.uomCategory.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('UoM category not found');
    return row;
  }

  private normalizeUnit(data: UnitDto) {
    const out: Record<string, unknown> = { ...data };
    if (data.minIncrement !== undefined) {
      out.minIncrement =
        data.minIncrement === null || data.minIncrement === '' ? null : Number(data.minIncrement);
    }
    return out;
  }

  private normalizeConversion(data: ConversionDto) {
    const out: Record<string, unknown> = { ...data };
    if (data.factor !== undefined) out.factor = Number(data.factor);
    if (data.offset !== undefined) {
      out.offset = data.offset === null || data.offset === '' ? 0 : Number(data.offset);
    }
    return out;
  }

  private normalizeAssignment(data: AssignmentDto) {
    const out: Record<string, unknown> = { ...data };
    for (const key of ['effectiveFrom', 'effectiveTo'] as const) {
      if (data[key] === undefined) continue;
      const v = data[key];
      out[key] = v ? new Date(v) : null;
    }
    return out;
  }

  private assertConversionIsSane(fromUomId?: number, toUomId?: number) {
    if (fromUomId != null && toUomId != null && fromUomId === toUomId) {
      throw new BadRequestException('A unit cannot convert to itself.');
    }
  }

  // One base unit per category. Done here rather than in the schema because
  // MySQL has no partial unique index — anything else in the category that was
  // flagged as base is stood down, so marking a new base just moves the flag.
  private async demoteOtherBases(
    tx: Prisma.TransactionClient,
    id: number,
    categoryId: number | null,
    isBase?: boolean,
  ) {
    if (!isBase || categoryId == null) return;
    await tx.unitOfMeasure.updateMany({
      where: { categoryId, id: { not: id } },
      data: { isBaseUom: false },
    });
  }

  private isBeingDeactivated(currentStatus: string, nextStatus?: string) {
    return nextStatus !== undefined && nextStatus !== 'Active' && currentStatus === 'Active';
  }

  // A base unit counts as "in use" if documents already quote it, if any
  // conversion is defined against it, if something is assigned to it, or if
  // other live units in its category still convert through it.
  private async assertBaseCanBeDeactivated(unit: {
    id: number;
    name: string;
    symbol: string;
    isBaseUom: boolean;
    categoryId: number | null;
  }) {
    if (!unit.isBaseUom) return;

    const [history, conversions, assignments, siblings] = await Promise.all([
      this.transactionUsage(unit.symbol),
      this.prisma.uomConversion.count({
        where: { OR: [{ fromUomId: unit.id }, { toUomId: unit.id }], status: 'Active' },
      }),
      this.prisma.uomAssignment.count({ where: { uomId: unit.id, status: 'Active' } }),
      unit.categoryId == null
        ? Promise.resolve(0)
        : this.prisma.unitOfMeasure.count({
            where: { categoryId: unit.categoryId, id: { not: unit.id }, status: 'Active' },
          }),
    ]);

    const reasons: string[] = [];
    if (history.total > 0) reasons.push(history.summary);
    if (conversions > 0) reasons.push(`${conversions} conversion${conversions === 1 ? '' : 's'}`);
    if (assignments > 0) reasons.push(`${assignments} assignment${assignments === 1 ? '' : 's'}`);
    if (siblings > 0) {
      reasons.push(`${siblings} other active unit${siblings === 1 ? '' : 's'} in its category`);
    }
    if (!reasons.length) return;

    throw new BadRequestException(
      `${unit.name} is the base unit of its category and is still used by ${reasons.join(', ')}. ` +
        `Move the base to another unit first, or retire what depends on it.`,
    );
  }

  // The documents that quote a unit hold its symbol as text rather than a
  // foreign key, so usage is counted by matching the symbol across them.
  private async transactionUsage(symbol: string) {
    const [materials, bomItems, bomParts, requisitionItems, runMaterials] = await Promise.all([
      this.prisma.material.count({ where: { unitOfMeasure: symbol } }),
      this.prisma.bomItem.count({ where: { unitOfMeasure: symbol } }),
      this.prisma.bomPart.count({ where: { uom: symbol } }),
      this.prisma.materialRequisitionItem.count({ where: { uom: symbol } }),
      this.prisma.productionRunMaterial.count({ where: { uom: symbol } }),
    ]);

    const parts: string[] = [];
    const add = (n: number, one: string, many: string) => {
      if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`);
    };
    add(materials, 'material', 'materials');
    add(bomItems + bomParts, 'BOM line', 'BOM lines');
    add(requisitionItems, 'requisition line', 'requisition lines');
    add(runMaterials, 'production record', 'production records');

    return {
      total: materials + bomItems + bomParts + requisitionItems + runMaterials,
      summary: parts.join(', '),
    };
  }

  // Likewise one default unit per entity + usage: marking a new one demotes
  // whichever was default before, instead of leaving two.
  private async enforceSingleDefault(row: {
    id: number;
    entityType: string;
    entityId: number | null;
    entityName: string;
    usageType: string;
    isDefault: boolean;
  }) {
    if (!row.isDefault) return;
    await this.prisma.uomAssignment.updateMany({
      where: {
        id: { not: row.id },
        entityType: row.entityType,
        entityName: row.entityName,
        usageType: row.usageType,
      },
      data: { isDefault: false },
    });
  }
}
