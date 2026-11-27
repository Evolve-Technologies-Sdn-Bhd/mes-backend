import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';

// Reason Codes.
//
// Four resources behind the page's tabs: the codes themselves, and the three
// classifications they hang off — category (the broad area), group (a narrowing
// within one category), and severity (how much it matters).
//
// The one rule worth stating: a group belongs to exactly one category, so a code
// naming both has to name a pair that agrees. Nothing in the schema can express
// that, so `assertGroupMatchesCategory` does.

export interface ReasonCategoryDto {
  categoryCode?: string;
  categoryName?: string;
  description?: string | null;
  status?: string;
}

export interface ReasonGroupDto {
  groupCode?: string;
  groupName?: string;
  categoryId?: number;
  description?: string | null;
  status?: string;
}

export interface ReasonSeverityDto {
  severityCode?: string;
  severityName?: string;
  severityRank?: number;
  description?: string | null;
  status?: string;
}

export interface ReasonAssignmentDto {
  module?: string;
  transactionType?: string;
  status?: string;
}

export interface ReasonCodeDto {
  reasonCode?: string;
  reasonName?: string;
  categoryId?: number | null;
  groupId?: number | null;
  severityId?: number | null;
  status?: string;

  // Description
  description?: string | null;
  userGuidance?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;

  // Validation requirements
  approvalRequired?: boolean;
  commentRequired?: boolean;
  attachmentRequired?: boolean;
  supervisorPinRequired?: boolean;
  referenceNumberRequired?: boolean;
  quantityRequired?: boolean;
  startEndTimeRequired?: boolean;
  rootCauseRequired?: boolean;
  correctiveActionRequired?: boolean;

  // Approval & action configuration
  approvalWorkflow?: boolean;
  thresholdType?: string | null;
  thresholdValue?: number | string | null;
  affectOee?: boolean;

  createNcr?: boolean;
  ncrType?: string | null;
  ncrPriority?: string | null;
  autoCreateNcr?: boolean;

  createCapa?: boolean;
  capaType?: string | null;
  capaPriority?: string | null;
  autoCreateCapa?: boolean;

  createMaintenanceRequest?: boolean;
  maintenanceRequestType?: string | null;
  maintenancePriority?: string | null;
  autoAssignTeam?: string | null;

  triggerNotification?: boolean;
  notificationTemplate?: string | null;
  notifyRoles?: number[];
  notifyUsers?: number[];
  notificationChannels?: string[];

  // Sent whole: what arrives replaces what is there. Absent means leave alone.
  assignments?: ReasonAssignmentDto[];
}

// MySQL reports the index name rather than the field on a unique violation, so
// the map is keyed by index. Anything unmapped falls back to a tidied name.
const CONSTRAINT_MESSAGES: Record<string, string> = {
  reason_categories_category_code_key: 'that Reason Category Code',
  reason_groups_group_code_key: 'that Reason Group Code',
  reason_severities_severity_code_key: 'that Reason Severity Code',
  reason_severities_severity_rank_key: 'that Severity Rank',
  reason_codes_reason_code_key: 'that Reason Code',
};

async function unique<T>(what: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = e.meta?.target;
      const names = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
      const label =
        CONSTRAINT_MESSAGES[names[0]] ??
        `that ${names[0].replace(/_key$/, '').replace(/^reason_[a-z]+_/, '').replace(/_/g, ' ')}`;
      throw new BadRequestException(`Another ${what} already uses ${label}.`);
    }
    throw e;
  }
}

const groupInclude = {
  category: { select: { id: true, categoryCode: true, categoryName: true } },
  _count: { select: { codes: true } },
};

const codeInclude = {
  category: { select: { id: true, categoryCode: true, categoryName: true } },
  group: { select: { id: true, groupCode: true, groupName: true, categoryId: true } },
  severity: {
    select: { id: true, severityCode: true, severityName: true, severityRank: true },
  },
  assignments: { orderBy: { sortOrder: 'asc' as const } },
  _count: { select: { assignments: true } },
};

@Injectable()
export class ReasonCodeService {
  constructor(private prisma: PrismaService) {}

  // ── Categories ─────────────────────────────────────────────
  categories() {
    return this.prisma.reasonCategory.findMany({
      include: { _count: { select: { groups: true, codes: true } } },
      orderBy: { categoryName: 'asc' },
    });
  }

