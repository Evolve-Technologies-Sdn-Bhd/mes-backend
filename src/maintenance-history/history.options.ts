// What maintenance history & reliability picks from and the rules its
// roll-ups use. Lists the mockups gave are as given; those marked were filled
// in and are easy to change here.

export const WARRANTY_STATUSES = ['SUBMITTED', 'APPROVED', 'REJECTED'];
export const DOCUMENT_TYPES = [
  'REPAIR_REPORT', 'CERTIFICATE', 'INSPECTION_REPORT', 'SERVICE_REPORT', 'WARRANTY_DOCUMENT',
  'TEST_REPORT', 'EVIDENCE', 'MANUAL', 'DRAWING', 'OTHER', // added
];
// What a document can be filed against. Labels are what the table shows.
export const RELATED_TYPES = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'MAINTENANCE_REQUEST', label: 'Maintenance Request' },
  { value: 'MAINTENANCE_WORK_ORDER', label: 'Maintenance Work Order' },
  { value: 'PM_PLAN', label: 'Preventive Maintenance Plan' },
  { value: 'CALIBRATION_RECORD', label: 'Calibration Record' },
  { value: 'WARRANTY_CLAIM', label: 'Warranty Record' },
];
export const VENDOR_UOMS = ['Service', 'Visit', 'HR', 'Day', 'Lot']; // added
export const CURRENCIES = ['MYR', 'USD', 'SGD', 'EUR']; // added

// A request of one of these types is a failure of the asset.
export const FAILURE_REQUEST_TYPES = ['BREAKDOWN', 'CORRECTIVE'];
// Requests that never were a real failure.
export const NOT_A_FAILURE = ['REJECTED', 'DUPLICATE'];
// The same failure this many times within the window is a warning.
export const REPEAT_WINDOW_MONTHS = 12;
export const REPEAT_WARNING_COUNT = 3;

export const ORDER_DONE = ['COMPLETED', 'CLOSED'];
export const ORDER_OPEN_EXCLUDED = ['COMPLETED', 'CLOSED', 'CANCELLED'];
export const REQUEST_CLOSED = ['RESOLVED', 'REJECTED', 'DUPLICATE'];
export const HANDED_BACK = ['ACCEPTED', 'ACCEPTED_WITH_RESTRICTION'];
