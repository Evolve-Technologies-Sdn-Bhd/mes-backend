import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

// A1 Organization Structure.
//
// The hierarchy is data, not schema: a unit points at a UnitType and at its
// parent, so levels can be added or removed without a migration. Two tables back
// the page's three tabs — unit types, the unit directory, and the tree view
// (which is just the directory resolved into parent/child shape).

export interface UnitTypeDto {
  typeCode?: string;
  typeName?: string;
  category?: string | null;
  operationalUnit?: boolean;
  status?: string;
}

export interface UnitAddressDto {
  addressType?: string;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postcode?: string | null;
  country?: string | null;
}

export interface UnitResponsibilityDto {
  responsibilityType?: string;
  userId?: number | null;
  employeeName?: string | null;
  effectiveFrom?: string | Date | null;
  effectiveTo?: string | Date | null;
}

export interface UnitAttributeDto {
  attributeName?: string;
  dataType?: string;
  value?: string | null;
}

export interface OrganizationUnitDto {
  unitCode?: string;
  unitName?: string;
  typeId?: number;
  parentId?: number | null;
  picId?: number | null;
  state?: string | null;
  description?: string | null;
  effectiveFrom?: string | Date | null;
  effectiveTo?: string | Date | null;
  status?: string;
  // Sent whole by the wizard: what arrives replaces the unit's rows.
  addresses?: UnitAddressDto[];
  responsibilities?: UnitResponsibilityDto[];
  attributes?: UnitAttributeDto[];
}

const userPick = { select: { id: true, fullName: true, username: true } };

@Injectable()
export class OrganizationService {
  constructor(private prisma: PrismaService) {}

  // ── Unit types ─────────────────────────────────────────────
  // `_count.units` is the "Used by" column: how many units reference this type.
  unitTypes() {
    return this.prisma.unitType.findMany({
      include: { _count: { select: { units: true } } },
      orderBy: { typeName: 'asc' },
    });
  }

  createUnitType(data: UnitTypeDto) {
    return this.prisma.unitType.create({ data: data as never });
  }

  updateUnitType(id: number, data: UnitTypeDto) {
    return this.prisma.unitType.update({ where: { id }, data: data as never });
  }

  // A type that units still reference must not disappear from under them —
  // Prisma would throw a foreign-key error, which reads as a 500 to the client.
  async removeUnitType(id: number) {
    const inUse = await this.prisma.organizationUnit.count({ where: { typeId: id } });
    if (inUse > 0) {
      throw new BadRequestException(
        `This unit type is used by ${inUse} unit${inUse === 1 ? '' : 's'}. Reassign them before deleting it.`,
      );
    }
    return this.prisma.unitType.delete({ where: { id } });
  }

  // ── Unit directory ─────────────────────────────────────────
  units() {
    return this.prisma.organizationUnit.findMany({
      include: {
        type: { select: { id: true, typeCode: true, typeName: true, operationalUnit: true } },
        parent: { select: { id: true, unitCode: true, unitName: true } },
        pic: userPick,
        // Ordered by sortOrder, so index 0 is the primary the directory and tree
        // display — reordering in the wizard changes what those tables show.
        // All rows come back, not just the first, so the read-only View dialog
        // can list them without a second request.
        addresses: { orderBy: { sortOrder: 'asc' as const } },
        responsibilities: {
          orderBy: { sortOrder: 'asc' as const },
          include: { user: userPick },
        },
        attributes: { orderBy: { sortOrder: 'asc' as const } },
        _count: { select: { children: true, equipment: true, addresses: true, responsibilities: true, attributes: true } },
      },
      orderBy: { unitName: 'asc' },
    });
  }

