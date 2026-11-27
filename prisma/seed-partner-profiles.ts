import { PrismaClient } from '@prisma/client';

// The business partner profile data: supplier/customer type, priority, the
// quality switches, and the contact / address / delivery tables.
//
// Kept beside the main seed rather than inside it because it runs after the
// partners and their classes exist, and because the same values are applied to
// an existing database by `backfill-partner-profiles.sql`. Change one, change
// the other.
//
// Registration numbers, tax numbers, websites, postcodes and mobile numbers are
// PLACEHOLDERS in the right format, not real details.

type Profile = {
  code: string;
  partner: Record<string, unknown>;
  contacts: {
    contactName: string;
    department: string;
    position: string;
    email: string;
    officePhone: string;
    mobilePhone: string;
    notificationRecipient: boolean;
    remarks: string;
    status?: string;
  }[];
  addresses: {
    addressType: string;
    line1: string;
    city: string;
    state: string;
    postcode: string;
    country: string;
  }[];
  deliveries: {
    logisticType: string;
    location: string;
    operatingWindow: string;
    leadTimeDays: number;
    incoterm: string;
    deliveryMethod: string;
    transportMode: string;
    preferredCarrier: string;
    deliveryFrequency: string;
  }[];
};

const PROFILES: Profile[] = [
  {
    code: 'SUP001',
    partner: {
      supplierType: 'Raw Material Supplier',
      leadTimeDays: 14,
      preferred: true,
      supplierRemarks: 'Bulk chemical supply. COA required per batch.',
      registrationNo: '199801001234 (456789-A)',
      taxNumber: 'W10-1808-31000101',
      websiteUrl: 'https://globalchem.com',
      // Chemicals: certificate of analysis per batch, and inspect on arrival.
      incomingInspectionRequired: true,
      coaRequiredFromSupplier: true,
      supplierAuditRequired: true,
    },
    contacts: [
      {
        contactName: 'Rahim Aziz', department: 'Sales', position: 'Account Manager',
        email: 'sales@globalchem.com', officePhone: '+60 3-1234 5678',
        mobilePhone: '+60 12-345 6781', notificationRecipient: true,
        remarks: 'Day-to-day orders and pricing.',
      },
      {
        contactName: 'Lim Wei Sheng', department: 'Quality', position: 'QA Engineer',
        email: 'qa@globalchem.com', officePhone: '+60 3-1234 5679',
        mobilePhone: '+60 12-987 6541', notificationRecipient: false,
        remarks: 'Handles COA queries and deviations.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: 'Lot 12, Shah Alam Industrial Park', city: 'Shah Alam', state: 'Selangor', postcode: '40200', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Inbound', location: 'Lot 12, Shah Alam Industrial Park', operatingWindow: 'Mon-Fri 0800-1700', leadTimeDays: 14, incoterm: 'DDP', deliveryMethod: 'Delivered', transportMode: 'Road', preferredCarrier: 'Kontena Nasional', deliveryFrequency: 'Weekly' },
    ],
  },
  {
    code: 'SUP002',
    partner: {
      supplierType: 'Raw Material Supplier',
      leadTimeDays: 21,
      preferred: false,
      supplierRemarks: 'Long lead time — order against forecast, not demand.',
      registrationNo: '200501005678 (698745-K)',
      taxNumber: 'W10-1808-31000102',
      websiteUrl: 'https://metalsinc.com',
      // Metals: mill certificate of conformance rather than an analysis.
      incomingInspectionRequired: true,
      cocRequiredFromSupplier: true,
    },
    contacts: [
      {
        contactName: 'Grace Tan', department: 'Sales', position: 'Sales Executive',
        email: 'orders@metalsinc.com', officePhone: '+60 3-8765 4321',
        mobilePhone: '+60 12-345 6782', notificationRecipient: true,
        remarks: 'Confirms mill certificates.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: '88 Steel Road', city: 'Klang', state: 'Selangor', postcode: '41200', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Inbound', location: '88 Steel Road, Klang', operatingWindow: 'Mon-Sat 0800-1800', leadTimeDays: 21, incoterm: 'DAP', deliveryMethod: 'Delivered', transportMode: 'Road', preferredCarrier: 'Tiong Nam', deliveryFrequency: 'Fortnightly' },
    ],
  },
  {
    code: 'SUP003',
    partner: {
      supplierType: 'Raw Material Supplier',
      leadTimeDays: 10,
      preferred: true,
      supplierRemarks: 'Shortest lead time of the resin suppliers.',
      registrationNo: '201201009012 (987654-P)',
      taxNumber: 'W10-1808-31000103',
      websiteUrl: 'https://polymersol.com',
      incomingInspectionRequired: true,
      coaRequiredFromSupplier: true,
      // Also a subcontractor, so it describes what it runs for us.
      processCapability: 'Compounding and colour masterbatch blending.',
    },
    contacts: [
      {
        contactName: 'David Lim', department: 'Customer Service', position: 'Service Lead',
        email: 'info@polymersol.com', officePhone: '+60 4-2233 4455',
        mobilePhone: '+60 12-345 6783', notificationRecipient: true,
        remarks: 'Escalation point for late deliveries.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: '5 Polymer Lane', city: 'Prai', state: 'Penang', postcode: '13600', country: 'Malaysia' },
      { addressType: 'Warehouse', line1: 'Warehouse B, Jalan Perusahaan', city: 'Prai', state: 'Penang', postcode: '13600', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Inbound', location: 'Warehouse B, Jalan Perusahaan, Prai', operatingWindow: 'Mon-Fri 0900-1700', leadTimeDays: 10, incoterm: 'EXW', deliveryMethod: 'Collected', transportMode: 'Road', preferredCarrier: 'Own fleet', deliveryFrequency: 'Weekly' },
    ],
  },
  {
    code: 'CUST001',
    partner: {
      customerType: 'OEM Customer',
      priorityLevel: 'High',
      preferredCustomer: true,
      deliveryRequirement: 'Palletised, labelled per customer spec. No mixed batches.',
      customerRemarks: 'Automotive tier 1 — PPAP and full traceability apply.',
      registrationNo: '200301003456 (612345-M)',
      taxNumber: 'W10-1808-31000201',
      websiteUrl: 'https://autoparts.my',
      // Automotive: the full paperwork set.
      finalInspectionRequired: true,
      cocRequiredByCustomer: true,
      inspectionReportRequired: true,
      sampleApprovalRequired: true,
      ppapRequired: true,
      traceabilityRequired: true,
    },
    contacts: [
      {
        contactName: 'Nurul Huda', department: 'Purchasing', position: 'Purchasing Manager',
        email: 'purchasing@autoparts.my', officePhone: '+60 3-5544 3322',
        mobilePhone: '+60 12-345 6784', notificationRecipient: true,
        remarks: 'Raises the purchase orders.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: 'Persiaran Kuala Selangor', city: 'Shah Alam', state: 'Selangor', postcode: '40460', country: 'Malaysia' },
      { addressType: 'Delivery', line1: 'Gate 3, Goods Inwards', city: 'Shah Alam', state: 'Selangor', postcode: '40460', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Outbound', location: 'Gate 3, Goods Inwards, Shah Alam', operatingWindow: 'Mon-Fri 0700-1600', leadTimeDays: 3, incoterm: 'DAP', deliveryMethod: 'Delivered', transportMode: 'Road', preferredCarrier: 'Own fleet', deliveryFrequency: 'Daily' },
    ],
  },
  {
    code: 'CUST002',
    partner: {
      customerType: 'Distributor',
      priorityLevel: 'Medium',
      preferredCustomer: false,
      deliveryRequirement: 'Carton packed, 24 per carton. Delivery window Mon-Thu.',
      customerRemarks: 'Consolidated monthly shipments.',
      registrationNo: '201006007890 (901234-T)',
      taxNumber: 'W10-1808-31000202',
      websiteUrl: 'https://cgoods.com',
      finalInspectionRequired: true,
      coaRequiredByCustomer: true,
    },
    contacts: [
      {
        contactName: 'Kevin Wong', department: 'Procurement', position: 'Procurement Executive',
        email: 'procure@cgoods.com', officePhone: '+60 3-6677 8899',
        mobilePhone: '+60 12-345 6785', notificationRecipient: true,
        remarks: 'Monthly consolidated orders.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: 'Jalan Industri 3', city: 'Puchong', state: 'Selangor', postcode: '47100', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Outbound', location: 'Jalan Industri 3, Puchong', operatingWindow: 'Mon-Thu 0900-1700', leadTimeDays: 5, incoterm: 'DAP', deliveryMethod: 'Delivered', transportMode: 'Road', preferredCarrier: 'GDex', deliveryFrequency: 'Monthly' },
    ],
  },
  {
    code: 'CUST003',
    partner: {
      customerType: 'OEM Customer',
      priorityLevel: 'Critical',
      preferredCustomer: true,
      deliveryRequirement: 'Cleanroom packed, lot segregated, temperature logged in transit.',
      customerRemarks: 'Medical device customer — every requirement applies.',
      registrationNo: '201504002345 (1123456-W)',
      taxNumber: 'W10-1808-31000203',
      websiteUrl: 'https://meddevices.com',
      // Medical: everything.
      finalInspectionRequired: true,
      coaRequiredByCustomer: true,
      cocRequiredByCustomer: true,
      customerSpecificInspection: true,
      inspectionReportRequired: true,
      sampleApprovalRequired: true,
      ppapRequired: true,
      traceabilityRequired: true,
    },
    contacts: [
      {
        contactName: 'Aisyah Karim', department: 'Supply Chain', position: 'Supply Chain Manager',
        email: 'supply@meddevices.com', officePhone: '+60 7-3344 5566',
        mobilePhone: '+60 12-345 6786', notificationRecipient: true,
        remarks: 'Signs off PPAP submissions.',
      },
      {
        contactName: 'Siti Rahmah', department: 'Quality', position: 'Quality Manager',
        email: 'quality@meddevices.com', officePhone: '+60 7-3344 5567',
        mobilePhone: '+60 12-987 6542', notificationRecipient: true,
        remarks: 'Approves samples and inspection reports.',
      },
    ],
    addresses: [
      { addressType: 'Registered', line1: 'Tampoi Industrial Area', city: 'Johor Bahru', state: 'Johor', postcode: '81200', country: 'Malaysia' },
    ],
    deliveries: [
      { logisticType: 'Outbound', location: 'Tampoi Industrial Area, Johor Bahru', operatingWindow: 'Mon-Fri 0800-1700', leadTimeDays: 4, incoterm: 'DDP', deliveryMethod: 'Courier', transportMode: 'Road', preferredCarrier: 'DHL', deliveryFrequency: 'Weekly' },
    ],
  },
];

export async function seedPartnerProfiles(prisma: PrismaClient) {
  for (const profile of PROFILES) {
    const partner = await prisma.businessPartner.findUnique({
      where: { partnerCode: profile.code },
      select: { id: true },
    });
    if (!partner) continue;

    await prisma.businessPartner.update({
      where: { id: partner.id },
      data: profile.partner as never,
    });

    // Replaced rather than appended, so re-running the seed does not duplicate
    // rows. `sortOrder` comes from array position: row 0 is the primary that the
    // partner lists mirror.
    await prisma.partnerContact.deleteMany({ where: { partnerId: partner.id } });
    await prisma.partnerContact.createMany({
      data: profile.contacts.map((c, i) => ({
        partnerId: partner.id,
        ...c,
        status: c.status ?? 'Active',
        sortOrder: i,
      })),
    });

    await prisma.partnerAddress.deleteMany({ where: { partnerId: partner.id } });
    await prisma.partnerAddress.createMany({
      data: profile.addresses.map((a, i) => ({ partnerId: partner.id, ...a, sortOrder: i })),
    });

    await prisma.partnerDelivery.deleteMany({ where: { partnerId: partner.id } });
    await prisma.partnerDelivery.createMany({
      data: profile.deliveries.map((d, i) => ({
        partnerId: partner.id,
        ...d,
        status: 'Active',
        sortOrder: i,
      })),
    });

    // Keep the legacy single-contact columns in step with contact row 0, the
    // same way the partner service does on save.
    const primaryContact = profile.contacts[0];
    const primaryAddress = profile.addresses[0];
    await prisma.businessPartner.update({
      where: { id: partner.id },
      data: {
        ...(primaryContact && {
          primaryContact: primaryContact.contactName,
          phone: primaryContact.officePhone,
          email: primaryContact.email,
        }),
        ...(primaryAddress && {
          address: [primaryAddress.line1, primaryAddress.city].filter(Boolean).join(', '),
          country: primaryAddress.country,
        }),
      },
    });
  }

  console.log('✅ Partner profiles, contacts, addresses and deliveries seeded');
}
