import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// The per-tab writes for Routing Management.
//
// Each tab of the module is its own list with its own Add form, and each of
// those forms picks the OPERATION the row belongs to — that is how a row is
// tied to a routing, so no separate routing picker is needed anywhere.
//
// The rules that have to hold whichever tab you are on live here: one primary
// resource per operation, one standard time per operation, and a routing that
// stays acyclic.

const num = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);
const toDate = (v?: string | null) => (v ? new Date(v) : null);

const CODES: Record<string, string> = {
  routing_operations_routing_id_sequence_key: 'that Sequence No in this routing',
  routing_operations_routing_id_operation_code_key: 'that Operation Code in this routing',
  routing_relations_predecessor_id_successor_id_key: 'that pair of operations',
  routing_standard_times_operation_id_key: 'a standard time for this operation',
  routing_instructions_operation_id_work_instruction_id_key:
    'that work instruction on this operation',
};

@Injectable()
export class RoutingDetailService {
  constructor(private prisma: PrismaService) {}

  // ── Operations ─────────────────────────────────────────────
  async createOperation(d: any) {
    if (!d.routingId) throw new BadRequestException('An operation has to belong to a routing.');
    const op = await unique('operation', CODES, () =>
      this.prisma.routingOperation.create({ data: this.operationData(d) as never }),
    );
    await this.linkOperation(op.id, d);
    return op;
  }

  async updateOperation(id: number, d: any) {
    const op = await unique('operation', CODES, () =>
      this.prisma.routingOperation.update({ where: { id }, data: this.operationData(d, true) as never }),
    );
    await this.linkOperation(op.id, d);
    return op;
  }

  // The Operation Relation block puts the operation being saved INTO the chain:
  // whatever is picked as predecessor runs before THIS operation, and whatever
  // is picked as successor runs after it. Linking the two picks to each other
  // instead would leave the new operation dangling, related to nothing.
  //
  // Both sides are optional — the first operation of a routing has nothing
  // before it and the last has nothing after it.
  private async linkOperation(operationId: number, d: any) {
    const wants: Array<{ side: 'in' | 'out'; otherId: number | null }> = [];
    if (d.predecessorId !== undefined) wants.push({ side: 'in', otherId: Number(d.predecessorId) || null });
    if (d.successorId !== undefined) wants.push({ side: 'out', otherId: Number(d.successorId) || null });
    if (!wants.length) return;

    // Both sides are cleared BEFORE either is written. Writing the new edge
    // first lets a save be refused as a loop by an edge that same save is about
    // to remove — moving an operation from one end of a pair to the other would
    // never go through.
    const kept = new Map<'in' | 'out', number>();
    for (const w of wants) {
      const mine = w.side === 'out' ? { predecessorId: operationId } : { successorId: operationId };
      const existing = await this.prisma.routingRelation.findMany({ where: mine });
      const keep = existing.find(
        (r) => (w.side === 'out' ? r.successorId : r.predecessorId) === w.otherId,
      );
      const stale = existing.filter((r) => r.id !== keep?.id);
      if (stale.length) {
        await this.prisma.routingRelation.deleteMany({ where: { id: { in: stale.map((r) => r.id) } } });
      }
      if (keep) kept.set(w.side, keep.id);
    }

    const opts = { relationType: d.relationType, overlapQuantity: d.overlapQuantity };
    for (const w of wants) {
      if (!w.otherId) continue;
      const keepId = kept.get(w.side);
      // Already pointing at the right operation — only the terms change.
      if (keepId !== undefined) {
        await this.prisma.routingRelation.update({
          where: { id: keepId },
          data: {
            ...(opts.relationType !== undefined && { relationType: opts.relationType ?? 'FINISH_TO_START' }),
            ...(opts.overlapQuantity !== undefined && { overlapQuantity: num(opts.overlapQuantity) }),
          },
        });
        continue;
      }
      const pair =
        w.side === 'out'
          ? { predecessorId: operationId, successorId: w.otherId }
          : { predecessorId: w.otherId, successorId: operationId };
      await this.createRelation({ ...pair, ...opts });
    }
  }

  removeOperation(id: number) {
    // Relations naming it cascade with it, so a routing is never left pointing
    // at an operation that is gone.
    return this.prisma.routingOperation.delete({ where: { id } });
  }

