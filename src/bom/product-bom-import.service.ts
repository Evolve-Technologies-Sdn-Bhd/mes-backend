import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { ProductBomService } from './product-bom.service';
import { buildImportTemplate, type ImportColumn } from '../common/import-template';
import { BOM_TYPES, LIFECYCLE_STATUSES, REVISION_STATUSES, APPROVAL_STATUSES } from './product-bom.options';

// Importing the BOM List — the headers and their current revision. Components
// are not on this sheet: a BOM has many of them and a flat row cannot carry a
// list, so they are added in the wizard or on the BOM Structure tab.
//
// Two passes, same as every other importer here: `commit: false` validates and
// reports, `commit: true` writes. Nothing is written unless every row is clean,
// so a file is never half-imported.

export const IMPORT_COLUMNS: readonly ImportColumn[] = [
  { key: 'bomCode', label: 'BOM Code', required: true, example: 'BOM-AXL-001', note: 'Identifies the row. A code already in the register is skipped or updated, as you choose.' },
  { key: 'bomName', label: 'BOM Name', required: true, example: 'Automotive Axle Assembly' },
  { key: 'productCode', label: 'Product Code', required: true, example: 'PROD001', note: 'Must already exist in the Product Master.' },
  { key: 'bomType', label: 'BOM Type', required: true, example: 'Manufacturing', allowed: BOM_TYPES.join(' / ') },
  { key: 'lifecycleStatus', label: 'Lifecycle Status', example: 'Active', allowed: LIFECYCLE_STATUSES.join(' / '), note: 'Defaults to Draft.' },
  { key: 'description', label: 'Description', example: 'Axle shaft assembly for the JB plant.' },
  { key: 'revisionNo', label: 'Revision No.', required: true, example: 'Rev 04' },
  { key: 'baseQuantity', label: 'Base Quantity', example: '1', note: 'What the component quantities are stated per. Defaults to 1.' },
  { key: 'baseUom', label: 'Base UOM', required: true, example: 'pcs', note: 'The unit symbol, as it appears in the UOM register.' },
  { key: 'plantCode', label: 'Plant Code', example: 'PLT-A', note: 'The organization unit code of the plant.' },
  { key: 'revisionStatus', label: 'Revision Status', example: 'Released', allowed: REVISION_STATUSES.join(' / '), note: 'Defaults to Draft.' },
  { key: 'approvalStatus', label: 'Approval', example: 'Approved', allowed: APPROVAL_STATUSES.join(' / '), note: 'Defaults to Pending.' },
  { key: 'effectiveFrom', label: 'Effective From', required: true, example: '01/08/2026', note: 'DD/MM/YYYY, or a real date cell.' },
  { key: 'effectiveTo', label: 'Effective To', example: '', note: 'Leave empty for open-ended.' },
  { key: 'revisionDescription', label: 'Revision Description', example: 'Lubricant changed to the high-temperature grade.' },
];

const IMPORT_STEPS: readonly string[] = [
  'Download this template and fill in the BOM sheet. Keep the header row exactly as it is.',
  'One row per BOM. The row carries the BOM and its current revision together.',
  'Product Code, Base UOM and Plant Code must already exist — the import does not create them.',
  'Save the file, then drop it on the Import BOM List dialog.',
  'Check the preview. Every row has to be clean before the Import button turns on.',
  'Confirm. Nothing is written until you do.',
];

const IMPORT_TIPS: readonly string[] = [
  'Components are not on this sheet. Import the BOM headers here, then add components in the Add BOM form or on the BOM Structure tab.',
  'A BOM Code already in the register is skipped by default, so a corrected file can be re-imported safely.',
  'Dates are read as DD/MM/YYYY. A date cell formatted by Excel works too.',
  'A Disassembly BOM cannot carry scrap rules and a Manufacturing BOM cannot carry recovery rules — that is set by BOM Type.',
];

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

export interface ImportRequest {
  rows: Record<string, unknown>[];
  commit?: boolean;
  onExisting?: 'skip' | 'update';
}

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const key = (s: string) => s.trim().toLowerCase();

// DD/MM/YYYY, YYYY-MM-DD, or what a spreadsheet hands over as a real date.
// Built at UTC midnight: a local-midnight Date shifts a day west of Greenwich
// and the stored date comes out one short.
function parseDate(v: unknown): Date | null | undefined {
  if (v == null || str(v) === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  }
  const s = str(v);
  let m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return undefined; // unparseable, which is an error rather than an empty date
}

