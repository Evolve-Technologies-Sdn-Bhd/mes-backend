// Whether a reading meets its characteristic. Mirrored for the screen in
// MES/src/views/Quality/component/evaluate.js; the server's answer is the one
// that is kept.

export interface Criteria {
  dataType: string;
  criteriaType?: string | null;
  target?: number | null;
  lowerLimit?: number | null;
  upperLimit?: number | null;
  expectedResult?: string | null;
  allowedResults?: string[] | null;
}

// 'Pass', 'Fail', or null where a person has to judge it (text, dates).
export function evaluate(c: Criteria, actual: unknown): 'Pass' | 'Fail' | null {
  if (actual === undefined || actual === null || String(actual).trim() === '') return null;
  const value = String(actual).trim();

  if (c.dataType === 'NUMBER') {
    const n = Number(value);
    if (!Number.isFinite(n)) return 'Fail';
    const lo = c.lowerLimit ?? null;
    const hi = c.upperLimit ?? null;
    const t = c.target ?? null;
    const ok =
      c.criteriaType === 'MINIMUM' ? lo !== null && n >= lo
      : c.criteriaType === 'MAXIMUM' ? hi !== null && n <= hi
      : c.criteriaType === 'TARGET' || c.criteriaType === 'EXACT_VALUE' ? t !== null && n === t
      : lo !== null && hi !== null && n >= lo && n <= hi;
    return ok ? 'Pass' : 'Fail';
  }
  if (c.dataType === 'PASS_FAIL' || c.dataType === 'BOOLEAN') {
    return value.toUpperCase() === String(c.expectedResult ?? '').toUpperCase() ? 'Pass' : 'Fail';
  }
  if (c.dataType === 'LIST') {
    const allowed = (c.allowedResults ?? []).map((a) => a.toLowerCase());
    // "Reject" is offered so it can be recorded, not so it passes.
    return allowed.includes(value.toLowerCase()) && value.toLowerCase() !== 'reject' ? 'Pass' : 'Fail';
  }
  return null;
}
