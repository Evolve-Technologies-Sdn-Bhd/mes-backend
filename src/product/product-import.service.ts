import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ImportColumn } from '../common/import-template';
import { LookupImportSpec } from '../common/lookup-import.service';

// Bulk import for Product Master.
//
// Four lookups go through the shared LookupImportService — category, group,
// family and attributes — and the product itself gets its own validator here.
//
// What is NOT imported: variants and their attribute values, specifications,
// packaging and customer mappings. Each is a list, and one row per product
// cannot hold a list. The Instructions sheet says so.

export const PRODUCT_CATEGORY_SPEC: LookupImportSpec = {
  model: 'productCategory',
  noun: 'product category',
  codeKey: 'categoryCode',
  title: 'How to import product categories',
  sheetName: 'Categories',
  fields: [
    { key: 'categoryCode', label: 'Category Code', required: true, example: 'PC-FG', note: 'Your own unique code.' },
    { key: 'categoryName', label: 'Category Name', required: true, example: 'Finished Good', note: 'What it is called on the product form.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
  tips: ['A category in use by a product cannot be deleted, but it can be set Inactive.'],
};

export const PRODUCT_GROUP_SPEC: LookupImportSpec = {
  model: 'productGroup',
  noun: 'product group',
  codeKey: 'groupCode',
  title: 'How to import product groups',
  sheetName: 'Groups',
  fields: [
    { key: 'groupCode', label: 'Group Code', required: true, example: 'PG-MOULD', note: 'Your own unique code.' },
    { key: 'groupName', label: 'Group Name', required: true, example: 'Moulded Parts', note: 'What it is called on the product form.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
};

export const PRODUCT_FAMILY_SPEC: LookupImportSpec = {
  model: 'productFamily',
  noun: 'product family',
  codeKey: 'familyCode',
  title: 'How to import product families',
  sheetName: 'Families',
  fields: [
    { key: 'familyCode', label: 'Family Code', required: true, example: 'PF-ENCL', note: 'Your own unique code.' },
    { key: 'familyName', label: 'Family Name', required: true, example: 'Enclosures', note: 'What it is called on the product form.' },
    { key: 'description', label: 'Family Description', example: 'Housings and covers.', note: 'Optional free text.' },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
};

const ATTRIBUTE_DATA_TYPES = ['Text', 'Number', 'Boolean', 'Date', 'List'];

export const PRODUCT_ATTRIBUTE_SPEC: LookupImportSpec = {
  model: 'productAttribute',
  noun: 'product attribute',
  codeKey: 'attributeCode',
  title: 'How to import product attributes',
  sheetName: 'Attributes',
  fields: [
    { key: 'attributeCode', label: 'Attribute Code', required: true, example: 'ATT-COL', note: 'Your own unique code.' },
    { key: 'attributeName', label: 'Attribute Name', required: true, example: 'Colour', note: 'The word a variant is described by — Volume, Fragrance, Colour.' },
    {
      key: 'dataType',
      label: 'Data Type',
      kind: 'enum',
      values: ATTRIBUTE_DATA_TYPES,
      required: true,
      example: 'Text',
      allowed: ATTRIBUTE_DATA_TYPES.join(', '),
      note: 'How the value is entered on a variant.',
    },
    {
      key: 'uom',
      label: 'Unit of Measurement',
      kind: 'uom',
      field: 'uomId',
      example: '',
      note: 'Only meaningful for a Number attribute, by symbol. A Colour has no unit.',
    },
    { key: 'status', label: 'Status', kind: 'status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  ],
  tips: [
    'An attribute with a value on a variant cannot be deleted.',
    'Give a Number attribute its unit here rather than typing "ml" into every variant value.',
  ],
};

// ── The product itself ───────────────────────────────────────
const PRODUCT_TYPES = ['Variant Product', 'Bulk Product', 'Configurable Product', 'Kit / Assembly', 'Service'];
const APPROVAL_STATUSES = ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Obsolete'];
const PRODUCTION_STRATEGIES = ['Make to Stock', 'Make to Order'];
const PRODUCTION_MODES = ['Batch', 'Discrete', 'Continuous'];

const SWITCHES = [
  { key: 'inProcessInspectionRequired', label: 'In-Process Inspection Required' },
  { key: 'finalInspectionRequired', label: 'Final Inspection' },
  { key: 'certificateRequired', label: 'Certificate Required' },
  { key: 'qualityReleaseRequired', label: 'Quality Release Required' },
  { key: 'lotControlled', label: 'Lot Controlled' },
  { key: 'batchControlled', label: 'Batch Controlled' },
  { key: 'serialControlled', label: 'Serial Controlled' },
  { key: 'genealogyRequired', label: 'Genealogy Required' },
  { key: 'expiryControlled', label: 'Expiry Controlled' },
] as const;

export const PRODUCT_IMPORT_COLUMNS: readonly ImportColumn[] = [
  { key: 'productCode', label: 'Product Code', required: true, example: 'FG-BRKT-010', note: 'Your own unique code. A code already in the list is skipped, so a corrected file can be re-imported safely.' },
  { key: 'productName', label: 'Product Name', required: true, example: 'Mounting Bracket 010', note: 'What people call it.' },
  { key: 'category', label: 'Product Category', required: true, example: 'Finished Good', note: 'By name or code. Must already exist on the Product Category tab.' },
  { key: 'group', label: 'Product Group', required: true, example: 'Moulded Parts', note: 'By name or code. Must already exist on the Product Group tab.' },
  { key: 'family', label: 'Product Family', required: true, example: 'Enclosures', note: 'By name or code. Must already exist on the Product Family tab.' },
  { key: 'productType', label: 'Product Type', required: true, example: 'Variant Product', allowed: PRODUCT_TYPES.join(', '), note: 'How the product behaves.' },
  { key: 'baseUom', label: 'Base UOM', required: true, example: 'pcs', note: 'The unit this product is counted in, by symbol. Must exist in Unit of Measurement — it also becomes the product’s Base UoM assignment there.' },
  { key: 'revision', label: 'Revision No', example: 'A', note: 'The revision the product is currently on.' },
  { key: 'revisionDescription', label: 'Revision Description', example: '', note: 'What changed in this revision.' },
  { key: 'approvalStatus', label: 'Approval Status', example: 'Approved', allowed: APPROVAL_STATUSES.join(', '), note: 'Where the revision stands.' },
  { key: 'revisionEffectiveFrom', label: 'Effective From', example: '2026-01-01', allowed: 'YYYY-MM-DD', note: 'When this revision takes effect.' },
  { key: 'revisionEffectiveTo', label: 'Effective To', example: '', allowed: 'YYYY-MM-DD', note: 'Leave blank for open-ended.' },
  { key: 'productionLine', label: 'Production Line', example: 'Line 01', note: 'The organization unit it normally runs on, by name or code. Must already exist in Organization Structure.' },
  { key: 'productionStrategy', label: 'Production Strategy', example: 'Make to Stock', allowed: PRODUCTION_STRATEGIES.join(', '), note: 'Made ahead of demand, or against an order.' },
  { key: 'productionMode', label: 'Production Mode', example: 'Batch', allowed: PRODUCTION_MODES.join(', '), note: 'How the line runs it.' },
  ...SWITCHES.map((s) => ({
    key: s.key,
    label: s.label,
    example: 'No',
    allowed: 'Yes / No',
    note: 'Blank means No.',
  })),
  { key: 'status', label: 'Status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
];

export const PRODUCT_IMPORT_STEPS: readonly string[] = [
  'Open the "Products" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real product.',
  'Make sure every Category, Group, Family, Base UOM and Production Line you name already exists. Import those lists first if they do not — there are separate Import buttons on each tab.',
  'Enter one product per row. Columns marked Required must have a value; the rest may be left blank.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Product Master, click Import Product and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
];

export const PRODUCT_IMPORT_TIPS: readonly string[] = [
  'Import the classification lists first. Each of the Category, Group, Family and Attributes tabs has its own Import button.',
  'Base UOM is entered once, here. The product’s Base assignment in the UoM module is created from it.',
  'Variants, specifications, packaging and customer mappings are NOT imported — each is a list, and one row cannot hold a list. Add them on the product form afterwards.',
  'A product that already has variants keeps them when it is updated; only the columns in this file change.',
  'Yes/No columns also accept Y, N, TRUE, FALSE, 1 and 0.',
  'Only the Products sheet is read. You can leave the Instructions sheet in the file.',
];

export interface ProductImportRequest {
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

function date(v: unknown): Date | null | undefined {
  const s = str(v);
  if (!s) return null;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  const d = dmy ? new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1])) : new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

@Injectable()
export class ProductImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: ProductImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    const [categories, groups, families, units, orgUnits, existing] = await Promise.all([
      this.prisma.productCategory.findMany({ select: { id: true, categoryCode: true, categoryName: true } }),
      this.prisma.productGroup.findMany({ select: { id: true, groupCode: true, groupName: true } }),
      this.prisma.productFamily.findMany({ select: { id: true, familyCode: true, familyName: true } }),
      this.prisma.unitOfMeasure.findMany({ select: { id: true, uomCode: true, symbol: true, name: true, status: true } }),
      this.prisma.organizationUnit.findMany({ select: { id: true, unitCode: true, unitName: true } }),
      this.prisma.product.findMany({ select: { id: true, productCode: true } }),
    ]);

    const index = <T extends Record<string, any>>(list: T[], ...fields: string[]) => {
      const m = new Map<string, T>();
      for (const row of list) for (const f of fields) m.set(key(String(row[f])), row);
      return m;
    };
    const categoryBy = index(categories, 'categoryCode', 'categoryName');
    const groupBy = index(groups, 'groupCode', 'groupName');
    const familyBy = index(families, 'familyCode', 'familyName');
    const unitBy = index(units, 'symbol', 'uomCode', 'name');
    const orgBy = index(orgUnits, 'unitCode', 'unitName');
    const existingBy = new Map(existing.map((p) => [key(p.productCode), p]));

    const results: RowResult[] = [];
    const prepared: { code: string; update: boolean; data: Record<string, unknown>; baseUom: string }[] = [];
    const seen = new Set<string>();

    rows.forEach((raw, i) => {
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.productCode);
      const codeKey = key(code);

      if (!code) messages.push('Product Code is required.');
      if (!str(raw.productName)) messages.push('Product Name is required.');
      if (codeKey && seen.has(codeKey)) messages.push('This Product Code appears more than once in the file.');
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

      const categoryId = resolve('Product Category', str(raw.category), categoryBy, 'Product Category');
      const groupId = resolve('Product Group', str(raw.group), groupBy, 'Product Group');
      const familyId = resolve('Product Family', str(raw.family), familyBy, 'Product Family');

      const pickOne = (label: string, value: string, allowed: readonly string[], required = false) => {
        if (!value) {
          if (required) messages.push(`${label} is required.`);
          return null;
        }
        const hit = allowed.find((a) => key(a) === key(value));
        if (!hit) messages.push(`${label} "${value}" is not one of ${allowed.join(', ')}.`);
        return hit ?? null;
      };
      const productType = pickOne('Product Type', str(raw.productType), PRODUCT_TYPES, true);
      const approvalStatus = pickOne('Approval Status', str(raw.approvalStatus), APPROVAL_STATUSES);
      const productionStrategy = pickOne('Production Strategy', str(raw.productionStrategy), PRODUCTION_STRATEGIES);
      const productionMode = pickOne('Production Mode', str(raw.productionMode), PRODUCTION_MODES);

      const baseRaw = str(raw.baseUom);
      let baseUom = '';
      if (!baseRaw) messages.push('Base UOM is required.');
      else {
        const unit = unitBy.get(key(baseRaw));
        if (!unit) messages.push(`Base UOM "${baseRaw}" was not found in Unit of Measurement.`);
        else if (unit.status !== 'Active') messages.push(`Base UOM "${baseRaw}" is inactive.`);
        else baseUom = unit.symbol;
      }

      let defaultOrgUnitId: number | null = null;
      const lineRaw = str(raw.productionLine);
      if (lineRaw) {
        const hit = orgBy.get(key(lineRaw));
        if (!hit) messages.push(`Production Line "${lineRaw}" was not found in Organization Structure.`);
        else defaultOrgUnitId = hit.id;
      }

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
          productCode: code,
          productName: str(raw.productName),
          categoryId,
          groupId,
          familyId,
          productType,
          baseUom,
          revision: str(raw.revision) || null,
          revisionDescription: str(raw.revisionDescription) || null,
          approvalStatus,
          revisionEffectiveFrom: dates.revisionEffectiveFrom,
          revisionEffectiveTo: dates.revisionEffectiveTo,
          defaultOrgUnitId,
          productionStrategy,
          productionMode,
          status,
          ...flags,
        },
      });

      results.push({
        line,
        code,
        outcome: alreadyThere ? 'update' : 'create',
        // Worth saying: an update leaves the product's own lists alone.
        messages: alreadyThere ? ['Existing product — will be updated; its variants and specifications are left alone.'] : [],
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
        const product = p.update
          ? await tx.product.update({ where: { productCode: p.code }, data: p.data as never })
          : await tx.product.create({ data: p.data as never });

        // Derived exactly as the product form derives it, so an imported
        // product is indistinguishable from one entered by hand.
        const unit = unitBy.get(key(p.baseUom));
        if (!unit) continue;
        await tx.uomAssignment.deleteMany({
          where: { entityType: 'Product', entityId: product.id, isDefault: true },
        });
        await tx.uomAssignment.create({
          data: {
            entityType: 'Product',
            entityId: product.id,
            entityName: product.productName,
            uomId: unit.id,
            usageType: 'Production Output',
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
