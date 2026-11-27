import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { PartnerClassType } from '@prisma/client';

// Business Partner Master.
//
// What a partner *is* lives in `classes`, not in a column — so one company can
// be a supplier, a subcontractor and a customer at once, each with its own
// internal code and category. There is no "Both": that is simply two classes.

export interface PartnerClassDto {
  classType: PartnerClassType;
  internalCode?: string | null;
  categoryId?: number | null;
  status?: string;
}

export interface PartnerDto {
  partnerCode?: string;
  partnerName?: string;
  categoryId?: number | null;
  registrationNo?: string | null;
  taxNumber?: string | null;
  websiteUrl?: string | null;
  primaryContact?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  country?: string | null;
  status?: string;
  remarks?: string | null;
  // The classes this partner holds. Sent whole: what arrives replaces what's there.
  classes?: PartnerClassDto[];
  // Supplier-side
  supplierType?: string | null;
  supplierRemarks?: string | null;
  leadTimeDays?: number | null;
  preferred?: boolean;
  materialIds?: number[];
  // Customer-side
  customerType?: string | null;
  priorityLevel?: string | null;
  preferredCustomer?: boolean;
  deliveryRequirement?: string | null;
  customerRemarks?: string | null;
  productIds?: number[];
  // Subcontractor / service-provider side
  processCapability?: string | null;
  // Quality: supplier side
  incomingInspectionRequired?: boolean;
  coaRequiredFromSupplier?: boolean;
  cocRequiredFromSupplier?: boolean;
  supplierAuditRequired?: boolean;
  // Quality: customer side
  finalInspectionRequired?: boolean;
  coaRequiredByCustomer?: boolean;
  cocRequiredByCustomer?: boolean;
  customerSpecificInspection?: boolean;
  inspectionReportRequired?: boolean;
  sampleApprovalRequired?: boolean;
  ppapRequired?: boolean;
  traceabilityRequired?: boolean;
  // Detail tables. Sent whole: what arrives replaces what's there. Absent means
  // leave alone, so a PATCH of one field doesn't wipe them.
  contacts?: ContactDto[];
  addresses?: AddressDto[];
  deliveries?: DeliveryDto[];
}

export interface ContactDto {
  contactName?: string;
  department?: string | null;
  position?: string | null;
  email?: string | null;
  officePhone?: string | null;
  mobilePhone?: string | null;
  notificationRecipient?: boolean;
  remarks?: string | null;
  status?: string;
}

export interface AddressDto {
  addressType?: string;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postcode?: string | null;
  country?: string | null;
}

export interface DeliveryDto {
  logisticType?: string | null;
  location?: string | null;
  operatingWindow?: string | null;
  leadTimeDays?: number | null;
  incoterm?: string | null;
  deliveryMethod?: string | null;
  transportMode?: string | null;
  preferredCarrier?: string | null;
  deliveryFrequency?: string | null;
  status?: string;
}

export interface CategoryDto {
  categoryCode?: string;
  categoryName?: string;
  appliesTo?: PartnerClassType;
  status?: string;
}

// Which profile blocks a class turns on. Every buying relationship shows the
// supplier profile; a subcontractor additionally describes what it does for you.
export const SUPPLIER_SIDE_CLASSES: PartnerClassType[] = [
  'Supplier',
  'Subcontractor',
  'ServiceProvider',
  'Manufacturer',
];
export const CUSTOMER_SIDE_CLASSES: PartnerClassType[] = ['Customer'];
export const PROCESS_CLASSES: PartnerClassType[] = ['Subcontractor', 'ServiceProvider'];

