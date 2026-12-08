/**
 * All user-facing strings. The interface is in Spanish; the code stays English.
 */

export const labels = {
  appName: 'Simulación Clínica',
  subtitle: 'Sesiones de realidad virtual',

  login: {
    title: 'Iniciar sesión',
    username: 'Usuario',
    password: 'Contraseña',
    submit: 'Entrar',
    error: 'Credenciales incorrectas',
    logout: 'Salir',
  },

  configWarning: {
    title: 'Valores provisionales',
    body: 'Los criterios clínicos todavía no están aprobados. Las métricas de abajo usan valores de arranque y pueden cambiar.',
    pending: 'Pendientes',
  },

  sessions: {
    title: 'Sesiones',
    empty: 'Todavía no hay sesiones cargadas.',
    participant: 'Participante',
    phase: 'Fase',
    case: 'Caso',
    status: 'Estado',
    started: 'Inicio',
    duration: 'Duración',
    events: 'Eventos',
    invalidEvents: 'Inválidos',
    filterParticipant: 'Filtrar por participante',
    filterStatus: 'Filtrar por estado',
    all: 'Todas',
  },

  status: {
    complete: 'Completa',
    incomplete: 'Incompleta',
  },

  phase: {
    single: 'Única',
    pretest: 'Pretest',
    posttest: 'Postest',
  },

  session: {
    back: 'Volver a sesiones',
    timeline: 'Eventos registrados',
    metrics: 'Métricas',
    incompleteReason: 'Motivo de la sesión incompleta',
    saveReason: 'Guardar motivo',
    noMetrics: 'Sin métricas calculadas.',
    notEvaluable: 'No evaluable',
    evaluatedIndicators: 'Indicadores evaluados',
    saved: 'Guardado',
  },

  timeline: {
    index: '#',
    time: 'Hora',
    scene: 'Escena',
    procedure: 'Procedimiento',
    action: 'Acción',
    outcome: 'Resultado',
  },

  filter: {
    submit: 'Filtrar',
  },

  caseWarning: {
    title: 'está incompleto',
    body: 'Faltan criterios de comparación. Las métricas que los necesitan no se pueden evaluar.',
  },

  footer: {
    provisional: 'Los criterios clínicos de esta versión son provisionales y están pendientes de aprobación.',
  },

  header: {
    context: 'Tesis · Bello Campo',
  },

  scene: {
    medication: 'Medicamentos',
    outside: 'Fuera de escena',
  },

  sceneDescription: {
    medication: 'Prescripción, preparación, dosis y Kárdex',
    outside: 'Eventos de sesión',
  },

  indicator: {
    prescription_check: 'Claridad de procedimientos y verificación de la prescripción',
    preparation_sequence: 'Control sobre las actividades del área de trabajo',
    supply_management: 'Manejo de recursos e insumos limitados',
    dose_preparation: 'Desempeño técnico y dosificación',
    kardex_record: 'Sobrecarga de papeleo y registro administrativo',
    time_pressure: 'Ejecución bajo presión temporal e interrupciones',
  },

  metric: {
    checks_completed_ratio: '«Correctos» completados',
    medication_matches: 'Fármaco coincide con la receta',
    latency_before_selection_ms: 'Reconsultas y latencia antes de seleccionar',
    steps_in_order_ratio: 'Pasos en el orden correcto',
    blocked_interactions: 'Interacciones bloqueadas',
    recovery_after_alert_ms: 'Recuperación tras la alerta',
    valid_alternative_or_restock: 'Alternativa válida o reposición',
    incompatible_supply_uses: 'Intentos de uso con insumos incompatibles',
    time_to_resolution_ms: 'Tiempo hasta resolver el faltante',
    dose_within_tolerance: 'Dosis dentro del margen',
    route_matches: 'Vía de administración correcta',
    dose_adjustments: 'Ajustes de dosis antes de confirmar',
    kardex_fields_ratio: 'Campos del Kárdex completados',
    kardex_discrepancies: 'Discordancias con el Kárdex',
    incomplete_close_attempts: 'Cierres incompletos y tiempo de registro',
    double_check_completed: 'Doble verificación antes de administrar',
    error_rate_alarm_delta: 'Errores u omisiones con alarma frente a sin alarma',
    timer_checks: 'Duración de la escena y consultas al temporizador',
  },

  metricPart: {
    reconsultas: 'reconsultas',
    latency_before_selection: 'latencia',
    incomplete_close_attempts: 'cierres incompletos',
    kardex_record_duration: 'registro',
    scene_duration: 'escena',
    timer_checks: 'consultas',
  },

  value: {
    yes: 'Sí',
    no: 'No',
    seconds: 's',
  },
} as const;

