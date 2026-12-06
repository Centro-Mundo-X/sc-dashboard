# Métricas y casos

Cada métrica hace lo mismo: **toma lo que el participante hizo (Z), lo compara contra un valor
esperado (Y), y devuelve el resultado**. Y viene del caso que se eligió al inicio, o de la
configuración del estudio. El programa no sabe ni le importa qué contiene: si el caso dice que
el fármaco correcto es A, compara contra A. En siete métricas no hay valor externo y el propio
visor informa contra qué se compara; están marcadas `visor.` y son las más débiles.

Lo único que se revisa aquí es **la métrica (X)**: que el cálculo sea el que ellos querían. Los
valores no se discuten; los aporta el caso.

Las filas marcadas con algo en **Sin definir** son las únicas donde el cálculo no estaba escrito
en el cuadro y hubo que decidirlo. Son las que hay que confirmar en la reunión.

Abreviatura de la columna **Y**:

| | Significa |
|---|---|
| `caso.` | un campo del caso elegido |
| `config.` | un parámetro del estudio, igual para todos los casos |
| `visor.` | lo informa el visor junto con el evento; el programa no lo verifica |
| `—` | no compara contra nada: cuenta o mide lo que pasó |

## Escena 1 · Signos vitales

| Métrica | Qué compara | Y | Sin definir |
|---|---|---|---|
| Observación completada `observation_completed` | Si miró el tórax el tiempo mínimo, o consultó el monitor | `config.min_gaze_ms`, `config.valid_breathing_sources` | Cuánto tiempo cuenta y si el monitor vale |
| Coincide con la clave `matches_key` | La respiración anotada contra la esperada | `caso.vitals_key.respiratory_rate` | — |
| Tiempo hasta el registro `time_to_record_ms` | Tiempo entre observar y anotar | — | — |
| Comprobaciones completadas `checks_completed_ratio` | Proporción de pasos hechos sobre los exigidos | `config.bp_required_checks` | Cuántos pasos exige el protocolo; hoy 2 |
| Brazalete correcto `cuff_matches` | El brazalete elegido contra el que corresponde | `caso.correct_cuff` | — |
| Lectura registrada frente a la mostrada `reading_matches_display` | Lo anotado contra lo que mostró el tensiómetro | — | — |
| Revisión realizada `review_performed` | Si tomó el pulso por una vía válida | `config.valid_pulse_sources` | Qué vías valen |
| Coincide con lo mostrado `matches_displayed` | Lo anotado contra lo que mostró el monitor | — | — |
| Corrección antes de confirmar `corrected_before_confirm` | Si corrigió antes de enviar | — | — |
| Signos correctos de tres `correct_vitals_of_three` | Cuántos de los tres signos coinciden | `caso.vitals_key` | — |
| Campos omitidos `omitted_fields` | Cuántos de los tres campos quedaron vacíos | — | — |
| Discordancias con la ficha `chart_discrepancies` | Cuántos valores difieren de la clave | `caso.vitals_key` | — |

## Escena 2 · Rayos X

| Métrica | Qué compara | Y | Sin definir |
|---|---|---|---|
| Identificadores comprobados `checks_completed_ratio` | Proporción de las tres comprobaciones | — | Las tres acciones están fijas en el programa |
| Estudio coincide con lo solicitado `study_matches_request` | El estudio elegido contra el solicitado | `caso.requested_study` | — |
| Activaciones antes de verificar `activations_before_check` | Si activó antes de terminar la verificación | — | Cómo se calcula |
| Instrucciones comunicadas `instructions_ratio` | Proporción de frases de preparación dadas | — | El total es lo que emitió el visor |
| Paciente confirmó `patient_confirmed` | Si el paciente confirmó | — | — |
| Captura antes de preparar `capture_before_prep` | Si capturó antes de la confirmación | — | Cómo se comparan los dos momentos |
| Activación con requisitos completos `activated_with_requirements` | Si activó con los requisitos cumplidos | — | — |
| Intentos de activación prematura `premature_attempts` | Cuántos intentos rechazó el sistema | — | — |
| Tiempo desde requisitos hasta activación `time_from_requirements_ms` | Tiempo entre cumplir los requisitos y activar | — | — |
| Revisión de imagen realizada `review_performed` | Si abrió y revisó la imagen | — | — |
| Decisión concordante con la clave de calidad `decision_matches_quality_key` | La decisión contra si la imagen tenía defecto | `visor.programmed_defect` | Debería venir del caso; hoy lo envía el visor |
| Repeticiones justificadas `justified_repeats_ratio` | Cuántas repeticiones pedidas estaban justificadas | `visor.programmed_defect` | Si no pidió repetir, queda sin evaluar |

## Escena 3 · Entrega y validación de resultados

