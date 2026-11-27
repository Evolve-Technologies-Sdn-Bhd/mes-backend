// Shared vocabulary for Dispatching.

export const SOURCES = ['CONFIRMED_SCHEDULE', 'MANUAL_SELECTION'] as const;
export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const;

export const CHECK_TYPES = [
  'WORK_ORDER_RELEASED',
  'PREVIOUS_OPERATION_COMPLETED',
  'MATERIAL_AVAILABLE',
  'RESOURCE_AVAILABLE',
  'TOOL_AVAILABLE',
  'WORK_INSTRUCTION_RELEASED',
  'QUALITY_HOLD_CLEARED',
  'OPERATOR_QUALIFIED',
] as const;

// The exception a failed check raises.
export const EXCEPTION_FOR: Record<string, { type: string; reason: string; severity: string }> = {
  WORK_ORDER_RELEASED: { type: 'WORK_ORDER_NOT_RELEASED', reason: 'WORK_ORDER_NOT_RELEASED', severity: 'HIGH' },
  PREVIOUS_OPERATION_COMPLETED: { type: 'PREVIOUS_OPERATION_INCOMPLETE', reason: 'PREVIOUS_OPERATION_OPEN', severity: 'MEDIUM' },
  MATERIAL_AVAILABLE: { type: 'MATERIAL_SHORTAGE', reason: 'MATERIAL_NOT_AVAILABLE', severity: 'HIGH' },
  RESOURCE_AVAILABLE: { type: 'RESOURCE_UNAVAILABLE', reason: 'NO_RESOURCE', severity: 'HIGH' },
  TOOL_AVAILABLE: { type: 'TOOL_UNAVAILABLE', reason: 'TOOL_NOT_ASSIGNED', severity: 'HIGH' },
  WORK_INSTRUCTION_RELEASED: { type: 'WORK_INSTRUCTION_MISSING', reason: 'WORK_INSTRUCTION_NOT_RELEASED', severity: 'MEDIUM' },
  QUALITY_HOLD_CLEARED: { type: 'QUALITY_HOLD', reason: 'QUALITY_HOLD_OPEN', severity: 'HIGH' },
  OPERATOR_QUALIFIED: { type: 'OPERATOR_UNAVAILABLE', reason: 'NO_QUALIFIED_OPERATOR', severity: 'MEDIUM' },
};

export const HOLD_TYPES = ['QUALITY_HOLD', 'NCR_HOLD', 'INSPECTION_HOLD'] as const;
export const REASSIGN_REASONS = ['MACHINE_FAILURE', 'CAPACITY_OVERLOAD', 'MAINTENANCE', 'OPERATOR_UNAVAILABLE', 'QUALITY_ISSUE', 'OTHER'] as const;

export const RESOLUTION_ACTIONS = [
  'RECHECK_MATERIAL',
  'REASSIGN_RESOURCE',
  'RESCHEDULE',
  'RELEASE_QUALITY_HOLD',
  'ASSIGN_OPERATOR',
  'CANCEL_DISPATCH',
  'IGNORE_EXCEPTION',
] as const;

// ── Item status ──────────────────────────────────────────────
// WAITING → READY → DISPATCHED → ACKNOWLEDGED → STARTED → COMPLETED, with
// NOT_READY, ON_HOLD and CANCELLED to the side. READY / NOT_READY are set by
// the ready check, DISPATCHED by release; the rest from the floor.
const MOVES: Record<string, string[]> = {
  WAITING: ['CANCELLED'],
  READY: ['CANCELLED'],
  NOT_READY: ['CANCELLED'],
  DISPATCHED: ['ACKNOWLEDGED', 'ON_HOLD', 'CANCELLED'],
  ACKNOWLEDGED: ['STARTED', 'ON_HOLD', 'CANCELLED'],
  STARTED: ['COMPLETED', 'ON_HOLD'],
  ON_HOLD: ['RESUME', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};
export const canMove = (from: string, to: string) => MOVES[from]?.includes(to) ?? false;

// Not yet released: the ready check may still set these.
export const PRE_RELEASE = ['WAITING', 'READY', 'NOT_READY'];
// Finished with: no longer on the floor, no longer checked.
export const CLOSED = ['COMPLETED', 'CANCELLED'];
// On the floor, holding its resource.
export const ON_FLOOR = ['DISPATCHED', 'ACKNOWLEDGED', 'STARTED', 'ON_HOLD'];
