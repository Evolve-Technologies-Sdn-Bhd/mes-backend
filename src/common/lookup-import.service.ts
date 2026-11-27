import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ImportColumn, buildImportTemplate } from './import-template';

// A reusable importer for the simple lookup tables — material and product
// categories, groups, types, families, attributes.
//
// They are all the same shape: a unique code, a name, a status, and sometimes
// one or two extras. Writing seven near-identical services would mean seven
// places to fix the next time a rule changes, so the differences are declared
// as a spec and the behaviour lives here once.
//
// The two-phase contract is the same as every other importer: `commit: false`
// validates and reports, `commit: true` writes in one transaction, and a file
// with any bad row imports nothing.

export type LookupFieldKind = 'text' | 'status' | 'enum' | 'uom';

export interface LookupField extends ImportColumn {
  // How the value is checked and converted. Defaults to plain text.
  kind?: LookupFieldKind;
  // For `enum`: the values allowed, matched case-insensitively.
  values?: readonly string[];
  // The model column, when it differs from the spreadsheet column — a `uom`
  // field is typed as a symbol but stored as `uomId`.
  field?: string;
  // Unique across the whole table, like the code. A name usually is not, but a
  // symbol is.
  unique?: boolean;
}

export interface LookupImportSpec {
  // The Prisma delegate, e.g. 'materialCategory'.
  model: string;
  // How the records are named in messages, e.g. 'material category'.
  noun: string;
  // The spreadsheet column that identifies a row.
  codeKey: string;
  fields: readonly LookupField[];
  title: string;
  sheetName: string;
  // Anything worth saying beyond the generic advice.
  tips?: readonly string[];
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

export interface LookupImportRequest {
  rows: Record<string, unknown>[];
  commit?: boolean;
  onExisting?: 'skip' | 'update';
}

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const key = (s: string) => s.trim().toLowerCase();

export function lookupSteps(spec: LookupImportSpec): readonly string[] {
  return [
    `Open the "${spec.sheetName}" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.`,
    'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real record.',
    'Enter one record per row. Columns marked Required must have a value; the rest may be left blank.',
    'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
    'Click Import on the tab you are filling and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
    'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
  ];
}

export function lookupTips(spec: LookupImportSpec): readonly string[] {
  return [
    `A code already in the list is skipped by default, so a corrected file can be re-imported safely.`,
    'Switch the mode to update if you mean to change records that are already there.',
    'Status accepts Active or Inactive; blank means Active.',
    ...(spec.tips ?? []),
    `Only the ${spec.sheetName} sheet is read. You can leave the Instructions sheet in the file.`,
  ];
}

export function lookupTemplate(spec: LookupImportSpec): Buffer {
  return buildImportTemplate({
    title: spec.title,
    sheetName: spec.sheetName,
    columns: spec.fields,
    steps: lookupSteps(spec),
    tips: lookupTips(spec),
  });
}

export function lookupGuide(spec: LookupImportSpec) {
  return { columns: spec.fields, steps: lookupSteps(spec), tips: lookupTips(spec) };
}

@Injectable()
export class LookupImportService {
  constructor(private prisma: PrismaService) {}

