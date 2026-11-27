import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ImportColumn } from '../common/import-template';
import { LookupImportSpec } from '../common/lookup-import.service';

// Bulk import for Material Master.
//
// Two shapes here. The three classification lists are plain lookups and go
// through the shared LookupImportService — the specs below are all they need.
// The material itself is richer, so it gets its own validator in this file.
//
// What is NOT imported: specifications, suppliers, packaging and substitutes.
// Each is a list, and one row per material cannot hold a list. They are added
// on the material form, and the Instructions sheet says so.

// ── Classification lookups ───────────────────────────────────
export const MATERIAL_CATEGORY_SPEC: LookupImportSpec = {
  model: 'materialCategory',
  noun: 'material category',
  codeKey: 'categoryCode',
  title: 'How to import material categories',
  sheetName: 'Categories',
  fields: [
    { key: 'categoryCode', label: 'Category Code', required: true, example: 'CAT-RAW', note: 'Your own unique code.' },
    { key: 'categoryName', label: 'Category Name', required: true, example: 'Raw Material', note: 'What it is called on the material form.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
  tips: ['A category in use by a material cannot be deleted, but it can be set Inactive.'],
};

export const MATERIAL_GROUP_SPEC: LookupImportSpec = {
  model: 'materialGroup',
  noun: 'material group',
  codeKey: 'groupCode',
  title: 'How to import material groups',
  sheetName: 'Groups',
  fields: [
    { key: 'groupCode', label: 'Group Code', required: true, example: 'GRP-MTL', note: 'Your own unique code.' },
    { key: 'groupName', label: 'Group Name', required: true, example: 'Metals', note: 'What it is called on the material form.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
};

export const MATERIAL_TYPE_SPEC: LookupImportSpec = {
  model: 'materialType',
  noun: 'material type',
  codeKey: 'typeCode',
  title: 'How to import material types',
  sheetName: 'Types',
  fields: [
    { key: 'typeCode', label: 'Type Code', required: true, example: 'TYP-BAR', note: 'Your own unique code.' },
    { key: 'typeName', label: 'Type Name', required: true, example: 'Bar Stock', note: 'What it is called on the material form.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
};

// ── The material itself ──────────────────────────────────────
const APPROVAL_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Obsolete'];
const INVENTORY_METHODS = ['FIFO', 'LIFO', 'FEFO', 'Average Cost', 'Standard Cost', 'Specific Identification'];

// The quality and traceability switches, as data so the columns and the writer
// stay in step.
const SWITCHES = [
  { key: 'incomingInspectionRequired', label: 'Incoming Inspection Required' },
  { key: 'quarantineRequired', label: 'Quarantine Required' },
  { key: 'coaRequired', label: 'COA Required' },
  { key: 'cocRequired', label: 'COC Required' },
  { key: 'lotControlled', label: 'Lot Controlled' },
  { key: 'batchControlled', label: 'Batch Controlled' },
  { key: 'serialControlled', label: 'Serial Controlled' },
  { key: 'expiryControlled', label: 'Expiry Controlled' },
] as const;

export const MATERIAL_IMPORT_COLUMNS: readonly ImportColumn[] = [
  { key: 'materialCode', label: 'Material Code', required: true, example: 'MAT010', note: 'Your own unique code. A code already in the list is skipped, so a corrected file can be re-imported safely.' },
  { key: 'materialName', label: 'Material Name', required: true, example: 'Stainless Steel Bar 304', note: 'What people call it.' },
  { key: 'category', label: 'Category', required: true, example: 'Raw Material', note: 'By name or code. Must already exist on the Material Category tab.' },
  { key: 'group', label: 'Group', required: true, example: 'Metals', note: 'By name or code. Must already exist on the Material Group tab.' },
  { key: 'type', label: 'Type', required: true, example: 'Bar Stock', note: 'By name or code. Must already exist on the Material Type tab.' },
  { key: 'baseUom', label: 'Base UOM', required: true, example: 'kg', note: 'The unit this material is stocked in, by symbol. Must exist in Unit of Measurement — it also becomes the material’s Base UoM assignment there.' },
  { key: 'reorderLevel', label: 'Reorder Level', example: '100', note: 'How much to keep on hand before reordering.' },
  { key: 'revision', label: 'Revision', example: 'A', note: 'The revision the material is currently on.' },
  { key: 'revisionDescription', label: 'Revision Description', example: '', note: 'What changed in this revision.' },
  { key: 'approvalStatus', label: 'Approval Status', example: 'Approved', allowed: APPROVAL_STATUSES.join(', '), note: 'Where the revision stands.' },
  { key: 'revisionEffectiveFrom', label: 'Effective From', example: '2026-01-01', allowed: 'YYYY-MM-DD', note: 'When this revision takes effect.' },
  { key: 'revisionEffectiveTo', label: 'Effective To', example: '', allowed: 'YYYY-MM-DD', note: 'Leave blank for open-ended.' },
  { key: 'inventoryMethod', label: 'Inventory Method', example: 'FIFO', allowed: INVENTORY_METHODS.join(', '), note: 'How stock is consumed. FEFO suits anything with an expiry date.' },
  ...SWITCHES.map((s) => ({
    key: s.key,
    label: s.label,
    example: 'No',
    allowed: 'Yes / No',
    note: 'Blank means No.',
  })),
  { key: 'storageLocation', label: 'Storage Location', example: '', note: 'Optional free text.' },
  { key: 'status', label: 'Status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  { key: 'remarks', label: 'Remarks', example: '', note: 'The material’s free text. There is no separate description field.' },
];

export const MATERIAL_IMPORT_STEPS: readonly string[] = [
  'Open the "Materials" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real material.',
  'Make sure every Category, Group, Type and Base UOM you name already exists. Import those lists first if they do not — there are separate Import buttons on each tab.',
  'Enter one material per row. Columns marked Required must have a value; the rest may be left blank.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Material Master, click Import Material and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
];

export const MATERIAL_IMPORT_TIPS: readonly string[] = [
  'Import the classification lists first. Each of the Category, Group and Type tabs has its own Import button.',
  'Base UOM is entered once, here. The material’s Base assignment in the UoM module is created from it, so there is nothing to fill in twice.',
  'Specifications, suppliers, packaging and substitutes are NOT imported — each is a list, and one row cannot hold a list. Add them on the material form afterwards.',
  'Names, not numbers: type "Raw Material" for the category and "kg" for the unit, not an ID.',
  'Yes/No columns also accept Y, N, TRUE, FALSE, 1 and 0.',
  'Only the Materials sheet is read. You can leave the Instructions sheet in the file.',
];

export interface MaterialImportRequest {
  rows: Record<string, unknown>[];
  commit?: boolean;
  onExisting?: 'skip' | 'update';
}

export interface RowResult {
  line: number;
  code: string;
  outcome: 'create' | 'update' | 'skip' | 'error';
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

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const key = (s: string) => s.trim().toLowerCase();

function bool(v: unknown): boolean | null {
  const s = key(str(v));
  if (!s) return false;
  if (['yes', 'y', 'true', '1'].includes(s)) return true;
  if (['no', 'n', 'false', '0'].includes(s)) return false;
  return null;
}

// Built at UTC midnight: these land in `@db.Date` columns, which hold no
// timezone, so a local-midnight date east of Greenwich would come back a day short.
function date(v: unknown): Date | null | undefined {
  const s = str(v);
  if (!s) return null;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  const d = dmy ? new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1])) : new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

@Injectable()
export class MaterialImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: MaterialImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    const [categories, groups, types, units, existing] = await Promise.all([
      this.prisma.materialCategory.findMany({ select: { id: true, categoryCode: true, categoryName: true } }),
      this.prisma.materialGroup.findMany({ select: { id: true, groupCode: true, groupName: true } }),
      this.prisma.materialType.findMany({ select: { id: true, typeCode: true, typeName: true } }),
      this.prisma.unitOfMeasure.findMany({ select: { id: true, uomCode: true, symbol: true, name: true, status: true } }),
      this.prisma.material.findMany({ select: { id: true, materialCode: true } }),
    ]);

    const index = <T extends Record<string, any>>(list: T[], ...fields: string[]) => {
      const m = new Map<string, T>();
      for (const row of list) for (const f of fields) m.set(key(String(row[f])), row);
      return m;
    };
    const categoryBy = index(categories, 'categoryCode', 'categoryName');
    const groupBy = index(groups, 'groupCode', 'groupName');
    const typeBy = index(types, 'typeCode', 'typeName');
    const unitBy = index(units, 'symbol', 'uomCode', 'name');
    const existingBy = new Map(existing.map((m) => [key(m.materialCode), m]));

    const results: RowResult[] = [];
    const prepared: { code: string; update: boolean; data: Record<string, unknown>; baseUom: string }[] = [];
    const seen = new Set<string>();

    rows.forEach((raw, i) => {
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.materialCode);
      const codeKey = key(code);

      if (!code) messages.push('Material Code is required.');
      if (!str(raw.materialName)) messages.push('Material Name is required.');
      if (codeKey && seen.has(codeKey)) messages.push('This Material Code appears more than once in the file.');
      if (codeKey) seen.add(codeKey);

      const resolve = (label: string, value: string, map: Map<string, any>, where: string) => {
        if (!value) {
          messages.push(`${label} is required.`);
          return null;
        }
        const hit = map.get(key(value));
        if (!hit) messages.push(`${label} "${value}" was not found. Import or create it on the ${where} tab first.`);
        return hit?.id ?? null;
      };

      const categoryId = resolve('Category', str(raw.category), categoryBy, 'Material Category');
      const groupId = resolve('Group', str(raw.group), groupBy, 'Material Group');
      const typeId = resolve('Type', str(raw.type), typeBy, 'Material Type');

      // Stored as the symbol, not an id — the column is a string the whole app
      // reads, and the UoM assignment is derived from it on save.
      const baseRaw = str(raw.baseUom);
      let baseUom = '';
      if (!baseRaw) messages.push('Base UOM is required.');
      else {
        const unit = unitBy.get(key(baseRaw));
        if (!unit) messages.push(`Base UOM "${baseRaw}" was not found in Unit of Measurement.`);
        else if (unit.status !== 'Active') messages.push(`Base UOM "${baseRaw}" is inactive.`);
        else baseUom = unit.symbol;
      }

      let reorderLevel: number | null = null;
      const rlRaw = str(raw.reorderLevel);
      if (rlRaw) {
        const n = Number(rlRaw);
        if (Number.isNaN(n) || n < 0) messages.push(`Reorder Level "${rlRaw}" must be a positive number.`);
        else reorderLevel = n;
      }

      const pickOne = (label: string, value: string, allowed: readonly string[]) => {
        if (!value) return null;
        const hit = allowed.find((a) => key(a) === key(value));
        if (!hit) messages.push(`${label} "${value}" is not one of ${allowed.join(', ')}.`);
        return hit ?? null;
      };
      const approvalStatus = pickOne('Approval Status', str(raw.approvalStatus), APPROVAL_STATUSES);
      const inventoryMethod = pickOne('Inventory Method', str(raw.inventoryMethod), INVENTORY_METHODS);

      const dates: Record<string, Date | null> = {};
      for (const f of ['revisionEffectiveFrom', 'revisionEffectiveTo'] as const) {
        const d = date(raw[f]);
        if (d === undefined) messages.push(`${f} is not a date I can read. Use YYYY-MM-DD.`);
        else dates[f] = d;
      }
      if (dates.revisionEffectiveFrom && dates.revisionEffectiveTo && dates.revisionEffectiveTo < dates.revisionEffectiveFrom) {
        messages.push('Effective To cannot be before Effective From.');
      }

      const flags: Record<string, boolean> = {};
      for (const s of SWITCHES) {
        const v = bool(raw[s.key]);
        if (v === null) messages.push(`${s.label} should be Yes or No.`);
        else flags[s.key] = v;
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
        results.push({ line, code, outcome: 'skip', messages: ['Already in the list — left as it is.'] });
        return;
      }

      prepared.push({
        code,
        update: alreadyThere,
        baseUom,
        data: {
          materialCode: code,
          materialName: str(raw.materialName),
          categoryId,
          groupId,
          typeId,
          unitOfMeasure: baseUom,
          reorderLevel,
          revision: str(raw.revision) || null,
          revisionDescription: str(raw.revisionDescription) || null,
          approvalStatus,
          revisionEffectiveFrom: dates.revisionEffectiveFrom,
          revisionEffectiveTo: dates.revisionEffectiveTo,
          inventoryMethod,
          storageLocation: str(raw.storageLocation) || null,
          status,
          remarks: str(raw.remarks) || null,
          ...flags,
        },
      });

      results.push({
        line,
        code,
        outcome: alreadyThere ? 'update' : 'create',
        messages: alreadyThere ? ['Existing material — will be updated.'] : [],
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

    if (!req.commit || report.errored > 0 || !prepared.length) return report;

    await this.prisma.$transaction(async (tx) => {
      for (const p of prepared) {
        const material = p.update
          ? await tx.material.update({ where: { materialCode: p.code }, data: p.data as never })
          : await tx.material.create({ data: p.data as never });

        // The Base UoM assignment is derived here exactly as the material form
        // derives it, so an imported material is indistinguishable from one
        // entered by hand — and does not need its unit filling in twice.
        const unit = unitBy.get(key(p.baseUom));
        if (!unit) continue;
        await tx.uomAssignment.deleteMany({
          where: { entityType: 'Material', entityId: material.id, isDefault: true },
        });
        await tx.uomAssignment.create({
          data: {
            entityType: 'Material',
            entityId: material.id,
            entityName: material.materialName,
            uomId: unit.id,
            usageType: 'Base',
            isDefault: true,
            status: 'Active',
          },
        });
      }
    });

    report.committed = true;
    return report;
  }
}
