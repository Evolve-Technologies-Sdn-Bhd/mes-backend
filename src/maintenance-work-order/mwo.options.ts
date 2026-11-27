// What maintenance work orders pick from. Lists the mockups gave are as given;
// those marked were filled in from the mockups' sample rows and are easy to
// change here.

export const WO_TYPES = ['BREAKDOWN', 'PREVENTIVE', 'PREDICTIVE', 'CORRECTIVE', 'CALIBRATION', 'INSPECTION', 'SAFETY', 'MODIFICATION', 'OTHER'];
export const SOURCE_TYPES = ['MAINTENANCE_REQUEST', 'PM_SCHEDULE', 'CONDITION_ALERT', 'INSPECTION', 'OPERATOR_REPORT', 'MANUAL', 'OTHER'];
// No reference to pick for these; one may still be keyed in.
export const FREE_SOURCES = ['CONDITION_ALERT', 'MANUAL', 'OTHER'];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL'];
// Whether a type of work is proven by a functional test and handed back to
// production before it closes. Defaults; each work order can say otherwise.
export const TEST_BY_DEFAULT = ['BREAKDOWN', 'PREVENTIVE', 'PREDICTIVE', 'CORRECTIVE', 'CALIBRATION', 'MODIFICATION'];
export const HANDOVER_BY_DEFAULT = ['BREAKDOWN', 'PREVENTIVE', 'PREDICTIVE', 'CORRECTIVE', 'MODIFICATION'];

export const DURATION_UOMS = ['MINUTES', 'HOURS', 'DAYS'];
export const TEAMS = ['Maintenance Team A', 'Maintenance Team B', 'Maintenance Team C', 'Maintenance Team D', 'QA Team', 'EHS Team']; // added
export const ROLES = ['TECHNICIAN', 'ENGINEER', 'INSPECTOR', 'SPECIALIST', 'CONTRACTOR', 'SUPERVISOR', 'SAFETY_INSPECTOR']; // from the sample rows
export const RESOURCE_TYPES = ['LABOUR', 'TOOL', 'EQUIPMENT', 'EXTERNAL_SERVICE']; // from the sample rows
export const SKILLS = ['Mechanical', 'Electrical', 'Electronics', 'Hydraulic', 'Pneumatic', 'Calibration', 'Robotics', 'Instrumentation', 'Control System', 'Safety', 'General Maintenance', 'Other'];
export const PERMIT_TYPES = ['LOTO', 'HOT_WORK', 'ELECTRICAL_WORK', 'CONFINED_SPACE', 'WORKING_AT_HEIGHT', 'SAFETY', 'GENERAL']; // from the sample rows
export const ISOLATION_TYPES = ['ELECTRICAL', 'MECHANICAL', 'HYDRAULIC', 'PNEUMATIC', 'THERMAL', 'CHEMICAL']; // added beyond the samples

export const ACTIVITY_TYPES = ['INSPECTION', 'DIAGNOSIS', 'REPAIR', 'REPLACEMENT', 'ADJUSTMENT', 'TEST', 'CLEANING', 'LUBRICATION', 'OTHER'];
export const TOOL_CONDITIONS = ['GOOD', 'FAIR', 'DAMAGED', 'DEFECTIVE', 'CALIBRATION_REQUIRED', 'NOT_INSPECTED'];
export const MATERIAL_CATEGORIES = ['SPARE_PART', 'CONSUMABLE', 'LUBRICANT', 'CHEMICAL', 'OTHER'];
export const USAGE_REASONS = ['REPLACEMENT', 'CONSUMPTION', 'REPAIR', 'TESTING', 'CLEANING', 'DAMAGE', 'OTHER'];
// What is measured, and in what. From the sample rows; others can be keyed in.
export const MEASUREMENTS = [
  { name: 'Vibration', uom: 'MM/S' },
  { name: 'Bearing Temperature', uom: '°C' },
  { name: 'Motor Temperature', uom: '°C' },
  { name: 'Oil Temperature', uom: '°C' },
  { name: 'Motor Current', uom: 'A' },
  { name: 'Hydraulic Pressure', uom: 'BAR' },
  { name: 'Air Pressure', uom: 'BAR' },
  { name: 'Gauge Accuracy', uom: '%' },
  { name: 'Heater Resistance', uom: 'OHM' },
  { name: 'Insulation Resistance', uom: 'MOHM' },
  { name: 'Noise Level', uom: 'DB' },
];
export const COMPLETION_STATUSES = ['COMPLETED', 'PARTIALLY_COMPLETED', 'SKIPPED'];
// A task is done for closing when it is completed, or skipped with a reason.
export const TASK_DONE = ['COMPLETED', 'SKIPPED'];