  async run(spec: LookupImportSpec, req: LookupImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    // `any` because the delegate is chosen at runtime; the spec is what keeps
    // the field names honest.
    const delegate = (this.prisma as unknown as Record<string, any>)[spec.model];
    const codeField = spec.fields.find((f) => f.key === spec.codeKey)?.field ?? spec.codeKey;

    const needsUnits = spec.fields.some((f) => f.kind === 'uom');
    const [existing, units] = await Promise.all([
      delegate.findMany(),
      needsUnits
        ? this.prisma.unitOfMeasure.findMany({ select: { id: true, uomCode: true, symbol: true, name: true } })
        : Promise.resolve([] as { id: number; uomCode: string; symbol: string; name: string }[]),
    ]);

    const unitBy = new Map<string, number>();
    for (const u of units) {
      unitBy.set(key(u.symbol), u.id);
      unitBy.set(key(u.uomCode), u.id);
      unitBy.set(key(u.name), u.id);
    }

    const existingByCode = new Map<string, any>(
      existing.map((r: any) => [key(String(r[codeField])), r]),
    );
    // Other columns that have to be unique across the table, e.g. a symbol.
    const uniqueFields = spec.fields.filter((f) => f.unique && f.key !== spec.codeKey);
    const existingByUnique = new Map<string, Map<string, any>>();
    for (const f of uniqueFields) {
      const col = f.field ?? f.key;
      existingByUnique.set(
        f.key,
        new Map(existing.map((r: any) => [key(String(r[col] ?? '')), r])),
      );
    }

    const results: RowResult[] = [];
    const prepared: { code: string; update: boolean; data: Record<string, unknown> }[] = [];
    const seenCode = new Set<string>();
    const seenUnique = new Map<string, Set<string>>(uniqueFields.map((f) => [f.key, new Set()]));

    rows.forEach((raw, i) => {
      // +2: the header is line 1, so the first data row is line 2.
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw[spec.codeKey]);
      const codeKey = key(code);
      const data: Record<string, unknown> = {};

      if (!code) messages.push(`${spec.fields.find((f) => f.key === spec.codeKey)?.label ?? 'Code'} is required.`);
      if (codeKey && seenCode.has(codeKey)) messages.push('This code appears more than once in the file.');
      if (codeKey) seenCode.add(codeKey);

      const existingRow = codeKey ? existingByCode.get(codeKey) : undefined;

      for (const f of spec.fields) {
        const value = str(raw[f.key]);
        const col = f.field ?? f.key;

        if (f.required && !value) {
          if (f.key !== spec.codeKey) messages.push(`${f.label} is required.`);
          continue;
        }

        // Uniqueness beyond the code: a clash may be with a different record
        // than the one this row's code matches.
        if (f.unique && f.key !== spec.codeKey && value) {
          const clash = existingByUnique.get(f.key)?.get(key(value));
          if (clash && clash.id !== existingRow?.id) {
            messages.push(`${f.label} "${value}" is already used by ${clash[codeField]}.`);
          }
          const seen = seenUnique.get(f.key)!;
          if (seen.has(key(value))) messages.push(`${f.label} "${value}" appears more than once in the file.`);
          seen.add(key(value));
        }

        switch (f.kind) {
          case 'status': {
            if (!value) data[col] = 'Active';
            else if (key(value) === 'active') data[col] = 'Active';
            else if (key(value) === 'inactive') data[col] = 'Inactive';
            else messages.push(`${f.label} "${value}" should be Active or Inactive.`);
            break;
          }
          case 'enum': {
            if (!value) {
              data[col] = null;
              break;
            }
            const hit = f.values?.find((v) => key(v) === key(value));
            if (!hit) messages.push(`${f.label} "${value}" is not one of ${(f.values ?? []).join(', ')}.`);
            else data[col] = hit;
            break;
          }
          case 'uom': {
            if (!value) {
              data[col] = null;
              break;
            }
            const id = unitBy.get(key(value));
            if (id == null) {
              messages.push(`${f.label} "${value}" was not found in Unit of Measurement. Use a symbol, code or name.`);
            } else data[col] = id;
            break;
          }
          default:
            data[col] = value || null;
        }
      }

      // The code column is never nulled by the loop above.
      data[codeField] = code;

      if (messages.length) {
        results.push({ line, code, outcome: 'error', messages });
        return;
      }

      if (existingRow && onExisting === 'skip') {
        results.push({ line, code, outcome: 'skip', messages: ['Already in the list — left as it is.'] });
        return;
      }

      prepared.push({ code, update: !!existingRow, data });
      results.push({
        line,
        code,
        outcome: existingRow ? 'update' : 'create',
        messages: existingRow ? [`Existing ${spec.noun} — will be updated.`] : [],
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
      const d = (tx as unknown as Record<string, any>)[spec.model];
      for (const p of prepared) {
        if (p.update) await d.update({ where: { [codeField]: p.code }, data: p.data });
        else await d.create({ data: p.data });
      }
    });

    report.committed = true;
    return report;
  }
}
