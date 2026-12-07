/**
 * Seed data for a fresh database.
 *
 * Two things live here, and they are different in nature:
 *
 * - `STUDY_CONFIG_SEED`: params that apply to every session, whatever the case.
 * - `CASE_SEED`: the case catalog, with the expected values each case compares
 *   against.
 *
 * Both ship unapproved. `study_config.approved` and `cases.approved` are what
 * stop a provisional value from being read as a clinical criterion.
 */

export interface StudyConfigSeed {
  key: string;
  value: unknown;
  description: string;
}

export interface CaseSeed {
  id: string;
  label: string;
  /** Missing pieces are left out on purpose and surface in the dashboard. */
  criteria: Record<string, unknown> | null;
}

/** Params that apply to every session, regardless of case. */
export const STUDY_CONFIG_SEED: readonly StudyConfigSeed[] = [
  {
    key: 'med_required_checks',
    value: ['patient', 'medication', 'dose', 'route', 'time'],
    description: '«Correctos» de enfermería exigidos antes de administrar un medicamento.',
  },
  {
    key: 'dose_tolerance',
    value: 0,
    description:
      'Margen absoluto aceptado entre la dosis cargada y la prescrita. Cero exige coincidencia exacta.',
  },
  {
    key: 'prep_sequence',
    value: ['supplies', 'expiry', 'draw'],
    description: 'Orden crítico de la secuencia de preparación del medicamento.',
  },
  {
    key: 'kardex_required_fields',
    value: ['time', 'dose', 'route', 'observations'],
    description: 'Campos del Kárdex que el caso espera encontrar completos.',
  },
];

/**
 * The case catalog.
 *
 * `case-02-pending` ships without criteria on purpose: its clinical values are
 * not defined yet, and the dashboard reports the gap instead of producing
 * `not_evaluable` metrics silently.
 */
export const CASE_SEED: readonly CaseSeed[] = [
  {
    id: 'case-01-standard',
    label: 'Indicación estándar',
    criteria: {
      medication_key: { medication: 'ceftriaxone', dose: 2, route: 'iv' },
      valid_supplies: ['syringe_10ml', 'needle_21g'],
    },
  },
  {
    // Registered without criteria on purpose: the dashboard has to say which
    // case is incomplete instead of computing metrics against nothing.
    id: 'case-02-pending',
    label: 'Indicación pendiente de definir',
    criteria: null,
  },
];
