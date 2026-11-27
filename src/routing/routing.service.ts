import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Routing Management.
//
// The rule that matters here is that a routing is a DIRECTED ACYCLIC GRAPH. A
// relation that closes a loop cannot be scheduled — the successor waits for a
// predecessor that is waiting for it — so it is refused rather than stored.
// Everything else is the usual: sent whole, absent means leave alone, and the
// derived columns are written by the server.

const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const toDate = (v?: string | null) => (v ? new Date(v) : null);

const CODES: Record<string, string> = {
  routings_routing_code_key: 'that Routing Code',
  routing_revisions_routing_id_revision_no_key: 'that Revision No',
  routing_operations_routing_id_sequence_key: 'that Sequence No',
  routing_operations_routing_id_operation_code_key: 'that Operation Code',
  routing_relations_predecessor_id_successor_id_key: 'that pair of operations',
  routing_instructions_operation_id_work_instruction_id_key: 'that work instruction on this operation',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };
const productPick = { select: { id: true, productCode: true, productName: true } };
const unitPick = { select: { id: true, unitCode: true, unitName: true } };
const materialPick = { select: { id: true, materialCode: true, materialName: true } };
const equipmentPick = { select: { id: true, equipmentCode: true, equipmentName: true } };

const operationInclude = {
  resources: {
    orderBy: { sortOrder: 'asc' as const },
    include: { equipment: equipmentPick, orgUnit: unitPick },
  },
  standardTime: { include: { timeUom: uomPick } },
  materials: {
    orderBy: { sortOrder: 'asc' as const },
    include: { material: materialPick, uom: uomPick },
  },
  outputs: {
    orderBy: { sortOrder: 'asc' as const },
    include: { product: productPick, material: materialPick, uom: uomPick },
  },
  checkpoints: { orderBy: { sortOrder: 'asc' as const } },
  instructions: {
    orderBy: { displaySequence: 'asc' as const },
    include: {
      workInstruction: {
        select: { id: true, instructionCode: true, instructionName: true, currentRevision: true },
      },
    },
  },
};

const routingInclude = {
  product: productPick,
  plant: unitPick,
  baseUom: uomPick,
  operations: { orderBy: { sequence: 'asc' as const }, include: operationInclude },
  relations: {
    include: {
      predecessor: { select: { id: true, sequence: true, operationCode: true, operationName: true } },
      successor: { select: { id: true, sequence: true, operationCode: true, operationName: true } },
    },
  },
  revisions: { orderBy: { createdAt: 'desc' as const } },
};

