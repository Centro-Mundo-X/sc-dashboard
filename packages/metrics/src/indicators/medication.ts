import type { SessionEvent } from '@sc/shared';
import {
  asNumber,
  asStringArray,
  caseParam,
  firstByAction,
  isCompleted,
  notEvaluable,
  ratio,
  type IndicatorDefinition,
  type MetricValue,
} from '../types.ts';

/** Milliseconds between two ISO timestamps, or undefined if either is missing. */
function elapsedMs(from: string | undefined, to: string | undefined): number | undefined {
  if (!from || !to) return undefined;
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return undefined;
  return Math.max(0, end - start);
}

/** Value of an event's `value` field as a string, or undefined. */
function valueAsString(event: SessionEvent | undefined): string | undefined {
  if (!event || event.value === null || event.value === undefined) return undefined;
  return String(event.value);
}

/** Last event of a set, in event order. */
function lastOf(events: SessionEvent[]): SessionEvent | undefined {
  return events.at(-1);
}

// ---------------------------------------------------------------------------
// Table 4 · Scene: medication
//
// The event names below are the contract with the viewer. `action` is free text
// in the schema, so the scene can start emitting them without a backend change;
// `procedure` is a closed list, so it does ship in the contract.
//
//   prescription_check    prescription_opened, check_completed, medication_selected
//   preparation_sequence  prep_step, interaction_blocked, alert_shown
//   supply_management     supply_missing_detected, alternative_selected,
//                         restock_requested, supply_used
//   dose_preparation      dose_set, dose_adjusted, route_selected,
//                         administration_confirmed
//   kardex_record         kardex_field_recorded, kardex_close_attempted
//   time_pressure         alarm_active, alarm_cleared, double_check_completed,
//                         timer_checked
// ---------------------------------------------------------------------------

/**
 * 1. Clarity of procedures and prescription verification
 * M1 Nursing "rights" checks completed / applicable
 * M2 Agreement between the selected drug and the case prescription: yes/no
 * M3 Re-consultations to the prescription panel and latency from opening the
 *    prescription to selecting the drug
 *
 * The table puts both measurements in M3, so the metric returns a composite.
 */
export const prescriptionCheck: IndicatorDefinition = {
  id: 'prescription_check',
  procedure: 'prescription_check',
  scene: 'medication',
  names: {
    m1: 'checks_completed_ratio',
    m2: 'medication_matches',
    m3: 'latency_before_selection_ms',
  },
  evaluate: ({ events, config, caseCriteria }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    // M1: each required "right" maps to a `check_completed` event with that id.
    const required = asStringArray(config['med_required_checks']);
    if (!required || required.length === 0) {
      out.m1 = notEvaluable('med_required_checks not configured');
    } else {
      const done = required.filter((check) =>
        events.some((e) => e.action === 'check_completed' && e.object === check && isCompleted(e)),
      ).length;
      out.m1 = ratio(done, required.length);
    }

    // M2: the drug chosen against the one the prescription says.
    const key = caseParam(caseCriteria, 'medication_key');
    const chosen = valueAsString(firstByAction(events, 'medication_selected'));
    if (!key) {
      out.m2 = notEvaluable('case has no medication_key');
    } else if (chosen === undefined) {
      out.m2 = notEvaluable('no drug selected');
    } else {
      out.m2 = { kind: 'boolean', value: chosen === key.medication };
    }

    // M3: re-consultations and how long it took to go from reading the
    // prescription to choosing. The table puts both in one cell, so the metric
    // keeps both values. The first open starts the clock; extra opens before
    // selecting are re-consultations.
    const opened = events.filter((e) => e.action === 'prescription_opened');
    const selected = firstByAction(events, 'medication_selected');
    const firstOpened = opened[0];
    const elapsed = elapsedMs(firstOpened?.occurred_at, selected?.occurred_at);
    const reconsultations = selected
      ? Math.max(0, opened.filter((e) => e.occurred_at <= selected.occurred_at).length - 1)
      : 0;
    out.m3 =
      elapsed === undefined
        ? notEvaluable('missing prescription or selection event')
        : {
            kind: 'composite',
            parts: [
              { key: 'reconsultas', value: reconsultations, unit: 'count' },
              { key: 'latency_before_selection', value: elapsed, unit: 'ms' },
            ],
          };

    return out;
  },
};

/**
 * 2. Control over the area's activities
 * M1 Sequence steps executed in the correct order / expected steps
 * M2 Blocked or out-of-sequence interaction attempts
 * M3 Recovery time after an alert or interruption
 */
