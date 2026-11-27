// Shared vocabulary for Work Order (planning).
//
// The workflow mirrors the production order's: release checks run before
// approval, and a work order only goes to the floor once its production order
// has been released.

export const WORK_ORDER_TYPES = ['Standard', 'Rework', 'Prototype', 'Trial'] as const;
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const;
export const OPERATION_STATUSES = ['Planned', 'In Progress', 'Completed', 'Skipped'] as const;
export const ASSIGNMENT_STATUSES = ['Planned', 'Assigned', 'Completed'] as const;

const TRANSITIONS: Record<string, string[]> = {
  Draft: ['Planned', 'Cancelled'],
  Planned: ['Validation', 'Draft', 'Cancelled'],
  // Normally left straight away: passing release checks moves on by itself.
  Validation: ['Pending Approval', 'Draft'],
  'Pending Approval': ['Approved', 'Rejected'],
  Rejected: ['Draft'],
  Approved: ['Released', 'Cancelled'],
  Released: ['In Production', 'Cancelled'],
  'In Production': ['Completed'],
  Completed: [],
  Cancelled: [],
};

export const canTransition = (from: string, to: string) => TRANSITIONS[from]?.includes(to) ?? false;

// The plan can be changed until it has been checked, or after a rejection.
export const EDITABLE_STATUSES = ['Draft', 'Planned', 'Rejected'];

// A work order that is done or abandoned no longer holds stock or machines.
export const CLOSED_STATUSES = ['Completed', 'Cancelled'];

// Work orders can only be cut from a production order that has been approved.
export const ORDERABLE_PO_STATUSES = ['Approved', 'Released', 'In Production'];

// Resource types that need a specific asset on the operation before release.
export const ASSET_RESOURCE_TYPES = ['MACHINE', 'TOOL', 'EQUIPMENT'];

// The production order's type, read as a work order type.
export const typeFromOrderType = (orderType: string) =>
  ({ Prototype: 'Prototype', Rework: 'Rework', Repair: 'Rework', Sample: 'Trial' })[orderType] ?? 'Standard';

export interface ValidationIssue {
  check: string;
  ok: boolean;
  message: string;
}
