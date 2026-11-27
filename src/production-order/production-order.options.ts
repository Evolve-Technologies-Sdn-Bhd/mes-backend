// Shared vocabulary for Production Order.
//
// The workflow is the rule the module exists to enforce: an order is checked
// before anyone reviews it, approved before it is released, and only released
// once it can actually be built. Written once and read by both the service and
// the page.

export const ORDER_TYPES = ['Make to Order', 'Make to Stock', 'Prototype', 'Rework', 'Repair', 'Sample'] as const;

export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const;

export const SOURCE_TYPES = [
  'ERP_SALES_ORDER',
  'ERP_PLANNED_ORDER',
  'FORECAST',
  'MANUAL_MES',
  'REPLENISHMENT',
  'REWORK',
  'QUALITY_REQUEST',
  'PROTOTYPE',
] as const;

export const DEPENDENCY_TYPES = ['FINISH_TO_START', 'START_TO_START', 'FINISH_TO_FINISH', 'START_TO_FINISH'] as const;
export const LAG_UOMS = ['MINUTE', 'HOUR', 'DAY', 'WEEK'] as const;

export const SPLIT_REASONS = [
  'Capacity',
  'Production Line',
  'Material Availability',
  'Customer Delivery',
  'Shift Pattern',
  'Full Order',
] as const;

// ── Workflow ─────────────────────────────────────────────────
const TRANSITIONS: Record<string, string[]> = {
  Draft: ['Planned', 'Validation', 'Cancelled'],
  Planned: ['Validation', 'Draft', 'Cancelled'],
  // Normally left straight away: a passing validation moves on by itself.
  Validation: ['Under Review', 'Draft'],
  'Under Review': ['Pending Approval', 'Draft', 'Cancelled'],
  'Pending Approval': ['Approved', 'Rejected'],
  Rejected: ['Draft'],
  Approved: ['Released', 'Cancelled'],
  Released: ['In Production', 'Cancelled'],
  'In Production': ['Completed'],
  Completed: [],
  Cancelled: [],
};

export const canTransition = (from: string, to: string) => TRANSITIONS[from]?.includes(to) ?? false;

// Once an order has been checked, what was checked is what gets reviewed and
// approved — so it is only editable before that, or after a rejection.
export const EDITABLE_STATUSES = ['Draft', 'Planned', 'Rejected'];

// An order can only be cut into work orders once it is approved.
export const SPLITTABLE_STATUSES = ['Approved', 'Released', 'In Production'];

export interface ValidationIssue {
  check: string;
  ok: boolean;
  message: string;
}

// Turns ERP_SALES_ORDER into "ERP Sales Order" for the order list.
export const sourceLabel = (t?: string | null) =>
  t
    ? t
        .split('_')
        .map((w) => (['ERP', 'MES'].includes(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
        .join(' ')
    : null;
