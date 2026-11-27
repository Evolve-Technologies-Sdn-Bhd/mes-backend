import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ImportColumn } from '../common/import-template';

// Bulk import for Organization Structure.
//
// Same two-phase shape as the other importers: `commit: false` validates and
// reports without writing, `commit: true` writes in one transaction, and a file
// with any bad row imports nothing.
//
// What makes this one harder is that the units are a TREE. A file can name a
// parent that appears further down the same file, or reparent units that
// already exist, and either can close a loop. A loop does not error on write —
// the branch simply disappears from the tree view, which is far worse than a
// rejected row — so the check runs over the registry and the file combined.

export interface OrgImportRow {
  unitCode?: string;
  unitName?: string;
  unitType?: string;
  parentUnitCode?: string;
  pic?: string;
  state?: string;
  description?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  status?: string;
}

export interface OrgImportRequest {
  rows: OrgImportRow[];
  commit?: boolean;
  onExisting?: 'skip' | 'update';
}

export type RowOutcome = 'create' | 'update' | 'skip' | 'error';

export interface RowResult {
  line: number;
  code: string;
  outcome: RowOutcome;
  messages: string[];
}

export interface ImportReport {
  committed: boolean;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errored: number;
  rows: RowResult[];
}

export const ORG_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: 'unitCode',
    label: 'Unit Code',
    required: true,
    example: 'LINE-02',
    note: 'Your own unique code for the unit. A code already in the structure is skipped, so a corrected file can be re-imported safely.',
  },
  {
    key: 'unitName',
    label: 'Unit Name',
    required: true,
    example: 'Line 02',
    note: 'What people call it.',
  },
  {
    key: 'unitType',
    label: 'Unit Type',
    required: true,
    example: 'Line',
    note: 'The level this unit sits at, by NAME or CODE — Company, Plant, Area, Line, Work Center. It must already exist on the Unit Type Configuration tab.',
  },
  {
    key: 'parentUnitCode',
    label: 'Parent Unit Code',
    example: 'PLT-A',
    note: 'The Unit Code this one sits under. The parent may be a row further down this same file — order does not matter. Leave blank for a root, typically the company.',
  },
  {
    key: 'pic',
    label: 'Person In Charge',
    example: '',
    note: 'Who runs it, by full name, username or employee number. Must be an existing user.',
  },
  { key: 'state', label: 'State / Region', example: 'Selangor', note: 'Optional free text.' },
  { key: 'description', label: 'Description', example: '', note: 'Optional free text.' },
  {
    key: 'effectiveFrom',
    label: 'Effective From',
    example: '2026-01-01',
    allowed: 'YYYY-MM-DD',
    note: 'When the unit starts being in service.',
  },
  {
    key: 'effectiveTo',
    label: 'Effective To',
    example: '',
    allowed: 'YYYY-MM-DD',
    note: 'Leave blank for open-ended.',
  },
  {
    key: 'status',
    label: 'Status',
    example: 'Active',
    allowed: 'Active / Inactive',
    note: 'Blank means Active.',
  },
];

export const ORG_IMPORT_STEPS: readonly string[] = [
  'Open the "Units" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real unit.',
  'Make sure every Unit Type you name already exists on the Unit Type Configuration tab. The importer will not create one, because a type carries settings it cannot guess.',
  'Enter one unit per row, and use Parent Unit Code to say what each one sits under. A root unit — usually the company — has no parent.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Organization Structure, click Import Organization Data and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
];

export const ORG_IMPORT_TIPS: readonly string[] = [
  'You can import a whole structure in one file: parents and children together, in any order.',
  'Names, not numbers: type "Plant" for the unit type and "PLT-A" for the parent, not an ID.',
  'A unit cannot sit under one of its own descendants. The importer checks the whole chain, including units already in the structure, and refuses the row rather than letting the branch vanish.',
  'Re-parenting is allowed: set the mode to update and give an existing unit a different Parent Unit Code.',
  'Dates must be YYYY-MM-DD, though dd/mm/yyyy is understood too.',
  'Only the Units sheet is read. You can leave the Instructions sheet in the file.',
];

const str = (v: unknown) => (v == null ? '' : String(v).trim());

// Accepts ISO and the common dd/mm/yyyy. Built at UTC midnight: these land in
// `@db.Date` columns, which hold no timezone, and a local-midnight Date east of
// Greenwich converts to the previous afternoon in UTC.
function date(v: unknown): Date | null | undefined {
  const s = str(v);
  if (!s) return null;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  const d = dmy ? new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1])) : new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

