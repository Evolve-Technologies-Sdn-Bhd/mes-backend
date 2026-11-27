// Shared vocabulary for Capacity & Scheduling.

export const RESOURCE_TYPES = ['MACHINE', 'TOOL', 'WORK_CENTER', 'WORK_STATION', 'LABOUR'] as const;
export const CAPACITY_UOMS = ['HOUR/DAY', 'HOUR/SHIFT', 'HOUR/WEEK'] as const;
export const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

export const METHODS = ['FINITE_FORWARD', 'FINITE_BACKWARD', 'INFINITE_FORWARD', 'INFINITE_BACKWARD'] as const;
export const SCHEDULE_STATUSES = ['DRAFT', 'CONFIRMED', 'CANCELLED'] as const;

// Each rule type and the settings it takes. The scheduler reads these; the
// page offers the settings that belong to the chosen type.
export const RULE_SETTINGS: Record<string, string[]> = {
  'Material Availability': ['Fully Ready', 'Allow Partial', 'Ignore'],
  'Due Date': ['Earliest First', 'Latest First'],
  'Customer Priority': ['High First', 'Low First'],
  'Operation Priority': ['High First', 'Low First'],
  'Resource Availability': ['Available First', 'Least Loaded First', 'Any Eligible Resource'],
  'Minimum Changeover': ['Enabled', 'Disabled'],
  'Production Quantity': ['Largest First', 'Smallest First'],
  'Due Date Risk': ['Most At Risk First', 'Lowest Risk First'],
  FIFO: ['Enabled', 'Disabled'],
  'Shortest Processing Time': ['Enabled', 'Disabled'],
};

export const CONFLICT_TYPES = [
  'RESOURCE_OVERLAP',
  'CAPACITY_OVERLOAD',
  'MATERIAL_DELAY',
  'MAINTENANCE_CONFLICT',
  'SHIFT_CONFLICT',
  'DUE_DATE_VIOLATION',
] as const;

export const RESCHEDULE_REASONS = [
  'RESOURCE_OVERLOAD',
  'RESOURCE_OVERLAP',
  'MATERIAL_DELAY',
  'MAINTENANCE_CONFLICT',
  'SHIFT_CONFLICT',
  'DUE_DATE_VIOLATION',
  'CUSTOMER_REQUEST',
  'PRIORITY_CHANGE',
  'OTHER',
] as const;

export const IGNORE_REASONS = [
  'ACCEPTED_OVERTIME',
  'TEMPORARY_OVERLOAD',
  'CUSTOMER_ACCEPTED_DELAY',
  'MANAGEMENT_DECISION',
  'OTHER',
] as const;

export const PRIORITY_RANK: Record<string, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

// Load bands for the Capacity Load tab.
export const loadStatus = (pct: number) => (pct > 100 ? 'OVERLOAD' : pct >= 85 ? 'HIGH' : 'NORMAL');

// Open work orders whose operations still need time.
export const CLOSED_WORK_ORDER = ['Completed', 'Cancelled'];
export const OPEN_OPERATION = ['Planned', 'In Progress'];
