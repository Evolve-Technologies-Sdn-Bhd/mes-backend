// Shared vocabulary for Engineering Change.
//
// The status workflow is the rule the module exists to enforce: an EC can only
// be carried out once it is approved, and only the moves listed here are
// allowed. Written once and read by both the service and the page.

export const CHANGE_TYPES = [
  'PRODUCT',
  'PROCESS',
  'MATERIAL',
  'QUALITY',
  'DOCUMENT',
  'EQUIPMENT',
  'REGULATORY',
  'COST',
  'OTHER',
] as const;

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const OBJECT_TYPES = [
  'PRODUCT_REVISION',
  'BOM_REVISION',
  'BOM_COMPONENT',
  'ROUTING_REVISION',
  'ROUTING_OPERATION',
  'WORK_INSTRUCTION_REVISION',
  'RECIPE_REVISION',
  'DRAWING',
  'SPECIFICATION',
] as const;
export type ObjectType = (typeof OBJECT_TYPES)[number];

export const CHANGE_ACTIONS = ['ADD', 'UPDATE', 'REPLACE', 'REMOVE', 'OBSOLETE'] as const;

export const IMPACT_TYPES = [
  'PRODUCTION',
  'QUALITY',
  'COST',
  'INVENTORY',
  'MAINTENANCE',
  'SAFETY',
  'ENGINEERING',
  'SUPPLY_CHAIN',
  'REGULATORY',
  'SYSTEM',
] as const;

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const EFFECTIVITY_TYPES = ['Date', 'Lot', 'Serial Number', 'Work Order'] as const;

export const IMPLEMENTATION_STATUSES = ['Pending', 'In Progress', 'Completed'] as const;
export const VERIFICATION_STATUSES = ['Pending', 'Passed', 'Failed'] as const;
export const NOTICE_STATUSES = ['Draft', 'Published'] as const;

// ── EC workflow ──────────────────────────────────────────────
export const CHANGE_STATUSES = [
  'Draft',
  'Submitted',
  'Under Review',
  'Pending Approval',
  'Approved',
  'Rejected',
  'Implementation',
  'Completed',
  'Cancelled',
] as const;

const TRANSITIONS: Record<string, string[]> = {
  Draft: ['Submitted', 'Cancelled'],
  Submitted: ['Under Review', 'Draft', 'Cancelled'],
  'Under Review': ['Pending Approval', 'Draft', 'Cancelled'],
  'Pending Approval': ['Approved', 'Rejected'],
  Approved: ['Implementation', 'Cancelled'],
  Rejected: ['Draft'],
  Implementation: ['Completed'],
  Completed: [],
  Cancelled: [],
};

export const canTransition = (from: string, to: string) => TRANSITIONS[from]?.includes(to) ?? false;

// Once an EC is up for approval its content is what is being approved, so the
// header, requests, affected objects and impacts stop being editable.
export const LOCKED_STATUSES = ['Pending Approval', 'Approved', 'Implementation', 'Completed', 'Cancelled'];

// Change orders can only be raised against an EC that has been approved.
export const ORDERABLE_STATUSES = ['Approved', 'Implementation'];

// Which module owns each object type — the Implementation tab's Source Module.
export const SOURCE_MODULE: Record<string, string> = {
  PRODUCT_REVISION: 'Product',
  BOM_REVISION: 'BOM',
  BOM_COMPONENT: 'BOM',
  ROUTING_REVISION: 'Routing',
  ROUTING_OPERATION: 'Routing',
  WORK_INSTRUCTION_REVISION: 'Work Instruction',
  RECIPE_REVISION: 'Recipe',
  DRAWING: 'Drawing',
  SPECIFICATION: 'Specification',
};