// Suggestions only; a diagnosis can name anything. From the sample rows.
export const FAILURE_MODES = ['Bearing Failure', 'Hydraulic Pressure Loss', 'Heater Failure', 'Robot Position Error', 'Pump Vibration', 'Motor Failure', 'Electrical Fault', 'Leakage', 'Overheating', 'Sensor Failure'];
export const IMMEDIATE_CAUSES = ['Excess Vibration', 'Damaged Seal', 'Burnt Element', 'Servo Failure', 'Bearing Wear', 'Loose Connection', 'Blocked Filter', 'Low Oil Level'];
export const ROOT_CAUSES = ['Lubrication Failure', 'Seal Wear', 'Overheating', 'Motor Degradation', 'Poor Lubrication', 'Misalignment', 'Contamination', 'Overload', 'Wear and Tear', 'Operator Error'];
export const DIAGNOSIS_METHODS = ['Inspection', 'Electrical Test', 'Diagnostic Test', 'Vibration Analysis', 'Thermography', 'Oil Analysis', 'Ultrasonic Test'];

export const REPAIR_ACTIONS = ['REPAIR', 'REPLACE', 'ADJUST', 'CLEAN', 'LUBRICATE', 'ALIGN', 'CALIBRATE', 'RESET', 'REFILL', 'MODIFY', 'OTHER'];
// These put a part or material in, so they name it.
export const REPAIR_NEEDS_MATERIAL = ['REPLACE', 'REFILL', 'LUBRICATE'];
export const REPAIR_STATUSES = ['COMPLETED', 'IN_PROGRESS', 'NOT_COMPLETED'];

export const TEST_TYPES = [
  'MACHINE_RUN', 'NO_LOAD_TEST', 'LOAD_TEST', 'FUNCTIONAL_TEST', 'SAFETY_TEST', 'ELECTRICAL_TEST', 'PRESSURE_TEST', 'LEAK_TEST',
  'VIBRATION_TEST', 'ACCURACY_TEST', 'HEATING_TEST', 'CALIBRATION_TEST', 'OTHER',
];
export const TEST_RESULTS = ['PASS', 'FAIL', 'PASS_WITH_RESTRICTION', 'NOT_APPLICABLE'];
export const TEST_PASSED = ['PASS', 'PASS_WITH_RESTRICTION'];
export const ACCEPTANCE_STATUSES = ['ACCEPTED', 'ACCEPTED_WITH_RESTRICTION', 'REJECTED', 'NOT_READY'];
export const ACCEPTED = ['ACCEPTED', 'ACCEPTED_WITH_RESTRICTION'];

export const EXCEPTION_TYPES = [
  'PART_DELAY', 'PART_UNAVAILABLE', 'TOOL_UNAVAILABLE', 'RESOURCE_SHORTAGE', 'VENDOR_DELAY', 'SCHEDULE_DELAY', 'EQUIPMENT_UNAVAILABLE',
  'SAFETY', 'QUALITY_ISSUE', 'SCOPE_CHANGE', 'TECHNICAL_ISSUE', 'OTHER',
];
// While one of these is open, the work waits for parts.
export const PARTS_EXCEPTIONS = ['PART_DELAY', 'PART_UNAVAILABLE', 'VENDOR_DELAY'];
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
// Open exceptions this severe stop a work order closing.
export const BLOCKING_SEVERITIES = ['HIGH', 'CRITICAL'];
export const EXCEPTION_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CANCELLED'];
export const EXCEPTION_OPEN = ['OPEN', 'IN_PROGRESS'];

