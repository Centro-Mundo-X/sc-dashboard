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
    assert.equal(result.results.length, 6);
    assert.equal(INDICATORS.length, 6);
  });

  it('evaluates the whole session with data', () => {
    const result = evaluate(fixtureSession());
    assert.ok(result.results.every((r) => r.complete));
    assert.equal(result.complete, true);
    assert.equal(result.notEvaluableCount, 0);
  });

  it('reports an indicator with no events as not_evaluable instead of zero', () => {
    // The participant never entered the scene. Zeros would read as failure.
    const session = fixtureSession();
    session.events = session.events.filter((e) => e.scene !== 'medication');
    const result = evaluate(session);

    assert.ok(result.results.every((r) => r.metrics.every((m) => m.value.kind === 'not_evaluable')));
    assert.deepEqual(metricOf(result, 'prescription_check', 'checks_completed_ratio'), {
      kind: 'not_evaluable',
      reason: 'procedure has no events',
    });
    assert.equal(result.notEvaluableCount, 18);
  });

  describe('prescription_check', () => {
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
        kind: 'composite',
        parts: [
          { key: 'reconsultas', value: 0, unit: 'count' },
          { key: 'latency_before_selection', value: 45000, unit: 'ms' },
        ],
      });
    });

    it('counts re-consultations and keeps the first-open latency', () => {
      const session = fixtureSession();
      const opened = session.events.find((event) => event.action === 'prescription_opened');
      assert.ok(opened);
      session.events = [
        ...session.events,
        { ...opened, event_id: 100, occurred_at: '2026-11-04T14:32:40.000Z' },
        { ...opened, event_id: 101, occurred_at: '2026-11-04T14:32:55.000Z' },
      ];

      assert.deepEqual(metricOf(evaluate(session), 'prescription_check', 'latency_before_selection_ms'), {
        kind: 'composite',
        parts: [
          { key: 'reconsultas', value: 2, unit: 'count' },
          { key: 'latency_before_selection', value: 45000, unit: 'ms' },
        ],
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

    it('lowers the ratio when a required check is missing', () => {
      const session = fixtureSession();
      session.events = session.events.filter(
        (event) => !(event.action === 'check_completed' && event.object === 'time'),
      );
      const m1 = metricOf(evaluate(session), 'prescription_check', 'checks_completed_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 4);
      assert.equal(m1.denominator, 5);
    });
  });

  describe('preparation_sequence', () => {
    it('checks the order and the recovery after the alert', () => {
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
        event.action === 'prep_step' && event.object === 'expiry'
          ? { ...event, object: 'label' }
          : event,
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
        event.action === 'prep_step' && event.object === 'draw'
          ? { ...event, action: 'interaction_blocked' }
          : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'preparation_sequence', 'blocked_interactions'), {
        kind: 'number',
        value: 1,
      });
    });
  });

  describe('supply_management', () => {
    it('accepts a valid alternative and measures the resolution time', () => {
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
      assert.deepEqual(
        metricOf(evaluate(session), 'supply_management', 'valid_alternative_or_restock'),
        { kind: 'boolean', value: true },
      );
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

    it('counts a blocked attempt to use an incompatible supply', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'supply_used'
          ? { ...event, value: 'needle_18g', outcome: 'omitted' as const }
          : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'supply_management', 'incompatible_supply_uses'), {
        kind: 'number',
        value: 1,
      });
    });
  });

  describe('dose_preparation', () => {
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

    it('counts adjustments before confirmation and ignores those after it', () => {
      const session = fixtureSession();
      const administration = session.events.find(
        (event) => event.action === 'administration_confirmed',
      );
      assert.ok(administration);
      const adjustment = {
        ...administration,
        action: 'dose_adjusted',
        object: null,
        value: null,
        outcome: 'corrected' as const,
      };
      session.events = [
        ...session.events,
        { ...adjustment, event_id: 100, occurred_at: '2026-11-04T14:35:20.000Z' },
        { ...adjustment, event_id: 101, occurred_at: '2026-11-04T14:35:30.000Z' },
      ];

      assert.deepEqual(metricOf(evaluate(session), 'dose_preparation', 'dose_adjustments'), {
        kind: 'number',
        value: 1,
      });
    });

    it('uses the dose in force at confirmation, not a later change', () => {
      const session = fixtureSession();
      const dose = session.events.find((event) => event.action === 'dose_set');
      assert.ok(dose);
      session.events = [
        ...session.events,
        {
          ...dose,
          event_id: 100,
          occurred_at: '2026-11-04T14:35:31.000Z',
          value: 99,
        },
      ];

      assert.deepEqual(metricOf(evaluate(session), 'dose_preparation', 'dose_within_tolerance'), {
        kind: 'boolean',
        value: true,
      });
    });

    it('flags a dose outside the tolerance', () => {
      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'dose_set' ? { ...event, value: 3 } : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'dose_preparation', 'dose_within_tolerance'), {
        kind: 'boolean',
        value: false,
      });

      const tolerant = evaluateSession({
        session,
        config: { ...STUDY_CONFIG, dose_tolerance: 1 },
        caseCriteria: CASE_CRITERIA,
      });
      assert.deepEqual(
        metricOf(tolerant, 'dose_preparation', 'dose_within_tolerance'),
        { kind: 'boolean', value: true },
      );
    });

    it('requires the tolerance to be configured instead of assuming exact', () => {
      const config = { ...STUDY_CONFIG } as Record<string, unknown>;
      delete config['dose_tolerance'];
      const result = evaluateSession({
        session: fixtureSession(),
        config,
        caseCriteria: CASE_CRITERIA,
      });
      assert.equal(
        metricOf(result, 'dose_preparation', 'dose_within_tolerance').kind,
        'not_evaluable',
      );
    });
  });

  describe('kardex_record', () => {
    it('checks the fields and the agreement with what was administered', () => {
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
        event.action === 'kardex_field_recorded' && event.object === 'dose'
          ? { ...event, value: 3 }
          : event,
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
        kind: 'composite',
        parts: [
          { key: 'incomplete_close_attempts', value: 1, unit: 'count' },
          { key: 'kardex_record_duration', value: 15000, unit: 'ms' },
        ],
      });
      const m1 = metricOf(result, 'kardex_record', 'kardex_fields_ratio');
      assert.equal(m1.kind, 'ratio');
      if (m1.kind !== 'ratio') return;
      assert.equal(m1.numerator, 3);
    });
  });

  describe('time_pressure', () => {
    it('requires the double check before administering', () => {
      const result = evaluate(fixtureSession());
      assert.deepEqual(metricOf(result, 'time_pressure', 'double_check_completed'), {
        kind: 'boolean',
        value: true,
      });
      assert.deepEqual(metricOf(result, 'time_pressure', 'timer_checks'), {
        kind: 'composite',
        parts: [
          { key: 'scene_duration', value: 235000, unit: 'ms' },
          { key: 'timer_checks', value: 2, unit: 'count' },
        ],
      });

      const session = fixtureSession();
      session.events = session.events.map((event) =>
        event.action === 'double_check_completed'
          ? { ...event, occurred_at: '2026-11-04T14:45:20.000Z' }
          : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'time_pressure', 'double_check_completed'), {
        kind: 'boolean',
        value: false,
      });
    });

    it('compares the omission rate under alarms against the rest of the scene', () => {
      const result = evaluate(fixtureSession());
      // Nothing omitted on either side: the alarms changed nothing.
      assert.deepEqual(metricOf(result, 'time_pressure', 'error_rate_alarm_delta'), {
        kind: 'number',
        value: 0,
      });

      // Omit the check that happens while the alarm is on. Under the alarm one
      // of two decisions is omitted; outside it, none of the completed actions.
      const session = fixtureSession();
      const alarmAt = session.events.find((e) => e.action === 'alarm_active')?.occurred_at;
      assert.ok(alarmAt);
      session.events = session.events.map((event) =>
        event.action === 'timer_checked' && event.occurred_at > alarmAt
          ? { ...event, outcome: 'omitted' as const }
          : event,
      );
      assert.deepEqual(metricOf(evaluate(session), 'time_pressure', 'error_rate_alarm_delta'), {
        kind: 'number',
        value: 0.5,
      });
    });

    it('measures omissions over every action in the scene, not only the timer', () => {
      const session = fixtureSession();
      const dose = session.events.find((event) => event.action === 'dose_set');
      const alarm = session.events.find((event) => event.action === 'alarm_active');
      assert.ok(dose);
      assert.ok(alarm);
      session.events = [
        ...session.events,
        {
          ...dose,
          event_id: 100,
          occurred_at: '2026-11-04T14:35:16.000Z',
          outcome: 'omitted' as const,
        },
      ];

      const m2 = metricOf(evaluate(session), 'time_pressure', 'error_rate_alarm_delta');
      assert.equal(m2.kind, 'number');
      if (m2.kind !== 'number') return;
      assert.ok(Math.abs(m2.value - 1 / 3) < 1e-9);
    });
  });

  it('returns not_evaluable when a global parameter is missing', () => {
    const config = { ...STUDY_CONFIG } as Record<string, unknown>;
    delete config['med_required_checks'];
    const result = evaluateSession({
      session: fixtureSession(),
      config,
      caseCriteria: CASE_CRITERIA,
    });
    assert.equal(metricOf(result, 'prescription_check', 'checks_completed_ratio').kind, 'not_evaluable');
  });

  it('never returns a silent false for missing data', () => {
    const result = evaluateSession({
      session: fixtureSession(),
      config: {},
      caseCriteria: CASE_CRITERIA,
    });
    assert.equal(result.complete, false);
    assert.ok(result.notEvaluableCount > 0);
  });

  it('marks case-dependent metrics not_evaluable when the case has no criteria', () => {
    const result = evaluateSession({
      session: fixtureSession(),
      config: STUDY_CONFIG,
      caseCriteria: {},
    });
    assert.equal(metricOf(result, 'prescription_check', 'medication_matches').kind, 'not_evaluable');
    assert.equal(metricOf(result, 'supply_management', 'valid_alternative_or_restock').kind, 'not_evaluable');
    assert.equal(result.complete, false);
  });

  it('is deterministic', () => {
    assert.deepEqual(evaluate(fixtureSession()), evaluate(fixtureSession()));
  });
});
