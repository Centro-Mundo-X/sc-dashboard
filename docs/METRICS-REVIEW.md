# Métricas y casos

Cada métrica hace lo mismo: **toma lo que el participante hizo (Z), lo compara contra un valor
esperado (Y), y devuelve el resultado**. Y viene del caso que se eligió al inicio, o de la
configuración del estudio. El programa no sabe ni le importa qué contiene: si el caso dice que
el fármaco correcto es A, compara contra A.

Lo único que se revisa aquí es **la métrica (X)**: que el cálculo sea el que ellos querían. Los
valores no se discuten; los aporta el caso.

Los valores que aparecen en los ejemplos son los del caso de prueba que cargó el equipo de
desarrollo, no criterios clínicos.

**Qué se necesita de ellos.** Dos cosas:

1. **Si la métrica es lo que ellos querían medir.** Que el cuadro y el cálculo digan lo mismo.
2. **Si los casos traen los datos que cada métrica necesita.** Al final hay la lista de qué
   debe traer un caso para que ninguna métrica quede sin poder calcularse.

Las filas marcadas en **Sin definir** son las únicas donde el cálculo no estaba escrito en el
cuadro y hubo que decidirlo. Son las que hay que confirmar en la reunión.

Abreviatura de la columna **Y**:

| | Significa |
|---|---|
| `caso.` | un campo del caso elegido |
| `config.` | un parámetro del estudio, igual para todos los casos |
| `—` | no compara contra nada: cuenta o mide lo que pasó |

## Escena · Medicamentos

| Métrica | Qué compara | Y | Sin definir |
|---|---|---|---|
| «Correctos» completados `checks_completed_ratio` | Proporción de «correctos» hechos sobre los exigidos | `config.med_required_checks` | Cuáles son obligatorios; hoy los cinco |
| Fármaco coincide con la receta `medication_matches` | El fármaco elegido contra el de la receta | `caso.medication_key.medication` | — |
| Latencia hasta seleccionar `latency_before_selection_ms` | Tiempo entre abrir la receta y elegir el fármaco | — | El cuadro pide además las reconsultas |
| Pasos en el orden correcto `steps_in_order_ratio` | Proporción de pasos en el orden esperado | `config.prep_sequence` | El orden lo decidió desarrollo; hoy insumos, caducidad y cargar |
| Interacciones bloqueadas `blocked_interactions` | Cuántas rechazó la escena | — | — |
| Recuperación tras la alerta `recovery_after_alert_ms` | Tiempo entre la alerta y el siguiente paso | — | El siguiente paso cuenta como retomar |
| Alternativa válida o reposición `valid_alternative_or_restock` | Si eligió una alternativa aceptada o pidió reposición | `caso.valid_supplies` | — |
| Usos de insumos incompatibles `incompatible_supply_uses` | Cuántos usos fuera de la lista aceptada | `caso.valid_supplies` | — |
| Tiempo hasta resolver el faltante `time_to_resolution_ms` | Tiempo entre detectar el faltante y resolverlo | — | — |
| Dosis dentro del margen `dose_within_tolerance` | La dosis cargada contra la de la receta | `caso.medication_key.dose`, `config.dose_tolerance` | El margen lo decidió desarrollo; hoy 0, exactitud |
| Vía correcta `route_matches` | La vía elegida contra la de la receta | `caso.medication_key.route` | — |
| Ajustes antes de confirmar `dose_adjustments` | Cuántas correcciones hizo | — | Se cuentan sin penalizar |
| Campos del Kárdex completados `kardex_fields_ratio` | Proporción de campos completados sobre los exigidos | `config.kardex_required_fields` | Qué campos son obligatorios; hoy hora, dosis, vía y observaciones |
| Discordancias con el Kárdex `kardex_discrepancies` | Cuánto de lo anotado difiere de lo administrado | — | Se comparan dosis y vía |
| Cierres con campos incompletos `incomplete_close_attempts` | Cuántos cierres intentó sin completar | — | El cuadro pide además el tiempo |
| Doble verificación antes de administrar `double_check_completed` | Si verificó antes de administrar | — | — |
| Omisiones con alarma frente a sin alarma `error_rate_alarm_delta` | Diferencia entre la tasa de omisiones con la alarma activa y sin ella | — | — |
| Consultas al temporizador `timer_checks` | Cuántas veces miró el reloj | — | El cuadro pide además el tiempo total |

## Los Y que debe traer cada caso

Sin esto, la métrica no se puede calcular y sale «No evaluable». No son valores: son los huecos
que cada caso tiene que llenar.

| Campo | Qué contiene |
|---|---|
| `medication_key` | Fármaco, dosis y vía de la prescripción |
| `valid_supplies` | Insumos aceptados como alternativa cuando falta el estándar |

## Resumen

- **18 métricas**, tres por cada uno de los seis indicadores.
- **8** se calculan exactamente como las define el cuadro.
- **10** tienen algo que decidió desarrollo; está en la última columna y es lo que hay que
  confirmar en la reunión: los «correctos» obligatorios, el orden de preparación, el margen de
  dosis, los campos del Kárdex, y seis métricas donde el cuadro pedía dos cosas en una casilla
  o no decía cómo calcularlas.
- De dónde sale el Y: **5** del caso, **3** de la configuración del estudio, y **10** no
  comparan contra nada (cuentan o miden lo que pasó).