  createCategory(data: ReasonCategoryDto) {
    return unique('reason category', () =>
      this.prisma.reasonCategory.create({ data: data as never }),
    );
  }

  async updateCategory(id: number, data: ReasonCategoryDto) {
    await this.mustFind('reasonCategory', id, 'Reason category');
    return unique('reason category', () =>
      this.prisma.reasonCategory.update({ where: { id }, data: data as never }),
    );
  }

  // Groups hold a required category, so deleting one would orphan them.
  async removeCategory(id: number) {
    const row = await this.prisma.reasonCategory.findUnique({
      where: { id },
      include: { _count: { select: { groups: true, codes: true } } },
    });
    if (!row) throw new NotFoundException('Reason category not found');
    const { groups, codes } = row._count;
    if (groups + codes > 0) {
      const parts: string[] = [];
      if (groups) parts.push(`${groups} group${groups === 1 ? '' : 's'}`);
      if (codes) parts.push(`${codes} reason code${codes === 1 ? '' : 's'}`);
      throw new BadRequestException(
        `This category is used by ${parts.join(' and ')}. Reassign them first.`,
      );
    }
    return this.prisma.reasonCategory.delete({ where: { id } });
  }

  // ── Groups ─────────────────────────────────────────────────
  groups(categoryId?: number) {
    return this.prisma.reasonGroup.findMany({
      where: categoryId ? { categoryId } : undefined,
      include: groupInclude,
      orderBy: { groupName: 'asc' },
    });
  }

  createGroup(data: ReasonGroupDto) {
    this.assertCategoryGiven(data.categoryId);
    return unique('reason group', () =>
      this.prisma.reasonGroup.create({ data: data as never, include: groupInclude }),
    );
  }

  async updateGroup(id: number, data: ReasonGroupDto) {
    await this.mustFind('reasonGroup', id, 'Reason group');
    if ('categoryId' in data) this.assertCategoryGiven(data.categoryId);
    const row = await unique('reason group', () =>
      this.prisma.reasonGroup.update({ where: { id }, data: data as never, include: groupInclude }),
    );
    // Moving a group to a different category would leave any code that names
    // both pointing at a pair that no longer agrees. Re-point those codes at the
    // group's new category rather than leave them inconsistent.
    await this.prisma.reasonCode.updateMany({
      where: { groupId: id, categoryId: { not: row.categoryId } },
      data: { categoryId: row.categoryId },
    });
    return row;
  }

  async removeGroup(id: number) {
    const row = await this.prisma.reasonGroup.findUnique({
      where: { id },
      include: { _count: { select: { codes: true } } },
    });
    if (!row) throw new NotFoundException('Reason group not found');
    if (row._count.codes > 0) {
      throw new BadRequestException(
        `This group is used by ${row._count.codes} reason code${row._count.codes === 1 ? '' : 's'}. Reassign them first.`,
      );
    }
    return this.prisma.reasonGroup.delete({ where: { id } });
  }

  // ── Severities ─────────────────────────────────────────────
  severities() {
    return this.prisma.reasonSeverity.findMany({
      include: { _count: { select: { codes: true } } },
      orderBy: { severityRank: 'asc' },
    });
  }

  createSeverity(data: ReasonSeverityDto) {
    this.assertRank(data.severityRank);
    return unique('severity', () => this.prisma.reasonSeverity.create({ data: data as never }));
  }

  async updateSeverity(id: number, data: ReasonSeverityDto) {
    await this.mustFind('reasonSeverity', id, 'Severity level');
    if ('severityRank' in data) this.assertRank(data.severityRank);
    return unique('severity', () =>
      this.prisma.reasonSeverity.update({ where: { id }, data: data as never }),
    );
  }

  async removeSeverity(id: number) {
    const row = await this.prisma.reasonSeverity.findUnique({
      where: { id },
      include: { _count: { select: { codes: true } } },
    });
    if (!row) throw new NotFoundException('Severity level not found');
    if (row._count.codes > 0) {
      throw new BadRequestException(
        `This severity is used by ${row._count.codes} reason code${row._count.codes === 1 ? '' : 's'}. Reassign them first.`,
      );
    }
    return this.prisma.reasonSeverity.delete({ where: { id } });
  }

  // ── Reason codes ───────────────────────────────────────────
  codes() {
    return this.prisma.reasonCode.findMany({
      include: codeInclude,
      orderBy: { reasonCode: 'asc' },
    });
  }