export const ENTITY_TYPES = ['EVENT', 'LABOUR', 'MATERIAL_USAGE', 'TOOL_USAGE', 'MEASUREMENT', 'TASK_COMPLETION', 'DIAGNOSIS', 'REPAIR_ACTION', 'FUNCTIONAL_TEST', 'HANDOVER'];
// What each kind of record lets be corrected, and how the new value is read.
export const CORRECTABLE: Record<string, Record<string, { label: string; kind: 'number' | 'datetime' | 'text' | string[] }>> = {
  EVENT: { startTime: { label: 'Start Time', kind: 'datetime' }, endTime: { label: 'End Time', kind: 'datetime' }, description: { label: 'Activity Description', kind: 'text' }, remarks: { label: 'Remarks', kind: 'text' } },
  LABOUR: { startTime: { label: 'Start Time', kind: 'datetime' }, endTime: { label: 'End Time', kind: 'datetime' }, hours: { label: 'Hours', kind: 'number' } },
  MATERIAL_USAGE: { issuedQty: { label: 'Issued Quantity', kind: 'number' }, usedQty: { label: 'Used Quantity', kind: 'number' }, returnedQty: { label: 'Returned Quantity', kind: 'number' }, scrapQty: { label: 'Scrap Quantity', kind: 'number' } },
  TOOL_USAGE: { startTime: { label: 'Start Time', kind: 'datetime' }, endTime: { label: 'End Time', kind: 'datetime' }, conditionBefore: { label: 'Condition Before', kind: TOOL_CONDITIONS }, conditionAfter: { label: 'Condition After', kind: TOOL_CONDITIONS } },
  MEASUREMENT: { beforeValue: { label: 'Before Value', kind: 'number' }, afterValue: { label: 'After Value', kind: 'number' }, remarks: { label: 'Remarks', kind: 'text' } },
  TASK_COMPLETION: { status: { label: 'Completion Status', kind: COMPLETION_STATUSES }, notes: { label: 'Completion Notes', kind: 'text' } },
  DIAGNOSIS: { failureMode: { label: 'Failure Mode', kind: 'text' }, immediateCause: { label: 'Immediate Cause', kind: 'text' }, rootCause: { label: 'Root Cause', kind: 'text' }, notes: { label: 'Diagnosis Notes', kind: 'text' } },
  REPAIR_ACTION: { status: { label: 'Completion Status', kind: REPAIR_STATUSES }, description: { label: 'Action Description', kind: 'text' } },
  FUNCTIONAL_TEST: { result: { label: 'Test Result', kind: TEST_RESULTS }, notes: { label: 'Test Notes', kind: 'text' } },
  HANDOVER: { restrictionNotes: { label: 'Restriction Notes', kind: 'text' }, remarks: { label: 'Handover Remarks', kind: 'text' } },
};
export const CORRECTION_REASONS = ['DATA_ENTRY_ERROR', 'INCORRECT_READING', 'INCORRECT_QUANTITY', 'INCORRECT_TIME', 'WRONG_RECORD', 'SYSTEM_ERROR', 'OTHER'];

export const APPROVAL_TYPES = ['COMPLETION', 'HANDOVER', 'CORRECTION', 'CLOSURE'];
// Who signs each off. A role, not a person: anyone holding it may decide.
export const APPROVER: Record<string, string> = {
  COMPLETION: 'Maintenance Supervisor',
  CORRECTION: 'Maintenance Supervisor',
  CLOSURE: 'Maintenance Manager',
};
export const CLOSURE_RESULTS = ['SUCCESSFUL', 'SUCCESSFUL_WITH_RESTRICTIONS', 'UNSUCCESSFUL', 'CANCELLED'];

export const STATUSES = ['CREATED', 'SCHEDULED', 'ASSIGNED', 'IN_PROGRESS', 'AWAITING_PARTS', 'AWAITING_TEST', 'AWAITING_HANDOVER', 'COMPLETED', 'CLOSED', 'CANCELLED'];
// Before work starts the plan can still change; after closing nothing can.
export const PLANNING = ['CREATED', 'SCHEDULED', 'ASSIGNED'];
export const FINISHED = ['CLOSED', 'CANCELLED'];