const include = {
  category: { select: { id: true, categoryCode: true, categoryName: true } },
  classes: {
    include: { category: { select: { id: true, categoryCode: true, categoryName: true } } },
    orderBy: { classType: 'asc' as const },
  },
  materials: { select: { id: true, materialCode: true, materialName: true } },
  products: { include: { product: { select: { id: true, productCode: true, productName: true } } } },
  // Ordered by sortOrder so index 0 is the primary the lists display.
  contacts: { orderBy: { sortOrder: 'asc' as const } },
  addresses: { orderBy: { sortOrder: 'asc' as const } },
  deliveries: { orderBy: { sortOrder: 'asc' as const } },
  _count: {
    select: {
      materials: true,
      prodWorkOrders: true,
      products: true,
      contacts: true,
      addresses: true,
      deliveries: true,
    },
  },
};

@Injectable()
export class PartnerService {
  constructor(private prisma: PrismaService) {}

  // ── Partners ───────────────────────────────────────────────
  // Filtering by class asks the mapping table, so a partner holding several
  // classes correctly appears under each of them.
  findAll(classType?: PartnerClassType) {
    return this.prisma.businessPartner.findMany({
      where: classType ? { classes: { some: { classType } } } : undefined,
      include,
      orderBy: { partnerCode: 'asc' },
    });
  }

  async findOne(id: number) {
    const row = await this.prisma.businessPartner.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException('Partner not found');
    return row;
  }

  async create(data: PartnerDto) {
    const { materialIds, productIds, classes, contacts, addresses, deliveries, ...rest } = data;
    this.assertClassesValid(classes);
    const created = await this.prisma.businessPartner.create({
      data: this.scrub(rest, classes) as never,
    });
    await this.replaceClasses(created.id, classes);
    await this.replaceDetails(created.id, { contacts, addresses, deliveries });
    await this.syncLinks(materialIds, productIds);
    await this.mirrorPrimaries(created.id);
    return this.findOne(created.id);
  }

  async update(id: number, data: PartnerDto) {
    const existing = await this.findOne(id);
    const { materialIds, productIds, classes, contacts, addresses, deliveries, ...rest } = data;
    this.assertClassesValid(classes);

    // When classes aren't being changed, the existing ones still decide which
    // profile fields are allowed to survive.
    const effectiveClasses =
      classes ?? existing.classes.map((c) => ({ classType: c.classType }));

    await this.prisma.businessPartner.update({
      where: { id },
      data: this.scrub(rest, effectiveClasses) as never,
    });
    if (classes) await this.replaceClasses(id, classes);
    await this.replaceDetails(id, { contacts, addresses, deliveries });
    await this.syncLinks(materialIds, productIds);
    await this.mirrorPrimaries(id);
    return this.findOne(id);
  }

  async remove(id: number) {
    const row = await this.prisma.businessPartner.findUnique({
      where: { id },
      include: { _count: { select: { materials: true, prodWorkOrders: true } } },
    });
    if (!row) throw new NotFoundException('Partner not found');

    const { materials, prodWorkOrders } = row._count;
    if (materials > 0 || prodWorkOrders > 0) {
      const parts: string[] = [];
      if (materials) parts.push(`${materials} material${materials === 1 ? '' : 's'}`);
      if (prodWorkOrders)
        parts.push(`${prodWorkOrders} work order${prodWorkOrders === 1 ? '' : 's'}`);
      throw new BadRequestException(
        `This partner is referenced by ${parts.join(' and ')}. Reassign them before deleting it.`,
      );
    }
    // Classes cascade with the partner.
    return this.prisma.businessPartner.delete({ where: { id } });
  }

  // ── Partner categories ─────────────────────────────────────
  categories() {
    return this.prisma.partnerCategory.findMany({
      include: { _count: { select: { partners: true, classes: true } } },
      orderBy: { categoryName: 'asc' },
    });
  }
  createCategory(data: CategoryDto) {
    this.assertAppliesTo(data.appliesTo);
    return this.prisma.partnerCategory.create({ data: data as never });
  }
  updateCategory(id: number, data: CategoryDto) {
    // Absent means "leave it alone"; present-but-empty means someone tried to
    // clear it, which the column no longer allows.
    if ('appliesTo' in data) this.assertAppliesTo(data.appliesTo);
    return this.prisma.partnerCategory.update({ where: { id }, data: data as never });
  }

