import type { events, metricResults } from '@sc/db';

/** One row of the stored metric results, as the dashboard reads it. */
export type MetricRow = typeof metricResults.$inferSelect;

/** One row of the stored timeline events. */
export type SessionEventRow = typeof events.$inferSelect;

/**
 * The scene plus `outside`, in the order the participant lived them. Used to
 * group metrics and to order the timeline.
 */
export const SCENE_ORDER = ['medication', 'outside'] as const;

export type Scene = (typeof SCENE_ORDER)[number];

/**
 * The six indicators, in the order of the metric table. The database returns
 * rows alphabetically; a clinical reader expects the documented order.
 */
export const INDICATOR_ORDER = [
  'prescription_check',
  'preparation_sequence',
  'supply_management',
  'dose_preparation',
  'kardex_record',
  'time_pressure',
] as const;

/** True when every metric of the indicator carries a real value. */
export function allEvaluated(metrics: readonly MetricRow[]): boolean {
  return metrics.every((m) => m.valueType !== 'not_evaluable');
}

/** One number inside a composite metric value. */
export interface MetricPart {
  key: string;
  value: number;
  unit: 'count' | 'ms';
}

/**
 * Composite values are stored as JSON in `value_text`. A malformed value is
 * treated as empty instead of breaking the session page.
 */
export function metricParts(metric: MetricRow): MetricPart[] {
  if (metric.valueType !== 'composite') return [];
  try {
    const parsed = JSON.parse(metric.valueText ?? '[]');
    return Array.isArray(parsed) ? (parsed as MetricPart[]) : [];
  } catch {
    return [];
  }
}
