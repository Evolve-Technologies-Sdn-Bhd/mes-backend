import { PrismaClient } from '@prisma/client';

// Reason Code starter data.
//
// The codes, names and configuration come from the module's design: the same
// PROD-BRK-001 / QLT-OOS-001 / INV-ADJ-001 rows the Configuration Overview
// mock-up shows, so the three overview tabs have something real to render.
//
// Module names use the canonical list the form's dropdown offers ("Shop Floor
// Execution", "Inventory & Traceability") rather than the mock-up's shorthand —
// a seeded value that is not in the dropdown could not be re-selected on edit.

const CATEGORIES = [
  { categoryCode: 'PROD', categoryName: 'Production', description: 'Reasons raised on the shop floor.' },
  { categoryCode: 'QLT', categoryName: 'Quality', description: 'Inspection, non-conformance and hold reasons.' },
  { categoryCode: 'INV', categoryName: 'Inventory', description: 'Stock movement and adjustment reasons.' },
  { categoryCode: 'ENG', categoryName: 'Engineering', description: 'Deviations and change control.' },
  { categoryCode: 'MNT', categoryName: 'Maintenance', description: 'Breakdown and calibration reasons.' },
];

const GROUPS = [
  { groupCode: 'PROD-BRK', groupName: 'Breakdown', category: 'PROD' },
  { groupCode: 'PROD-SCR', groupName: 'Scrap', category: 'PROD' },
  { groupCode: 'QLT-OOS', groupName: 'Out of Specification', category: 'QLT' },
  { groupCode: 'INV-ADJ', groupName: 'Stock Adjustment', category: 'INV' },
  { groupCode: 'ENG-DEV', groupName: 'Deviation', category: 'ENG' },
  { groupCode: 'MNT-CAL', groupName: 'Calibration', category: 'MNT' },
];

const SEVERITIES = [
  { severityCode: 'SEV-CRIT', severityName: 'Critical', severityRank: 1, description: 'Stops production or ships a defect.' },
  { severityCode: 'SEV-MAJ', severityName: 'Major', severityRank: 2, description: 'Significant impact, needs escalation.' },
  { severityCode: 'SEV-MIN', severityName: 'Minor', severityRank: 3, description: 'Recorded and reviewed, no escalation.' },
  { severityCode: 'SEV-INFO', severityName: 'Informational', severityRank: 4, description: 'Logged for analysis only.' },
];

type CodeSeed = {
  reasonCode: string;
  reasonName: string;
  category: string;
  group: string;
  severity: string;
  description: string;
  userGuidance: string;
  assignments: { module: string; transactionType: string }[];
  // Everything else defaults to false / null.
  config: Record<string, unknown>;
};