export const preparationSequence: IndicatorDefinition = {
  id: 'preparation_sequence',
  procedure: 'preparation_sequence',
  scene: 'medication',
  names: {
    m1: 'steps_in_order_ratio',
    m2: 'blocked_interactions',
    m3: 'recovery_after_alert_ms',
  },
  evaluate: ({ events, config }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    // M1: walk the expected order and count how far the participant kept it.
    const sequence = asStringArray(config['prep_sequence']);
    if (!sequence || sequence.length === 0) {
      out.m1 = notEvaluable('prep_sequence not configured');
    } else {
      let cursor: string | undefined;
      let matched = 0;
      for (const step of sequence) {
        const found = events.find(
          (e) =>
            e.action === 'prep_step' &&
            e.object === step &&
            isCompleted(e) &&
            (cursor === undefined || e.occurred_at >= cursor),
        );
        if (found) {
          matched++;
          cursor = found.occurred_at;
        }
      }
      out.m1 = ratio(matched, sequence.length);
    }

    // M2: the scene records a blocked attempt, it does not decide why.
    out.m2 = { kind: 'number', value: events.filter((e) => e.action === 'interaction_blocked').length };

    // M3: from the alert being shown to the next completed step.
    const alert = firstByAction(events, 'alert_shown');
    const resumed = alert
      ? events.find(
          (e) => e.action === 'prep_step' && isCompleted(e) && e.occurred_at >= alert.occurred_at,
        )
      : undefined;
    const recovery = elapsedMs(alert?.occurred_at, resumed?.occurred_at);
    out.m3 =
      recovery === undefined
        ? notEvaluable('missing alert or resumed step')
        : { kind: 'number', value: recovery };

    return out;
  },
};

/**
 * 3. Management of scarce supplies
 * M1 Valid alternative selected or restock requested: yes/no
 * M2 Uses of incompatible or wrong supplies
 * M3 Time from noticing the shortage to the resolving action
 */
export const supplyManagement: IndicatorDefinition = {
  id: 'supply_management',
  procedure: 'supply_management',
  scene: 'medication',
  names: {
    m1: 'valid_alternative_or_restock',
    m2: 'incompatible_supply_uses',
    m3: 'time_to_resolution_ms',
  },
  evaluate: ({ events, caseCriteria }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    const validSupplies = asStringArray(caseParam(caseCriteria, 'valid_supplies'));
    const restock = isCompleted(firstByAction(events, 'restock_requested'));
    const alternative = firstByAction(events, 'alternative_selected');
    const chosen = valueAsString(alternative);

    // M1: asking for a restock is always a valid way out of the shortage.
    if (restock) {
      out.m1 = { kind: 'boolean', value: true };
    } else if (!alternative) {
      out.m1 = notEvaluable('no alternative selected and no restock requested');
    } else if (!validSupplies) {
      out.m1 = notEvaluable('case has no valid_supplies');
    } else {
      out.m1 = { kind: 'boolean', value: chosen !== undefined && validSupplies.includes(chosen) };
    }

    // M2: each `supply_used` is an attempt, including one the scene blocked.
    // The viewer writes a blocked attempt with `omitted` or `cancelled`.
    if (!validSupplies) {
      out.m2 = notEvaluable('case has no valid_supplies');
    } else {
      let incompatible = 0;
      for (const event of events) {
        if (event.action !== 'supply_used') continue;
        const used = valueAsString(event);
        // A use without an identifier cannot be judged, and guessing is worse.
        if (used !== undefined && !validSupplies.includes(used)) incompatible++;
      }
      out.m2 = { kind: 'number', value: incompatible };
    }

    // M3: from noticing the missing supply to resolving it.
    const missing = firstByAction(events, 'supply_missing_detected');
    const resolution = missing
      ? events.find(
          (e) =>
            (e.action === 'alternative_selected' || e.action === 'restock_requested') &&
            isCompleted(e) &&
            e.occurred_at >= missing.occurred_at,
        )
      : undefined;
    const elapsed = elapsedMs(missing?.occurred_at, resolution?.occurred_at);
    out.m3 =
      elapsed === undefined
        ? notEvaluable('missing shortage or resolution event')
        : { kind: 'number', value: elapsed };

    return out;
  },
};

/**
 * 4. Technical performance and dosing
 * M1 Dose/volume loaded against the case key (exact / margin of error)
 * M2 Agreement of the administration route: yes/no
 * M3 Adjustments made before confirming the administration
 */
