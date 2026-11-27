import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ImportColumn } from '../common/import-template';

// Bulk import for Unit of Measurement.
//
// Same two-phase shape as the equipment importer: `commit: false` validates and
// reports without writing, `commit: true` writes the same rows in one
// transaction. A file with any bad row imports nothing.
//
// What makes this one different is the base-unit rule. Exactly one unit per
// category is the base everything else converts against, so a file that names
// two bases for one category — or that quietly steals the base from a category
// that already has one — has to say so rather than let the last row win.

export interface UomImportRow {
  uomCode?: string;
  name?: string;
  symbol?: string;
  category?: string;
  isBaseUom?: string | boolean;
  decimalPlaces?: string | number;
  minIncrement?: string | number;
  roundingRule?: string;
  description?: string;
  status?: string;
}

export interface UomImportRequest {
  rows: UomImportRow[];
  commit?: boolean;
  onExisting?: 'skip' | 'update';
}

export type RowOutcome = 'create' | 'update' | 'skip' | 'error';

export interface RowResult {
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

// Same rounding vocabulary the unit form offers, so an imported unit cannot end
// up rounding by a rule the UI has no name for.
const ROUNDING_RULES = [
  'Nearest',
  'Round Up',
  'Round Down',
  'Ceiling',
  'Floor',
  'Whole Number',
  'No Rounding',
];

export const UOM_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: 'uomCode',
    label: 'UOM Code',
    required: true,
    example: 'KG',
    note: 'Your own unique code for the unit. A code already in the register is skipped, so a corrected file can be re-imported safely.',
  },
  {
    key: 'name',
    label: 'Name',
    required: true,
    example: 'Kilogram',
    note: 'The full name. Must be unique across all units.',
  },
  {
    key: 'symbol',
    label: 'Symbol',
    required: true,
    example: 'kg',
    note: 'What appears on documents and in dropdowns. Must be unique — this is what materials and products store.',
  },
  {
    key: 'category',
    label: 'Category',
    required: true,
    example: 'Weight',
    note: 'The UOM category this unit belongs to, by NAME or CODE. It must already exist — create it on the Categories tab first.',
  },
  {
    key: 'isBaseUom',
    label: 'Base UOM',
    example: 'No',
    allowed: 'Yes / No',
    note: 'Exactly one unit per category is the base the others convert against. Marking a new base demotes the existing one, so do it deliberately.',
  },
  {
    key: 'decimalPlaces',
    label: 'Decimal Places',
    example: '2',
    allowed: '0 to 6',
    note: 'How many decimals a quantity in this unit is written to.',
  },
  {
    key: 'minIncrement',
    label: 'Minimum Increment',
    example: '',
    note: 'The smallest step the unit is issued in — 0.25 for a quarter-hour. Leave blank if any value is allowed.',
  },
  {
    key: 'roundingRule',
    label: 'Rounding Rule',
    example: 'Nearest',
    allowed: ROUNDING_RULES.join(', '),
    note: 'How a converted quantity is rounded. Blank means Nearest.',
  },
  { key: 'description', label: 'Description', example: 'SI unit of mass', note: 'Optional free text.' },
  {
    key: 'status',
    label: 'Status',
    example: 'Active',
    allowed: 'Active / Inactive',
    note: 'Blank means Active. A base unit that is in use cannot be set Inactive.',
  },
];

export const UOM_IMPORT_STEPS: readonly string[] = [
  'Open the "Units" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real unit.',
  'Make sure every Category you name already exists on the Categories tab. The importer will not create one for you, because a category carries a dimension it cannot guess.',
  'Enter one unit per row. Columns marked Required must have a value; the rest may be left blank.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Unit of Measurement, click Import UOM and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
];

export const UOM_IMPORT_TIPS: readonly string[] = [
  'Code, Name and Symbol must each be unique across every unit, not just within a category.',
  'Only one unit per category may be the base. Two rows claiming it for the same category is an error, not a race.',
  'Marking a unit as base demotes whichever unit currently holds it in that category — the preview says so before you commit.',
  'Categories are named, not numbered: type "Weight" or "CAT-WT", not an ID.',
  'Yes/No columns also accept Y, N, TRUE, FALSE, 1 and 0.',
  'Only the Units sheet is read. You can leave the Instructions sheet in the file.',
];