| Métrica | Qué compara | Y | Sin definir |
|---|---|---|---|
| Identificadores comprobados `identifiers_ratio` | Proporción entre abrir el panel y comparar | — | Las dos acciones están fijas en el programa |
| Informe correcto `report_correct` | Si los identificadores coincidían | `visor.matches` | Lo informa el visor; el programa no verifica |
| Comunicaciones antes de verificar `communications_before_check` | Si habló antes de verificar | — | — |
| Frases clasificadas `phrases_classified_ratio` | Cuántas frases clasificó sobre las del caso | `caso.scene3_phrases` | — |
| No respaldadas aceptadas `unsupported_accepted` | Cuántas frases falsas aprobó | `caso.scene3_phrases` | — |
| Correcciones antes de comunicar `corrections_before_communicating` | Si corrigió antes de hablar | — | — |
| Estado reconocido `status_recognized` | Si su respuesta coincide con el estado real | `visor.actual_status` | Hoy solo comprueba que no esté vacío; es débil |
| Comunicaciones improcedentes `improper_final_communications` | Cuántas conclusiones definitivas sin respaldo | `visor.definitive_conclusion` | La convención la inventó desarrollo |
| Solicitudes de aclaración `clarification_requests` | Cuántas pidió | — | La acción no está en el catálogo del contrato |
| Mensajes concordantes `messages_concordant_ratio` | Proporción de respuestas respaldadas por el informe | `caso.scene3_phrases` | — |
| Afirmaciones no respaldadas `unsupported_claims` | Cuántas frases falsas comunicó | `caso.scene3_phrases` | — |
| Información relevante omitida `relevant_info_omitted` | Cuántas omisiones registró el visor | — | Solo cuenta si el visor la registra |
| Comprobación realizada `check_performed` | Si preguntó al paciente qué entendió | — | — |
| Malentendidos aclarados `misunderstandings_resolved` | Si aclaró el malentendido programado | `visor.misunderstanding_detected` | Qué cuenta como aclarar |
| Instrucciones comprendidas `instructions_understood_ratio` | Cuántas instrucciones entendió | `visor.instructions_understood` | Aproximación: mide que se dieron, no que se entendieran |

## Escena 4 · Medicamentos

| Métrica | Qué compara | Y | Sin definir |
|---|---|---|---|
| «Correctos» completados `checks_completed_ratio` | Proporción de «correctos» hechos sobre los exigidos | `config.med_required_checks` | Cuáles son obligatorios; hoy los cinco |
| Fármaco coincide con la receta `medication_matches` | El fármaco elegido contra el de la receta | `caso.medication_key.medication` | — |
| Latencia hasta seleccionar `latency_before_selection_ms` | Tiempo entre abrir la receta y elegir el fármaco | — | El cuadro pide además las reconsultas |
| Pasos en el orden correcto `steps_in_order_ratio` | Proporción de pasos en el orden esperado | `config.prep_sequence` | El orden lo decidió desarrollo |
| Interacciones bloqueadas `blocked_interactions` | Cuántas rechazó la escena | — | — |
| Recuperación tras la alerta `recovery_after_alert_ms` | Tiempo entre la alerta y el siguiente paso | — | El siguiente paso cuenta como retomar |
| Alternativa válida o reposición `valid_alternative_or_restock` | Si eligió una alternativa aceptada o pidió reposición | `caso.valid_supplies` | — |
| Usos de insumos incompatibles `incompatible_supply_uses` | Cuántos usos fuera de la lista aceptada | `caso.valid_supplies` | — |
| Tiempo hasta resolver el faltante `time_to_resolution_ms` | Tiempo entre detectar el faltante y resolverlo | — | — |
| Dosis dentro del margen `dose_within_tolerance` | La dosis cargada contra la de la receta | `caso.medication_key.dose`, `config.dose_tolerance` | El margen lo decidió desarrollo; hoy 0, exactitud |
| Vía correcta `route_matches` | La vía elegida contra la de la receta | `caso.medication_key.route` | — |
| Ajustes antes de confirmar `dose_adjustments` | Cuántas correcciones hizo | — | Se cuentan sin penalizar |
| Campos del Kárdex completados `kardex_fields_ratio` | Proporción de campos completados sobre los exigidos | `config.kardex_required_fields` | Qué campos son obligatorios |
| Discordancias con el Kárdex `kardex_discrepancies` | Cuánto de lo anotado difiere de lo administrado | — | Se comparan dosis y vía |
| Cierres con campos incompletos `incomplete_close_attempts` | Cuántos cierres intentó sin completar | — | El cuadro pide además el tiempo |
| Doble verificación antes de administrar `double_check_completed` | Si verificó antes de administrar | — | — |
| Errores durante las alarmas `error_rate_during_alarms` | Proporción de omisiones dentro de la ventana de alarma | — | El cuadro pide comparar contra ventanas sin alarma |
| Consultas al temporizador `timer_checks` | Cuántas veces miró el reloj | — | El cuadro pide además el tiempo total |

## Los Y que debe traer cada caso

Sin esto, la métrica no se puede calcular y sale «No evaluable». No son valores: son los huecos
que cada caso tiene que llenar.

| Escena | Campos |
|---|---|
| Signos vitales | `respiratory_rate`, `blood_pressure`, `pulse` (dentro de `vitals_key`), `correct_cuff` |
| Rayos X | `requested_study` |
| Entrega y validación | `scene3_phrases` (con `supported` en cada frase) |
| Medicamentos | `medication_key` (fármaco, dosis, vía), `valid_supplies` |

## Resumen

- **57 métricas**: 12 de signos vitales, 12 de rayos X, 15 de entrega, 18 de medicamentos.
- **29** se calculan exactamente como las define el cuadro.
- **28** tienen algo que decidió desarrollo; está en la última columna y es lo que hay que
  confirmar.
- De dónde sale el Y: **14** del caso, **6** de la configuración del estudio, **7** los informa el
  visor, y **30** no comparan contra nada (cuentan o miden lo que pasó).