@Injectable()
export class ProductBomImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly boms: ProductBomService,
  ) {}

  columns() {
    return { columns: IMPORT_COLUMNS, steps: IMPORT_STEPS, tips: IMPORT_TIPS };
  }

  template() {
    return buildImportTemplate({
      title: 'How to import bills of material',
      sheetName: 'BOM',
      columns: IMPORT_COLUMNS,
      steps: IMPORT_STEPS,
      tips: IMPORT_TIPS,
    });
  }

  async run(req: ImportRequest): Promise<ImportReport> {
    const incoming = Array.isArray(req.rows) ? req.rows : [];
    const onExisting = req.onExisting ?? 'skip';

    const [existing, products, uoms, units] = await Promise.all([
      this.prisma.productBom.findMany({ select: { id: true, bomCode: true } }),
      this.prisma.product.findMany({ select: { id: true, productCode: true } }),
      this.prisma.unitOfMeasure.findMany({ select: { id: true, symbol: true, uomCode: true } }),
      this.prisma.organizationUnit.findMany({ select: { id: true, unitCode: true } }),
    ]);

    const byCode = new Map(existing.map((b) => [key(b.bomCode), b]));
    const productBy = new Map(products.map((p) => [key(p.productCode), p.id]));
    const uomBy = new Map<string, number>();
    for (const u of uoms) {
      uomBy.set(key(u.symbol), u.id);
      if (u.uomCode) uomBy.set(key(u.uomCode), u.id);
    }
    const unitBy = new Map(units.map((u) => [key(u.unitCode), u.id]));

    const results: RowResult[] = [];
    const prepared: { row: Record<string, unknown>; data: any; existingId?: number }[] = [];
    const seen = new Set<string>();

    incoming.forEach((row, i) => {
      const line = i + 2; // header is line 1
      const messages: string[] = [];
      const bomCode = str(row.bomCode);
      const push = (m: string) => messages.push(m);

      if (!bomCode) {
        results.push({ line, code: '', outcome: 'error', messages: ['BOM Code is required.'] });
        return;
      }
      // A file that names the same BOM twice would have the second silently win.
      if (seen.has(key(bomCode))) {
        results.push({ line, code: bomCode, outcome: 'error', messages: ['This BOM Code appears earlier in the file.'] });
        return;
      }
      seen.add(key(bomCode));

      const bomName = str(row.bomName);
      if (!bomName) push('BOM Name is required.');

      const productCode = str(row.productCode);
      const productId = productCode ? productBy.get(key(productCode)) : undefined;
      if (!productCode) push('Product Code is required.');
      else if (productId === undefined) push(`No product with the code "${productCode}".`);

      const bomType = str(row.bomType);
      if (!bomType) push('BOM Type is required.');
      else if (!BOM_TYPES.includes(bomType as never)) {
        push(`BOM Type has to be one of: ${BOM_TYPES.join(', ')}.`);
      }

      const lifecycleStatus = str(row.lifecycleStatus) || 'Draft';
      if (!LIFECYCLE_STATUSES.includes(lifecycleStatus as never)) {
        push(`Lifecycle Status has to be one of: ${LIFECYCLE_STATUSES.join(', ')}.`);
      }

      const revisionNo = str(row.revisionNo);
      if (!revisionNo) push('Revision No. is required.');

      const baseUom = str(row.baseUom);
      const baseUomId = baseUom ? uomBy.get(key(baseUom)) : undefined;
      if (!baseUom) push('Base UOM is required.');
      else if (baseUomId === undefined) push(`No unit of measurement called "${baseUom}".`);

      const plantCode = str(row.plantCode);
      const plantId = plantCode ? unitBy.get(key(plantCode)) : null;
      if (plantCode && plantId === undefined) push(`No organization unit with the code "${plantCode}".`);

      const baseQtyRaw = str(row.baseQuantity);
      const baseQuantity = baseQtyRaw === '' ? 1 : Number(baseQtyRaw);
      if (!Number.isFinite(baseQuantity) || baseQuantity <= 0) {
        push('Base Quantity has to be a number greater than zero.');
      }

      const revisionStatus = str(row.revisionStatus) || 'Draft';
      if (!REVISION_STATUSES.includes(revisionStatus as never)) {
        push(`Revision Status has to be one of: ${REVISION_STATUSES.join(', ')}.`);
      }
      const approvalStatus = str(row.approvalStatus) || 'Pending';
      if (!APPROVAL_STATUSES.includes(approvalStatus as never)) {
        push(`Approval has to be one of: ${APPROVAL_STATUSES.join(', ')}.`);
      }

      const effectiveFrom = parseDate(row.effectiveFrom);
      if (effectiveFrom === undefined) push('Effective From is not a date I can read. Use DD/MM/YYYY.');
      else if (effectiveFrom === null) push('Effective From is required.');
      const effectiveTo = parseDate(row.effectiveTo);
      if (effectiveTo === undefined) push('Effective To is not a date I can read. Use DD/MM/YYYY.');

      if (effectiveFrom && effectiveTo && effectiveTo < effectiveFrom) {
        push('Effective To is before Effective From.');
      }

      if (messages.length) {
        results.push({ line, code: bomCode, outcome: 'error', messages });
        return;
      }

      const hit = byCode.get(key(bomCode));
      if (hit && onExisting === 'skip') {
        results.push({ line, code: bomCode, outcome: 'skip', messages: ['Already in the register — left alone.'] });
        return;
      }

      prepared.push({
        row,
        existingId: hit?.id,
        data: {
          bomCode,
          bomName,
          productId,
          description: str(row.description) || null,
          bomType,
          lifecycleStatus,
          revisionNo,
          baseQuantity,
          baseUomId,
          plantId: plantId ?? null,
          revisionStatus,
          approvalStatus,
          effectiveFrom,
          effectiveTo: effectiveTo ?? null,
          revisionDescription: str(row.revisionDescription) || null,
        },
      });
      results.push({
        line,
        code: bomCode,
        outcome: hit ? 'update' : 'create',
        messages: hit ? ['Existing BOM — will be updated.'] : [],
      });
    });

    const report: ImportReport = {
      committed: false,
      total: incoming.length,
      created: results.filter((r) => r.outcome === 'create').length,
      updated: results.filter((r) => r.outcome === 'update').length,
      skipped: results.filter((r) => r.outcome === 'skip').length,
      errored: results.filter((r) => r.outcome === 'error').length,
      rows: results,
    };

    // A file with any bad row is not written at all — half an import is harder
    // to unpick than none.
    if (!req.commit || report.errored > 0 || !prepared.length) return report;

    for (const p of prepared) {
      // Dates go through as the Date objects parsed above; the service's own
      // `toDate` passes a Date straight through.
      if (p.existingId) await this.boms.update(p.existingId, p.data);
      else await this.boms.create(p.data);
    }
    report.committed = true;
    return report;
  }
}
