import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { AssetStatus, AssetType } from '@prisma/client';

// Bulk import for the Asset Registry.
//
// A spreadsheet names things the way a person does — "Line 01", "Machine",
// "MC-001" for the parent — not by database id. Resolving those names is the
// whole job here; the frontend only parses the file and shows what comes back.
//
// Two phases on purpose. `commit: false` validates and reports without writing,
// which is what the preview table shows; `commit: true` writes the same rows
// inside one transaction. Nothing is half-imported: either the file lands or it
// does not.

export interface ImportRow {
  equipmentCode?: string;
  equipmentName?: string;
  assetType?: string;
  process?: string;
  organizationUnit?: string;
  department?: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  status?: string;
  oeeTracked?: string | boolean;
  downtimeTracked?: string | boolean;
  parentEquipmentCode?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  location?: string;
  purchaseDate?: string;
  capacity?: string | number;
  remarks?: string;
}

export interface ImportRequest {
  rows: ImportRow[];
  commit?: boolean;
  // What to do with a row whose code is already in the registry. Skipping is the
  // default so a corrected file can be re-imported without hand-editing out the
  // rows that already landed.
  onExisting?: 'skip' | 'update';
}

export type RowOutcome = 'create' | 'update' | 'skip' | 'error';

export interface RowResult {
  // 1-based row number as the person sees it in their spreadsheet, counting the
  // header — so an error points at the line they can actually go and look at.
  line: number;
  // The identifier the person will recognise on the row they have to fix.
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

// The columns a file may carry. Everything downstream is built from this list —
// the validator above, the Instructions sheet in the template, and the
// Instructions tab in the dialog — so none of them can drift from the others.
//
// `note` is the tutorial text for one column. It is written for whoever is
// filling the spreadsheet, not for a developer.
export const IMPORT_COLUMNS = [
  {
    key: 'equipmentCode',
    label: 'Equipment Code',
    required: true,
    example: 'MC-010',
    note: 'Your own unique code for the asset. If a code is already in the registry the row is skipped, so you can safely re-import a corrected file.',
  },
  {
    key: 'equipmentName',
    label: 'Equipment Name',
    required: true,
    example: 'Injection Moulder 10',
    note: 'What people call it on the floor.',
  },
  {
    key: 'assetType',
    label: 'Asset Type',
    required: true,
    example: 'Machine',
    allowed: 'Machine, Mould, Tool',
    note: 'Must be one of the three exactly.',
  },
  {
    key: 'process',
    label: 'Process',
    example: 'Injection',
    note: 'What the asset does — Cutting, Welding, Injection, Assembly, and so on. Free text.',
  },
  {
    key: 'organizationUnit',
    label: 'Organization Unit',
    example: 'Line 01',
    note: 'Where it sits in the organization tree. Type the unit NAME or its CODE, e.g. "Line 01" or "LINE-01". The unit must already exist — create it in Organization Structure first.',
  },
  {
    key: 'department',
    label: 'Department',
    example: 'Production',
    note: 'The owning department by name. Must already exist.',
  },
  { key: 'manufacturer', label: 'Manufacturer', example: 'Arburg', note: 'Nameplate maker.' },
  { key: 'model', label: 'Model', example: 'ALLROUNDER 470', note: 'Nameplate model.' },
  { key: 'serialNumber', label: 'Serial Number', example: 'SN-47012', note: 'Nameplate serial.' },
  {
    key: 'status',
    label: 'Status',
    example: 'Available',
    allowed: 'Available, Running, In Use, Maintenance, Down, Breakdown, Inactive',
    note: 'Leave blank and a new asset is created as Available. On an update, a blank cell leaves the current status alone.',
  },
  {
    key: 'oeeTracked',
    label: 'OEE Monitored',
    example: 'Yes',
    allowed: 'Yes / No',
    note: 'Whether this asset counts towards OEE. Sub-assets are usually No. Blank means No.',
  },
  {
    key: 'downtimeTracked',
    label: 'Downtime Monitored',
    example: 'Yes',
    allowed: 'Yes / No',
    note: 'Whether downtime is logged against it. Blank means No.',
  },
  {
    key: 'parentEquipmentCode',
    label: 'Parent Equipment Code',
    example: '',
    note: 'For a mould or tool, the Equipment Code of the machine it is mounted on. The parent may be a row further down this same file — order does not matter. Leave blank for a standalone asset.',
  },
  {
    key: 'effectiveFrom',
    label: 'Effective From',
    example: '2026-01-01',
    allowed: 'YYYY-MM-DD',
    note: 'When the asset starts being in service at its organization unit.',
  },
  {
    key: 'effectiveTo',
    label: 'Effective To',
    example: '',
    allowed: 'YYYY-MM-DD',
    note: 'Leave blank for open-ended.',
  },
  { key: 'location', label: 'Location', example: 'Bay 3', note: 'Free text, e.g. a bay or floor.' },
  {
    key: 'purchaseDate',
    label: 'Purchase Date',
    example: '2025-06-15',
    allowed: 'YYYY-MM-DD',
    note: 'Format the cell as TEXT if Excel keeps rewriting your dates.',
  },
  {
    key: 'capacity',
    label: 'Capacity',
    example: '120',
    allowed: 'Whole number',
    note: 'No decimals and no units — just the number.',
  },
  { key: 'remarks', label: 'Remarks', example: '', note: 'Anything else worth recording.' },
] as const;

// The walkthrough, shown on the Instructions sheet and in the dialog's
// Instructions tab. Kept here beside the columns it describes.
export const IMPORT_STEPS = [
  'Open the "Equipment" sheet in this workbook. Row 1 is the column headers — do not rename or delete them, and do not reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real asset.',
  'Enter one asset per row. Columns marked Required must have a value; the rest may be left blank.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Asset Registry, click Import Equipment and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
] as const;

export const IMPORT_TIPS = [
  'Names, not numbers: type "Line 01" for the organization unit, not an ID.',
  'A code already in the registry is skipped by default, so re-importing a corrected file is safe.',
  'Moulds and tools hang off a machine via Parent Equipment Code. The parent can appear anywhere in the file.',
  'Dates must be YYYY-MM-DD, though dd/mm/yyyy is understood too. If Excel keeps reformatting them, set those cells to Text first.',
  'Only the Equipment sheet is read. You can leave the Instructions sheet in the file.',
  'Yes/No columns also accept Y, N, TRUE, FALSE, 1 and 0.',
] as const;

const ASSET_TYPES = ['Machine', 'Mould', 'Tool'];

// The stored enum has no spaces but people write "In Use", so both are accepted
// and normalised to the enum member.
const STATUS_ALIASES: Record<string, AssetStatus> = {
  available: 'Available',
  inuse: 'InUse',
  'in use': 'InUse',
  down: 'Down',
  maintenance: 'Maintenance',
  running: 'Running',
  breakdown: 'Breakdown',
  inactive: 'Inactive',
};

const str = (v: unknown) => (v == null ? '' : String(v).trim());

// Spreadsheets produce all of these for a tick box.
function bool(v: unknown): boolean | null {
  const s = str(v).toLowerCase();
  if (!s) return null;
  if (['yes', 'y', 'true', '1', 'tracked'].includes(s)) return true;
  if (['no', 'n', 'false', '0', ''].includes(s)) return false;
  return null;
}

// Accepts ISO and the common dd/mm/yyyy, which is what Excel hands over in this
// locale. An unparseable date is reported rather than silently dropped.
//
// Built at UTC midnight, not local. These land in `@db.Date` columns, which hold
// no timezone: a local-midnight Date east of Greenwich converts to the previous
// afternoon in UTC and the day the person typed comes back one short. `new
// Date('2025-06-15')` is already UTC midnight, so only the dd/mm/yyyy branch
// needs building explicitly.
function date(v: unknown): Date | null | undefined {
  const s = str(v);
  if (!s) return null;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  const d = dmy ? new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1])) : new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

