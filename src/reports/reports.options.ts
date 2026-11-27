// What the report filters pick from and the rules the reports use. Lists the
// mockups gave are as given; those marked were filled in and are easy to
// change here.

// The period each row or trend point covers; the date range is picked apart.
export const DATE_MODES = ['Daily', 'Weekly', 'Monthly', 'Yearly']; // filled in
export const GROUP_BY = [
  { value: 'plant', label: 'Plant' },
  { value: 'line', label: 'Production Line' },
  { value: 'workCenter', label: 'Work Center' },
  { value: 'product', label: 'Product' },
  { value: 'workOrder', label: 'Work Order' },
  { value: 'shift', label: 'Shift' },
  { value: 'date', label: 'Date' },
];

// No shift roster is kept, so a shift is read off the time of day.
export const SHIFTS = [
  { code: 'A', from: 7, to: 15 },
  { code: 'B', from: 15, to: 23 },
  { code: 'C', from: 23, to: 7 },
]; // filled in

// Only work orders at these stages carry a target.
export const TARGET_WO_STATUSES = ['Approved', 'Released', 'In Production', 'Completed'];
// Work orders that never went anywhere are left out of progress and delay.
export const EXCLUDED_WO_STATUSES = ['Draft', 'Rejected', 'Cancelled'];
export const PO_STATUSES = ['Draft', 'Planned', 'Validation', 'Under Review', 'Pending Approval', 'Approved', 'Released', 'In Production', 'Completed', 'Rejected', 'Cancelled'];

export const TARGET_STATUSES = ['Below Target', 'Achieved'];
export const VARIANCE_TYPES = ['Shortfall', 'On Target', 'Overproduction']; // filled in: by the variance's sign

export const WO_PROGRESS_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Overdue'];
export const COMPLETION_STATUSES = ['Completed On Time', 'Completed Late', 'Open Overdue', 'In Progress', 'Not Started'];
// Read off the work order's stoppages: the one that held it longest.
export const DELAY_REASONS = [
  'Material Shortage', 'Machine Downtime', 'Manpower Shortage', 'Quality Issue', 'Previous Operation Delay', 'Engineering Issue', 'Planning Issue', 'Late Start', 'Not Started', 'Other',
]; // filled in beyond the sample rows

export const ADJUSTMENT_TYPES = ['Full Reversal', 'Quantity Decrease', 'Quantity Increase', 'Other Correction'];
export const REVERSAL_SCOPES = ['Output', 'Material Consumption', 'Execution Record']; // filled in
export const APPROVAL_STATUSES = ['Pending Approval', 'Approved', 'Rejected'];
export const POSTING_STATUSES = ['Posted', 'Not Posted'];

export const EXCEPTION_TYPES = ['Output Below Target', 'Machine Downtime', 'Process Deviation', 'Material Shortage', 'Quality Hold', 'Other'];
export const ROOT_CAUSE_CATEGORIES = ['Equipment', 'Material', 'Process', 'Quality', 'Human Error', 'Planning', 'Other'];
export const PRODUCTION_IMPACTS = ['Stopped', 'Reduced Output', 'Delayed', 'Quality Risk', 'No Direct Impact', 'Other'];
export const EXCEPTION_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
export const EXCEPTION_STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];
// A day's output under this share of its target is an exception.
export const OUTPUT_BELOW_TARGET_PCT = 90; // filled in
// How long an exception has to be resolved, by severity.
export const EXCEPTION_SLA_HOURS: Record<string, number> = { Critical: 4, High: 8, Medium: 24, Low: 72 }; // filled in

export const OUTPUT_FORMATS = ['PDF', 'EXCEL', 'PRINT'];
