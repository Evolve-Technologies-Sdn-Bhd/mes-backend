// Shared vocabulary for maintenance requests. Served through
// GET /maintenance-requests/vocabulary.

export const REQUEST_TYPES = ['BREAKDOWN', 'CORRECTIVE', 'PREVENTIVE', 'INSPECTION', 'CALIBRATION', 'SAFETY', 'UTILITY', 'OTHER'];
export const SOURCE_TYPES = ['OPERATOR_TERMINAL', 'EQUIPMENT_CHECK', 'DOWNTIME', 'QUALITY', 'PRODUCTION', 'MANUAL'];

export const SYMPTOM_CODES = [
  'ABNORMAL_NOISE', 'ABNORMAL_VIBRATION', 'OVERHEATING', 'LEAKAGE', 'LOW_PRESSURE', 'HIGH_PRESSURE', 'NO_POWER', 'NO_START',
  'INTERMITTENT_OPERATION', 'SLOW_OPERATION', 'ERRATIC_OPERATION', 'POOR_PERFORMANCE', 'EXCESSIVE_WEAR', 'BREAKAGE', 'JAMMING',
  'MISALIGNMENT', 'UNUSUAL_SMELL', 'ERROR_DISPLAY', 'ALARM_TRIGGERED', 'OTHER',
];
export const FAILURE_CODES = [
  'MECHANICAL_FAILURE', 'ELECTRICAL_FAILURE', 'ELECTRONIC_FAILURE', 'HYDRAULIC_FAILURE', 'PNEUMATIC_FAILURE', 'CONTROL_SYSTEM_FAILURE',
  'SENSOR_FAILURE', 'MOTOR_FAILURE', 'BEARING_FAILURE', 'LUBRICATION_FAILURE', 'COOLING_SYSTEM_FAILURE', 'POWER_SUPPLY_FAILURE',
  'SOFTWARE_SYSTEM_FAILURE', 'STRUCTURAL_FAILURE', 'WEAR_AND_TEAR', 'UNKNOWN', 'OTHER',
];
// Fixed until machine alarms come in over IoT.
export const ALARM_CODES = [
  'ALM-102 Coolant Level Low', 'ALM-115 Motor Not Responding', 'ALM-208 Hydraulic Oil Leak', 'ALM-221 Pressure Below Setpoint',
  'ALM-330 Spindle Bearing Noise', 'ALM-332 Spindle Over Temperature', 'ALM-410 Vibration High', 'ALM-508 Air Pressure Unstable',
  'ALM-612 Safety Guard Open', 'ALM-721 Temperature Sensor Fault',
];
export const OBSERVED_CONDITIONS = [
  'STOPPED', 'RUNNING', 'RUNNING_ABNORMALLY', 'REDUCED_PERFORMANCE', 'INTERMITTENT', 'LEAKING', 'DAMAGED', 'BROKEN', 'OVERHEATING',
  'ABNORMAL_NOISE', 'ABNORMAL_VIBRATION', 'ALARM_ACTIVE', 'NO_VISIBLE_ISSUE', 'UNKNOWN', 'OTHER',
];

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL'];
export const ASSET_CRITICALITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'NOT ASSESSED'];
export const PRODUCTION_STATUSES = ['Stopped', 'Running', 'Reduced'];
export const YES_NO = ['Yes', 'No'];
export const SUSPECTED_CAUSES = [
  'Bearing Failure', 'Belt Failure', 'Gear Failure', 'Motor Failure', 'Pump Failure', 'Seal Failure', 'Lubrication Failure', 'Overheating',
  'Overload', 'Misalignment', 'Loose Connection', 'Electrical Failure', 'Sensor Failure', 'Wiring Failure', 'Power Supply Failure',
  'Hydraulic Leak', 'Pneumatic Leak', 'Pressure Loss', 'Control System Failure', 'Software Error', 'Wear and Tear', 'Contamination',
  'Jamming', 'Corrosion', 'Structural Damage', 'Unknown', 'Other',
];
export const SKILLS = [
  'Mechanical', 'Electrical', 'Electronics', 'Hydraulic', 'Pneumatic', 'Instrumentation', 'Control System', 'PLC', 'Automation',
  'IT System', 'Safety', 'General Maintenance', 'Other',
];
export const CAPACITY_UOMS = ['EA/HR', 'KG/HR', 'M/HR', 'L/HR', 'LOT/HR', 'BATCH/HR', 'UNIT/HR', 'OTHER'];
export const DURATION_UOMS = ['MINUTES', 'HOURS', 'DAYS'];

export const TRIAGE_DECISIONS = ['CREATE_WORK_ORDER', 'RESOLVE_DIRECTLY', 'MONITOR', 'DEFER', 'REJECT', 'DUPLICATE', 'REQUIRE_INSPECTION', 'REQUIRE_VENDOR'];
// The request's status each decision leaves it in.
export const DECISION_STATUS: Record<string, string> = {
  CREATE_WORK_ORDER: 'WO_CREATED',
  RESOLVE_DIRECTLY: 'RESOLVED',
  MONITOR: 'MONITORING',
  DEFER: 'DEFERRED',
  REJECT: 'REJECTED',
  DUPLICATE: 'DUPLICATE',
  REQUIRE_INSPECTION: 'INSPECTION_REQUIRED',
  REQUIRE_VENDOR: 'VENDOR_REQUIRED',
};
export const DUPLICATE_REASONS = ['SAME_PROBLEM', 'SAME_MACHINE', 'SAME_FAILURE', 'SAME_DOWNTIME_EVENT', 'OTHER'];
export const CONTAINMENT_TYPES = ['MACHINE_STOP', 'SPEED_REDUCTION', 'LOAD_REDUCTION', 'ISOLATE_EQUIPMENT', 'SAFETY_LOCKOUT', 'QUARANTINE', 'OTHER'];
export const CONTAINMENT_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'NOT_REQUIRED'];
export const TEAMS = ['Maintenance Team A', 'Maintenance Team B', 'Maintenance Team C'];
export const ESCALATION_LEVELS = ['L1', 'L2', 'L3'];
export const ESCALATE_TO: Record<string, string> = { L1: 'Maintenance Supervisor', L2: 'Maintenance Manager', L3: 'Plant Manager' };

// A request can still be edited or removed only before anyone acts on it.
export const EDITABLE = ['OPEN'];
// Closed one way or another: no further triage.
export const CLOSED = ['RESOLVED', 'REJECTED', 'DUPLICATE'];
