import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { PartnerClassType } from '@prisma/client';
import { ImportColumn } from '../common/import-template';

// Bulk import for Business Partner.
//
// Same two-phase shape as the other importers: `commit: false` validates and
// reports without writing, `commit: true` writes in one transaction, and a file
// with any bad row imports nothing.
//
// What makes this one different is that a partner can be SEVERAL things at
// once. A spreadsheet has one row per partner, so the classes arrive as a
// comma-separated list — "Supplier, Customer" — and become the partner's class
// rows. The supplier-side and customer-side columns then only make sense if the
// matching class is held, which is what most of the validation below is about.

export interface PartnerImportRow {
  partnerCode?: string;
  partnerName?: string;
  classes?: string;
  partnerCategory?: string;
  registrationNo?: string;
  taxNumber?: string;
  websiteUrl?: string;
  primaryContact?: string;
  phone?: string;
  email?: string;
  address?: string;
  country?: string;
  status?: string;
  remarks?: string;
  supplierType?: string;
  leadTimeDays?: string | number;
  preferred?: string | boolean;
  supplierRemarks?: string;
  customerType?: string;
  priorityLevel?: string;
  preferredCustomer?: string | boolean;
  deliveryRequirement?: string;
  customerRemarks?: string;
  processCapability?: string;
}

export interface PartnerImportRequest {
  rows: PartnerImportRow[];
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

// The enum stores ServiceProvider but people write "Service Provider".
const CLASS_ALIASES: Record<string, PartnerClassType> = {
  supplier: 'Supplier',
  customer: 'Customer',
  subcontractor: 'Subcontractor',
  serviceprovider: 'ServiceProvider',
  'service provider': 'ServiceProvider',
  manufacturer: 'Manufacturer',
};
const CLASS_NAMES = 'Supplier, Customer, Subcontractor, Service Provider, Manufacturer';

const PRIORITY_LEVELS = ['Low', 'Medium', 'High', 'Critical'];

export const PARTNER_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: 'partnerCode',
    label: 'Partner Code',
    required: true,
    example: 'SUP010',
    note: 'Your own unique code. A code already in the register is skipped, so a corrected file can be re-imported safely.',
  },
  { key: 'partnerName', label: 'Partner Name', required: true, example: 'Precision Metals Sdn Bhd', note: 'The registered or trading name.' },
  {
    key: 'classes',
    label: 'Classes',
    required: true,
    example: 'Supplier, Subcontractor',
    allowed: CLASS_NAMES,
    note: 'What the partner IS to you. Separate several with commas — one partner can be a supplier and a customer at once. At least one is required.',
  },
  {
    key: 'partnerCategory',
    label: 'Partner Category',
    example: '',
    note: 'By name or code. A category belongs to one class, so it must be a class you named above.',
  },
  { key: 'registrationNo', label: 'Registration No', example: '202401012345', note: 'Company registration number.' },
  { key: 'taxNumber', label: 'Tax Number', example: '', note: 'SST / GST / TIN, depending on the country.' },
  { key: 'websiteUrl', label: 'Website', example: '', note: 'Optional.' },
  { key: 'primaryContact', label: 'Primary Contact', example: 'Siti Aminah', note: 'The main person to speak to.' },
  { key: 'phone', label: 'Phone', example: '+60 3 1234 5678', note: 'Optional.' },
  { key: 'email', label: 'Email', example: 'sales@precisionmetals.my', note: 'Must look like an email address if given.' },
  { key: 'address', label: 'Address', example: '', note: 'The main address as one line.' },
  { key: 'country', label: 'Country', example: 'Malaysia', note: 'Optional.' },
  { key: 'status', label: 'Status', example: 'Active', allowed: 'Active / Inactive', note: 'Blank means Active.' },
  { key: 'remarks', label: 'Remarks', example: '', note: 'Notes that apply whatever classes the partner holds.' },

  {
    key: 'supplierType',
    label: 'Supplier Type',
    example: 'Raw Material',
    note: 'SUPPLIER ONLY. Leave blank unless the partner is a supplier.',
  },
  {
    key: 'leadTimeDays',
    label: 'Default Lead Time (days)',
    example: '14',
    allowed: 'Whole number',
    note: 'SUPPLIER ONLY. The default a material inherits when it sets no lead time of its own.',
  },
  { key: 'preferred', label: 'Preferred Supplier', example: 'No', allowed: 'Yes / No', note: 'SUPPLIER ONLY. Shortlisted first when there is a choice.' },
  { key: 'supplierRemarks', label: 'Supplier Remarks', example: '', note: 'SUPPLIER ONLY. Notes about buying from them.' },

  {
    key: 'customerType',
    label: 'Customer Type',
    example: '',
    note: 'CUSTOMER ONLY. Leave blank unless the partner is a customer.',
  },
  {
    key: 'priorityLevel',
    label: 'Priority Level',
    example: '',
    allowed: PRIORITY_LEVELS.join(', '),
    note: 'CUSTOMER ONLY.',
  },
  { key: 'preferredCustomer', label: 'Preferred Customer', example: 'No', allowed: 'Yes / No', note: 'CUSTOMER ONLY.' },
  { key: 'deliveryRequirement', label: 'Delivery Requirement', example: '', note: 'CUSTOMER ONLY. Anything they insist on at delivery.' },
  { key: 'customerRemarks', label: 'Customer Remarks', example: '', note: 'CUSTOMER ONLY. Notes about selling to them.' },

  {
    key: 'processCapability',
    label: 'Process Capability',
    example: '',
    note: 'SUBCONTRACTOR / SERVICE PROVIDER ONLY. What they can actually do for you.',
  },
];

