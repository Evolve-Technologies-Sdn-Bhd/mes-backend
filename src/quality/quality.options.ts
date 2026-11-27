// Shared vocabulary for Quality Management.

export const PLAN_TYPES = ['INCOMING', 'IN_PROCESS', 'FINAL'];
export const ASSIGNMENT_TYPES = ['Product', 'Material', 'Operation', 'Work Center', 'Product + Operation'];
export const REVISIONS = Array.from({ length: 10 }, (_, i) => `Rev ${String(i + 1).padStart(2, '0')}`);

export const STAGE_TYPES = ['INCOMING', 'IN_PROCESS', 'FINAL', 'REWORK', 'RELEASE'];
export const SAMPLING_METHODS = ['100_PERCENT', 'FIXED_QUANTITY', 'PERCENTAGE', 'AQL'];
export const INSPECTION_LEVELS = ['I', 'II', 'III', 'S-1', 'S-2', 'S-3', 'S-4'];
export const FREQUENCIES = ['Every Lot', 'Every Batch', 'Every WO', 'Every Operation', 'Every Shift', 'Every X Units', 'First Piece', 'Periodic'];

export const DATA_TYPES = ['NUMBER', 'PASS_FAIL', 'TEXT', 'BOOLEAN', 'DATE_TIME', 'LIST'];
export const MEASUREMENT_TYPES = ['DIMENSION', 'WEIGHT', 'TEMPERATURE', 'PRESSURE', 'VOLUME', 'SPEED', 'TIME', 'APPEARANCE', 'FUNCTION', 'DOCUMENT_REVIEW', 'OTHER'];
export const CRITICALITIES = ['CRITICAL', 'MAJOR', 'MINOR'];
export const CRITERIA_TYPES = ['RANGE', 'MINIMUM', 'MAXIMUM', 'TARGET', 'EXACT_VALUE'];
export const ACCEPTANCE_RULES = ['Within Range', 'At Least Minimum', 'At Most Maximum', 'Equals Target', 'Must Match Expected Result', 'Must Be In Allowed List', 'Manual Review'];
export const METHOD_TYPES = ['MEASUREMENT', 'VISUAL', 'FUNCTIONAL_TEST', 'DOCUMENT_REVIEW', 'SAMPLING', 'OTHER'];
export const EQUIPMENT_TYPES = ['Caliper', 'Micrometer', 'Height Gauge', 'CMM', 'Weighing Scale', 'Thermometer', 'Pressure Gauge', 'Hardness Tester', 'Visual Aid', 'Other'];
export const FAILURE_CONDITIONS = [
  'Result Outside Acceptance Criteria',
  'Result Not Expected',
  'Sample Rejected',
  'Sampling Failure',
  'Inspection Not Completed',
  'Missing Inspection Data',
  'Inspection Overdue',
  'Equipment Failure',
  'Calibration Invalid',
  'Inspection Method/Procedure Failure',
  'Manual Failure Detection',
];
export const REACTION_ACTIONS = [
  'Continue',
  'Repeat Inspection',
  'Reinspect Sample',
  'Hold',
  'Reject',
  'Create NCR',
  'Create Rework',
  'Stop Operation',
  'Scrap',
  'Release Hold',
  'Notify Supervisor',
  'Escalate to QA/QC',
];

// The plan moves through these; a reviewer can send it back from either review.
export const REVIEW_STAGES = ['Technical Review', 'QA Approval'];
export const EDITABLE = ['DRAFT', 'REJECTED'];
