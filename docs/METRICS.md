# Métricas

Fuente: el cuadro de métricas de la tesis para la escena de medicamentos.

Los identificadores van en inglés por `CONVENTIONS.md`. El texto, en español.

## 1. Dónde se calculan

En el backend, nunca en el visor.

Si cambia un criterio clínico se actualiza `study_config` y se recalculan las sesiones. Calcular
en Unity obligaría a recompilar y redesplegar en cada visor, y el criterio quedaría enterrado
en un build sin trazabilidad.

`@sc/metrics` es puro: recibe eventos y configuración, devuelve métricas. Sin DB, sin red, sin
reloj. Se prueba con unit tests.

## 2. Qué devuelve cada indicador

Tres métricas, una por casilla del cuadro.

| Métrica | Qué mide | Ejemplo |
|---|---|---|
| M1 | Si se completó la conducta esperada | `checks_completed_ratio` |
| M2 | Si lo hecho coincide con lo esperado | `medication_matches` |
| M3 | Tiempo, o cuántas correcciones hubo | `latency_before_selection_ms` |
| Compuesta | Dos medidas que el cuadro pone en una misma casilla | `reconsultas` + `latency_before_selection` |

El tipo depende del cuadro de origen. La implementación usa una unión discriminada para que
cada métrica guarde lo que corresponde sin campos nulos ambiguos. Cuando una casilla pide dos
medidas, la métrica es compuesta y conserva ambas, no una a costa de la otra.

## 3. No penalizar

La especificación RV dice que el sistema registra sin bloquear, y que los eventos observables
no se interpretan automáticamente como aciertos ni errores. El motor respeta eso:

1. `outcome: "omitted"` es un dato, no un fallo. Se cuenta donde el cuadro lo pida.
2. Pedir reposición ante un insumo faltante no penaliza: cuenta como salida válida.
3. Corregir la dosis antes de confirmar es conducta válida y se registra como `corrected`.
4. Un campo del Kárdex vacío porque la escena no habilitó el dato no es omisión.
5. Si falta el evento que probaría la conducta, el resultado es `not_evaluable`, no `false`.

El punto 5 importa: un indicador sin datos no es un indicador fallido. Confundirlos sesga el
análisis.

### 3.1 Escena sin eventos

Si una sesión no tiene **ningún** evento del procedimiento, el motor no calcula el indicador:
marca sus tres métricas como `not_evaluable` con el motivo `procedure has no events`.

Sin esa regla, un participante que no llegó a una parte de la escena aparecería con ceros, como
si hubiera fallado. La regla tiene un límite conocido: quien entra y no hace nada en un
procedimiento también queda como `not_evaluable`, no como cero.

## 3.2 Lo que el backend no juzga

El backend registra y calcula. **No decide si un valor es bueno o malo.**

Un `false` en `medication_matches` es un déficit. Un `true` en `double_check_completed` es lo
deseable. Un `1` en `dose_adjustments` no es ni una cosa ni la otra: corrigió antes de
confirmar, que es conducta válida.

El motor devuelve el valor y nada más. La polaridad de cada métrica es una decisión clínica y
queda pendiente con la psicóloga. Hasta entonces el dashboard no colorea por bueno o malo; solo
marca lo que no se pudo evaluar.

## 4. Indicadores

Los seis indicadores del cuadro, con sus dieciocho métricas. Cada fila corresponde a una fila
del cuadro de origen.

**Si un indicador o una métrica no está en el cuadro, no se calcula.** No se agregan métricas
propias: el motor implementa lo que la tesis definió, nada más.

| Indicador | `procedure` | M1 | M2 | M3 |
|---|---|---|---|---|
| `prescription_check` | `prescription_check` | Comprobaciones de los «correctos» completadas / aplicables | Concordancia entre fármaco seleccionado y la prescripción del caso: sí/no | Reconsultas al panel y latencia desde la primera apertura hasta seleccionar el fármaco (compuesta) |
| `preparation_sequence` | `preparation_sequence` | Pasos de la secuencia ejecutados en el orden correcto / pasos previstos | Intentos de interacción fallidos o fuera de secuencia | Tiempo de recuperación tras una alerta o interrupción |
| `supply_management` | `supply_management` | Selección de alternativa válida o activación de reposición: sí/no | Intentos de uso con insumos incompatibles o incorrectos | Tiempo desde la detección del faltante hasta la acción resolutiva |
| `dose_preparation` | `dose_preparation` | Precisión de la dosis/volumen cargado frente a la clave del caso | Concordancia de la vía de administración: sí/no | Correcciones o ajustes antes de confirmar la administración |
| `kardex_record` | `kardex_record` | Campos obligatorios correctamente completados / campos previstos | Discordancias entre lo administrado y lo consignado en el Kárdex | Intentos de cierre con campos incompletos y tiempo invertido en el registro (compuesta) |
| `time_pressure` | `time_pressure` | Doble verificación completada antes de administrar: sí/no | Diferencia entre la tasa de errores u omisiones con alarmas activas y sin ellas, sobre todas las acciones de la escena | Duración total de la escena y consultas al temporizador (compuesta) |

Tres métricas del cuadro piden dos medidas en una sola casilla. Se guardan juntas como un
valor compuesto, con una parte por medida:

- **1.M3**: `reconsultas` y `latency_before_selection`.
- **5.M3**: `incomplete_close_attempts` y `kardex_record_duration`.
- **6.M3**: `scene_duration` y `timer_checks`.

Las reconsultas cuentan las aperturas del panel posteriores a la primera y anteriores a la
selección del fármaco. La latencia se mide desde la primera apertura hasta la selección. El
tiempo de registro va del primer al último campo del Kárdex. La duración de la escena va de
`scene_started` a `scene_ended`.