/**
 * Which scene each indicator belongs to. Mirrors `INDICATORS` in
 * `packages/metrics/src/engine.ts`; used to group the dashboard by scene.
 */
export const INDICATOR_SCENE: Record<string, keyof typeof labels.scene> = {
  prescription_check: 'medication',
  preparation_sequence: 'medication',
  supply_management: 'medication',
  dose_preparation: 'medication',
  kardex_record: 'medication',
  time_pressure: 'medication',
};

export function indicatorLabel(id: string): string {
  return (labels.indicator as Record<string, string>)[id] ?? id;
}

export function metricLabel(name: string): string {
  return (labels.metric as Record<string, string>)[name] ?? name;
}

export function metricPartLabel(key: string): string {
  return (labels.metricPart as Record<string, string>)[key] ?? key;
}

/**
 * One-line explanation per metric, shown on hover.
 *
 * Written for the psychologist reading a session, not for a developer: it says
 * what the number counts, not how it is computed. Kept next to the labels so a
 * new metric cannot be added without a description.
 */
export const metricDescription: Record<string, string> = {
  checks_completed_ratio:
    'Proporción de «correctos» de enfermería comprobados sobre los que exige el caso.',
  medication_matches:
    'El fármaco elegido coincide con el que indica la receta del caso.',
  latency_before_selection_ms:
    'Veces que reabrió el panel de la orden y tiempo entre la primera apertura y elegir el fármaco.',
  steps_in_order_ratio:
    'Proporción de pasos de la preparación hechos en el orden que exige el protocolo.',
  blocked_interactions:
    'Intentos de interacción que la escena rechazó, por estar fuera de secuencia o bloqueados.',
  recovery_after_alert_ms:
    'Tiempo entre aparecer la alerta y retomar la preparación.',
  valid_alternative_or_restock:
    'Ante un insumo faltante, eligió una alternativa aceptada o pidió reposición.',
  incompatible_supply_uses:
    'Intentos de usar insumos que el caso no acepta para ese procedimiento, incluidos los que la escena bloqueó.',
  time_to_resolution_ms:
    'Tiempo entre detectar que faltaba un insumo y resolverlo.',
  dose_within_tolerance:
    'La dosis cargada está dentro del margen aceptado frente a la prescrita.',
  route_matches:
    'La vía de administración elegida es la que indica la receta.',
  dose_adjustments:
    'Ajustes de dosis hechos antes de confirmar la administración. Los posteriores a la confirmación no cuentan; corregir es conducta válida.',
  kardex_fields_ratio:
    'Proporción de campos del Kárdex completados sobre los que exige el caso.',
  kardex_discrepancies:
    'Datos del Kárdex que no coinciden con lo que se administró al confirmar la administración.',
  incomplete_close_attempts:
    'Intentos de cerrar el registro dejando campos obligatorios sin completar y tiempo invertido en el Kárdex.',
  double_check_completed:
    'La doble verificación se hizo antes de administrar, no después.',
  error_rate_alarm_delta:
    'Diferencia entre la proporción de acciones omitidas con la alarma activa y sin ella, sobre todas las acciones de la escena. Cero es igual; positivo, más omisiones bajo presión.',
  timer_checks:
    'Duración total de la escena y veces que el participante consultó el temporizador.',
};

export function descriptionOf(metric: string): string | undefined {
  return metricDescription[metric];
}
