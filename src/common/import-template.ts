import { buildWorkbook, SheetSpec } from './xlsx';

// The downloadable import template: a workbook with an Instructions sheet and
// a data sheet, built from whatever column list the importer actually accepts.
//
// Shared by every importer so the tutorial cannot end up describing columns one
// of them no longer takes — the failure mode that makes most template documents
// worse than useless within a release or two.

export interface ImportColumn {
  key: string;
  label: string;
  required?: boolean;
  example?: string;
  allowed?: string;
  note?: string;
}

export interface TemplateSpec {
  // "How to import equipment" / "How to import units of measurement".
  title: string;
  // The tab the data goes on, e.g. "Equipment" or "Units".
  sheetName: string;
  columns: readonly ImportColumn[];
  steps: readonly string[];
  tips: readonly string[];
}

function instructionsSheet(spec: TemplateSpec): SheetSpec {
  const rows: string[][] = [];
  const bold: number[] = [];
  const heading = (text: string) => {
    bold.push(rows.length);
    rows.push([text]);
  };

  heading(spec.title);
  rows.push([]);
  rows.push(['Follow these steps in order. Nothing is saved until you confirm the preview.']);
  rows.push([]);

  heading('Steps');
  spec.steps.forEach((s, i) => rows.push([`${i + 1}.`, s]));
  rows.push([]);

  heading('Columns');
  rows.push([]);
  bold.push(rows.length);
  rows.push(['Column', 'Required?', 'Allowed values', 'Example', 'What it means']);
  for (const c of spec.columns) {
    rows.push([
      c.label,
      c.required ? 'Required' : 'Optional',
      c.allowed ?? 'Free text',
      String(c.example ?? ''),
      c.note ?? '',
    ]);
  }
  rows.push([]);

  heading('Worth knowing');
  spec.tips.forEach((t) => rows.push(['•', t]));
  rows.push([]);

  heading('If something goes wrong');
  rows.push([
    '',
    'The preview names the spreadsheet line number of every problem row and says what is wrong with it. Fix those lines and import the file again — a file with errors changes nothing, so you cannot end up half-imported.',
  ]);

  return {
    name: 'Instructions',
    // The last column carries sentences, so it gets the room.
    widths: [22, 14, 30, 22, 95],
    rows,
    boldRows: bold,
  };
}

function dataSheet(spec: TemplateSpec): SheetSpec {
  return {
    name: spec.sheetName,
    widths: spec.columns.map((c) => Math.max(14, Math.min(28, c.label.length + 4))),
    rows: [
      spec.columns.map((c) => c.label),
      // One worked example. The Instructions sheet says to delete it, and the
      // importer would otherwise create a record from it.
      spec.columns.map((c) => String(c.example ?? '')),
    ],
    boldRows: [0],
  };
}

export function buildImportTemplate(spec: TemplateSpec): Buffer {
  // Instructions first so the workbook opens on the tutorial, not on a blank
  // grid the person has to work out for themselves.
  return buildWorkbook([instructionsSheet(spec), dataSheet(spec)]);
}