export const dosePreparation: IndicatorDefinition = {
  id: 'dose_preparation',
  procedure: 'dose_preparation',
  scene: 'medication',
  names: {
    m1: 'dose_within_tolerance',
    m2: 'route_matches',
    m3: 'dose_adjustments',
  },
  evaluate: ({ events, config, caseCriteria }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    const key = caseParam(caseCriteria, 'medication_key');
    const tolerance = asNumber(config['dose_tolerance']);
    const administration = firstByAction(events, 'administration_confirmed');
    // The dose and route in force at confirmation are the ones administered.
    const beforeConfirmation = (action: string) =>
      lastOf(
        events.filter(
          (e) =>
            e.action === action &&
            (!administration || e.occurred_at <= administration.occurred_at),
        ),
      );
    const loaded = asNumber(beforeConfirmation('dose_set')?.value);

    // M1: the margin is a methodological decision, so it has no default.
    if (!key) {
      out.m1 = notEvaluable('case has no medication_key');
    } else if (tolerance === undefined) {
      out.m1 = notEvaluable('dose_tolerance not configured');
    } else if (loaded === undefined) {
      out.m1 = notEvaluable('no dose loaded');
    } else {
      out.m1 = { kind: 'boolean', value: Math.abs(loaded - key.dose) <= tolerance };
    }

    // M2: the route the prescription asks for.
    const chosen = valueAsString(beforeConfirmation('route_selected'));
    if (!key) {
      out.m2 = notEvaluable('case has no medication_key');
    } else if (chosen === undefined) {
      out.m2 = notEvaluable('no route selected');
    } else {
      out.m2 = { kind: 'boolean', value: chosen === key.route };
    }

    // M3: adjustments made before confirmation. A correction is a valid
    // behaviour, and one made after `administration_confirmed` is not part of
    // the preparation the table measures.
    out.m3 = {
      kind: 'number',
      value: events.filter(
        (e) =>
          e.action === 'dose_adjusted' &&
          (!administration || e.occurred_at <= administration.occurred_at),
      ).length,
    };

    return out;
  },
};

/**
 * 5. Paperwork overload and administrative record
 * M1 Required Kárdex fields completed / expected
 * M2 Discrepancies between what was administered and what was recorded
 * M3 Close attempts with fields still missing and time spent on the record
 *
 * Both measurements live in one cell of the table, so M3 returns a composite.
 */
export const kardexRecord: IndicatorDefinition = {
  id: 'kardex_record',
  procedure: 'kardex_record',
  scene: 'medication',
  names: {
    m1: 'kardex_fields_ratio',
    m2: 'kardex_discrepancies',
    m3: 'incomplete_close_attempts',
  },
  evaluate: ({ events, sessionEvents, config }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    const recorded = events.filter((e) => e.action === 'kardex_field_recorded');
    const field = (name: string) => lastOf(recorded.filter((e) => e.object === name));

    // M1: the fields the case expects the participant to fill in.
    const required = asStringArray(config['kardex_required_fields']);
    if (!required || required.length === 0) {
      out.m1 = notEvaluable('kardex_required_fields not configured');
    } else {
      const done = required.filter((name) => isCompleted(field(name))).length;
      out.m1 = ratio(done, required.length);
    }

    // M2: compare the record against what was administered. The value in
    // force at confirmation is the one the Kárdex has to match; when there is
    // no confirmation, fall back to the last value the participant set.
    const administration = firstByAction(sessionEvents, 'administration_confirmed');
    const lastBeforeAdministration = (action: string) =>
      lastOf(
        sessionEvents.filter(
          (e) =>
            e.action === action &&
            (!administration || e.occurred_at <= administration.occurred_at),
        ),
      );
    const pairs: Array<[SessionEvent | undefined, SessionEvent | undefined]> = [
      [field('dose'), lastBeforeAdministration('dose_set')],
      [field('route'), lastBeforeAdministration('route_selected')],
    ];
    const comparable = pairs.filter(([written, actual]) => written !== undefined && actual !== undefined);

    if (comparable.length === 0) {
      out.m2 = notEvaluable('no comparable kardex fields');
    } else {
      const mismatches = comparable.filter(
        ([written, actual]) => valueAsString(written) !== valueAsString(actual),
      ).length;
      out.m2 = { kind: 'number', value: mismatches };
    }

    // M3: closing with fields still missing, plus the time spent on the record.
    const firstRecorded = recorded[0];
    const lastRecorded = lastOf(recorded);
    const recordMs = elapsedMs(firstRecorded?.occurred_at, lastRecorded?.occurred_at);
    out.m3 =
      recordMs === undefined
        ? notEvaluable('no kardex record events')
        : {
            kind: 'composite',
            parts: [
              {
                key: 'incomplete_close_attempts',
                value: events.filter(
                  (e) => e.action === 'kardex_close_attempted' && !isCompleted(e),
                ).length,
                unit: 'count',
              },
              { key: 'kardex_record_duration', value: recordMs, unit: 'ms' },
            ],
          };

    return out;
  },
};

