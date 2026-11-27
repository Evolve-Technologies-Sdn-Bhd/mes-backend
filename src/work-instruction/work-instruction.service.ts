import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { unique } from '../common/unique';

// Work Instruction.
//
// The document is the parent; everything the screens show hangs off it. Steps
// are sent whole on save, and each step carries its own media, safety and
// resources — they belong to the step, not to the instruction, so a step that
// is removed takes them with it.

const toNum = (v?: number | string | null) =>
  v === null || v === undefined || v === '' ? null : Number(v);

const CODES: Record<string, string> = {
  work_instructions_instruction_code_key: 'that Instruction Code',
  work_instruction_steps_instruction_id_sequence_key: 'that Step Sequence',
  work_instruction_revisions_instruction_id_revision_no_key: 'that Revision No',
};

const uomPick = { select: { id: true, uomCode: true, name: true, symbol: true } };

const instructionInclude = {
  steps: {
    orderBy: { sequence: 'asc' as const },
    include: {
      durationUom: uomPick,
      media: { orderBy: { displaySequence: 'asc' as const } },
      safety: { orderBy: { sortOrder: 'asc' as const } },
      resources: {
        orderBy: { sortOrder: 'asc' as const },
        include: {
          material: { select: { id: true, materialCode: true, materialName: true } },
          equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
          uom: uomPick,
        },
      },
    },
  },
  trainings: { orderBy: { sortOrder: 'asc' as const } },
  assignments: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      product: { select: { id: true, productCode: true, productName: true } },
      equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
    },
  },
  revisions: { orderBy: { createdAt: 'desc' as const } },
};