const str = (v: unknown) => (v == null ? '' : String(v).trim());

function bool(v: unknown): boolean | null {
  const s = str(v).toLowerCase();
  if (!s) return null;
  if (['yes', 'y', 'true', '1', 'base'].includes(s)) return true;
  if (['no', 'n', 'false', '0'].includes(s)) return false;
  return null;
}

@Injectable()
export class UomImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: UomImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    const [categories, existing] = await Promise.all([
      this.prisma.uomCategory.findMany({ select: { id: true, categoryCode: true, categoryName: true } }),
      this.prisma.unitOfMeasure.findMany({
        select: { id: true, uomCode: true, name: true, symbol: true, categoryId: true, isBaseUom: true },
      }),
    ]);

    const key = (s: string) => s.trim().toLowerCase();
    const categoryBy = new Map<string, number>();
    for (const c of categories) {
      categoryBy.set(key(c.categoryCode), c.id);
      categoryBy.set(key(c.categoryName), c.id);
    }
    const categoryName = new Map(categories.map((c) => [c.id, c.categoryName]));

    const byCode = new Map(existing.map((u) => [key(u.uomCode), u]));
    const byName = new Map(existing.map((u) => [key(u.name), u]));
    const bySymbol = new Map(existing.map((u) => [key(u.symbol), u]));
    // Which unit currently holds the base for each category, so the preview can
    // say what a new base would displace.
    const baseOf = new Map<number, (typeof existing)[number]>();
    for (const u of existing) {
      if (u.isBaseUom && u.categoryId != null) baseOf.set(u.categoryId, u);
    }

    const results: RowResult[] = [];
    const prepared: { code: string; update: boolean; data: Record<string, unknown>; makeBase: boolean; categoryId: number }[] = [];

    const seenCode = new Set<string>();
    const seenName = new Set<string>();
    const seenSymbol = new Set<string>();
    // Categories this file claims a base for, so two claims collide.
    const claimedBase = new Map<number, string>();

    rows.forEach((raw, i) => {
      // +2: the header is line 1, so the first data row is line 2.
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.uomCode);
      const name = str(raw.name);
      const symbol = str(raw.symbol);
      const codeKey = key(code);

      if (!code) messages.push('UOM Code is required.');
      if (!name) messages.push('Name is required.');
      if (!symbol) messages.push('Symbol is required.');

      if (codeKey && seenCode.has(codeKey)) messages.push('This UOM Code appears more than once in the file.');
      if (name && seenName.has(key(name))) messages.push('This Name appears more than once in the file.');
      if (symbol && seenSymbol.has(key(symbol))) messages.push('This Symbol appears more than once in the file.');
      if (codeKey) seenCode.add(codeKey);
      if (name) seenName.add(key(name));
      if (symbol) seenSymbol.add(key(symbol));

      const existingRow = codeKey ? byCode.get(codeKey) : undefined;

      // Name and symbol are unique across every unit, so a row may collide with
      // a DIFFERENT unit than the one its own code matches.
      const nameClash = name ? byName.get(key(name)) : undefined;
      if (nameClash && nameClash.id !== existingRow?.id) {
        messages.push(`Name "${name}" is already used by ${nameClash.uomCode}.`);
      }
      const symbolClash = symbol ? bySymbol.get(key(symbol)) : undefined;
      if (symbolClash && symbolClash.id !== existingRow?.id) {
        messages.push(`Symbol "${symbol}" is already used by ${symbolClash.uomCode}.`);
      }

      let categoryId: number | null = null;
      const categoryRaw = str(raw.category);
      if (!categoryRaw) messages.push('Category is required.');
      else {
        categoryId = categoryBy.get(key(categoryRaw)) ?? null;
        if (categoryId == null) {
          messages.push(
            `Category "${categoryRaw}" was not found. Create it on the Categories tab first — a category carries a dimension the importer cannot guess.`,
          );
        }
      }

      const isBase = bool(raw.isBaseUom);
      if (isBase === null && str(raw.isBaseUom)) messages.push('Base UOM should be Yes or No.');

      if (isBase && categoryId != null) {
        const already = claimedBase.get(categoryId);
        if (already) {
          messages.push(
            `${already} already claims the base unit for ${categoryName.get(categoryId)} in this file — a category has exactly one base.`,
          );
        } else {
          claimedBase.set(categoryId, code || name || symbol);
        }
      }

      let decimalPlaces: number | null = null;
      const dpRaw = str(raw.decimalPlaces);
      if (dpRaw) {
        const n = Number(dpRaw);
        if (!Number.isInteger(n) || n < 0 || n > 6) messages.push(`Decimal Places "${dpRaw}" must be a whole number from 0 to 6.`);
        else decimalPlaces = n;
      }

      let minIncrement: number | null = null;
      const miRaw = str(raw.minIncrement);
      if (miRaw) {
        const n = Number(miRaw);
        if (Number.isNaN(n) || n < 0) messages.push(`Minimum Increment "${miRaw}" must be a positive number.`);
        else minIncrement = n;
      }

      let roundingRule = 'Nearest';
      const rrRaw = str(raw.roundingRule);
      if (rrRaw) {
        const hit = ROUNDING_RULES.find((r) => key(r) === key(rrRaw));
        if (!hit) messages.push(`Rounding Rule "${rrRaw}" is not one of ${ROUNDING_RULES.join(', ')}.`);
        else roundingRule = hit;
      }

      let status = 'Active';
      const stRaw = str(raw.status);
      if (stRaw) {
        if (key(stRaw) === 'active') status = 'Active';
        else if (key(stRaw) === 'inactive') status = 'Inactive';
        else messages.push(`Status "${stRaw}" should be Active or Inactive.`);
      }

      // Switching off a base unit breaks every conversion defined against it.
      if (status === 'Inactive' && (isBase || existingRow?.isBaseUom)) {
        messages.push('A base unit cannot be set Inactive — everything in its category converts against it.');
      }

      if (messages.length) {
        results.push({ line, code, outcome: 'error', messages });
        return;
      }

      const alreadyThere = !!existingRow;
      if (alreadyThere && onExisting === 'skip') {
        results.push({
          line,
          code,
          outcome: 'skip',
          messages: ['Already in the register — left as it is.'],
        });
        return;
      }

      const notes: string[] = [];
      if (alreadyThere) notes.push('Existing unit — will be updated.');
      // Say what a new base displaces, before it happens.
      if (isBase && categoryId != null) {
        const current = baseOf.get(categoryId);
        if (current && current.uomCode.toLowerCase() !== codeKey) {
          notes.push(`Will take the base unit for ${categoryName.get(categoryId)} from ${current.uomCode}.`);
        }
      }

      prepared.push({
        code,
        update: alreadyThere,
        makeBase: !!isBase,
        categoryId: categoryId!,
        data: {
          uomCode: code,
          name,
          symbol,
          categoryId,
          isBaseUom: !!isBase,
          description: str(raw.description) || null,
          decimalPlaces: decimalPlaces ?? 2,
          minIncrement,
          roundingRule,
          status,
        },
      });

      results.push({
        line,
        code,
        outcome: alreadyThere ? 'update' : 'create',
        messages: notes,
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
        if (p.update) {
          await tx.unitOfMeasure.update({ where: { uomCode: p.code }, data: p.data as never });
        } else {
          await tx.unitOfMeasure.create({ data: p.data as never });
        }
      }

      // Demote the previous base AFTER the writes, in the same transaction, so
      // the category is never left with two bases even for an instant.
      for (const p of prepared) {
        if (!p.makeBase) continue;
        await tx.unitOfMeasure.updateMany({
          where: { categoryId: p.categoryId, isBaseUom: true, uomCode: { not: p.code } },
          data: { isBaseUom: false },
        });
      }
    });

    report.committed = true;
    return report;
  }
}