  async createCode(data: ReasonCodeDto) {
    await this.assertGroupMatchesCategory(data.groupId, data.categoryId);
    const { assignments, ...rest } = data;
    const created = await unique('reason code', () =>
      this.prisma.reasonCode.create({ data: this.normalize(rest) as never }),
    );
    await this.replaceAssignments(created.id, assignments);
    return this.prisma.reasonCode.findUnique({ where: { id: created.id }, include: codeInclude });
  }

  async updateCode(id: number, data: ReasonCodeDto) {
    const existing = await this.prisma.reasonCode.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Reason code not found');
    // Either side may be absent on a PATCH, so check the pair as it will end up.
    await this.assertGroupMatchesCategory(
      'groupId' in data ? data.groupId : existing.groupId,
      'categoryId' in data ? data.categoryId : existing.categoryId,
    );
    const { assignments, ...rest } = data;
    await unique('reason code', () =>
      this.prisma.reasonCode.update({ where: { id }, data: this.normalize(rest) as never }),
    );
    await this.replaceAssignments(id, assignments);
    return this.prisma.reasonCode.findUnique({ where: { id }, include: codeInclude });
  }

  removeCode(id: number) {
    return this.prisma.reasonCode.delete({ where: { id } });
  }

  // ── Configuration overview ─────────────────────────────────
  // What the last tab shows: the shape of the configuration, and the gaps in it.
  // Answering this server-side keeps the page from fetching everything and
  // counting in the browser.
  // What the Configuration Overview tab shows: three flat tables, one row per
  // thing being configured, plus the totals the summary cards read.
  //
  // Built server-side because two of the three columns are derived — the
  // approval trigger, and the three-state action columns — and doing that here
  // means the page renders what it is given rather than re-deriving it.
  async overview() {
    const [categories, groups, severities, codes] = await Promise.all([
      this.prisma.reasonCategory.findMany({ orderBy: { categoryName: 'asc' } }),
      this.prisma.reasonGroup.findMany({ orderBy: { groupName: 'asc' } }),
      this.prisma.reasonSeverity.findMany({ orderBy: { severityRank: 'asc' } }),
      this.prisma.reasonCode.findMany({ include: codeInclude, orderBy: { reasonCode: 'asc' } }),
    ]);

    const active = <T extends { status: string }>(rows: T[]) =>
      rows.filter((r) => r.status === 'Active').length;

    return {
      totals: {
        categories: categories.length,
        activeCategories: active(categories),
        groups: groups.length,
        activeGroups: active(groups),
        severities: severities.length,
        activeSeverities: active(severities),
        codes: codes.length,
        activeCodes: active(codes),
      },

      // One row per assignment, so a code offered in two places appears twice.
      moduleAssignment: codes.flatMap((c) =>
        c.assignments.map((a) => ({
          id: `${c.id}-${a.id}`,
          reasonCode: c.reasonCode,
          reasonName: c.reasonName,
          category: c.category?.categoryName ?? null,
          module: a.module,
          transactionType: a.transactionType,
          status: a.status,
        })),
      ),

      // Only codes that actually run an approval.
      approvalConfiguration: codes
        .filter((c) => c.approvalWorkflow)
        .map((c) => ({
          id: c.id,
          reasonCode: c.reasonCode,
          reasonName: c.reasonName,
          workflow: c.approvalWorkflowName ?? null,
          thresholdType: c.thresholdType ?? null,
          threshold: this.formatThreshold(c.thresholdType, c.thresholdValue),
          // No threshold means the approval always applies; with one, it applies
          // above that figure.
          approvalTrigger: c.thresholdValue == null
            ? 'Always'
            : `>${this.formatThreshold(c.thresholdType, c.thresholdValue)}`,
          status: c.status,
        })),

      // Three states, not two: an action that is switched on but not automatic
      // happens only when someone decides it should.
      actionConfiguration: codes.map((c) => ({
        id: c.id,
        reasonCode: c.reasonCode,
        reasonName: c.reasonName,
        oee: c.affectOee ? 'Yes' : 'No',
        ncr: this.actionState(c.createNcr, c.autoCreateNcr),
        capa: this.actionState(c.createCapa, c.autoCreateCapa),
        maintenance: c.createMaintenanceRequest ? 'Yes' : 'No',
        notification: c.triggerNotification ? 'Enabled' : 'Disabled',
        status: c.status,
      })),
    };
  }