@Injectable()
export class AssetImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: ImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    // Everything the file might name, fetched once. Matching is
    // case-insensitive because nobody types a unit name the same way twice.
    const [units, departments, existing] = await Promise.all([
      this.prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, unitName: true } }),
      this.prisma.department.findMany({ select: { id: true, departmentName: true } }),
      this.prisma.equipment.findMany({
        select: { id: true, equipmentCode: true, parentId: true },
      }),
    ]);

    const key = (s: string) => s.trim().toLowerCase();
    const unitBy = new Map<string, number>();
    for (const u of units) {
      unitBy.set(key(u.unitCode), u.id);
      unitBy.set(key(u.unitName), u.id);
    }
    const deptBy = new Map(departments.map((d) => [key(d.departmentName), d.id]));
    const existingBy = new Map(existing.map((e) => [key(e.equipmentCode), e.id]));

    // Codes in this file, so a parent can point at a sibling row that does not
    // exist in the registry yet.
    const codesInFile = new Set<string>();
    for (const r of rows) {
      const c = key(str(r.equipmentCode));
      if (c) codesInFile.add(c);
    }

    // Parent-of map spanning the registry AND this file, so a chain that loops
    // only once the file is applied is still caught. A cycle would not error on
    // write — the branch would simply vanish from the hierarchy view, which is
    // far harder to diagnose than a rejected row.
    const codeById = new Map(existing.map((e) => [e.id, key(e.equipmentCode)]));
    const parentOf = new Map<string, string>();
    for (const e of existing) {
      const p = e.parentId != null ? codeById.get(e.parentId) : undefined;
      if (p) parentOf.set(key(e.equipmentCode), p);
    }
    for (const r of rows) {
      const c = key(str(r.equipmentCode));
      const p = key(str(r.parentEquipmentCode));
      if (!c) continue;
      // The file wins: it is about to overwrite whatever the registry says.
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
    const prepared: { line: number; code: string; update: boolean; data: Record<string, unknown>; parentCode: string }[] = [];
    const seen = new Set<string>();

    rows.forEach((raw, i) => {
      // +2: the header is line 1, so the first data row is line 2.
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.equipmentCode);
      const codeKey = key(code);

      if (!code) messages.push('Equipment Code is required.');
      if (!str(raw.equipmentName)) messages.push('Equipment Name is required.');

      if (codeKey && seen.has(codeKey)) {
        messages.push('This Equipment Code appears more than once in the file.');
      }
      if (codeKey) seen.add(codeKey);

      const typeRaw = str(raw.assetType);
      const assetType = ASSET_TYPES.find((t) => key(t) === key(typeRaw));
      if (!typeRaw) messages.push('Asset Type is required.');
      else if (!assetType) messages.push(`Asset Type "${typeRaw}" is not one of Machine, Mould, Tool.`);

      let status: AssetStatus | undefined;
      const statusRaw = str(raw.status);
      if (statusRaw) {
        status = STATUS_ALIASES[key(statusRaw)];
        if (!status) messages.push(`Status "${statusRaw}" is not a known status.`);
      }

      let organizationUnitId: number | null = null;
      const unitRaw = str(raw.organizationUnit);
      if (unitRaw) {
        organizationUnitId = unitBy.get(key(unitRaw)) ?? null;
        if (organizationUnitId == null) {
          messages.push(`Organization Unit "${unitRaw}" was not found. Create it first, or leave the cell blank.`);
        }
      }

      let departmentId: number | null = null;
      const deptRaw = str(raw.department);
      if (deptRaw) {
        departmentId = deptBy.get(key(deptRaw)) ?? null;
        if (departmentId == null) messages.push(`Department "${deptRaw}" was not found.`);
      }

      const parentCode = str(raw.parentEquipmentCode);
      if (parentCode) {
        const pk = key(parentCode);
        if (pk === codeKey) messages.push('An asset cannot be mounted on itself.');
        else if (!existingBy.has(pk) && !codesInFile.has(pk)) {
          messages.push(`Parent "${parentCode}" is neither in the registry nor in this file.`);
        } else if (loops(codeKey)) {
          messages.push(`Parent "${parentCode}" sits underneath this asset — it would create a loop.`);
        }
      }

      const dates: Record<string, Date | null> = {};
      for (const f of ['effectiveFrom', 'effectiveTo', 'purchaseDate'] as const) {
        const d = date(raw[f]);
        if (d === undefined) messages.push(`${f} is not a date I can read. Use YYYY-MM-DD.`);
        else dates[f] = d;
      }

      // Capacity is an integer column, so a decimal has to be reported rather
      // than silently truncated to something the person did not type.
      let capacity: number | null = null;
      const capRaw = str(raw.capacity);
      if (capRaw) {
        const n = Number(capRaw);
        if (Number.isNaN(n)) messages.push(`Capacity "${capRaw}" is not a number.`);
        else if (!Number.isInteger(n)) messages.push(`Capacity "${capRaw}" must be a whole number.`);
        else capacity = n;
      }

      const oee = bool(raw.oeeTracked);
      if (oee === null && str(raw.oeeTracked)) messages.push('OEE Monitored should be Yes or No.');
      const downtime = bool(raw.downtimeTracked);
      if (downtime === null && str(raw.downtimeTracked)) messages.push('Downtime Monitored should be Yes or No.');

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
          messages: ['Already in the registry — left as it is.'],
        });
        return;
      }

      prepared.push({
        line,
        code,
        update: alreadyThere,
        parentCode,
        data: {
          code,
          equipmentName: str(raw.equipmentName),
          assetType: assetType as AssetType,
          process: str(raw.process) || null,
          organizationUnitId,
          departmentId,
          manufacturer: str(raw.manufacturer) || null,
          model: str(raw.model) || null,
          serialNumber: str(raw.serialNumber) || null,
          // `status` is a required column with no database default. A new row
          // therefore has to be given one, and Available is the honest reading
          // of an asset that has just been entered. On an update the column is
          // only touched when the file actually carried a value, so a file
          // without a Status column cannot quietly reset a running machine.
          ...(status ? { status } : alreadyThere ? {} : { status: 'Available' as AssetStatus }),
          oeeTracked: oee ?? false,
          downtimeTracked: downtime ?? false,
          effectiveFrom: dates.effectiveFrom,
          effectiveTo: dates.effectiveTo,
          purchaseDate: dates.purchaseDate,
          location: str(raw.location) || null,
          capacity,
          remarks: str(raw.remarks) || null,
        },
      });

      results.push({
        line,
        code,
        outcome: alreadyThere ? 'update' : 'create',
        messages: alreadyThere ? ['Existing asset — will be updated.'] : [],
      });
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

    // A file with a bad row is not imported at all, even in part: a half-loaded
    // registry is harder to reason about than one that was rejected.
    if (!req.commit || report.errored > 0 || !prepared.length) return report;

    await this.prisma.$transaction(async (tx) => {
      // Parents are set in a second pass so a row may point at another row from
      // the same file, whatever order they appear in.
      for (const p of prepared) {
        const { parentCode: _ignored, ...rest } = p;
        void _ignored;
        if (p.update) {
          await tx.equipment.update({ where: { equipmentCode: p.code }, data: rest.data as never });
        } else {
          await tx.equipment.create({ data: rest.data as never });
        }
      }

      const withParents = prepared.filter((p) => p.parentCode);
      if (withParents.length) {
        const all = await tx.equipment.findMany({ select: { id: true, equipmentCode: true } });
        const idBy = new Map(all.map((e) => [key(e.equipmentCode), e.id]));
        for (const p of withParents) {
          const parentId = idBy.get(key(p.parentCode));
          if (!parentId) continue;
          await tx.equipment.update({ where: { equipmentCode: p.code }, data: { parentId } });
        }
      }
    });

    report.committed = true;
    return report;
  }
}