export const PARTNER_IMPORT_STEPS: readonly string[] = [
  'Open the "Partners" sheet in this workbook. Row 1 is the column headers — do not rename, delete or reorder them.',
  'Row 2 is a filled-in example so you can see the shape expected. Delete that row before you import, or it will be imported as a real partner.',
  'Put one partner per row. In Classes, list everything the partner is to you, separated by commas — a company you both buy from and sell to is one row, not two.',
  'Only fill the supplier columns for a partner whose Classes include Supplier, and the customer columns for one that includes Customer. A value with no matching class is refused rather than stored where nothing will show it.',
  'Save the workbook. There is no need to convert it — the importer reads this .xlsx as it is, and a CSV too if you prefer one.',
  'In Business Partner Master, click Import Business Partner and drop the file in. You will see a preview of exactly what will happen before anything is saved.',
  'If any row has an error, NOTHING is imported — fix the rows listed in the preview and drop the file in again.',
];

export const PARTNER_IMPORT_TIPS: readonly string[] = [
  'One partner, one row. Classes is what lets a single company be a supplier and a customer at the same time.',
  'A Partner Category belongs to exactly one class, so the category you name has to be one of the classes on that row.',
  'Contacts, addresses and delivery routes are not imported — they are lists, and one row cannot hold them. Add them on the partner form afterwards.',
  'Materials and products are not imported here either. A material names its supplier, and a product names its customers.',
  'Yes/No columns also accept Y, N, TRUE, FALSE, 1 and 0.',
  'Only the Partners sheet is read. You can leave the Instructions sheet in the file.',
];

const str = (v: unknown) => (v == null ? '' : String(v).trim());

function bool(v: unknown): boolean | null {
  const s = str(v).toLowerCase();
  if (!s) return null;
  if (['yes', 'y', 'true', '1'].includes(s)) return true;
  if (['no', 'n', 'false', '0'].includes(s)) return false;
  return null;
}

@Injectable()
export class PartnerImportService {
  constructor(private prisma: PrismaService) {}