@Injectable()
export class RoutingService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const rows = await this.prisma.routing.findMany({
      orderBy: { routingCode: 'asc' },
      include: routingInclude,
    });
    // The Overview list shows how many operations a routing has; counting here
    // keeps it out of the browser.
    return rows.map((r) => ({ ...r, operationCount: r.operations.length }));
  }

  async findOne(id: number) {
    const row = await this.prisma.routing.findUnique({ where: { id }, include: routingInclude });
    return row ? { ...row, operationCount: row.operations.length } : null;
  }

  // ── The flat views each tab reads ──────────────────────────
  async operations(routingId?: number) {
    const rows = await this.prisma.routingOperation.findMany({
      where: routingId ? { routingId } : undefined,
      orderBy: [{ routingId: 'asc' }, { sequence: 'asc' }],
      include: {
        routing: { select: { id: true, routingCode: true } },
        resources: { where: { isPrimary: true }, include: { equipment: equipmentPick, orgUnit: unitPick } },
        standardTime: { include: { timeUom: uomPick } },
        // What runs either side of this operation, so the edit form can show
        // the relation block filled in rather than blank.
        asSuccessor: { select: { predecessorId: true, relationType: true, overlapQuantity: true } },
        asPredecessor: { select: { successorId: true, relationType: true, overlapQuantity: true } },
        _count: { select: { resources: true, materials: true, outputs: true, checkpoints: true, instructions: true } },
      },
    });
    // Primary resource, setup and cycle are shown on the Operations list but
    // owned by the rows below it — derived, never stored twice.
    return rows.map((o) => ({
      ...o,
      primaryResource: o.resources[0]?.resourceName ?? null,
      setupTime: o.standardTime?.setupTime ?? null,
      cycleTime: o.standardTime?.cycleTime ?? null,
      timeUom: o.standardTime?.timeUom ?? null,
      predecessorId: o.asSuccessor[0]?.predecessorId ?? null,
      successorId: o.asPredecessor[0]?.successorId ?? null,
      relationType: (o.asSuccessor[0] ?? o.asPredecessor[0])?.relationType ?? null,
      overlapQuantity: (o.asSuccessor[0] ?? o.asPredecessor[0])?.overlapQuantity ?? null,
    }));
  }

  relations(routingId?: number) {
    return this.prisma.routingRelation.findMany({
      where: routingId ? { routingId } : undefined,
      orderBy: { id: 'asc' },
      include: {
        routing: { select: { id: true, routingCode: true } },
        predecessor: { select: { id: true, sequence: true, operationCode: true, operationName: true } },
        successor: { select: { id: true, sequence: true, operationCode: true, operationName: true } },
      },
    });
  }

  private opScope(routingId?: number) {
    return routingId ? { operation: { routingId } } : undefined;
  }

  private opPick = {
    select: {
      id: true,
      sequence: true,
      operationCode: true,
      operationName: true,
      routing: { select: { id: true, routingCode: true } },
    },
  };

  resources(routingId?: number) {
    return this.prisma.routingResource.findMany({
      where: this.opScope(routingId),
      orderBy: [{ operation: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: { operation: this.opPick, equipment: equipmentPick, orgUnit: unitPick },
    });
  }

  standardTimes(routingId?: number) {
    return this.prisma.routingStandardTime.findMany({
      where: this.opScope(routingId),
      orderBy: { operation: { sequence: 'asc' } },
      include: { operation: this.opPick, timeUom: uomPick },
    });
  }

  materials(routingId?: number) {
    return this.prisma.routingMaterial.findMany({
      where: this.opScope(routingId),
      orderBy: [{ operation: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: { operation: this.opPick, material: materialPick, uom: uomPick },
    });
  }

  outputs(routingId?: number) {
    return this.prisma.routingOutput.findMany({
      where: this.opScope(routingId),
      orderBy: [{ operation: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: { operation: this.opPick, product: productPick, material: materialPick, uom: uomPick },
    });
  }

  checkpoints(routingId?: number) {
    return this.prisma.routingCheckpoint.findMany({
      where: this.opScope(routingId),
      orderBy: [{ operation: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: { operation: this.opPick },
    });
  }

  instructions(routingId?: number) {
    return this.prisma.routingInstruction.findMany({
      where: this.opScope(routingId),
      orderBy: [{ operation: { sequence: 'asc' } }, { displaySequence: 'asc' }],
      include: {
        operation: this.opPick,
        workInstruction: {
          select: { id: true, instructionCode: true, instructionName: true, currentRevision: true },
        },
      },
    });
  }

  revisions(routingId?: number) {
    return this.prisma.routingRevision.findMany({
      where: routingId ? { routingId } : undefined,
      orderBy: [{ routingId: 'asc' }, { createdAt: 'desc' }],
      include: { routing: { select: { id: true, routingCode: true } } },
    });
  }

  // ── Writes ─────────────────────────────────────────────────
  async create(data: any) {
    // Checked BEFORE anything is written. The cycle check needs only the
    // payload, and running it after the routing row exists would leave an
    // orphaned routing behind every time a bad graph was submitted.
    this.assertAcyclic(data);

    const created = await unique('routing', CODES, () =>
      this.prisma.routing.create({ data: this.scalars(data, true) as never }),
    );
    await this.replaceDetails(created.id, data);
    await this.inlineRevision(created.id, data);
    await this.syncCurrentRevision(created.id);
    return this.findOne(created.id);
  }

  async update(id: number, data: any) {
    this.assertAcyclic(data);
    await this.prisma.routing.findUniqueOrThrow({ where: { id } });
    await unique('routing', CODES, () =>
      this.prisma.routing.update({ where: { id }, data: this.scalars(data) as never }),
    );
    await this.replaceDetails(id, data);
    await this.inlineRevision(id, data);
    await this.syncCurrentRevision(id);
    return this.findOne(id);
  }

  // The graph as the payload describes it, by operation code. This is the check
  // that runs before any write; `replaceRelations` repeats it on resolved ids as
  // a safety net for a payload that names operations that already exist.
  private assertAcyclic(data: any) {
    const relations = data?.relations;
    if (!Array.isArray(relations) || !relations.length) return;

    const edges = new Map<string, string[]>();
    for (const r of relations) {
      const p = r.predecessorCode?.trim();
      const s = r.successorCode?.trim();
      if (!p || !s) continue;
      if (p === s) throw new BadRequestException(`${p} cannot depend on itself.`);
      if (!edges.has(p)) edges.set(p, []);
      edges.get(p)!.push(s);
    }

    const state = new Map<string, 'visiting' | 'done'>();
    const walk = (node: string, path: string[]): string[] | null => {
      if (state.get(node) === 'done') return null;
      if (state.get(node) === 'visiting') return [...path, node];
      state.set(node, 'visiting');
      for (const next of edges.get(node) ?? []) {
        const loop = walk(next, [...path, node]);
        if (loop) return loop;
      }
      state.set(node, 'done');
      return null;
    };

    for (const node of edges.keys()) {
      const loop = walk(node, []);
      if (loop) {
        throw new BadRequestException(
          `These operations depend on each other in a loop: ${loop.join(' → ')}. A routing has to run in an order.`,
        );
      }
    }
  }

  remove(id: number) {
    return this.prisma.routing.delete({ where: { id } });
  }

  // The Add Routing form is a single flat dialog, so its Revision block arrives
  // as loose fields instead of the `revisions` array `replaceDetails` expects.
  // Upserted by revision number, never deleting: editing a routing must not
  // throw away the revisions it already has.
  private async inlineRevision(routingId: number, d: any) {
    if (d.revisions) return; // the array form owns the whole list
    const revisionNo = d.revisionNo?.trim();
    if (!revisionNo) return;

    // The revision carries the status, and `syncCurrentRevision` copies it back
    // onto the routing — so the status picked on the form has to go here too, or
    // saving would reset the routing to Draft.
    const row = {
      description: d.revisionDescription ?? null,
      effectiveFrom: toDate(d.effectiveFrom),
      effectiveTo: toDate(d.effectiveTo),
      status: d.status ?? 'Draft',
      isCurrent: true,
    };
    await this.prisma.routingRevision.upsert({
      where: { routingId_revisionNo: { routingId, revisionNo } },
      update: row,
      create: { routingId, revisionNo, ...row },
    });
  }

  private scalars(d: any, creating = false) {
    const set = <T>(key: string, value: T) => (d[key] !== undefined || creating ? { [key]: value } : {});
    return {
      ...set('routingCode', d.routingCode),
      ...set('routingName', d.routingName),
      ...set('productId', d.productId ?? null),
      ...set('description', d.description ?? null),
      ...set('plantId', d.plantId ?? null),
      ...set('baseQuantity', Number(num(d.baseQuantity) ?? 1)),
      ...set('baseUomId', d.baseUomId ?? null),
      ...set('status', d.status ?? 'Draft'),
    };
  }

  private async replaceDetails(routingId: number, d: any) {
    if (d.operations) {
      // Cascades to the operation's resources, times, materials, outputs,
      // checkpoints, instructions and relations.
      await this.prisma.routingOperation.deleteMany({ where: { routingId } });

      const seenSeq = new Set<number>();
      const seenCode = new Set<string>();
      const ops = (d.operations as any[]).filter((o) => {
        const seq = Number(o.sequence);
        const code = o.operationCode?.trim();
        if (!code || !Number.isFinite(seq) || seenSeq.has(seq) || seenCode.has(code)) return false;
        seenSeq.add(seq);
        seenCode.add(code);
        return true;
      });

      // Operation code -> id, so relations can name operations by code rather
      // than by an id the browser would have to carry.
      const idByCode = new Map<string, number>();

      for (const o of ops) {
        const op = await this.prisma.routingOperation.create({
          data: {
            routingId,
            sequence: Number(o.sequence),
            operationCode: o.operationCode.trim(),
            operationName: o.operationName?.trim() || o.operationCode.trim(),
            operationType: o.operationType ?? 'Other',
            mandatory: o.mandatory !== false,
            description: o.description ?? null,
            remarks: o.remarks ?? null,
          },
        });
        idByCode.set(op.operationCode, op.id);

        // Only one resource per operation may be primary — it is the one the
        // Operations list shows, so a second answer is no answer.
        const resources = (o.resources ?? []).filter((r: any) => r.resourceType && r.resourceName?.trim());
        let primaryTaken = false;
        if (resources.length) {
          await this.prisma.routingResource.createMany({
            data: resources.map((r: any, i: number) => {
              const isPrimary = !!r.isPrimary && !primaryTaken;
              if (isPrimary) primaryTaken = true;
              return {
                operationId: op.id,
                resourceType: r.resourceType,
                // Only the reference matching the type is kept.
                equipmentId: ['MACHINE', 'TOOL', 'FIXTURE', 'JIG'].includes(r.resourceType)
                  ? (r.equipmentId ?? null)
                  : null,
                orgUnitId: ['WORK_CENTER', 'WORK_STATION'].includes(r.resourceType)
                  ? (r.orgUnitId ?? null)
                  : null,
                resourceName: r.resourceName.trim(),
                isPrimary,
                requiredQuantity: num(r.requiredQuantity),
                sortOrder: i,
              };
            }),
          });
        }

        const t = o.standardTime;
        if (t && Object.values(t).some((v) => v !== null && v !== undefined && v !== '')) {
          await this.prisma.routingStandardTime.create({
            data: {
              operationId: op.id,
              setupTime: num(t.setupTime),
              cycleTime: num(t.cycleTime),
              labourTime: num(t.labourTime),
              queueTime: num(t.queueTime),
              waitTime: num(t.waitTime),
              moveTime: num(t.moveTime),
              timeUomId: t.timeUomId ?? null,
            },
          });
        }

        const materials = (o.materials ?? []).filter((m: any) => m.materialId);
        if (materials.length) {
          await this.prisma.routingMaterial.createMany({
            data: materials.map((m: any, i: number) => ({
              operationId: op.id,
              materialId: m.materialId,
              issueMethod: m.issueMethod ?? 'Manual Issue',
              issueQuantity: num(m.issueQuantity),
              uomId: m.uomId ?? null,
              sortOrder: i,
            })),
          });
        }

        const outputs = (o.outputs ?? []).filter((x: any) => x.outputType && x.outputName?.trim());
        if (outputs.length) {
          await this.prisma.routingOutput.createMany({
            data: outputs.map((x: any, i: number) => ({
              operationId: op.id,
              outputType: x.outputType,
              productId: x.productId ?? null,
              materialId: x.materialId ?? null,
              outputName: x.outputName.trim(),
              expectedQuantity: num(x.expectedQuantity),
              uomId: x.uomId ?? null,
              sortOrder: i,
            })),
          });
        }

        const checkpoints = (o.checkpoints ?? []).filter((c: any) => c.checkpointType);
        if (checkpoints.length) {
          await this.prisma.routingCheckpoint.createMany({
            data: checkpoints.map((c: any, i: number) => ({
              operationId: op.id,
              checkpointType: c.checkpointType,
              qualityPlan: c.qualityPlan ?? null,
              mandatory: c.mandatory !== false,
              holdOnFailure: c.holdOnFailure !== false,
              sortOrder: i,
            })),
          });
        }

        // One assignment per work instruction on an operation; the same
        // instruction twice is a correction, not two assignments.
        const byInstruction = new Map<number, any>();
        for (const w of o.instructions ?? []) {
          if (w.workInstructionId) byInstruction.set(w.workInstructionId, w);
        }
        if (byInstruction.size) {
          await this.prisma.routingInstruction.createMany({
            data: [...byInstruction.values()].map((w: any, i: number) => ({
              operationId: op.id,
              workInstructionId: w.workInstructionId,
              instructionRevision: w.instructionRevision ?? null,
              displaySequence: Number(w.displaySequence ?? i + 1),
              mandatory: w.mandatory !== false,
            })),
          });
        }
      }

      // Relations last: both ends have to exist first.
      if (d.relations) await this.replaceRelations(routingId, d.relations, idByCode);
    } else if (d.relations) {
      const ops = await this.prisma.routingOperation.findMany({
        where: { routingId },
        select: { id: true, operationCode: true },
      });
      await this.replaceRelations(routingId, d.relations, new Map(ops.map((o) => [o.operationCode, o.id])));
    }

    if (d.revisions) {
      await this.prisma.routingRevision.deleteMany({ where: { routingId } });
      const seen = new Set<string>();
      const rows = (d.revisions as any[]).filter((r) => {
        const no = r.revisionNo?.trim();
        if (!no || seen.has(no)) return false;
        seen.add(no);
        return true;
      });
      if (rows.length) {
        await this.prisma.routingRevision.createMany({
          data: rows.map((r) => ({
            routingId,
            revisionNo: r.revisionNo.trim(),
            description: r.description ?? null,
            effectiveFrom: toDate(r.effectiveFrom),
            effectiveTo: toDate(r.effectiveTo),
            status: r.status ?? 'Draft',
            isCurrent: !!r.isCurrent,
            createdBy: r.createdBy ?? null,
          })),
        });
      }
    }
  }

  // A routing is a DAG. A relation that closes a loop would make the successor
  // wait on a predecessor that is waiting on it — unschedulable — so the whole
  // save is refused rather than storing a routing that can never run.
  private async replaceRelations(
    routingId: number,
    incoming: any[],
    idByCode: Map<string, number>,
  ) {
    await this.prisma.routingRelation.deleteMany({ where: { routingId } });

    const codeById = new Map([...idByCode.entries()].map(([code, id]) => [id, code]));
    const rows: { predecessorId: number; successorId: number; relationType: string; overlapQuantity: number | null }[] = [];
    const seen = new Set<string>();

    for (const r of incoming) {
      // Named by code so the browser never has to hold operation ids.
      const pid = r.predecessorId ?? idByCode.get(r.predecessorCode?.trim());
      const sid = r.successorId ?? idByCode.get(r.successorCode?.trim());
      if (!pid || !sid) continue;
      if (pid === sid) {
        throw new BadRequestException(
          `${codeById.get(pid) ?? 'An operation'} cannot depend on itself.`,
        );
      }
      const key = `${pid}>${sid}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        predecessorId: pid,
        successorId: sid,
        relationType: r.relationType ?? 'FINISH_TO_START',
        overlapQuantity: num(r.overlapQuantity),
      });
    }

    // Depth-first over the graph these relations describe.
    const edges = new Map<number, number[]>();
    for (const r of rows) {
      if (!edges.has(r.predecessorId)) edges.set(r.predecessorId, []);
      edges.get(r.predecessorId)!.push(r.successorId);
    }
    const state = new Map<number, 'visiting' | 'done'>();
    const walk = (node: number, path: number[]): number[] | null => {
      if (state.get(node) === 'done') return null;
      if (state.get(node) === 'visiting') return [...path, node];
      state.set(node, 'visiting');
      for (const next of edges.get(node) ?? []) {
        const loop = walk(next, [...path, node]);
        if (loop) return loop;
      }
      state.set(node, 'done');
      return null;
    };
    for (const node of edges.keys()) {
      const loop = walk(node, []);
      if (loop) {
        const names = loop.map((id) => codeById.get(id) ?? id).join(' → ');
        throw new BadRequestException(
          `These operations depend on each other in a loop: ${names}. A routing has to run in an order.`,
        );
      }
    }

    if (rows.length) {
      await this.prisma.routingRelation.createMany({
        data: rows.map((r) => ({ routingId, ...r })),
      });
    }
  }

  // The routing's revision and effective dates mirror the current revision.
  private async syncCurrentRevision(routingId: number) {
    const revisions = await this.prisma.routingRevision.findMany({
      where: { routingId },
      orderBy: { createdAt: 'desc' },
    });
    if (!revisions.length) {
      await this.prisma.routing.update({
        where: { id: routingId },
        data: { currentRevision: null, effectiveFrom: null, effectiveTo: null },
      });
      return;
    }

    const current = revisions.find((r) => r.isCurrent) ?? revisions[0];
    await this.prisma.routingRevision.updateMany({
      where: { routingId, id: { not: current.id } },
      data: { isCurrent: false },
    });
    await this.prisma.routingRevision.update({ where: { id: current.id }, data: { isCurrent: true } });
    await this.prisma.routing.update({
      where: { id: routingId },
      data: {
        currentRevision: current.revisionNo,
        effectiveFrom: current.effectiveFrom,
        effectiveTo: current.effectiveTo,
        status: current.status,
      },
    });
  }
}
