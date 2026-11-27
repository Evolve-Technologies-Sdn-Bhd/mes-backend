import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { OBJECT_TYPES, type ObjectType } from './engineering-change.options';

// What an engineering change can point at, and the revision each thing is on
// right now. The affected-object pickers read this list, and the server reads
// the same list again on save — so the Current Revision stored on an affected
// object is always pulled from the system, never typed.

export interface CatalogEntry {
  key: string; // `${type}:${id}` — one value the pickers can hold
  type: ObjectType;
  id: number;
  code: string; // what the tables show in the Object column
  label: string; // what the picker shows
  currentRevision: string | null;
}

const entry = (
  type: ObjectType,
  id: number,
  code: string,
  label: string,
  currentRevision: string | null | undefined,
): CatalogEntry => ({ key: `${type}:${id}`, type, id, code, label, currentRevision: currentRevision ?? null });

@Injectable()
export class EngineeringChangeCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(type?: string): Promise<CatalogEntry[]> {
    if (type && !OBJECT_TYPES.includes(type as ObjectType)) {
      throw new BadRequestException(`Unknown object type ${type}.`);
    }
    const types = type ? [type as ObjectType] : [...OBJECT_TYPES];
    const lists = await Promise.all(types.map((t) => this.forType(t)));
    return lists.flat();
  }

  async resolve(type: string, id: number): Promise<CatalogEntry | null> {
    const rows = await this.list(type);
    return rows.find((r) => r.id === id) ?? null;
  }

  private async forType(type: ObjectType): Promise<CatalogEntry[]> {
    switch (type) {
      case 'PRODUCT_REVISION': {
        // The product is the object; its current revision is the released one,
        // or the newest when nothing has been released yet.
        const rows = await this.prisma.product.findMany({
          orderBy: { productCode: 'asc' },
          select: {
            id: true,
            productCode: true,
            productName: true,
            productRevisions: {
              orderBy: { createdAt: 'desc' },
              select: { revisionNo: true, engineeringStatus: true },
            },
          },
        });
        return rows.map((p) => {
          const current =
            p.productRevisions.find((r) => r.engineeringStatus === 'Released') ?? p.productRevisions[0];
          return entry(type, p.id, p.productName, `${p.productCode} — ${p.productName}`, current?.revisionNo);
        });
      }

      case 'BOM_REVISION': {
        const rows = await this.prisma.productBom.findMany({
          orderBy: { bomCode: 'asc' },
          select: { id: true, bomCode: true, bomName: true, currentRevision: true },
        });
        return rows.map((b) => entry(type, b.id, b.bomCode, `${b.bomCode} — ${b.bomName}`, b.currentRevision));
      }

      case 'BOM_COMPONENT': {
        // Components of the revision in force — a component on a superseded
        // revision is no longer something to change.
        const rows = await this.prisma.productBomComponent.findMany({
          where: { revision: { isCurrent: true } },
          orderBy: [{ revisionId: 'asc' }, { sequence: 'asc' }],
          select: {
            id: true,
            componentName: true,
            material: { select: { materialCode: true } },
            revision: { select: { bom: { select: { bomCode: true } } } },
          },
        });
        return rows.map((c) =>
          entry(
            type,
            c.id,
            c.componentName,
            `${c.revision.bom.bomCode} · ${c.componentName}`,
            c.material?.materialCode,
          ),
        );
      }

      case 'ROUTING_REVISION': {
        const rows = await this.prisma.routing.findMany({
          orderBy: { routingCode: 'asc' },
          select: { id: true, routingCode: true, routingName: true, currentRevision: true },
        });
        return rows.map((r) =>
          entry(type, r.id, r.routingCode, `${r.routingCode} — ${r.routingName}`, r.currentRevision),
        );
      }

      case 'ROUTING_OPERATION': {
        const rows = await this.prisma.routingOperation.findMany({
          orderBy: [{ routingId: 'asc' }, { sequence: 'asc' }],
          select: {
            id: true,
            operationCode: true,
            operationName: true,
            routing: { select: { routingCode: true, currentRevision: true } },
          },
        });
        return rows.map((o) =>
          entry(
            type,
            o.id,
            `${o.routing.routingCode} ${o.operationCode}`,
            `${o.routing.routingCode} · ${o.operationCode} ${o.operationName}`,
            o.routing.currentRevision,
          ),
        );
      }

      case 'WORK_INSTRUCTION_REVISION': {
        const rows = await this.prisma.workInstruction.findMany({
          orderBy: { instructionCode: 'asc' },
          select: { id: true, instructionCode: true, instructionName: true, currentRevision: true },
        });
        return rows.map((w) =>
          entry(type, w.id, w.instructionCode, `${w.instructionCode} — ${w.instructionName}`, w.currentRevision),
        );
      }

      case 'RECIPE_REVISION': {
        const rows = await this.prisma.recipe.findMany({
          orderBy: { recipeCode: 'asc' },
          select: { id: true, recipeCode: true, recipeName: true, currentRevision: true },
        });
        return rows.map((r) =>
          entry(type, r.id, r.recipeCode, `${r.recipeCode} — ${r.recipeName}`, r.currentRevision),
        );
      }

      case 'DRAWING': {
        // A drawing number appears once per product revision it is attached
        // to; the newest row says which drawing revision is current.
        const rows = await this.prisma.productDrawing.findMany({
          orderBy: { id: 'desc' },
          select: { id: true, drawingNumber: true, drawingRevision: true, drawingTitle: true },
        });
        const seen = new Set<string>();
        return rows
          .filter((d) => (seen.has(d.drawingNumber) ? false : (seen.add(d.drawingNumber), true)))
          .sort((a, b) => a.drawingNumber.localeCompare(b.drawingNumber))
          .map((d) =>
            entry(type, d.id, d.drawingNumber, `${d.drawingNumber} — ${d.drawingTitle}`, d.drawingRevision),
          );
      }

      case 'SPECIFICATION': {
        const rows = await this.prisma.productSpecification.findMany({
          orderBy: [{ productId: 'asc' }, { sortOrder: 'asc' }],
          select: {
            id: true,
            specification: true,
            value: true,
            target: true,
            product: { select: { productCode: true } },
          },
        });
        return rows.map((s) =>
          entry(
            type,
            s.id,
            `${s.product.productCode} ${s.specification}`,
            `${s.product.productCode} · ${s.specification}`,
            s.value ?? (s.target == null ? null : String(Number(s.target))),
          ),
        );
      }
    }
  }
}