  async run(req: PartnerImportRequest): Promise<ImportReport> {
    const rows = req.rows ?? [];
    const onExisting = req.onExisting ?? 'skip';

    const [categories, existing] = await Promise.all([
      this.prisma.partnerCategory.findMany({
        select: { id: true, categoryCode: true, categoryName: true, appliesTo: true },
      }),
      this.prisma.businessPartner.findMany({ select: { id: true, partnerCode: true } }),
    ]);

    const key = (s: string) => s.trim().toLowerCase();
    const categoryBy = new Map<string, (typeof categories)[number]>();
    for (const c of categories) {
      categoryBy.set(key(c.categoryCode), c);
      categoryBy.set(key(c.categoryName), c);
    }
    const existingBy = new Map(existing.map((p) => [key(p.partnerCode), p]));

    const results: RowResult[] = [];
    const prepared: {
      code: string;
      update: boolean;
      data: Record<string, unknown>;
      classes: PartnerClassType[];
      classCategoryId: number | null;
      classCategoryFor: PartnerClassType | null;
    }[] = [];
    const seen = new Set<string>();

    rows.forEach((raw, i) => {
      // +2: the header is line 1, so the first data row is line 2.
      const line = i + 2;
      const messages: string[] = [];
      const code = str(raw.partnerCode);
      const codeKey = key(code);

      if (!code) messages.push('Partner Code is required.');
      if (!str(raw.partnerName)) messages.push('Partner Name is required.');
      if (codeKey && seen.has(codeKey)) messages.push('This Partner Code appears more than once in the file.');
      if (codeKey) seen.add(codeKey);

      // ── Classes ──
      const classesRaw = str(raw.classes);
      const classes: PartnerClassType[] = [];
      if (!classesRaw) {
        messages.push(`Classes is required — say what the partner is to you (${CLASS_NAMES}).`);
      } else {
        for (const part of classesRaw.split(/[,;/]/)) {
          const name = part.trim();
          if (!name) continue;
          const hit = CLASS_ALIASES[key(name)];
          if (!hit) messages.push(`Class "${name}" is not one of ${CLASS_NAMES}.`);
          else if (classes.includes(hit)) messages.push(`Class "${name}" is listed twice.`);
          else classes.push(hit);
        }
        if (!classes.length && !messages.some((m) => m.startsWith('Class '))) {
          messages.push('Classes is required.');
        }
      }
      const has = (c: PartnerClassType) => classes.includes(c);

      // ── Category ──
      let categoryId: number | null = null;
      let categoryFor: PartnerClassType | null = null;
      const categoryRaw = str(raw.partnerCategory);
      if (categoryRaw) {
        const cat = categoryBy.get(key(categoryRaw));
        if (!cat) {
          messages.push(`Partner Category "${categoryRaw}" was not found. Create it on the Partner Categories tab first.`);
        } else if (!has(cat.appliesTo)) {
          // A category belongs to one class, so naming it without that class is
          // a contradiction rather than a detail to sort out later.
          messages.push(
            `Partner Category "${cat.categoryName}" applies to the ${cat.appliesTo} class, which this partner does not hold.`,
          );
        } else {
          categoryId = cat.id;
          categoryFor = cat.appliesTo;
        }
      }

      // ── Side-specific columns ──
      // A supplier field on a partner with no Supplier class would be stored
      // where no screen shows it, so say so rather than hide it.
      const supplierFields = ['supplierType', 'leadTimeDays', 'preferred', 'supplierRemarks'] as const;
      if (!has('Supplier')) {
        for (const f of supplierFields) {
          if (str(raw[f])) messages.push(`${f} is set but this partner has no Supplier class.`);
        }
      }
      const customerFields = ['customerType', 'priorityLevel', 'preferredCustomer', 'deliveryRequirement', 'customerRemarks'] as const;
      if (!has('Customer')) {
        for (const f of customerFields) {
          if (str(raw[f])) messages.push(`${f} is set but this partner has no Customer class.`);
        }
      }
      if (str(raw.processCapability) && !has('Subcontractor') && !has('ServiceProvider')) {
        messages.push('processCapability is set but this partner is neither a Subcontractor nor a Service Provider.');
      }

      let leadTimeDays: number | null = null;
      const ltRaw = str(raw.leadTimeDays);
      if (ltRaw) {
        const n = Number(ltRaw);
        if (!Number.isInteger(n) || n < 0) messages.push(`Default Lead Time "${ltRaw}" must be a whole number of days.`);
        else leadTimeDays = n;
      }

      const priority = str(raw.priorityLevel);
      let priorityLevel: string | null = null;
      if (priority) {
        const hit = PRIORITY_LEVELS.find((p) => key(p) === key(priority));
        if (!hit) messages.push(`Priority Level "${priority}" is not one of ${PRIORITY_LEVELS.join(', ')}.`);
        else priorityLevel = hit;
      }

      const email = str(raw.email);
      // A light check only — anything stricter rejects addresses that work.
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        messages.push(`Email "${email}" does not look like an email address.`);
      }

      const preferred = bool(raw.preferred);
      if (preferred === null && str(raw.preferred)) messages.push('Preferred Supplier should be Yes or No.');
      const preferredCustomer = bool(raw.preferredCustomer);
      if (preferredCustomer === null && str(raw.preferredCustomer)) {
        messages.push('Preferred Customer should be Yes or No.');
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
          messages: ['Already in the register — left as it is.'],
        });
        return;
      }