  private operationData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { routingId: d.routingId }),
      ...set('sequence', Number(d.sequence)),
      ...set('operationCode', d.operationCode?.trim()),
      ...set('operationName', d.operationName?.trim()),
      ...set('operationType', d.operationType ?? 'Other'),
      ...set('mandatory', d.mandatory !== false),
      ...set('description', d.description ?? null),
      ...set('remarks', d.remarks ?? null),
    };
  }

  // ── Relations ──────────────────────────────────────────────
  async createRelation(d: any) {
    const { routingId, predecessorId, successorId } = await this.resolveRelation(d);
    await this.assertAcyclic(routingId, predecessorId, successorId);
    return unique('relation', CODES, () =>
      this.prisma.routingRelation.create({
        data: {
          routingId,
          predecessorId,
          successorId,
          relationType: d.relationType ?? 'FINISH_TO_START',
          overlapQuantity: num(d.overlapQuantity),
        },
      }),
    );
  }

  async updateRelation(id: number, d: any) {
    const existing = await this.prisma.routingRelation.findUniqueOrThrow({ where: { id } });
    const predecessorId = d.predecessorId ?? existing.predecessorId;
    const successorId = d.successorId ?? existing.successorId;
    await this.assertAcyclic(existing.routingId, predecessorId, successorId, id);
    return unique('relation', CODES, () =>
      this.prisma.routingRelation.update({
        where: { id },
        data: {
          predecessorId,
          successorId,
          ...(d.relationType !== undefined && { relationType: d.relationType }),
          ...(d.overlapQuantity !== undefined && { overlapQuantity: num(d.overlapQuantity) }),
        },
      }),
    );
  }

  removeRelation(id: number) {
    return this.prisma.routingRelation.delete({ where: { id } });
  }

  private async resolveRelation(d: any) {
    const predecessorId = Number(d.predecessorId);
    const successorId = Number(d.successorId);
    if (!predecessorId || !successorId) {
      throw new BadRequestException('A relation needs both a predecessor and a successor.');
    }
    const ops = await this.prisma.routingOperation.findMany({
      where: { id: { in: [predecessorId, successorId] } },
      select: { id: true, routingId: true, operationCode: true },
    });
    if (ops.length !== 2) throw new BadRequestException('One of those operations no longer exists.');
    // Two operations from different routings cannot depend on each other; the
    // routing is the unit that gets scheduled.
    if (ops[0].routingId !== ops[1].routingId) {
      throw new BadRequestException('Both operations have to be in the same routing.');
    }
    return { routingId: ops[0].routingId, predecessorId, successorId };
  }

  // A routing is a directed acyclic graph. Adding an edge that can be walked
  // back to its own start would make the successor wait on something waiting on
  // it — unschedulable — so the edge is refused.
  private async assertAcyclic(
    routingId: number,
    predecessorId: number,
    successorId: number,
    ignoreRelationId?: number,
  ) {
    if (predecessorId === successorId) {
      const op = await this.prisma.routingOperation.findUnique({
        where: { id: predecessorId },
        select: { operationCode: true },
      });
      throw new BadRequestException(`${op?.operationCode ?? 'An operation'} cannot depend on itself.`);
    }

    const [relations, operations] = await Promise.all([
      this.prisma.routingRelation.findMany({
        where: { routingId, ...(ignoreRelationId ? { id: { not: ignoreRelationId } } : {}) },
        select: { predecessorId: true, successorId: true },
      }),
      this.prisma.routingOperation.findMany({
        where: { routingId },
        select: { id: true, operationCode: true },
      }),
    ]);

    const edges = new Map<number, number[]>();
    const add = (p: number, s: number) => {
      if (!edges.has(p)) edges.set(p, []);
      edges.get(p)!.push(s);
    };
    for (const r of relations) add(r.predecessorId, r.successorId);
    add(predecessorId, successorId);

    const codeOf = new Map(operations.map((o) => [o.id, o.operationCode]));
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
        const names = loop.map((id) => codeOf.get(id) ?? id).join(' → ');
        throw new BadRequestException(
          `That would make the operations depend on each other in a loop: ${names}. A routing has to run in an order.`,
        );
      }
    }
  }

  // ── Resources ──────────────────────────────────────────────
  async createResource(d: any) {
    const row = await this.prisma.routingResource.create({ data: this.resourceData(d) as never });
    await this.onePrimaryPerOperation(row.operationId, row.id, d.isPrimary);
    return row;
  }

  async updateResource(id: number, d: any) {
    const row = await this.prisma.routingResource.update({
      where: { id },
      data: this.resourceData(d, true) as never,
    });
    await this.onePrimaryPerOperation(row.operationId, row.id, d.isPrimary);
    return row;
  }

  removeResource(id: number) {
    return this.prisma.routingResource.delete({ where: { id } });
  }

  // "Primary" answers which resource the Operations list shows, so it can only
  // be true for one resource per operation — otherwise the question has two
  // answers.
  private async onePrimaryPerOperation(operationId: number, keepId: number, isPrimary: unknown) {
    if (!isPrimary) return;
    await this.prisma.routingResource.updateMany({
      where: { operationId, id: { not: keepId } },
      data: { isPrimary: false },
    });
  }

  private resourceData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    const type = d.resourceType;
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('resourceType', type),
      // Only the reference that matches the type is kept, so a row cannot claim
      // to be both a machine and a work centre.
      ...set(
        'equipmentId',
        ['MACHINE', 'TOOL', 'FIXTURE', 'JIG'].includes(type) ? (d.equipmentId ?? null) : null,
      ),
      ...set(
        'orgUnitId',
        ['WORK_CENTER', 'WORK_STATION'].includes(type) ? (d.orgUnitId ?? null) : null,
      ),
      ...set('resourceName', d.resourceName?.trim()),
      ...set('isPrimary', !!d.isPrimary),
      ...set('requiredQuantity', num(d.requiredQuantity)),
    };
  }

  // ── Standard time ──────────────────────────────────────────
  // One set per operation, so adding a second is an edit of the first rather
  // than a duplicate the tables would then disagree about.
  async createStandardTime(d: any) {
    if (!d.operationId) throw new BadRequestException('Pick the operation this time belongs to.');
    return this.prisma.routingStandardTime.upsert({
      where: { operationId: d.operationId },
      create: this.timeData(d) as never,
      update: this.timeData(d, true) as never,
    });
  }

  updateStandardTime(id: number, d: any) {
    return this.prisma.routingStandardTime.update({ where: { id }, data: this.timeData(d, true) as never });
  }

  removeStandardTime(id: number) {
    return this.prisma.routingStandardTime.delete({ where: { id } });
  }

  private timeData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('setupTime', num(d.setupTime)),
      ...set('cycleTime', num(d.cycleTime)),
      ...set('labourTime', num(d.labourTime)),
      ...set('queueTime', num(d.queueTime)),
      ...set('waitTime', num(d.waitTime)),
      ...set('moveTime', num(d.moveTime)),
      ...set('timeUomId', d.timeUomId ?? null),
    };
  }

  // ── Material issue ─────────────────────────────────────────
  createMaterial(d: any) {
    return this.prisma.routingMaterial.create({ data: this.materialData(d) as never });
  }
  updateMaterial(id: number, d: any) {
    return this.prisma.routingMaterial.update({ where: { id }, data: this.materialData(d, true) as never });
  }
  removeMaterial(id: number) {
    return this.prisma.routingMaterial.delete({ where: { id } });
  }
  private materialData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('materialId', d.materialId),
      ...set('issueMethod', d.issueMethod ?? 'Manual Issue'),
      ...set('issueQuantity', num(d.issueQuantity)),
      ...set('uomId', d.uomId ?? null),
    };
  }

  // ── Output ─────────────────────────────────────────────────
  async createOutput(d: any) {
    return this.prisma.routingOutput.create({ data: await this.outputData(d) as never });
  }
  async updateOutput(id: number, d: any) {
    return this.prisma.routingOutput.update({ where: { id }, data: (await this.outputData(d, true)) as never });
  }
  removeOutput(id: number) {
    return this.prisma.routingOutput.delete({ where: { id } });
  }
  private async outputData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    // Scrap and waste come out as materials; everything else as a product. The
    // name is always stored so the row reads if either is later retired.
    const isMaterial = ['Scrap', 'Waste', 'Recovered Material'].includes(d.outputType);
    let outputName = d.outputName?.trim();
    if (!outputName) {
      if (isMaterial && d.materialId) {
        const m = await this.prisma.material.findUnique({
          where: { id: d.materialId },
          select: { materialName: true },
        });
        outputName = m?.materialName;
      } else if (!isMaterial && d.productId) {
        const p = await this.prisma.product.findUnique({
          where: { id: d.productId },
          select: { productName: true },
        });
        outputName = p?.productName;
      }
    }
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('outputType', d.outputType),
      ...set('productId', isMaterial ? null : (d.productId ?? null)),
      ...set('materialId', isMaterial ? (d.materialId ?? null) : null),
      ...set('outputName', outputName ?? d.outputType ?? 'Output'),
      ...set('expectedQuantity', num(d.expectedQuantity)),
      ...set('uomId', d.uomId ?? null),
    };
  }

  // ── Quality checkpoint ─────────────────────────────────────
  createCheckpoint(d: any) {
    return this.prisma.routingCheckpoint.create({ data: this.checkpointData(d) as never });
  }
  updateCheckpoint(id: number, d: any) {
    return this.prisma.routingCheckpoint.update({ where: { id }, data: this.checkpointData(d, true) as never });
  }
  removeCheckpoint(id: number) {
    return this.prisma.routingCheckpoint.delete({ where: { id } });
  }
  private checkpointData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('checkpointType', d.checkpointType),
      ...set('qualityPlan', d.qualityPlan ?? null),
      ...set('mandatory', d.mandatory !== false),
      ...set('holdOnFailure', d.holdOnFailure !== false),
    };
  }

  // ── Work instruction assignment ────────────────────────────
  async createInstruction(d: any) {
    return unique('work instruction assignment', CODES, async () =>
      this.prisma.routingInstruction.create({ data: (await this.instructionData(d)) as never }),
    );
  }
  async updateInstruction(id: number, d: any) {
    return unique('work instruction assignment', CODES, async () =>
      this.prisma.routingInstruction.update({
        where: { id },
        data: (await this.instructionData(d, true)) as never,
      }),
    );
  }
  removeInstruction(id: number) {
    return this.prisma.routingInstruction.delete({ where: { id } });
  }
  private async instructionData(d: any, partial = false) {
    const set = <T>(k: string, v: T) => (partial && d[k] === undefined ? {} : { [k]: v });
    // The assignment pins the revision the instruction is on now, so the
    // routing does not silently change under the operator when it moves on.
    let revision = d.instructionRevision;
    if (!revision && d.workInstructionId) {
      const wi = await this.prisma.workInstruction.findUnique({
        where: { id: d.workInstructionId },
        select: { currentRevision: true },
      });
      revision = wi?.currentRevision ?? null;
    }
    return {
      ...(partial ? {} : { operationId: d.operationId }),
      ...set('workInstructionId', d.workInstructionId),
      ...set('instructionRevision', revision ?? null),
      ...set('displaySequence', Number(d.displaySequence ?? 1)),
      ...set('mandatory', d.mandatory !== false),
    };
  }

  // ── Revisions ──────────────────────────────────────────────
  async createRevision(d: any) {
    const row = await this.prisma.routingRevision.create({
      data: {
        routingId: d.routingId,
        revisionNo: d.revisionNo?.trim(),
        description: d.description ?? null,
        effectiveFrom: toDate(d.effectiveFrom),
        effectiveTo: toDate(d.effectiveTo),
        status: d.status ?? 'Draft',
        isCurrent: !!d.isCurrent,
        createdBy: d.createdBy ?? null,
      },
    });
    await this.syncCurrentRevision(row.routingId);
    return row;
  }

  async updateRevision(id: number, d: any) {
    const row = await this.prisma.routingRevision.update({
      where: { id },
      data: {
        ...(d.revisionNo !== undefined && { revisionNo: d.revisionNo?.trim() }),
        ...(d.description !== undefined && { description: d.description }),
        ...(d.effectiveFrom !== undefined && { effectiveFrom: toDate(d.effectiveFrom) }),
        ...(d.effectiveTo !== undefined && { effectiveTo: toDate(d.effectiveTo) }),
        ...(d.status !== undefined && { status: d.status }),
        ...(d.isCurrent !== undefined && { isCurrent: !!d.isCurrent }),
        ...(d.createdBy !== undefined && { createdBy: d.createdBy }),
      },
    });
    await this.syncCurrentRevision(row.routingId);
    return row;
  }

  async removeRevision(id: number) {
    const row = await this.prisma.routingRevision.delete({ where: { id } });
    await this.syncCurrentRevision(row.routingId);
    return row;
  }

  // The routing's revision, status and effective dates all mirror the current
  // revision — the revision owns them, these follow.
  async syncCurrentRevision(routingId: number) {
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