  // Checked here as well as in the column so the form gets a sentence rather
  // than a constraint violation.
  private assertAppliesTo(value: PartnerClassType | null | undefined) {
    if (!value) {
      throw new BadRequestException(
        'Applies To Class is required — a category has to belong to exactly one partner class.',
      );
    }
  }
  async removeCategory(id: number) {
    const [onPartners, onClasses] = await Promise.all([
      this.prisma.businessPartner.count({ where: { categoryId: id } }),
      this.prisma.partnerClass.count({ where: { categoryId: id } }),
    ]);
    const inUse = onPartners + onClasses;
    if (inUse > 0) {
      throw new BadRequestException(
        `This category is in use by ${inUse} partner${inUse === 1 ? '' : 's'} or class${inUse === 1 ? '' : 'es'}. Reassign them before deleting it.`,
      );
    }
    return this.prisma.partnerCategory.delete({ where: { id } });
  }

  // ── Helpers ────────────────────────────────────────────────
  private assertClassesValid(classes?: PartnerClassDto[]) {
    if (!classes) return;
    if (!classes.length) {
      throw new BadRequestException('A partner needs at least one partner class.');
    }
    const seen = new Set<string>();
    for (const c of classes) {
      if (seen.has(c.classType)) {
        throw new BadRequestException(
          `Duplicate partner class "${c.classType}" — each class can be held once.`,
        );
      }
      seen.add(c.classType);
    }
  }

  // Blank the profile fields no current class justifies, so a partner that stops
  // being a supplier doesn't keep a lead time that the Suppliers tab would show.
  private scrub(data: Partial<PartnerDto>, classes?: { classType: PartnerClassType }[]) {
    const out: Record<string, unknown> = { ...data };
    if (!classes) return out;

    const held = classes.map((c) => c.classType);
    const buys = held.some((c) => SUPPLIER_SIDE_CLASSES.includes(c));
    const sells = held.some((c) => CUSTOMER_SIDE_CLASSES.includes(c));
    const services = held.some((c) => PROCESS_CLASSES.includes(c));

    if (!buys) {
      out.supplierType = null;
      out.supplierRemarks = null;
      out.leadTimeDays = null;
      out.preferred = false;
      out.incomingInspectionRequired = false;
      out.coaRequiredFromSupplier = false;
      out.cocRequiredFromSupplier = false;
      out.supplierAuditRequired = false;
    }
    if (!sells) {
      out.customerType = null;
      out.priorityLevel = null;
      out.preferredCustomer = false;
      out.deliveryRequirement = null;
      out.customerRemarks = null;
      out.finalInspectionRequired = false;
      out.coaRequiredByCustomer = false;
      out.cocRequiredByCustomer = false;
      out.customerSpecificInspection = false;
      out.inspectionReportRequired = false;
      out.sampleApprovalRequired = false;
      out.ppapRequired = false;
      out.traceabilityRequired = false;
    }
    if (!services) out.processCapability = null;
    return out;
  }

  // Classes are sent whole, so the simplest correct thing is to replace the set.
  private async replaceClasses(partnerId: number, classes?: PartnerClassDto[]) {
    if (!classes) return;
    await this.prisma.partnerClass.deleteMany({ where: { partnerId } });
    await this.prisma.partnerClass.createMany({
      data: classes.map((c) => ({
        partnerId,
        classType: c.classType,
        internalCode: c.internalCode ?? null,
        categoryId: c.categoryId ?? null,
        status: c.status ?? 'Active',
      })),
    });
  }