@Injectable()
export class WorkInstructionService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.workInstruction.findMany({
      orderBy: { instructionCode: 'asc' },
      include: instructionInclude,
    });
  }

  findOne(id: number) {
    return this.prisma.workInstruction.findUnique({ where: { id }, include: instructionInclude });
  }

  // ── The flat views each tab reads ──────────────────────────
  // Assembled here rather than in the browser: a step's safety, resources and
  // media all live a level below the step, and the tabs want them flat with the
  // step number alongside.
  async steps(instructionId?: number) {
    const rows = await this.prisma.workInstructionStep.findMany({
      where: instructionId ? { instructionId } : undefined,
      orderBy: [{ instructionId: 'asc' }, { sequence: 'asc' }],
      include: {
        durationUom: uomPick,
        workInstruction: { select: { id: true, instructionCode: true, instructionName: true } },
        _count: { select: { safety: true, resources: true, media: true } },
      },
    });
    return rows.map((s) => ({
      ...s,
      // The Instructions tab shows counts, and whether the step carries any
      // safety at all, rather than the rows themselves.
      safetyCount: s._count.safety,
      resourceCount: s._count.resources,
      mediaCount: s._count.media,
      hasSafety: s._count.safety > 0,
    }));
  }

  safety(instructionId?: number) {
    return this.prisma.workInstructionSafety.findMany({
      where: instructionId ? { step: { instructionId } } : undefined,
      orderBy: [{ step: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        step: {
          select: {
            id: true,
            sequence: true,
            stepTitle: true,
            workInstruction: { select: { id: true, instructionCode: true } },
          },
        },
      },
    });
  }

  resources(instructionId?: number) {
    return this.prisma.workInstructionResource.findMany({
      where: instructionId ? { step: { instructionId } } : undefined,
      orderBy: [{ step: { sequence: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        step: {
          select: {
            id: true,
            sequence: true,
            stepTitle: true,
            workInstruction: { select: { id: true, instructionCode: true } },
          },
        },
        material: { select: { id: true, materialCode: true, materialName: true } },
        equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
        uom: uomPick,
      },
    });
  }

  trainings(instructionId?: number) {
    return this.prisma.workInstructionTraining.findMany({
      where: instructionId ? { instructionId } : undefined,
      orderBy: [{ instructionId: 'asc' }, { sortOrder: 'asc' }],
      include: { workInstruction: { select: { id: true, instructionCode: true } } },
    });
  }

  assignments(instructionId?: number) {
    return this.prisma.workInstructionAssignment.findMany({
      where: instructionId ? { instructionId } : undefined,
      orderBy: [{ instructionId: 'asc' }, { sortOrder: 'asc' }],
      include: {
        workInstruction: { select: { id: true, instructionCode: true } },
        product: { select: { id: true, productCode: true, productName: true } },
        equipment: { select: { id: true, equipmentCode: true, equipmentName: true } },
      },
    });
  }

  revisions(instructionId?: number) {
    return this.prisma.workInstructionRevision.findMany({
      where: instructionId ? { instructionId } : undefined,
      orderBy: [{ instructionId: 'asc' }, { createdAt: 'desc' }],
      include: { workInstruction: { select: { id: true, instructionCode: true } } },
    });
  }

  events(instructionId?: number) {
    return this.prisma.workInstructionEvent.findMany({
      where: instructionId ? { instructionId } : undefined,
      orderBy: { occurredAt: 'desc' },
      take: 500,
      include: { workInstruction: { select: { id: true, instructionCode: true } } },
    });
  }

  // ── Writes ─────────────────────────────────────────────────
  async create(data: any) {
    const created = await unique('work instruction', CODES, () =>
      this.prisma.workInstruction.create({ data: this.scalars(data, true) as never }),
    );
    await this.replaceDetails(created.id, data);
    await this.syncCurrentRevision(created.id);
    await this.event(created.id, null, created.lifecycleStatus, 'Created');
    return this.findOne(created.id);
  }

  async update(id: number, data: any) {
    const before = await this.prisma.workInstruction.findUniqueOrThrow({ where: { id } });
    await unique('work instruction', CODES, () =>
      this.prisma.workInstruction.update({ where: { id }, data: this.scalars(data) as never }),
    );
    await this.replaceDetails(id, data);
    await this.syncCurrentRevision(id);

    const after = await this.prisma.workInstruction.findUniqueOrThrow({ where: { id } });
    // Only a real change in where the document stands is history.
    if (before.lifecycleStatus !== after.lifecycleStatus) {
      await this.event(id, before.lifecycleStatus, after.lifecycleStatus, data.changeReason ?? null);
    }
    return this.findOne(id);
  }

  remove(id: number) {
    return this.prisma.workInstruction.delete({ where: { id } });
  }

  private scalars(d: any, creating = false) {
    const set = <T>(key: string, value: T) => (d[key] !== undefined || creating ? { [key]: value } : {});
    return {
      ...set('instructionCode', d.instructionCode),
      ...set('instructionName', d.instructionName),
      ...set('instructionType', d.instructionType),
      ...set('description', d.description ?? null),
      ...set('lifecycleStatus', d.lifecycleStatus ?? 'Draft'),
    };
  }

  // Sent whole; absent means leave alone, the same rule as everywhere else.
  private async replaceDetails(instructionId: number, d: any) {
    if (d.steps) {
      // Cascades to the step's media, safety and resources — they describe the
      // step and have no meaning without it.
      await this.prisma.workInstructionStep.deleteMany({ where: { instructionId } });

      const seen = new Set<number>();
      const rows = (d.steps as any[]).filter((s) => {
        const seq = Number(s.sequence);
        if (!s.stepTitle?.trim() || !Number.isFinite(seq) || seen.has(seq)) return false;
        seen.add(seq);
        return true;
      });

      for (const s of rows) {
        const step = await this.prisma.workInstructionStep.create({
          data: {
            instructionId,
            sequence: Number(s.sequence),
            stepTitle: s.stepTitle.trim(),
            instruction: s.instruction ?? '',
            expectedDuration: toNum(s.expectedDuration),
            durationUomId: s.durationUomId ?? null,
            mandatory: s.mandatory !== false,
          },
        });

        const media = (s.media ?? []).filter((m: any) => m.mediaType);
        if (media.length) {
          await this.prisma.workInstructionMedia.createMany({
            data: media.map((m: any, i: number) => ({
              stepId: step.id,
              mediaType: m.mediaType,
              fileName: m.fileName ?? null,
              fileType: m.fileType ?? null,
              content: m.content ?? null,
              caption: m.caption ?? null,
              displaySequence: Number(m.displaySequence ?? i + 1),
            })),
          });
        }

        const safety = (s.safety ?? []).filter((x: any) => x.requirementType);
        if (safety.length) {
          await this.prisma.workInstructionSafety.createMany({
            data: safety.map((x: any, i: number) => ({
              stepId: step.id,
              requirementType: x.requirementType,
              safetyLevel: x.safetyLevel ?? 'Informational',
              description: x.description ?? null,
              acknowledgementRequired: x.acknowledgementRequired !== false,
              sortOrder: i,
            })),
          });
        }

        const resources = (s.resources ?? []).filter((x: any) => x.resourceType && x.resourceName?.trim());
        if (resources.length) {
          await this.prisma.workInstructionResource.createMany({
            data: resources.map((x: any, i: number) => ({
              stepId: step.id,
              resourceType: x.resourceType,
              // Only the foreign key matching the resource type is kept, so a
              // row cannot claim to be both a material and a machine.
              materialId: x.resourceType === 'Material' ? (x.materialId ?? null) : null,
              equipmentId: x.resourceType !== 'Material' && x.resourceType !== 'PPE' ? (x.equipmentId ?? null) : null,
              resourceName: x.resourceName.trim(),
              requiredQuantity: toNum(x.requiredQuantity),
              uomId: x.uomId ?? null,
              sortOrder: i,
            })),
          });
        }
      }
    }

    if (d.trainings) {
      await this.prisma.workInstructionTraining.deleteMany({ where: { instructionId } });
      const rows = (d.trainings as any[]).filter((t) => t.skill?.trim());
      if (rows.length) {
        await this.prisma.workInstructionTraining.createMany({
          data: rows.map((t, i) => ({
            instructionId,
            skill: t.skill.trim(),
            minimumSkillLevel: t.minimumSkillLevel ?? null,
            certificationRequired: !!t.certificationRequired,
            status: t.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.assignments) {
      await this.prisma.workInstructionAssignment.deleteMany({ where: { instructionId } });
      const rows = (d.assignments as any[]).filter((a) => a.assignmentType && a.reference?.trim());
      if (rows.length) {
        await this.prisma.workInstructionAssignment.createMany({
          data: rows.map((a, i) => ({
            instructionId,
            assignmentType: a.assignmentType,
            productId: a.assignmentType === 'Product' ? (a.productId ?? null) : null,
            equipmentId: a.assignmentType === 'Asset' ? (a.equipmentId ?? null) : null,
            reference: a.reference.trim(),
            status: a.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.revisions) {
      await this.prisma.workInstructionRevision.deleteMany({ where: { instructionId } });
      const seen = new Set<string>();
      const rows = (d.revisions as any[]).filter((r) => {
        const no = r.revisionNo?.trim();
        if (!no || seen.has(no)) return false;
        seen.add(no);
        return true;
      });
      if (rows.length) {
        await this.prisma.workInstructionRevision.createMany({
          data: rows.map((r) => ({
            instructionId,
            revisionNo: r.revisionNo.trim(),
            description: r.description ?? null,
            createdBy: r.createdBy ?? null,
            status: r.status ?? 'Draft',
            isCurrent: !!r.isCurrent,
          })),
        });
      }
    }
  }

  // Exactly one revision is current, and the instruction's own revision columns
  // mirror it so the overview list never has to join. Both facts are derived
  // here rather than trusted from the client.
  private async syncCurrentRevision(instructionId: number) {
    const revisions = await this.prisma.workInstructionRevision.findMany({
      where: { instructionId },
      orderBy: { createdAt: 'desc' },
    });
    if (!revisions.length) {
      await this.prisma.workInstruction.update({
        where: { id: instructionId },
        data: { currentRevision: null, revisionStatus: null },
      });
      return;
    }

    // Whatever the file or form said, the newest flagged revision wins; if
    // none is flagged, the most recent one is.
    const current = revisions.find((r) => r.isCurrent) ?? revisions[0];
    await this.prisma.workInstructionRevision.updateMany({
      where: { instructionId, id: { not: current.id } },
      data: { isCurrent: false },
    });
    await this.prisma.workInstructionRevision.update({
      where: { id: current.id },
      data: { isCurrent: true },
    });
    await this.prisma.workInstruction.update({
      where: { id: instructionId },
      data: { currentRevision: current.revisionNo, revisionStatus: current.status },
    });
  }

  private event(instructionId: number, previousStatus: string | null, newStatus: string, reason: string | null) {
    return this.prisma.workInstructionEvent.create({
      data: { instructionId, previousStatus, newStatus, changedBy: 'System', reason },
    });
  }
}