/**
 * 6. Execution under time pressure and environmental interruptions
 * M1 Double check completed before administering: yes/no
 * M2 Error or omission rate under alarms against the rate without them
 * M3 Total scene time and timer checks
 *
 * Both measurements live in one cell of the table, so M3 returns a composite.
 */
export const timePressure: IndicatorDefinition = {
  id: 'time_pressure',
  procedure: 'time_pressure',
  scene: 'medication',
  names: {
    m1: 'double_check_completed',
    m2: 'error_rate_alarm_delta',
    m3: 'timer_checks',
  },
  evaluate: ({ events, sessionEvents }) => {
    const out: Partial<Record<'m1' | 'm2' | 'm3', MetricValue>> = {};

    // M1: the check has to happen before the administration, not after. The
    // confirmation belongs to `dose_preparation`, so it is read from the whole
    // session rather than from this procedure's slice.
    const check = firstByAction(events, 'double_check_completed');
    const administration = firstByAction(sessionEvents, 'administration_confirmed');
    if (!check || !administration) {
      out.m1 = notEvaluable('missing double check or administration event');
    } else {
      out.m1 = {
        kind: 'boolean',
        value: isCompleted(check) && check.occurred_at <= administration.occurred_at,
      };
    }

    // The scene has boundaries: an action written after `scene_ended` is not
    // part of the execution this indicator measures.
    const sceneEvents = sessionEvents.filter((e) => e.scene === 'medication');
    const started = firstByAction(sceneEvents, 'scene_started');
    const ended = lastOf(sceneEvents.filter((e) => e.action === 'scene_ended'));
    const sceneStartedAt = started ? Date.parse(started.occurred_at) : undefined;
    const sceneEndedAt = ended ? Date.parse(ended.occurred_at) : undefined;
    const inScene = (event: SessionEvent) => {
      const at = Date.parse(event.occurred_at);
      if (sceneStartedAt !== undefined && at < sceneStartedAt) return false;
      if (sceneEndedAt !== undefined && at > sceneEndedAt) return false;
      return true;
    };

    // M2: the table asks for the rate under alarms **against** the rate
    // without them, so the metric is the difference. `alarm_active` opens a
    // window and `alarm_cleared` closes it. Every decision in the scene counts,
    // not only the timer checks: an `omitted` decision is an omission. Zero
    // means the alarms changed nothing.
    const alarmWindows: Array<[number, number]> = [];
    let alarmOpenedAt: number | undefined;
    for (const event of events) {
      if (event.action === 'alarm_active') {
        alarmOpenedAt = Date.parse(event.occurred_at);
        continue;
      }
      if (event.action === 'alarm_cleared' && alarmOpenedAt !== undefined) {
        alarmWindows.push([alarmOpenedAt, Date.parse(event.occurred_at)]);
        alarmOpenedAt = undefined;
      }
    }
    // An alarm still active at the end covers everything after it.
    if (alarmOpenedAt !== undefined) {
      alarmWindows.push([alarmOpenedAt, Number.POSITIVE_INFINITY]);
    }

    const inAlarm = (event: SessionEvent) => {
      const at = Date.parse(event.occurred_at);
      return alarmWindows.some(([from, to]) => at >= from && at <= to);
    };

    // Alarm control and scene lifecycle are not decisions the participant makes.
    const notADecision = new Set([
      'alarm_active',
      'alarm_cleared',
      'scene_started',
      'scene_ended',
    ]);
    const withAlarm: SessionEvent[] = [];
    const withoutAlarm: SessionEvent[] = [];
    for (const event of sceneEvents) {
      if (!inScene(event)) continue;
      if (notADecision.has(event.action)) continue;
      if (event.outcome !== 'completed' && event.outcome !== 'omitted') continue;
      (inAlarm(event) ? withAlarm : withoutAlarm).push(event);
    }

    const rate = (list: SessionEvent[]) =>
      list.filter((e) => e.outcome === 'omitted').length / list.length;

    if (withAlarm.length === 0) {
      out.m2 = notEvaluable('no actions during alarms');
    } else if (withoutAlarm.length === 0) {
      out.m2 = notEvaluable('no actions outside the alarms');
    } else {
      out.m2 = { kind: 'number', value: rate(withAlarm) - rate(withoutAlarm) };
    }

    // M3: total scene time and how often the participant looked at the clock.
    const sceneMs = elapsedMs(started?.occurred_at, ended?.occurred_at);
    out.m3 =
      sceneMs === undefined
        ? notEvaluable('missing scene start or end')
        : {
            kind: 'composite',
            parts: [
              { key: 'scene_duration', value: sceneMs, unit: 'ms' },
              {
                key: 'timer_checks',
                value: events.filter((e) => e.action === 'timer_checked').length,
                unit: 'count',
              },
            ],
          };

    return out;
  },
};
