// Shared vocabulary for Product Management.
//
// The two things worth keeping in one place are the status workflow and the
// release checklist. A revision moves through fixed states, and it may only
// reach Released once every check below passes — those are the rules the whole
// module exists to enforce, so they are written once and read by both the
// service and the form.

export const REVISION_TYPES = [
  'Engineering Change',
  'Customer Request',
  'Cost Reduction',
  'Corrective Action',
  'Supplier Change',
  'Material Change',
  'Process Improvement',
  'Documentation Update',
] as const;

export const ENGINEERING_STATUSES = [
  'Draft',
  'Under Review',
  'Approved',
  'Released',
  'Suspended',
  'Obsolete',
] as const;

export type EngineeringStatus = (typeof ENGINEERING_STATUSES)[number];

export const CONFIGURATION_STATUSES = [
  'Draft',
  'Under Review',
  'Approved',
  'Active',
  'Inactive',
  'Superseded',
] as const;

export const DRAWING_TYPES = [
  'Product Drawing',
  'Assembly Drawing',
  'Detail Drawing',
  'Manufacturing Drawing',
  'Inspection Drawing',
  'Customer Drawing',
  'Supplier Drawing',
  'Packaging Drawing',
  'Tooling Drawing',
  'Reference Drawing',
] as const;

export const EFFECTIVITY_TYPES = [
  'Global',
  'Plant',
  'Product Variant',
  'Plant + Variant',
  'Date Range',
] as const;

export const APPROVAL_DECISIONS = [
  'Pending',
  'Approved',
  'Rejected',
  'Returned for Revision',
  'Skipped',
] as const;

// Which effectivity types need which fields. "Global" applies everywhere, so
// asking it for a plant would be asking a question it has no answer to.
export const effectivityNeedsPlant = (type: string) =>
  ['Plant', 'Plant + Variant'].includes(type);
export const effectivityNeedsVariant = (type: string) =>
  ['Product Variant', 'Plant + Variant'].includes(type);

// The status workflow. A revision may only move where this says it may — a
// Released revision cannot quietly go back to Draft, because something may
// already have been built to it.
export const TRANSITIONS: Record<EngineeringStatus, EngineeringStatus[]> = {
  Draft: ['Under Review', 'Obsolete'],
  'Under Review': ['Approved', 'Draft', 'Obsolete'],
  Approved: ['Released', 'Under Review', 'Obsolete'],
  Released: ['Suspended', 'Obsolete'],
  Suspended: ['Released', 'Obsolete'],
  // The end of the line: an obsolete revision stays obsolete.
  Obsolete: [],
};

export const canTransition = (from: string, to: string) =>
  (TRANSITIONS[from as EngineeringStatus] ?? []).includes(to as EngineeringStatus);

// The statuses a referenced revision has to be in before it can be built to.
// A routing still Under Review is not something to release a product against.
export const USABLE_REFERENCE_STATUSES = ['Approved', 'Released', 'Active'];

// A product that is discontinued or blocked cannot take a new released
// revision — there would be nothing to produce.
export const PRODUCIBLE_PRODUCT_STATUSES = ['Active'];

export interface ValidationIssue {
  check: string;
  ok: boolean;
  message: string;
}
