import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parseSessionJsonl } from '@sc/shared';
import { CASE_CRITERIA, STUDY_CONFIG } from './test-config.ts';
import { evaluateSession, INDICATORS } from './engine.ts';

const fixture = readFileSync(
  new URL('../../../fixtures/session-01-complete.jsonl', import.meta.url),
  'utf8',
);

function parseFixture(text: string) {
  const parsed = parseSessionJsonl(text);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error('fixture must parse');
  return parsed.session;
}

function fixtureSession() {
  return parseFixture(fixture);
}

function evaluate(session: ReturnType<typeof fixtureSession>, caseCriteria = CASE_CRITERIA) {
  return evaluateSession({ session, config: STUDY_CONFIG, caseCriteria });
}

function metricOf(results: ReturnType<typeof evaluateSession>, indicator: string, name: string) {
  const found = results.results
    .find((r) => r.indicator === indicator)
    ?.metrics.find((m) => m.name === name);
  assert.ok(found, `missing metric ${indicator}.${name}`);
  return found.value;
}

describe('evaluateSession', () => {
  it('evaluates every indicator', () => {
    const result = evaluate(fixtureSession());
    assert.equal(result.results.length, 19);
  });

  it('reads the breathing observation from the chest gaze', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    const m1 = metricOf(result, 'breathing', 'observation_completed');
    assert.deepEqual(m1, { kind: 'boolean', value: true });
  });

  it('matches the respiratory rate against the case key', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'breathing', 'matches_key'), { kind: 'boolean', value: true });
  });

  it('measures time from observation to record', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    const m3 = metricOf(result, 'breathing', 'time_to_record_ms');
    assert.equal(m3.kind, 'number');
    // 14:32:31.200 -> 14:33:02.300
    assert.equal(m3.kind === 'number' ? m3.value : -1, 31100);
  });

  it('matches the cuff against the case key', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'blood_pressure', 'cuff_matches'), { kind: 'boolean', value: true });
  });

  it('flags a wrong cuff', () => {
    const session = fixtureSession();
    session.events = session.events.map((event) =>
      event.action === 'cuff_selected' ? { ...event, value: 'small' } : event,
    );
    const result = evaluateSession({ session, config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'blood_pressure', 'cuff_matches'), { kind: 'boolean', value: false });
  });

  it('reports no pulse correction when none happened', () => {
    // The fixture corrects the cuff, not the pulse, so M3 is false here.
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'pulse', 'corrected_before_confirm'), { kind: 'boolean', value: false });
  });

  it('detects a pulse correction inside its own procedure', () => {
    const session = fixtureSession();
    session.events = session.events.map((event) =>
      event.action === 'value_recorded' && event.object === 'field_pulse'
        ? { ...event, outcome: 'corrected' as const }
        : event,
    );
    const result = evaluateSession({ session, config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'pulse', 'corrected_before_confirm'), { kind: 'boolean', value: true });
  });

  it('counts every communicated instruction', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    const m1 = metricOf(result, 'patient_preparation', 'instructions_ratio');
    assert.equal(m1.kind, 'ratio');
    if (m1.kind !== 'ratio') return;
    assert.equal(m1.numerator, 3);
    assert.equal(m1.denominator, 3);
  });

  it('marks an omitted instruction as a ratio below one', () => {
    const session = fixtureSession();
    session.events = session.events.map((event) =>
      event.action === 'phrase_communicated' && event.context?.['phrase_id'] === 2
        ? { ...event, outcome: 'omitted' as const }
        : event,
    );
    const result = evaluateSession({ session, config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    const m1 = metricOf(result, 'patient_preparation', 'instructions_ratio');
    assert.equal(m1.kind, 'ratio');
    if (m1.kind !== 'ratio') return;
    assert.equal(m1.numerator, 2);
    assert.equal(m1.denominator, 3);
  });

  it('counts the study selection against the request', () => {
    const result = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(metricOf(result, 'identity_verification', 'study_matches_request'), {
      kind: 'boolean',
      value: true,
    });
  });

  it('returns not_evaluable when a global parameter is missing', () => {
    const config = { ...STUDY_CONFIG } as Record<string, unknown>;
    delete config['min_gaze_ms'];
    const result = evaluateSession({ session: fixtureSession(), config, caseCriteria: CASE_CRITERIA });
    const m1 = metricOf(result, 'breathing', 'observation_completed');
    assert.equal(m1.kind, 'not_evaluable');
  });

  it('evaluates the four scenes of a complete session', () => {
    const result = evaluate(fixtureSession());
    assert.equal(result.results.length, 19);
    assert.ok(result.results.every((r) => r.complete));
    assert.equal(result.complete, true);
    assert.equal(result.notEvaluableCount, 0);
  });

  it('reports a scene with no events as not_evaluable instead of zero', () => {
    // A participant who never entered the medication scene: zeros would read as
    // failure, so the engine must say it has no data.
    const session = fixtureSession();
    session.events = session.events.filter((e) => e.scene !== 'medication');
    const result = evaluate(session);

    const medication = result.results.filter((r) => r.scene === 'medication');
    assert.equal(medication.length, 6);
    assert.ok(medication.every((r) => r.metrics.every((m) => m.value.kind === 'not_evaluable')));
    assert.deepEqual(metricOf(result, 'prescription_check', 'checks_completed_ratio'), {
      kind: 'not_evaluable',
      reason: 'procedure has no events',
    });

    const played = result.results.filter((r) => r.scene !== 'medication');
    assert.ok(played.every((r) => r.complete));
    assert.equal(result.notEvaluableCount, 18);
  });

  it('never returns a silent false for missing data', () => {
    const result = evaluateSession({ session: fixtureSession(), config: {}, caseCriteria: CASE_CRITERIA });
    assert.equal(result.complete, false);
    assert.ok(result.notEvaluableCount > 0);
  });

  it('marks case-dependent metrics not_evaluable when the case has no criteria', () => {
    const result = evaluateSession({
      session: fixtureSession(),
      config: STUDY_CONFIG,
      caseCriteria: {},
    });
    const cuff = metricOf(result, 'blood_pressure', 'cuff_matches');
    assert.equal(cuff.kind, 'not_evaluable');
    const phrases = metricOf(result, 'text_validation', 'phrases_classified_ratio');
    assert.equal(phrases.kind, 'not_evaluable');
    assert.equal(result.complete, false);
  });

  it('is deterministic', () => {
    const a = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    const b = evaluateSession({ session: fixtureSession(), config: STUDY_CONFIG, caseCriteria: CASE_CRITERIA });
    assert.deepEqual(a, b);
  });

  describe('medication scene', () => {
    it('counts the nursing checks and compares the drug with the prescription', () => {
      const result = evaluate(fixtureSession());
      const m1 = metricOf(result, 'prescription_check', 'checks_completed_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 5);
      assert.equal(m1.denominator, 5);
      assert.deepEqual(metricOf(result, 'prescription_check', 'medication_matches'), {
        kind: 'boolean',
        value: true,
      });
      assert.deepEqual(metricOf(result, 'prescription_check', 'latency_before_selection_ms'), {
        kind: 'number',
        value: 45000,
      });
    });

    it('flags a drug that is not the prescribed one', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'medication_selected' ? { ...event, value: 'metamizole' } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'prescription_check', 'medication_matches'), {
        kind: 'boolean',
        value: false,
      });
    });

    it('checks the preparation order and the recovery after the alert', () => {
      const result = evaluate(fixtureSession());
      const m1 = metricOf(result, 'preparation_sequence', 'steps_in_order_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 3);
      assert.equal(m1.denominator, 3);
      assert.deepEqual(metricOf(result, 'preparation_sequence', 'blocked_interactions'), {
        kind: 'number',
        value: 0,
      });
      assert.deepEqual(metricOf(result, 'preparation_sequence', 'recovery_after_alert_ms'), {
        kind: 'number',
        value: 22000,
      });
    });

    it('drops a step that never happened out of the order', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'prep_step' && event.object === 'expiry' ? { ...event, object: 'label' } : event,
      );
      const m1 = metricOf(evaluate(session), 'preparation_sequence', 'steps_in_order_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 2);
      assert.equal(m1.denominator, 3);
    });

    it('counts blocked interactions', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'prep_step' && event.object === 'draw' ? { ...event, action: 'interaction_blocked' } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'preparation_sequence', 'blocked_interactions'), {
        kind: 'number',
        value: 1,
      });
    });

    it('accepts a valid alternative or a restock when the supply is missing', () => {
      const result = evaluate(fixtureSession());
      assert.deepEqual(metricOf(result, 'supply_management', 'valid_alternative_or_restock'), {
        kind: 'boolean',
        value: true,
      });
      assert.deepEqual(metricOf(result, 'supply_management', 'incompatible_supply_uses'), {
        kind: 'number',
        value: 0,
      });
      assert.deepEqual(metricOf(result, 'supply_management', 'time_to_resolution_ms'), {
        kind: 'number',
        value: 14000,
      });
    });

    it('accepts a restock request even without an alternative', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'alternative_selected' ? { ...event, action: 'restock_requested' } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'supply_management', 'valid_alternative_or_restock'), {
        kind: 'boolean',
        value: true,
      });
    });

    it('flags a supply the case rules out', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'supply_used' ? { ...event, value: 'needle_18g' } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'supply_management', 'incompatible_supply_uses'), {
        kind: 'number',
        value: 1,
      });
    });

    it('compares the loaded dose and the route with the key', () => {
      const result = evaluate(fixtureSession());
      assert.deepEqual(metricOf(result, 'dose_preparation', 'dose_within_tolerance'), {
        kind: 'boolean',
        value: true,
      });
      assert.deepEqual(metricOf(result, 'dose_preparation', 'route_matches'), {
        kind: 'boolean',
        value: true,
      });
      assert.deepEqual(metricOf(result, 'dose_preparation', 'dose_adjustments'), {
        kind: 'number',
        value: 0,
      });
    });

    it('flags a dose outside the tolerance', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'dose_set' ? { ...event, value: 3 } : event,
      );
      const exact = metricOf(evaluate(session), 'dose_preparation', 'dose_within_tolerance');
      assert.deepEqual(exact, { kind: 'boolean', value: false });

      const tolerant = evaluateSession({
        session,
        config: { ...STUDY_CONFIG, dose_tolerance: 1 },
        caseCriteria: CASE_CRITERIA,
      });
      assert.deepEqual(metricOf(tolerant, 'dose_preparation', 'dose_within_tolerance'), {
        kind: 'boolean',
        value: true,
      });
    });

    it('requires the tolerance to be configured instead of assuming exact', () => {
      const config = { ...STUDY_CONFIG } as Record<string, unknown>;
      delete config['dose_tolerance'];
      const result = evaluateSession({
        session: fixtureSession(),
        config,
        caseCriteria: CASE_CRITERIA,
      });
      assert.equal(metricOf(result, 'dose_preparation', 'dose_within_tolerance').kind, 'not_evaluable');
    });

    it('checks the Kárdex fields and the agreement with what was administered', () => {
      const result = evaluate(fixtureSession());
      const m1 = metricOf(result, 'kardex_record', 'kardex_fields_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 4);
      assert.equal(m1.denominator, 4);
      assert.deepEqual(metricOf(result, 'kardex_record', 'kardex_discrepancies'), {
        kind: 'number',
        value: 0,
      });
    });

    it('flags a Kárdex that disagrees with what was administered', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'kardex_field_recorded' && event.object === 'dose' ? { ...event, value: 3 } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'kardex_record', 'kardex_discrepancies'), {
        kind: 'number',
        value: 1,
      });
    });

    it('counts a close attempt with fields still missing', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'kardex_field_recorded' && event.object === 'observations'
          ? { ...event, action: 'kardex_close_attempted', outcome: 'omitted' as const }
          : event,
      );
      const result = evaluate(session);
      assert.deepEqual(metricOf(result, 'kardex_record', 'incomplete_close_attempts'), {
        kind: 'number',
        value: 1,
      });
      const m1 = metricOf(result, 'kardex_record', 'kardex_fields_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 3);
    });

    it('requires the double check before administering', () => {
      const result = evaluate(fixtureSession());
      assert.deepEqual(metricOf(result, 'time_pressure', 'double_check_completed'), {
        kind: 'boolean',
        value: true,
      });

      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'double_check_completed'
          ? { ...event, occurred_at: '2026-11-05T15:03:20.000Z' }
          : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'time_pressure', 'double_check_completed'), {
        kind: 'boolean',
        value: false,
      });
    });

    it('measures the omission rate inside alarm windows only', () => {
      const result = evaluate(fixtureSession());
      const m2 = metricOf(result, 'time_pressure', 'error_rate_during_alarms');
      assert.equal(m2.kind, 'ratio');
      if (m2.kind !== 'ratio') return;
      assert.equal(m2.numerator, 0);
      assert.equal(m2.denominator, 2);

      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'timer_checked' ? { ...event, outcome: 'omitted' as const } : event,
      );
      const omitted = metricOf(evaluate(session), 'time_pressure', 'error_rate_during_alarms');
      assert.equal(omitted.kind, 'ratio');
      if (omitted.kind !== 'ratio') return;
      assert.equal(omitted.numerator, 1);
      assert.equal(omitted.denominator, 2);
    });

    it('leaves the other scenes without data when only medication was played', () => {
      const session = fixtureSession();
      session.events = session.events.filter(
        (e) => e.scene === 'medication' || e.scene === 'outside',
      );
      const result = evaluate(session);

      assert.deepEqual(metricOf(result, 'breathing', 'observation_completed'), {
        kind: 'not_evaluable',
        reason: 'procedure has no events',
      });
      assert.ok(result.results.filter((r) => r.scene === 'medication').every((r) => r.complete));
    });
  });
});
