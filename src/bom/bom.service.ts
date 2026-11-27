import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';

export interface BomPartInput {
  tempId: number; // client-side id used to wire up parent references
  parentTempId: number | null;
  materialId?: number | null;
  partNo?: string | null;
  partName?: string | null;
  quantity: number;
  uom?: string | null;
  description?: string | null;
}

export interface BomRevisionInput {
  revNo: string;
  drawing?: string | null; // data URL of the drawing (image or PDF)
  fileName?: string | null;
  fileType?: string | null;
  notes?: string | null;
}

export interface BomDto {
  bomNo: string;
  bomName: string;
  productCode?: string | null;
  productName?: string | null;
  parts: BomPartInput[];
  revisions?: BomRevisionInput[];
}

@Injectable()
export class BomService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.bomList.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        // Latest revision label only — the drawing blob is fetched on demand.
        revisions: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, revNo: true, createdAt: true } },
        _count: { select: { parts: true } },
      },
    });
  }

  findOne(id: number) {
    return this.prisma.bomList.findUnique({
      where: { id },
      include: {
        parts: { include: { material: true }, orderBy: { id: 'asc' } },
        revisions: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  // Depth of a part in the tree, derived from its parent chain (1 = top level).
  private levelOf(part: BomPartInput, byTemp: Map<number, BomPartInput>): number {
    let depth = 1;
    let cur = part;
    const seen = new Set<number>();
    while (cur.parentTempId != null && !seen.has(cur.tempId)) {
      seen.add(cur.tempId);
      const parent = byTemp.get(cur.parentTempId);
      if (!parent) break;
      depth += 1;
      cur = parent;
    }
    return depth;
  }

  // Create the parts inside an existing BOM, resolving temp parent ids -> real ids.
  private async createParts(tx: any, bomListId: number, parts: BomPartInput[]) {
    const byTemp = new Map(parts.map((p) => [p.tempId, p]));
    // Parents must exist before their children, so create shallow levels first.
    const ordered = [...parts].sort((a, b) => this.levelOf(a, byTemp) - this.levelOf(b, byTemp));
    const idMap = new Map<number, number>(); // tempId -> real id
    for (const p of ordered) {
      const created = await tx.bomPart.create({
        data: {
          bomListId,
          materialId: p.materialId ?? null,
          partNo: p.partNo ?? null,
          partName: p.partName ?? null,
          quantity: p.quantity,
          uom: p.uom ?? null,
          description: p.description ?? null,
          level: this.levelOf(p, byTemp),
          parentPartId: p.parentTempId != null ? idMap.get(p.parentTempId) ?? null : null,
        },
      });
      idMap.set(p.tempId, created.id);
    }
  }

  create(data: BomDto) {
    return this.prisma.$transaction(async (tx) => {
      const bom = await tx.bomList.create({
        data: {
          bomNo: data.bomNo,
          bomName: data.bomName,
          productCode: data.productCode ?? null,
          productName: data.productName ?? null,
        },
      });
      if (data.parts?.length) await this.createParts(tx, bom.id, data.parts);
      if (data.revisions?.length) {
        await tx.bomRevision.createMany({
          data: data.revisions.map((r) => ({
            bomListId: bom.id,
            revNo: r.revNo,
            drawing: r.drawing ?? null,
            fileName: r.fileName ?? null,
            fileType: r.fileType ?? null,
            notes: r.notes ?? null,
          })),
        });
      }
      return tx.bomList.findUnique({
        where: { id: bom.id },
        include: { parts: { include: { material: true } }, revisions: { orderBy: { createdAt: 'desc' } } },
      });
    });
  }

  // Update header + fully replace the parts list (simplest reliable approach for
  // a hierarchy). Revisions are managed via the dedicated revision endpoints.
  update(id: number, data: BomDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.bomList.update({
        where: { id },
        data: {
          ...(data.bomNo !== undefined && { bomNo: data.bomNo }),
          ...(data.bomName !== undefined && { bomName: data.bomName }),
          ...(data.productCode !== undefined && { productCode: data.productCode }),
          ...(data.productName !== undefined && { productName: data.productName }),
        },
      });
      if (data.parts !== undefined) {
        // Detach children first (self-FK) then clear, then recreate.
        await tx.bomPart.updateMany({ where: { bomListId: id }, data: { parentPartId: null } });
        await tx.bomPart.deleteMany({ where: { bomListId: id } });
        if (data.parts.length) await this.createParts(tx, id, data.parts);
      }
      return tx.bomList.findUnique({
        where: { id },
        include: { parts: { include: { material: true } }, revisions: { orderBy: { createdAt: 'desc' } } },
      });
    });
  }

  remove(id: number) {
    return this.prisma.bomList.delete({ where: { id } });
  }

  addRevision(bomListId: number, data: BomRevisionInput) {
    return this.prisma.bomRevision.create({
      data: {
        bomListId,
        revNo: data.revNo,
        drawing: data.drawing ?? null,
        fileName: data.fileName ?? null,
        fileType: data.fileType ?? null,
        notes: data.notes ?? null,
      },
    });
  }

  removeRevision(revId: number) {
    return this.prisma.bomRevision.delete({ where: { id: revId } });
  }
}
