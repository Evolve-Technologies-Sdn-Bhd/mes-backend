// Shared vocabulary for Material Planning.

export const READINESS = [
  'NOT_CHECKED',
  'AVAILABLE',
  'PARTIALLY_AVAILABLE',
  'NOT_AVAILABLE',
  'RESERVED',
  'ALLOCATED',
] as const;
export type Readiness = (typeof READINESS)[number];

// What a requirement covered by its own reservations or allocations is,
// rather than what stock alone says.
export const COVERED: string[] = ['RESERVED', 'ALLOCATED'];

// Why each readiness was reached, for the history when the caller gives none.
export const READINESS_REASON: Record<string, string> = {
  AVAILABLE: 'Availability check passed',
  PARTIALLY_AVAILABLE: 'Insufficient stock',
  NOT_AVAILABLE: 'No stock available',
  RESERVED: 'Material reserved',
  ALLOCATED: 'Material allocated',
  NOT_CHECKED: 'Requirement reset',
};

export const RECEIPT_SOURCES = ['SUPPLIER_PO', 'PRODUCTION_RETURN', 'TRANSFER_IN', 'ADJUSTMENT', 'OTHER'] as const;

export const PURPOSES = [
  'PRODUCTION',
  'MAINTENANCE',
  'ENGINEERING',
  'PROJECT',
  'SAMPLE',
  'QUALITY',
  'INTERNAL_USE',
  'OTHER',
] as const;

export const REFERENCE_TYPES = [
  'WORK_ORDER',
  'PRODUCTION_ORDER',
  'MATERIAL_REQUIREMENT',
  'MAINTENANCE_REQUEST',
  'ENGINEERING_TRIAL',
  'PROJECT',
  'QUALITY_REQUEST',
  'OTHER',
] as const;

// Reference types the system can look up; the rest are typed.
export const LINKED_REFERENCES = ['WORK_ORDER', 'PRODUCTION_ORDER', 'MATERIAL_REQUIREMENT'];

// A shortage's severity follows how much of the need is missing.
export function severityOf(shortage: number, net: number, available: number) {
  if (available <= 0) return 'Critical';
  const share = net > 0 ? shortage / net : 1;
  if (share >= 0.5) return 'High';
  if (share >= 0.2) return 'Medium';
  return 'Low';
}

// Work orders that no longer need their material.
export const CLOSED_WORK_ORDER = ['Completed', 'Cancelled'];