const CODES: CodeSeed[] = [
  {
    reasonCode: 'PROD-BRK-001',
    reasonName: 'Machine Breakdown',
    category: 'PROD',
    group: 'PROD-BRK',
    severity: 'SEV-CRIT',
    description: 'Equipment stopped unexpectedly during production.',
    userGuidance: 'Stop the line, tag the machine out and raise a maintenance request.',
    assignments: [
      { module: 'Shop Floor Execution', transactionType: 'Downtime' },
      { module: 'Maintenance', transactionType: 'Breakdown' },
    ],
    config: {
      commentRequired: true,
      startEndTimeRequired: true,
      rootCauseRequired: true,
      correctiveActionRequired: true,
      // OEE Yes, NCR No, CAPA No, Maintenance Yes, Notification Enabled.
      affectOee: true,
      createMaintenanceRequest: true,
      maintenanceRequestType: 'Breakdown',
      maintenancePriority: 'Critical',
      autoAssignTeam: 'Mechanical',
      triggerNotification: true,
      notificationTemplate: 'Downtime Alert',
      notificationChannels: ['In-App', 'Email'],
    },
  },
  {
    reasonCode: 'QLT-OOS-001',
    reasonName: 'Dimension Out of Specification',
    category: 'QLT',
    group: 'QLT-OOS',
    severity: 'SEV-MAJ',
    description: 'Measured dimension falls outside the drawing tolerance.',
    userGuidance: 'Quarantine the affected lot and record the measured value.',
    assignments: [
      { module: 'Quality', transactionType: 'Inspection Failure' },
      { module: 'Shop Floor Execution', transactionType: 'Hold Production' },
    ],
    config: {
      commentRequired: true,
      attachmentRequired: true,
      quantityRequired: true,
      rootCauseRequired: true,
      // NCR Yes (automatic), CAPA Conditional (on, but raised manually).
      createNcr: true,
      ncrType: 'Product',
      ncrPriority: 'High',
      autoCreateNcr: true,
      createCapa: true,
      capaType: 'Corrective',
      capaPriority: 'Medium',
      autoCreateCapa: false,
      triggerNotification: true,
      notificationTemplate: 'Quality Hold Alert',
      notificationChannels: ['In-App', 'Email'],
    },
  },
  {
    reasonCode: 'INV-ADJ-001',
    reasonName: 'Stock Adjustment',
    category: 'INV',
    group: 'INV-ADJ',
    severity: 'SEV-MIN',
    description: 'Physical count differs from the system figure.',
    userGuidance: 'Recount before adjusting. Attach the count sheet.',
    assignments: [{ module: 'Inventory & Traceability', transactionType: 'Stock Adjustment' }],
    config: {
      approvalRequired: true,
      commentRequired: true,
      attachmentRequired: true,
      quantityRequired: true,
      referenceNumberRequired: true,
      // Approval above 100 KG.
      approvalWorkflow: true,
      approvalWorkflowName: 'Inventory Adjustment Approval',
      thresholdType: 'Weight',
      thresholdValue: 100,
      triggerNotification: true,
      notificationTemplate: 'Approval Request',
      notificationChannels: ['In-App'],
    },
  },
  {
    reasonCode: 'PROD-SCR-001',
    reasonName: 'Material Defect Scrap',
    category: 'PROD',
    group: 'PROD-SCR',
    severity: 'SEV-MAJ',
    description: 'Material scrapped because of an incoming defect.',
    userGuidance: 'Record the scrapped quantity and keep a sample.',
    assignments: [
      { module: 'Shop Floor Execution', transactionType: 'Scrap' },
      { module: 'Quality', transactionType: 'Rejection' },
    ],
    config: {
      approvalRequired: true,
      commentRequired: true,
      quantityRequired: true,
      rootCauseRequired: true,
      // Approval above 5%.
      approvalWorkflow: true,
      approvalWorkflowName: 'Scrap Approval',
      thresholdType: 'Percentage',
      thresholdValue: 5,
      affectOee: true,
      createNcr: true,
      ncrType: 'Material',
      ncrPriority: 'High',
      autoCreateNcr: true,
      triggerNotification: true,
      notificationTemplate: 'Standard Alert',
      notificationChannels: ['In-App', 'Email'],
    },
  },
  {
    reasonCode: 'ENG-DEV-001',
    reasonName: 'Engineering Deviation',
    category: 'ENG',
    group: 'ENG-DEV',
    severity: 'SEV-MAJ',
    description: 'Temporary departure from the approved specification.',
    userGuidance: 'Reference the deviation number and its expiry date.',
    assignments: [{ module: 'Product Engineering', transactionType: 'Deviation' }],
    config: {
      approvalRequired: true,
      commentRequired: true,
      referenceNumberRequired: true,
      supervisorPinRequired: true,
      // No threshold — the approval always applies.
      approvalWorkflow: true,
      approvalWorkflowName: 'Engineering Approval',
      triggerNotification: true,
      notificationTemplate: 'Approval Request',
      notificationChannels: ['In-App', 'Email'],
    },
  },
  {
    reasonCode: 'MNT-CAL-001',
    reasonName: 'Calibration Failure',
    category: 'MNT',
    group: 'MNT-CAL',
    severity: 'SEV-CRIT',
    description: 'Instrument failed its scheduled calibration check.',
    userGuidance: 'Quarantine the instrument and any product measured since the last pass.',
    assignments: [
      { module: 'Maintenance', transactionType: 'Calibration Failure' },
      { module: 'Quality', transactionType: 'Hold' },
    ],
    config: {
      commentRequired: true,
      attachmentRequired: true,
      rootCauseRequired: true,
      correctiveActionRequired: true,
      // NCR and CAPA both automatic; maintenance raised too.
      createNcr: true,
      ncrType: 'Process',
      ncrPriority: 'Critical',
      autoCreateNcr: true,
      createCapa: true,
      capaType: 'Corrective',
      capaPriority: 'Critical',
      autoCreateCapa: true,
      createMaintenanceRequest: true,
      maintenanceRequestType: 'Calibration',
      maintenancePriority: 'Critical',
      autoAssignTeam: 'Calibration',
      triggerNotification: true,
      notificationTemplate: 'Escalation Notice',
      notificationChannels: ['In-App', 'Email', 'SMS'],
    },
  },
];

export async function seedReasonCodes(prisma: PrismaClient) {
  for (const c of CATEGORIES) {
    await prisma.reasonCategory.upsert({
      where: { categoryCode: c.categoryCode },
      update: { categoryName: c.categoryName, description: c.description },
      create: c,
    });
  }
  const categoryId = Object.fromEntries(
    (await prisma.reasonCategory.findMany()).map((c) => [c.categoryCode, c.id]),
  );

  for (const g of GROUPS) {
    const data = {
      groupCode: g.groupCode,
      groupName: g.groupName,
      categoryId: categoryId[g.category],
    };
    await prisma.reasonGroup.upsert({
      where: { groupCode: g.groupCode },
      update: data,
      create: data,
    });
  }
  const groupId = Object.fromEntries(
    (await prisma.reasonGroup.findMany()).map((g) => [g.groupCode, g.id]),
  );

  for (const s of SEVERITIES) {
    await prisma.reasonSeverity.upsert({
      where: { severityCode: s.severityCode },
      update: s,
      create: s,
    });
  }
  const severityId = Object.fromEntries(
    (await prisma.reasonSeverity.findMany()).map((s) => [s.severityCode, s.id]),
  );

  for (const c of CODES) {
    const data = {
      reasonCode: c.reasonCode,
      reasonName: c.reasonName,
      categoryId: categoryId[c.category],
      groupId: groupId[c.group],
      severityId: severityId[c.severity],
      description: c.description,
      userGuidance: c.userGuidance,
      effectiveFrom: new Date('2026-01-01'),
      status: 'Active',
      ...c.config,
    };
    const row = await prisma.reasonCode.upsert({
      where: { reasonCode: c.reasonCode },
      update: data as never,
      create: data as never,
    });

    // Replaced rather than appended, so a re-seed does not duplicate rows.
    await prisma.reasonCodeAssignment.deleteMany({ where: { reasonCodeId: row.id } });
    await prisma.reasonCodeAssignment.createMany({
      data: c.assignments.map((a, i) => ({
        reasonCodeId: row.id,
        module: a.module,
        transactionType: a.transactionType,
        status: 'Active',
        sortOrder: i,
      })),
    });
  }

  console.log('✅ Reason codes, categories, groups and severities seeded');
}