  // Each collection is sent whole, so replacing the set is the simplest correct
  // thing. An absent collection is left alone — that is what lets a PATCH of one
  // scalar field not wipe a partner's contacts.
  private async replaceDetails(
    partnerId: number,
    d: { contacts?: ContactDto[]; addresses?: AddressDto[]; deliveries?: DeliveryDto[] },
  ) {
    if (d.contacts) {
      await this.prisma.partnerContact.deleteMany({ where: { partnerId } });
      const rows = d.contacts.filter((c) => c.contactName?.trim());
      if (rows.length) {
        await this.prisma.partnerContact.createMany({
          data: rows.map((c, i) => ({
            partnerId,
            contactName: c.contactName!.trim(),
            department: c.department ?? null,
            position: c.position ?? null,
            email: c.email ?? null,
            officePhone: c.officePhone ?? null,
            mobilePhone: c.mobilePhone ?? null,
            notificationRecipient: !!c.notificationRecipient,
            remarks: c.remarks ?? null,
            status: c.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }

    if (d.addresses) {
      await this.prisma.partnerAddress.deleteMany({ where: { partnerId } });
      const rows = d.addresses.filter((a) => a.addressType?.trim());
      if (rows.length) {
        await this.prisma.partnerAddress.createMany({
          data: rows.map((a, i) => ({
            partnerId,
            addressType: a.addressType!.trim(),
            line1: a.line1 ?? null,
            line2: a.line2 ?? null,
            city: a.city ?? null,
            state: a.state ?? null,
            postcode: a.postcode ?? null,
            country: a.country ?? null,
            sortOrder: i,
          })),
        });
      }
    }

    if (d.deliveries) {
      await this.prisma.partnerDelivery.deleteMany({ where: { partnerId } });
      // A delivery row with neither a type nor a location says nothing.
      const rows = d.deliveries.filter((x) => x.logisticType?.trim() || x.location?.trim());
      if (rows.length) {
        await this.prisma.partnerDelivery.createMany({
          data: rows.map((x, i) => ({
            partnerId,
            logisticType: x.logisticType ?? null,
            location: x.location ?? null,
            operatingWindow: x.operatingWindow ?? null,
            leadTimeDays: x.leadTimeDays ?? null,
            incoterm: x.incoterm ?? null,
            deliveryMethod: x.deliveryMethod ?? null,
            transportMode: x.transportMode ?? null,
            preferredCarrier: x.preferredCarrier ?? null,
            deliveryFrequency: x.deliveryFrequency ?? null,
            status: x.status ?? 'Active',
            sortOrder: i,
          })),
        });
      }
    }
  }

  // The partner list shows a single contact and country per row, from columns
  // that predate these tables. Rather than leave them to drift, they mirror the
  // first contact and address — the ones the wizard marks as primary.
  private async mirrorPrimaries(partnerId: number) {
    const [contact, address] = await Promise.all([
      this.prisma.partnerContact.findFirst({
        where: { partnerId },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.partnerAddress.findFirst({
        where: { partnerId },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);
    if (!contact && !address) return;
    await this.prisma.businessPartner.update({
      where: { id: partnerId },
      data: {
        ...(contact && {
          primaryContact: contact.contactName,
          phone: contact.officePhone ?? contact.mobilePhone ?? null,
          email: contact.email ?? null,
        }),
        ...(address && {
          address: [address.line1, address.line2, address.city].filter(Boolean).join(', ') || null,
          country: address.country ?? null,
        }),
      },
    });
  }

  // Nothing here writes a mapping any more.
  //
  // A material's supplier is a single-valued column owned by the material, and a
  // product's partner mapping is owned by the product. Editing either from this
  // side meant two screens writing one fact with no idea about each other — it is
  // how MAT001 ended up pointing at one partner while its name column named
  // another. Both are now set where the record lives, and this form displays the
  // result read-only. The ids are still accepted and ignored so an older client
  // sending them cannot fail, but they change nothing.
  private async syncLinks(materialIds?: number[], productIds?: number[]) {
    void materialIds;
    void productIds;
  }

}