      const notes: string[] = [];
      if (alreadyThere) notes.push('Existing partner — will be updated, and its classes replaced by the file.');
      notes.push(`Classes: ${classes.join(', ')}.`);

      prepared.push({
        code,
        update: alreadyThere,
        classes,
        classCategoryId: categoryId,
        classCategoryFor: categoryFor,
        data: {
          partnerCode: code,
          partnerName: str(raw.partnerName),
          categoryId,
          registrationNo: str(raw.registrationNo) || null,
          taxNumber: str(raw.taxNumber) || null,
          websiteUrl: str(raw.websiteUrl) || null,
          primaryContact: str(raw.primaryContact) || null,
          phone: str(raw.phone) || null,
          email: email || null,
          address: str(raw.address) || null,
          country: str(raw.country) || null,
          status,
          remarks: str(raw.remarks) || null,
          supplierType: has('Supplier') ? str(raw.supplierType) || null : null,
          supplierRemarks: has('Supplier') ? str(raw.supplierRemarks) || null : null,
          leadTimeDays: has('Supplier') ? leadTimeDays : null,
          preferred: has('Supplier') ? !!preferred : false,
          customerType: has('Customer') ? str(raw.customerType) || null : null,
          priorityLevel: has('Customer') ? priorityLevel : null,
          preferredCustomer: has('Customer') ? !!preferredCustomer : false,
          deliveryRequirement: has('Customer') ? str(raw.deliveryRequirement) || null : null,
          customerRemarks: has('Customer') ? str(raw.customerRemarks) || null : null,
          processCapability:
            has('Subcontractor') || has('ServiceProvider') ? str(raw.processCapability) || null : null,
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
      for (const p of prepared) {
        const partner = p.update
          ? await tx.businessPartner.update({ where: { partnerCode: p.code }, data: p.data as never })
          : await tx.businessPartner.create({ data: p.data as never });

        // The file states what the partner is, so its classes are replaced
        // rather than added to — otherwise a correction could never remove one.
        await tx.partnerClass.deleteMany({ where: { partnerId: partner.id } });
        await tx.partnerClass.createMany({
          data: p.classes.map((classType) => ({
            partnerId: partner.id,
            classType,
            // The category hangs off the one class it applies to.
            categoryId: p.classCategoryFor === classType ? p.classCategoryId : null,
            status: 'Active',
          })),
        });
      }
    });

    report.committed = true;
    return report;
  }
}