  // On + automatic = Yes. On but manual = Conditional: it is available, but only
  // raised when the situation calls for it. Off = No.
  private actionState(enabled: boolean, automatic: boolean) {
    if (!enabled) return 'No';
    return automatic ? 'Yes' : 'Conditional';
  }

  // The unit is derived from the threshold type rather than stored: the form has
  // no unit field, and "100" on its own does not say what it measures. Add a
  // `thresholdUnit` column if these defaults ever need to differ per code.
  private static readonly THRESHOLD_UNITS: Record<string, string> = {
    Quantity: 'pcs',
    'Quantity Variance': 'pcs',
    Weight: 'KG',
    Value: 'MYR',
    Cost: 'MYR',
    Percentage: '%',
    Duration: 'min',
    'Scrap Quantity': 'pcs',
    'Downtime Duration': 'min',
  };

  private formatThreshold(type: string | null, value: Prisma.Decimal | null) {
    if (value == null) return null;
    const n = Number(value);
    // Trim the trailing zeros Decimal(18,4) brings with it.
    const shown = Number.isFinite(n) ? String(n) : String(value);
    const unit = type ? ReasonCodeService.THRESHOLD_UNITS[type] : undefined;
    if (!unit) return shown;
    return unit === '%' ? `${shown}%` : `${shown} ${unit}`;
  }

  // ── Helpers ────────────────────────────────────────────────
  // Dates arrive as ISO strings and the threshold as a string or number; the
  // JSON arrays are stored as-is. An absent key is left alone so a PATCH of one
  // field does not blank the rest.
  private normalize(data: Partial<ReasonCodeDto>) {
    const out: Record<string, unknown> = { ...data };
    for (const key of ['effectiveFrom', 'effectiveTo'] as const) {
      if (data[key] === undefined) continue;
      const v = data[key];
      out[key] = v ? new Date(v) : null;
    }
    if (data.thresholdValue !== undefined) {
      const v = data.thresholdValue;
      out.thresholdValue = v === null || v === '' ? null : Number(v);
    }
    return out;
  }

  // Sent whole, so replacing the set is the simplest correct thing. Rows missing
  // a module or transaction type say nothing and are dropped.
  private async replaceAssignments(reasonCodeId: number, rows?: ReasonAssignmentDto[]) {
    if (!rows) return;
    await this.prisma.reasonCodeAssignment.deleteMany({ where: { reasonCodeId } });
    const usable = rows.filter((a) => a.module?.trim() && a.transactionType?.trim());
    if (!usable.length) return;
    // The same module + transaction type twice on one code is a duplicate, not
    // two assignments — keep the first.
    const seen = new Set<string>();
    const deduped = usable.filter((a) => {
      const key = `${a.module}|${a.transactionType}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    await this.prisma.reasonCodeAssignment.createMany({
      data: deduped.map((a, i) => ({
        reasonCodeId,
        module: a.module!.trim(),
        transactionType: a.transactionType!.trim(),
        status: a.status ?? 'Active',
        sortOrder: i,
      })),
    });
  }

  private async mustFind(
    model: 'reasonCategory' | 'reasonGroup' | 'reasonSeverity',
    id: number,
    label: string,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (this.prisma[model] as any).findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`${label} not found`);
    return row;
  }

  private assertCategoryGiven(categoryId?: number | null) {
    if (!categoryId) {
      throw new BadRequestException(
        'Reason Category is required — a group has to sit inside exactly one category.',
      );
    }
  }

  private assertRank(rank?: number) {
    if (rank == null || !Number.isInteger(rank) || rank < 1) {
      throw new BadRequestException('Severity Rank is required and must be a whole number from 1.');
    }
  }

  // A group already knows its category. If a code names a group and a category
  // that disagree, one of them is wrong — say so rather than store a pair that
  // cannot be read back consistently.
  private async assertGroupMatchesCategory(
    groupId?: number | null,
    categoryId?: number | null,
  ) {
    if (!groupId || !categoryId) return;
    const group = await this.prisma.reasonGroup.findUnique({
      where: { id: groupId },
      include: { category: { select: { categoryName: true } } },
    });
    if (!group) throw new BadRequestException('That reason group no longer exists.');
    if (group.categoryId !== categoryId) {
      throw new BadRequestException(
        `${group.groupName} belongs to the "${group.category.categoryName}" category. Pick that category, or pick a group from the one you chose.`,
      );
    }
  }
}
