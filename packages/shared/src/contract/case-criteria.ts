/**
 * Shape of a clinical case's expected values.
 *
 * These are the values a session is compared against. They belong to the case,
 * not to the session: a session records what the participant did, the case says
 * what was expected.
 *
 * Every field is optional so a case can be registered before its clinical
 * values are defined. Metrics whose reference is missing report
 * `not_evaluable` instead of comparing against an invented default.
 */

import * as v from 'valibot';
import { CaseIdSchema } from './schemas.ts';

export const MedicationKeySchema = v.object({
  /** Drug the prescription asks for. */
  medication: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  /** Dose the prescription asks for, in the case's unit. */
  dose: v.pipe(v.number(), v.minValue(0)),
  /** Route the prescription asks for. */
  route: v.pipe(v.string(), v.minLength(1), v.maxLength(32)),
});
export type MedicationKey = v.InferOutput<typeof MedicationKeySchema>;

export const CaseCriteriaSchema = v.object({
  /** Prescription for the case: drug, dose and route. */
  medication_key: v.optional(MedicationKeySchema),
  /** Supplies the case accepts as a valid substitute when one is missing. */
  valid_supplies: v.optional(v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(64)))),
});
export type CaseCriteria = v.InferOutput<typeof CaseCriteriaSchema>;

export const CaseSchema = v.object({
  id: CaseIdSchema,
  label: v.pipe(v.string(), v.minLength(1), v.maxLength(120)),
  version: v.pipe(v.number(), v.integer(), v.minValue(1)),
  criteria: v.nullish(CaseCriteriaSchema, null),
  approved: v.boolean(),
});
export type CaseDefinition = v.InferOutput<typeof CaseSchema>;

/**
 * Reports which criteria a case is still missing. Empty means complete.
 *
 * Used to warn in the dashboard instead of letting a case silently produce
 * `not_evaluable` metrics.
 */
export function missingCriteria(criteria: CaseCriteria | null): string[] {
  if (!criteria) return ['medication_key', 'valid_supplies'];

  const missing: string[] = [];
  if (!criteria.medication_key) missing.push('medication_key');
  if (!criteria.valid_supplies || criteria.valid_supplies.length === 0) {
    missing.push('valid_supplies');
  }
  return missing;
}
