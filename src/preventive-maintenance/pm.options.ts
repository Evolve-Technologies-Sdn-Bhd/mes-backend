// What preventive maintenance plans pick from. Lists the mockups gave are as
// given; the rest (marked) were filled in and are easy to change here.

export const STRATEGIES = ['TIME_BASED', 'METER_BASED', 'CONDITION_BASED', 'HYBRID']; // HYBRID added
export const PM_TYPES = ['PREVENTIVE', 'PREDICTIVE', 'INSPECTION', 'LUBRICATION', 'CALIBRATION']; // beyond the first two: added
export const DURATION_UOMS = ['MINUTES', 'HOURS', 'DAYS'];
export const RESPONSE_TYPES = ['PASS_FAIL', 'NUMBER', 'TEXT', 'LIST', 'YES_NO'];

export const TRIGGER_TYPES = ['TIME', 'METER', 'CONDITION', 'MANUAL'];
export const TIME_UOMS = ['DAYS', 'WEEKS', 'MONTHS', 'YEARS'];
export const METERS = [
  { code: 'RUN_HOUR', name: 'Running Hours', uom: 'HOURS', use: 'Total machine operating time' },
  { code: 'OPER_HOUR', name: 'Operating Hours', uom: 'HOURS', use: 'Equipment operating duration' },
  { code: 'ENG_HOUR', name: 'Engine Hours', uom: 'HOURS', use: 'Engine-powered equipment' },
  { code: 'CYCLE', name: 'Cycle Count', uom: 'CYCLES', use: 'Machine/production cycles' },
  { code: 'PROD_COUNT', name: 'Production Count', uom: 'PCS', use: 'Units produced' },
  { code: 'DISTANCE', name: 'Distance', uom: 'KM', use: 'Vehicle/mobile equipment' },
  { code: 'ENERGY', name: 'Energy Consumption', uom: 'KWH', use: 'Electrical equipment' },
  { code: 'RUN_COUNT', name: 'Runtime Count', uom: 'STARTS', use: 'Number of equipment starts' },
  { code: 'ROTATION', name: 'Rotation Count', uom: 'COUNT', use: 'Rotating equipment' },
  { code: 'SHOT', name: 'Shot Count', uom: 'SHOTS', use: 'Injection molding / die casting' },
  { code: 'PRINT', name: 'Print Count', uom: 'PAGES', use: 'Printing equipment' },
  { code: 'USAGE_HOUR', name: 'Usage Hours', uom: 'HOURS', use: 'General equipment usage' },
];
// What a condition trigger watches. Added: the mockup showed one example.
export const CONDITION_PARAMETERS = [
  { code: 'SPINDLE_TEMP', name: 'Spindle Temperature', uom: '°C' },
  { code: 'MOTOR_TEMP', name: 'Motor Temperature', uom: '°C' },
  { code: 'BEARING_TEMP', name: 'Bearing Temperature', uom: '°C' },
  { code: 'OIL_TEMP', name: 'Oil Temperature', uom: '°C' },
  { code: 'VIBRATION', name: 'Vibration', uom: 'MM/S' },
  { code: 'HYD_PRESSURE', name: 'Hydraulic Pressure', uom: 'BAR' },
  { code: 'AIR_PRESSURE', name: 'Air Pressure', uom: 'BAR' },
  { code: 'OIL_LEVEL', name: 'Oil Level', uom: '%' },
  { code: 'COOLANT_LEVEL', name: 'Coolant Level', uom: '%' },
  { code: 'MOTOR_CURRENT', name: 'Motor Current', uom: 'A' },
  { code: 'NOISE', name: 'Noise Level', uom: 'DB' },
];
export const CONDITION_OPERATORS = ['GREATER_THAN', 'GREATER_THAN_OR_EQUAL', 'LESS_THAN', 'LESS_THAN_OR_EQUAL', 'EQUAL'];
export const OPERATOR_SIGN: Record<string, string> = {
  GREATER_THAN: '>',
  GREATER_THAN_OR_EQUAL: '≥',
  LESS_THAN: '<',
  LESS_THAN_OR_EQUAL: '≤',
  EQUAL: '=',
};

export const SCHEDULE_TYPES = ['RECURRING', 'ONE_TIME'];
export const RECURRENCES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
export const INTERVAL_UOM: Record<string, string> = { DAILY: 'DAYS', WEEKLY: 'WEEKS', MONTHLY: 'MONTHS', YEARLY: 'YEARS' };
export const DAY_RULES = ['DAY_OF_MONTH', 'NTH_WEEKDAY', 'LAST_DAY'];
export const WEEKS = ['1ST', '2ND', '3RD', '4TH', 'LAST'];
export const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
export const CALENDARS = ['Production Maintenance Calendar', 'Equipment Maintenance Calendar', 'Facility Maintenance Calendar', 'Fleet Maintenance Calendar'];
export const SHIFTS = ['Morning', 'Afternoon', 'Night'];

export const RESOURCE_TYPES = ['TECHNICIAN', 'SUPERVISOR', 'INSPECTOR', 'SPECIALIST', 'CONTRACTOR', 'SAFETY_OFFICER'];
export const SKILLS = [
  'Mechanical', 'Electrical', 'Electronics', 'Hydraulic', 'Pneumatic', 'Lubrication', 'Instrumentation', 'Control System', 'PLC',
  'Maintenance', 'Equipment Inspection', 'CNC Service', 'Safety', 'General Maintenance', 'Other',
];
export const TEAMS = ['Maintenance Team A', 'Maintenance Team B', 'Maintenance Team C', 'QA Team', 'EHS Team'];
// An outside party only does the work of these types.
export const SUPPLIER_TYPES = ['SPECIALIST', 'CONTRACTOR'];
export const TOOL_TYPES = ['HAND_TOOL', 'POWER_TOOL', 'TEST_EQUIPMENT', 'MEASUREMENT_TOOL', 'MAINTENANCE_TOOL', 'LIFTING_EQUIPMENT'];
export const SAFETY_REQUIREMENTS = [
  'Electrical Isolation', 'Mechanical Isolation', 'Hydraulic Isolation', 'Pneumatic Isolation', 'Working at Height', 'Hot Surface',
  'Chemical Handling', 'Confined Space', 'Lifting Operation',
];
export const PPE = ['Electrical PPE', 'Safety Gloves', 'Safety Glasses', 'Harness', 'Heat Resistant Gloves', 'Chemical Gloves', 'Face Shield', 'Ear Protection'];

export const GENERATION_METHODS = ['NEXT_DUE', 'METER_THRESHOLD', 'CONDITION_TRIGGER', 'MANUAL'];
export const GENERATE_BEFORE_UOMS = ['DAYS', 'HOURS', 'CYCLES'];
export const WO_TYPES = ['PREVENTIVE', 'PREDICTIVE', 'INSPECTION', 'CALIBRATION', 'CORRECTIVE'];
export const OVERDUE_ACTIONS = ['ESCALATE', 'CREATE_WO', 'NOTIFY', 'BLOCK_ASSET', 'MANUAL_REVIEW'];

export const PLAN_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'REJECTED', 'INACTIVE'];
// Only these can be changed or deleted; the rest are under review or in use.
export const EDITABLE = ['DRAFT', 'REJECTED'];