@Injectable()
export class OrganizationImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: OrgImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    const [types, users, existing] = await Promise.all([
      this.prisma.unitType.findMany({ select: { id: true, typeCode: true, typeName: true } }),
      this.prisma.user.findMany({ select: { id: true, fullName: true, username: true, employeeNo: true } }),
      this.prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, parentId: true } }),
    ]);

    const key = (s: string) => s.trim().toLowerCase();
    const typeBy = new Map<string, number>();
    for (const t of types) {
      typeBy.set(key(t.typeCode), t.id);
      typeBy.set(key(t.typeName), t.id);
    }
    const userBy = new Map<string, number>();
    for (const u of users) {
      userBy.set(key(u.fullName), u.id);
      userBy.set(key(u.username), u.id);
      if (u.employeeNo) userBy.set(key(u.employeeNo), u.id);
    }
    const existingBy = new Map(existing.map((u) => [key(u.unitCode), u]));
    const codeById = new Map(existing.map((u) => [u.id, key(u.unitCode)]));

    const codesInFile = new Set<string>();
    for (const r of rows) {
      const c = key(str(r.unitCode));
      if (c) codesInFile.add(c);
    }

    // Parent-of map spanning the structure AND this file, so a chain that only
    // closes once the file is applied is still caught.
    const parentOf = new Map<string, string>();
    for (const u of existing) {
      const p = u.parentId != null ? codeById.get(u.parentId) : undefined;
      if (p) parentOf.set(key(u.unitCode), p);
    }
    for (const r of rows) {
      const c = key(str(r.unitCode));
      const p = key(str(r.parentUnitCode));
      if (!c) continue;
      // The file wins: it is about to overwrite whatever the structure says.
      if (p) parentOf.set(c, p);
      else parentOf.delete(c);
    }
    const loops = (code: string) => {
      const walked = new Set<string>();
      let cursor: string | undefined = parentOf.get(code);
      while (cursor) {
        if (cursor === code) return true;
        if (walked.has(cursor)) return false;
        walked.add(cursor);
        cursor = parentOf.get(cursor);
      }
      return false;
    };

    const results: RowResult[] = [];
    const prepared: { code: string; update: boolean; parentCode: string; data: Record<string, unknown> }[] = [];
    const seen = new Set<string>();

    rows.forEach((raw, i) => {
      // +2: the header is line 1, so the first data row is line 2.
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.unitCode);
      const codeKey = key(code);

      if (!code) messages.push('Unit Code is required.');
      if (!str(raw.unitName)) messages.push('Unit Name is required.');

      if (codeKey && seen.has(codeKey)) messages.push('This Unit Code appears more than once in the file.');
      if (codeKey) seen.add(codeKey);

      let typeId: number | null = null;
      const typeRaw = str(raw.unitType);
      if (!typeRaw) messages.push('Unit Type is required.');
      else {
        typeId = typeBy.get(key(typeRaw)) ?? null;
        if (typeId == null) {
          messages.push(
            `Unit Type "${typeRaw}" was not found. Create it on the Unit Type Configuration tab first.`,
          );
        }
      }

      const parentCode = str(raw.parentUnitCode);
      if (parentCode) {
        const pk = key(parentCode);
        if (pk === codeKey) messages.push('A unit cannot be its own parent.');
        else if (!existingBy.has(pk) && !codesInFile.has(pk)) {
          messages.push(`Parent "${parentCode}" is neither in the structure nor in this file.`);
        } else if (loops(codeKey)) {
          messages.push(`Parent "${parentCode}" sits underneath this unit — it would create a loop.`);
        }
      }

      let picId: number | null = null;
      const picRaw = str(raw.pic);
      if (picRaw) {
        picId = userBy.get(key(picRaw)) ?? null;
        if (picId == null) {
          messages.push(`Person In Charge "${picRaw}" was not found. Use a full name, username or employee number.`);
        }
      }

      const dates: Record<string, Date | null> = {};
      for (const f of ['effectiveFrom', 'effectiveTo'] as const) {
        const d = date(raw[f]);
        if (d === undefined) messages.push(`${f} is not a date I can read. Use YYYY-MM-DD.`);
        else dates[f] = d;
      }
      if (dates.effectiveFrom && dates.effectiveTo && dates.effectiveTo < dates.effectiveFrom) {
        messages.push('Effective To cannot be before Effective From.');
      }

      let status = 'Active';
      const stRaw = str(raw.status);
      if (stRaw) {
        if (key(stRaw) === 'active') status = 'Active';
        else if (key(stRaw) === 'inactive') status = 'Inactive';
        else messages.push(`Status "${stRaw}" should be Active or Inactive.`);
      }

      if (messages.length) {
        results.push({ line, code, outcome: 'error', messages });
        return;
      }

      const alreadyThere = existingBy.has(codeKey);
      if (alreadyThere && onExisting === 'skip') {
        results.push({
          line,
          code,
          outcome: 'skip',
          messages: ['Already in the structure — left as it is.'],
        });
        return;
      }

      const notes: string[] = [];
      if (alreadyThere) notes.push('Existing unit — will be updated.');
      if (!parentCode) notes.push('No parent — this will be a root of the tree.');

      prepared.push({
        code,
        update: alreadyThere,
        parentCode,
        data: {
          unitCode: code,
          unitName: str(raw.unitName),
          typeId,
          picId,
          state: str(raw.state) || null,
          description: str(raw.description) || null,
          effectiveFrom: dates.effectiveFrom,
          effectiveTo: dates.effectiveTo,
          status,
        },
      });

      results.push({ line, code, outcome: alreadyThere ? 'update' : 'create', messages: notes });
    });

    const report: ImportReport = {
      committed: false,
      total: rows.length,
      created: results.filter((r) => r.outcome === 'create').length,
      updated: results.filter((r) => r.outcome === 'update').length,
      skipped: results.filter((r) => r.outcome === 'skip').length,
      errored: results.filter((r) => r.outcome === 'error').length,
      rows: results,
    };

    if (!req.commit || report.errored > 0 || !prepared.length) return report;

    await this.prisma.$transaction(async (tx) => {
      // Parents are linked in a second pass so a row may point at another row
      // from the same file, whatever order they appear in.
      for (const p of prepared) {
        if (p.update) {
          await tx.organizationUnit.update({ where: { unitCode: p.code }, data: p.data as never });
        } else {
          await tx.organizationUnit.create({ data: p.data as never });
        }
      }

      const all = await tx.organizationUnit.findMany({ select: { id: true, unitCode: true } });
      const idBy = new Map(all.map((u) => [key(u.unitCode), u.id]));
      for (const p of prepared) {
        // A blank parent means a root, which is a real value, so it is written
        // too rather than only being written when a parent was named.
        const parentId = p.parentCode ? (idBy.get(key(p.parentCode)) ?? null) : null;
        await tx.organizationUnit.update({ where: { unitCode: p.code }, data: { parentId } });
      }
    });

    report.committed = true;
    return report;
  }
}