La tasa de 6.M2 se calcula sobre todas las acciones entre `scene_started` y `scene_ended`, no
solo sobre las consultas al temporizador: una acción con `outcome: "omitted"` es una omisión.
El contrato no tiene un `outcome` de error, así que «errores u omisiones» se lee como las
omisiones observables.

### Nombres en el código

| Indicador | M1 | M2 | M3 |
|---|---|---|---|
| `prescription_check` | `checks_completed_ratio` | `medication_matches` | `latency_before_selection_ms` |
| `preparation_sequence` | `steps_in_order_ratio` | `blocked_interactions` | `recovery_after_alert_ms` |
| `supply_management` | `valid_alternative_or_restock` | `incompatible_supply_uses` | `time_to_resolution_ms` |
| `dose_preparation` | `dose_within_tolerance` | `route_matches` | `dose_adjustments` |
| `kardex_record` | `kardex_fields_ratio` | `kardex_discrepancies` | `incomplete_close_attempts` |
| `time_pressure` | `double_check_completed` | `error_rate_alarm_delta` | `timer_checks` |

### Vocabulario de eventos

El motor lee eventos por nombre. Esta es la lista que el visor tiene que emitir. `scene` es
`medication` en todos.

| Procedimiento | Acciones | Para qué |
|---|---|---|
| `prescription_check` | `prescription_opened`, `check_completed`, `medication_selected` | M1, M2, M3 |
| `preparation_sequence` | `prep_step`, `interaction_blocked`, `alert_shown` | M1, M2, M3 |
| `supply_management` | `supply_missing_detected`, `alternative_selected`, `restock_requested`, `supply_used` | M1, M2, M3 |
| `dose_preparation` | `dose_set`, `route_selected`, `dose_adjusted`, `administration_confirmed` | M1, M2, M3 |
| `kardex_record` | `kardex_field_recorded`, `kardex_close_attempted` | M1, M2, M3 |
| `time_pressure` | `alarm_active`, `alarm_cleared`, `double_check_completed`, `timer_checked` | M1, M2, M3 |

`action` viaja como texto libre: el backend lo acepta sin cambios. `procedure` y `scene` son
listas cerradas del contrato, así que el backend tiene que estar desplegado antes que la
versión del visor que emite estos eventos. Si se invierte el orden, el backend rechaza los
eventos y la sesión se guarda incompleta.

Dos detalles del emisor que cambian el cálculo:

- Un intento de usar un insumo incompatible se emite como `supply_used` aunque la escena lo
  bloquee; el bloqueo va en `outcome` (`omitted` o `cancelled`), no en una acción distinta.
- `dose_adjusted` solo cuenta si ocurre antes de `administration_confirmed`. Un ajuste
  posterior a la confirmación no forma parte de la preparación que mide el cuadro.

### Datos que no son métricas

Algunas cosas se muestran en el timeline pero no se cuentan como métricas, porque el cuadro no
las pide como indicador:

- Duración de la escena, calculada desde `scene_started` y `scene_ended`.
- Duración total de la sesión.
- Qué insumo fue el que faltaba.

Sirven de contexto para leer los resultados, no como medida de desempeño.

## 5. Parámetros

Los valores que el motor necesita viven en dos lugares, según a qué apliquen.

### 5.1 Globales, en `study_config`

Aplican a toda sesión, sea cual sea el caso.

| Clave | Tipo | Qué define |
|---|---|---|
| `med_required_checks` | array | «Correctos» exigidos antes de administrar un medicamento |
| `dose_tolerance` | número | Margen absoluto aceptado entre dosis cargada y prescrita; `0` exige exactitud |
| `prep_sequence` | array | Orden crítico de la preparación del medicamento |
| `kardex_required_fields` | array | Campos del Kárdex que el caso espera completos |

### 5.2 Por caso, en `cases.criteria`

Pertenecen a un caso concreto y se definen una vez por caso en la tabla `cases`.

| Campo | Tipo | Qué define |
|---|---|---|
| `medication_key` | objeto | Fármaco, dosis y vía que manda la prescripción |
| `valid_supplies` | array | Insumos que el caso acepta cuando falta el estándar |

Separarlos importa: los globales son criterios del estudio, los por caso son datos del
material clínico. Un caso nuevo agrega una fila, no edita cuatro mapas.

### 5.3 Aprobación

Ambos conjuntos son provisionales y quedan con `approved = false` hasta que la psicóloga los
confirme. Mientras no estén aprobados, el dashboard muestra un aviso para que nadie confunda un
número de arranque con un criterio validado.

Un caso puede registrarse incompleto, sin todos sus criterios. Cuando falta uno, el motor
devuelve `not_evaluable` en los indicadores que lo necesiten y el dashboard avisa qué caso está
incompleto y qué le falta. No inventa un valor por defecto: un default silencioso produce
métricas falsas que nadie nota.

## 6. Recálculo

`metric_results` es derivado y descartable.

- Cambiar un parámetro no toca ninguna sesión.
- Un comando recalcula todas las sesiones o una en particular.
- Cada resultado guarda `config_version` para saber bajo qué criterio se calculó.

Así se puede corregir un criterio al final del estudio y recalcular el histórico entero.

## 7. Estado de sesión

| Estado | Cuándo | Métricas |
|---|---|---|
| `complete` | `medication` en `scenes_completed` | Todas evaluables |
| `incomplete` | No aparece | Solo los indicadores con eventos suficientes |

Una sesión incompleta es un dato válido. El dashboard la muestra marcada.