  // A single unit with everything the wizard edits, for reopening it.
  async unit(id: number) {
    const unit = await this.prisma.organizationUnit.findUnique({
      where: { id },
      include: {
        type: { select: { id: true, typeCode: true, typeName: true } },
        parent: { select: { id: true, unitCode: true, unitName: true } },
        pic: userPick,
        addresses: { orderBy: { sortOrder: 'asc' } },
        responsibilities: { orderBy: { sortOrder: 'asc' }, include: { user: userPick } },
        attributes: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!unit) throw new NotFoundException('Unit not found');
    return unit;
  }

  async createUnit(data: OrganizationUnitDto) {
    const { addresses, responsibilities, attributes, ...rest } = data;
    const created = await this.prisma.organizationUnit.create({
      data: this.normalize(rest) as never,
    });
    await this.replaceDetails(created.id, addresses, responsibilities, attributes);
    return this.unit(created.id);
  }

  // Re-parenting is the one edit that can corrupt the tree, so it is checked.
  async updateUnit(id: number, data: OrganizationUnitDto) {
    if (data.parentId != null) {
      await this.assertParentIsSafe(id, data.parentId);
    }
    const { addresses, responsibilities, attributes, ...rest } = data;
    await this.prisma.organizationUnit.update({
      where: { id },
      data: this.normalize(rest) as never,
    });
    await this.replaceDetails(id, addresses, responsibilities, attributes);
    return this.unit(id);
  }

  // Deleting a unit that still has children would orphan them (the FK is
  // ON DELETE SET NULL, so they'd silently jump to the root).
  async removeUnit(id: number) {
    const unit = await this.prisma.organizationUnit.findUnique({
      where: { id },
      include: { _count: { select: { children: true, equipment: true } } },
    });
    if (!unit) throw new NotFoundException('Unit not found');

    if (unit._count.children > 0) {
      throw new BadRequestException(
        `This unit has ${unit._count.children} child unit${unit._count.children === 1 ? '' : 's'}. Move or delete them first.`,
      );
    }
    if (unit._count.equipment > 0) {
      throw new BadRequestException(
        `This unit has ${unit._count.equipment} asset${unit._count.equipment === 1 ? "" : "s"} assigned. Reassign them first.`,
      );
    }
    return this.prisma.organizationUnit.delete({ where: { id } });
  }

  // ── Tree ───────────────────────────────────────────────────
  // Built in one query and assembled in memory. A nested `include` would cap the
  // depth at however many levels were hardcoded, which is the rigidity this
  // overhaul removed; the tree is unbounded, so it has to be assembled here.
  async tree() {
    const rows = await this.prisma.organizationUnit.findMany({
      include: {
        type: { select: { id: true, typeCode: true, typeName: true, operationalUnit: true } },
        pic: userPick,
        // Ordered by sortOrder, so index 0 is the primary the directory and tree
        // display — reordering in the wizard changes what those tables show.
        // All rows come back, not just the first, so the read-only View dialog
        // can list them without a second request.
        addresses: { orderBy: { sortOrder: 'asc' as const } },
        responsibilities: {
          orderBy: { sortOrder: 'asc' as const },
          include: { user: userPick },
        },
        attributes: { orderBy: { sortOrder: 'asc' as const } },
        _count: { select: { equipment: true } },
      },
      orderBy: [{ parentId: 'asc' }, { unitName: 'asc' }],
    });

    type Node = (typeof rows)[number] & { children: Node[] };
    const byId = new Map<number, Node>();
    for (const row of rows) byId.set(row.id, { ...row, children: [] });

    const roots: Node[] = [];
    for (const node of byId.values()) {
      const parent = node.parentId != null ? byId.get(node.parentId) : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  // ── Helpers ────────────────────────────────────────────────
  private normalize(data: Partial<OrganizationUnitDto>) {
    const out: Record<string, unknown> = { ...data };
    out.effectiveFrom = this.toDate(data.effectiveFrom);
    out.effectiveTo = this.toDate(data.effectiveTo);
    // An absent key means "don't touch"; only send what was provided.
    if (data.effectiveFrom === undefined) delete out.effectiveFrom;
    if (data.effectiveTo === undefined) delete out.effectiveTo;
    return out;
  }

  // '' and null both mean "no date"; anything else is parsed.
  private toDate(v?: string | Date | null) {
    if (v === undefined || v === null || v === '') return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // The wizard sends each detail table whole, so a replace keeps saving atomic
  // and ordering explicit. An absent collection means "leave it alone" — that is
  // what lets the directory table still PATCH a single field.
  private async replaceDetails(
    unitId: number,
    addresses?: UnitAddressDto[],
    responsibilities?: UnitResponsibilityDto[],
    attributes?: UnitAttributeDto[],
  ) {
    if (addresses) {
      await this.prisma.unitAddress.deleteMany({ where: { unitId } });
      const rows = addresses.filter((a) => a.addressType || a.line1 || a.city);
      if (rows.length) {
        await this.prisma.unitAddress.createMany({
          data: rows.map((a, i) => ({
            unitId,
            addressType: a.addressType || 'Mailing',
            line1: a.line1 ?? null,
            line2: a.line2 ?? null,
            city: a.city ?? null,
            state: a.state ?? null,
            postcode: a.postcode ?? null,
            country: a.country ?? null,
            sortOrder: i,
          })),
        });
      }
    }

    if (responsibilities) {
      await this.prisma.unitResponsibility.deleteMany({ where: { unitId } });
      const rows = responsibilities.filter((r) => r.responsibilityType || r.userId);
      if (rows.length) {
        await this.prisma.unitResponsibility.createMany({
          data: rows.map((r, i) => ({
            unitId,
            responsibilityType: r.responsibilityType || 'Responsible',
            userId: r.userId ?? null,
            employeeName: r.employeeName ?? null,
            effectiveFrom: this.toDate(r.effectiveFrom),
            effectiveTo: this.toDate(r.effectiveTo),
            sortOrder: i,
          })),
        });
      }
    }

    if (attributes) {
      await this.prisma.unitAttribute.deleteMany({ where: { unitId } });
      const rows = attributes.filter((a) => a.attributeName);
      if (rows.length) {
        await this.prisma.unitAttribute.createMany({
          data: rows.map((a, i) => ({
            unitId,
            attributeName: a.attributeName!,
            dataType: a.dataType || 'Text',
            value: a.value ?? null,
            sortOrder: i,
          })),
        });
      }
    }
  }

  // A unit cannot be its own parent, nor sit under one of its own descendants —
  // either would create a cycle that the tree builder would silently drop.
  private async assertParentIsSafe(id: number, parentId: number) {
    if (id === parentId) {
      throw new BadRequestException('A unit cannot be its own parent.');
    }
    const rows = await this.prisma.organizationUnit.findMany({
      select: { id: true, parentId: true },
    });
    const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));

    let cursor: number | null | undefined = parentId;
    const seen = new Set<number>();
    while (cursor != null) {
      if (cursor === id) {
        throw new BadRequestException(
          'That parent sits underneath this unit — it would create a loop.',
        );
      }
      if (seen.has(cursor)) break; // pre-existing cycle; don't spin
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
  }
}
