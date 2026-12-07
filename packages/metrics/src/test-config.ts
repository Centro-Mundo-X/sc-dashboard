/**
 * Fixtures for metric tests. Kept local so the engine tests do not depend on
 * the database package.
 *
 * Split in two on purpose: `STUDY_CONFIG` holds params that apply to every case,
 * while `CASE_CRITERIA` holds what belongs to one case.
 */

/** Params that apply to every session regardless of case. */
export const STUDY_CONFIG: Record<string, unknown> = {
  med_required_checks: ['patient', 'medication', 'dose', 'route', 'time'],
  dose_tolerance: 0,
  prep_sequence: ['supplies', 'expiry', 'draw'],
  kardex_required_fields: ['time', 'dose', 'route', 'observations'],
};

/** Expected values for the fixture case. */
export const CASE_CRITERIA = {
  medication_key: { medication: 'ceftriaxone', dose: 2, route: 'iv' },
  valid_supplies: ['syringe_10ml', 'needle_21g'],
};
