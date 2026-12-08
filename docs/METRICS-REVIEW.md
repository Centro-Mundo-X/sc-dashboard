# Métricas y casos

Cada métrica hace lo mismo: **toma lo que el participante hizo (Z), lo compara contra un valor esperado (Y) y devuelve el resultado**. Y viene del caso que se eligió al inicio, o de la configuración del estudio. El programa no sabe ni le importa qué contiene: si el caso dice que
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

La columna **En la escena** describe qué hace el participante y qué se está juzgando, con las
palabras del cuadro. **Qué se calcula** dice la operación: igualdad, proporción, conteo, tiempo
o diferencia.

| Métrica | En la escena | Qué se calcula | Y | Sin definir |
|---|---|---|---|---|
| «Correctos» completados `checks_completed_ratio` | Abre la orden médica y comprueba paciente, fármaco, dosis, vía y hora antes de tomar el medicamento del carro. ¿Los verificó todos? | Proporción de comprobados sobre los exigidos | `config.med_required_checks` | Cuáles son obligatorios; hoy los cinco |
| Fármaco coincide con la receta `medication_matches` | Elige un fármaco de la bandeja. ¿Es el que dice la receta del caso? | Igualdad | `caso.medication_key.medication` | — |
| Reconsultas y latencia `latency_before_selection_ms` | Reabre la orden médica y elige el fármaco. ¿Cuántas veces reconsultó y cuánto tardó? | Tiempo y conteo | — | Se guardan reconsultas y latencia en el mismo valor compuesto |
| Pasos en el orden correcto `steps_in_order_ratio` | Prepara siguiendo la secuencia: organiza insumos, revisa la caducidad, carga. ¿Hasta dónde mantuvo el orden? | Proporción de pasos en orden sobre los previstos | `config.prep_sequence` | El orden lo decidió desarrollo; hoy insumos, caducidad y cargar |
| Interacciones bloqueadas `blocked_interactions` | Intenta tocar algo que la escena no permite, o hacerlo fuera de secuencia. ¿Cuántas veces lo rechazó? | Conteo | — | — |
| Recuperación tras la alerta `recovery_after_alert_ms` | Suena una interrupción y tiene que volver a la preparación. ¿Cuánto tarda en retomar? | Tiempo | — | El siguiente paso cuenta como retomar |
| Alternativa válida o reposición `valid_alternative_or_restock` | Falta un insumo: elige otro de la bandeja o pide reposición. ¿La salida que eligió es aceptable? | Igualdad contra la lista aceptada | `caso.valid_supplies` | — |
| Intentos de uso con insumos incompatibles `incompatible_supply_uses` | Intenta usar un insumo que el caso no admite para ese procedimiento. ¿Cuántos intentos así hubo? | Conteo | `caso.valid_supplies` | Incluye los intentos que la escena bloquea |
| Tiempo hasta resolver el faltante `time_to_resolution_ms` | Desde que nota que falta el insumo hasta que lo resuelve. ¿Cuánto tardó? | Tiempo | — | — |
| Dosis dentro del margen `dose_within_tolerance` | Carga una dosis en la jeringa o la bomba. ¿Es la de la receta? | Igualdad, con margen | `caso.medication_key.dose`, `config.dose_tolerance` | El margen lo decidió desarrollo; hoy 0, exactitud. Se usa la dosis vigente al confirmar |
| Vía correcta `route_matches` | Elige por dónde administrar. ¿Es la vía de la receta? | Igualdad | `caso.medication_key.route` | Se usa la vía vigente al confirmar |
| Ajustes antes de confirmar `dose_adjustments` | Ajusta la dosis antes de confirmar la administración. ¿Cuántos ajustes hizo? | Conteo | — | Solo antes de confirmar; se cuentan sin penalizar |
| Campos del Kárdex completados `kardex_fields_ratio` | Después de administrar, llena la hoja de enfermería. ¿Completó los campos que el caso exige? | Proporción de campos completados sobre los exigidos | `config.kardex_required_fields` | Qué campos son obligatorios; hoy hora, dosis, vía y observaciones |
| Discordancias con el Kárdex `kardex_discrepancies` | Compara lo que anotó con lo que realmente administró. Si cargó 3 g y anotó 2, hay una discordancia. ¿Cuántas hay? | Conteo | — | Se comparan dosis y vía vigentes al confirmar |
| Cierres incompletos y tiempo de registro `incomplete_close_attempts` | Intenta cerrar el registro dejando campos obligatorios vacíos. ¿Cuántos intentos así hubo y cuánto tardó en registrar? | Conteo y tiempo | — | Se guardan intentos y tiempo en el mismo valor compuesto |
| Doble verificación antes de administrar `double_check_completed` | Antes de administrar pulsa la doble verificación. ¿Lo hizo antes, o después de administrar? | Orden entre dos eventos | — | — |
| Errores u omisiones con alarma frente a sin alarma `error_rate_alarm_delta` | Con la alarma sonando, ¿hay más errores u omisiones que cuando no suena? Se miran todas las acciones de la escena entre inicio y fin. | Diferencia entre dos proporciones | — | El contrato solo distingue omisiones (`omitted`); no hay `outcome` de error |
| Duración y consultas al temporizador `timer_checks` | Mira el temporizador de la escena. ¿Cuántas veces y cuánto duró la escena? | Conteo y tiempo | — | Se guardan duración y consultas en el mismo valor compuesto |

## Los Y que debe traer cada caso

Sin esto, la métrica no se puede calcular y sale «No evaluable». No son valores: son los huecos
que cada caso tiene que llenar.

| Campo | Qué contiene |
|---|---|
| `medication_key` | Fármaco, dosis y vía de la prescripción |
| `valid_supplies` | Insumos aceptados como alternativa cuando falta el estándar |

## Resumen

- **18 métricas**, tres por cada uno de los seis indicadores.
- **18** siguen la definición del cuadro. Las tres casillas que pedían dos medidas se guardan
  como un valor compuesto: reconsultas + latencia, intentos + tiempo de registro, duración +
  consultas al temporizador.
- Quedan cuatro parámetros provisionales que decidió desarrollo: los «correctos» obligatorios,
  el orden de preparación, el margen de dosis y los campos del Kárdex. Están en la última
  columna y hay que confirmarlos en la reunión.
- La tasa de 6.M2 usa las omisiones observables (`outcome: "omitted"`) de todas las acciones de
  la escena; el contrato no distingue un `outcome` de error.
- De dónde sale el Y: **5** del caso, **4** de la configuración del estudio (`4.M1` usa ambos),
  y **10** no comparan contra nada.
