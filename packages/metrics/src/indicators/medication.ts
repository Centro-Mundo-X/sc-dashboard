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
 * M3 Latency from opening the prescription to selecting the drug
 *
 * The table also asks for the number of re-consultations to the prescription
 * panel. That is the count of `prescription_opened` events, readable in the
 * timeline; the slot keeps the one value a metric can hold.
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

    // M3: how long it took to go from reading the prescription to choosing.
    const opened = firstByAction(events, 'prescription_opened');
    const selected = firstByAction(events, 'medication_selected');
    const elapsed = elapsedMs(opened?.occurred_at, selected?.occurred_at);
    out.m3 =
      elapsed === undefined
        ? notEvaluable('missing prescription or selection event')
        : { kind: 'number', value: elapsed };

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

    // M2: how many supplies the participant used that the case rules out.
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
    const loaded = asNumber(lastOf(events.filter((e) => e.action === 'dose_set'))?.value);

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
    const chosen = valueAsString(lastOf(events.filter((e) => e.action === 'route_selected')));
    if (!key) {
      out.m2 = notEvaluable('case has no medication_key');
    } else if (chosen === undefined) {
      out.m2 = notEvaluable('no route selected');
    } else {
      out.m2 = { kind: 'boolean', value: chosen === key.route };
    }

    // M3: every adjustment is a correction attempt, not a failure.
    out.m3 = { kind: 'number', value: events.filter((e) => e.action === 'dose_adjusted').length };

    return out;
  },
};

/**
 * 5. Paperwork overload and administrative record
 * M1 Required Kárdex fields completed / expected
 * M2 Discrepancies between what was administered and what was recorded
 * M3 Close attempts with fields still missing
 *
 * The table pairs M3 with the time spent on the record. That duration is
 * already visible in the timeline, so the slot keeps the attempt count.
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

    // M2: compare the record against what the participant actually did in the
    // scene. Only pairs with both sides present can disagree.
    const pairs: Array<[SessionEvent | undefined, SessionEvent | undefined]> = [
      [field('dose'), lastOf(sessionEvents.filter((e) => e.action === 'dose_set'))],
      [field('route'), lastOf(sessionEvents.filter((e) => e.action === 'route_selected'))],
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

    // M3: closing with fields still missing.
    out.m3 = {
      kind: 'number',
      value: events.filter((e) => e.action === 'kardex_close_attempted' && !isCompleted(e)).length,
    };

    return out;
  },
};

/**
 * 6. Execution under time pressure and environmental interruptions
 * M1 Double check completed before administering: yes/no
 * M2 Omission rate under alarms against the rate without them
 * M3 Timer checks
 *
 * The table pairs M3 with total scene time; that is already stored on the
 * session, so the slot keeps the timer-check count.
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

    // M2: the table asks for the rate under alarms **against** the rate
    // without them, so the metric is the difference. `alarm_active` opens a
    // window and `alarm_cleared` closes it; an `omitted` decision point counts
    // as an omission. Zero means the alarms changed nothing.
    const withAlarm: SessionEvent[] = [];
    const withoutAlarm: SessionEvent[] = [];
    let alarmOpen = false;
    for (const event of events) {
      if (event.action === 'alarm_active') {
        alarmOpen = true;
        continue;
      }
      if (event.action === 'alarm_cleared') {
        alarmOpen = false;
        continue;
      }
      if (event.outcome !== 'completed' && event.outcome !== 'omitted') continue;
      (alarmOpen ? withAlarm : withoutAlarm).push(event);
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

    // M3: how often the participant looked at the clock.
    out.m3 = { kind: 'number', value: events.filter((e) => e.action === 'timer_checked').length };

    return out;
  },
};
