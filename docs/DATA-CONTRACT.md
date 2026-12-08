# Contrato de datos — Sesión VR

Versión **1.0** · Estado: **borrador para revisión con el equipo Unity**

Define qué escribe la app Unity y qué acepta el backend. Unity implementa el escritor,
el backend el lector. El archivo local tiene el mismo formato que el cuerpo de
`POST /api/sessions/ingest`.

La prosa va en español y los identificadores en inglés, según [`CONVENTIONS.md`](CONVENTIONS.md).

## 1. Formato de transporte

JSON Lines (`.jsonl`): un objeto JSON por línea, UTF-8, sin comas entre líneas.

```
línea 1  →  cabecera de sesión     (tipo: "session")
línea 2  →  evento                 (tipo: "event")
línea 3  →  evento
...
línea N  →  cierre de sesión       (tipo: "close")
```

Si el visor se apaga a mitad de la sesión, lo escrito hasta ahí se recupera sin parsear el
archivo completo. Un JSON único se corrompe y se pierde entero.

**En Unity:** `File.AppendAllText` más `FileStream.Flush(true)` después de cada línea. No
acumular en memoria para escribir al final.

## 2. Identificadores

| Campo | Formato | Quién lo genera |
|---|---|---|
| `client_id` | UUIDv7 en minúsculas | El visor, al iniciar la sesión |
| `participant_code` | `P` + 2 dígitos (`P01`, `P12`) | El tesista, manualmente en el visor |
| `case_id` | slug en minúsculas (`case-01-chest-pain`) | **El visor (Unity)** — catálogo y asignación son de Unity |
| `event_id` | Entero incremental desde 1, único por sesión | El visor |

`client_id` es la clave de idempotencia: si la sesión se envía tres veces, se guarda una.
El visor genera el UUID una vez y lo persiste junto al `.jsonl`, sin regenerarlo al reintentar.

## 3. Cabecera

```json
{
  "type": "session",
  "contract_version": "1.0",
  "client_id": "0192f3a4-5b6c-7d8e-9f01-234567890abc",
  "participant_code": "P01",
  "phase": "single",
  "case_id": "case-01-chest-pain",
  "started_at": "2026-11-04T14:32:10.000Z",
  "app_version": "0.9.3",
  "device": {
    "model": "Meta Quest 3",
    "os_version": "Horizon OS 74"
  }
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `type` | `"session"` | sí | Discriminante de línea |
| `contract_version` | string `"1.0"` | sí | Versión de este documento |
| `client_id` | UUIDv7 | sí | Clave de idempotencia |
| `participant_code` | `^P\d{2}$` | sí | Código anónimo |
| `phase` | `"single" \| "pretest" \| "posttest"` | sí | Etapa del estudio |
| `case_id` | slug | sí | Caso asignado por Unity. El backend lo guarda como contexto y **no lo valida** contra catálogo propio: no conoce los casos disponibles. |
| `started_at` | ISO 8601 UTC | sí | Con `Z`, milisegundos |
| `app_version` | string semver | sí | Build de Unity |
| `device` | objeto | sí | `model` y `os_version` |

`phase` existe aunque el estudio tenga una sola medición. Con `single` el modelo no cambia, y
si más adelante hay pretest y postest tampoco hace falta migrar.

## 4. Evento

```json
{
  "type": "event",
  "event_id": 17,
  "occurred_at": "2026-11-04T14:35:02.341Z",
  "scene": "medication",
  "procedure": "prescription_check",
  "action": "check_completed",
  "object": "patient",
  "value": null,
  "outcome": "completed",
  "context": null
}
```

### 4.1 Campos

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `type` | `"event"` | sí | Discriminante |
| `event_id` | entero ≥ 1 | sí | Incremental por sesión |
| `occurred_at` | ISO 8601 UTC | sí | Marca de tiempo del evento |
| `scene` | enum | sí | Ver 4.2 |
| `procedure` | enum | sí | Ver 4.3 |
| `action` | string snake_case | sí | Ver 4.4 |
| `object` | string \| null | no | Elemento 3D involucrado |
| `value` | string \| number \| null | no | Dato introducido o mostrado. **El tipo se conserva**: un pulso de `76` viaja como numero, no como texto |
| `outcome` | enum | sí | Ver 4.5 |
| `context` | objeto | no | Pares clave-valor adicionales |

### 4.2 `scene`

La experiencia tiene una sola escena. El lobby y el reporte final son pantallas, no escenas.

| Valor | Corresponde a |
|---|---|
| `medication` | Administración de medicamentos |
| `outside` | Fuera de la escena: lobby, selección de caso, reporte final |

Los eventos de inicio y cierre de sesión usan `outside`. Solo `medication` cuenta para
`scenes_completed`.

### 4.3 `procedure`

| Valor | Escena | Descripción |
|---|---|---|
| `none` | cualquiera | Evento de sesión o navegación |
| `prescription_check` | medication | Verificación de la prescripción |
| `preparation_sequence` | medication | Secuencia de preparación |
| `supply_management` | medication | Faltantes e insumos alternativos |
| `dose_preparation` | medication | Dosis y vía de administración |
| `kardex_record` | medication | Registro en la hoja de enfermería |
| `time_pressure` | medication | Alarmas, doble chequeo y presión temporal |

Cada procedimiento corresponde a un indicador. `none` no pertenece a ninguno.

### 4.4 `action`

`snake_case`, libre pero **estable**. Es la unidad que el motor de métricas interpreta, así
que agregar una acción requiere decir qué métrica la lee. El equipo Unity debe proponer las
que falten antes de implementarlas.

Acciones que existen porque una métrica las necesita:

| Acción | Para qué |
|---|---|
| `prescription_opened` | Se abrió la orden médica. Cuenta las reconsultas y arranca la latencia. |
| `check_completed` | Un «correcto» de enfermería comprobado. El nombre del correcto va en `object`. |
| `medication_selected` | Fármaco elegido. Se compara con la receta. |
| `prep_step` | Un paso de la preparación completado. El paso va en `object`. |
| `interaction_blocked` | La escena rechazó una interacción por estar fuera de secuencia. |
| `alert_shown` | Apareció una interrupción. Arranca el tiempo de recuperación. |
| `supply_missing_detected` | El participante notó que faltaba un insumo. |
| `alternative_selected` | Eligió un insumo alternativo. Se compara con los aceptados. |
| `restock_requested` | Pidió reposición. Siempre cuenta como salida válida. |
| `supply_used` | Intentó usar un insumo. Los que el caso no acepta se cuentan aparte. Si el intento se bloquea, llega igual con `outcome` `omitted` o `cancelled`. |
| `dose_set` | Cargó una dosis. Se compara con la prescrita. |
| `dose_adjusted` | Corrigió la dosis antes de confirmar. Corregir es conducta válida; un ajuste posterior a `administration_confirmed` no entra en la métrica. |
| `route_selected` | Eligió la vía de administración. Se compara con la prescrita. |
| `administration_confirmed` | Confirmó la administración. Cierra la secuencia. |
| `kardex_field_recorded` | Anotó un campo del Kárdex. El campo va en `object`. |
| `kardex_close_attempted` | Intentó cerrar el registro. Si faltan campos, llega `omitted`. |
| `alarm_active` / `alarm_cleared` | Abren y cierran la ventana de presión temporal. |
| `double_check_completed` | Hizo el doble chequeo. Se compara su momento con la administración. |
| `timer_checked` | Consultó el temporizador. |

**La escena empieza con `scene_started` y termina con `scene_ended`.** Son las dos únicas
acciones obligatorias y de ellas se calcula su duración. Lo que dispara el cierre se registra
en `context` (por ejemplo `{"closed_via": "kardex_saved"}`), no en el nombre de la acción.

| Escena | Acciones |
|---|---|
| `medication` | `scene_started`, `prescription_opened`, `check_completed`, `medication_selected`, `prep_step`, `interaction_blocked`, `alert_shown`, `supply_missing_detected`, `alternative_selected`, `restock_requested`, `supply_used`, `dose_set`, `dose_adjusted`, `route_selected`, `administration_confirmed`, `kardex_field_recorded`, `kardex_close_attempted`, `alarm_active`, `alarm_cleared`, `double_check_completed`, `timer_checked`, `scene_ended` |
| `outside` | `session_started`, `case_assigned`, `session_finished` |

### 4.5 `outcome`

| Valor | Significado |
|---|---|
| `started` | La acción comenzó |
| `completed` | La acción se completó correctamente |
| `omitted` | La acción aplicable no se realizó |
| `corrected` | Hubo una corrección antes de confirmar |
| `cancelled` | Se inició y se abandonó |
| `not_applicable` | No aplicaba para este caso |

`omitted` es un resultado observable, no un error. El sistema registra sin bloquear y no
interpreta la ausencia como fallo clínico. Esa interpretación ocurre al calcular métricas,
contra las reglas de `study_config`.

### 4.6 `context`

Objeto plano, hasta 8 claves, valores `string`, `number` o `boolean`. Sirve para datos del
evento sin ampliar el esquema: `{"unit": "g"}`, `{"phrase_id": 3}`, `{"selection": "random"}`.

Nunca incluir datos identificatorios: sin nombres, sin documentos, sin historias clínicas.

## 5. Cierre

```json
{
  "type": "close",
  "finished_at": "2026-11-04T14:52:47.112Z",
  "duration_ms": 1237112,
  "scenes_completed": ["medication"],
  "total_events": 30,
  "incomplete_reason": "participant_abandoned"
}
```

| Campo | Tipo | Obligatorio |
|---|---|---|
| `type` | `"close"` | sí |
| `finished_at` | ISO 8601 UTC | sí |
| `duration_ms` | entero ≥ 0 | sí |
| `scenes_completed` | array de enum `scene` | sí |
| `total_events` | entero ≥ 0 | sí |
| `incomplete_reason` | enum | **no** |

### 5.1 `incomplete_reason`

| Valor | Cuándo |
|---|---|
| `participant_abandoned` | El participante decidió detenerse |
| `technical_failure` | Error del visor o del hardware |
| `timeout` | La sesión excedió el tiempo máximo |
| `other` | Otro motivo, descripto en el dashboard |
| `unknown` | El visor no alcanzó a informarlo |

Es opcional y se omite cuando la sesión se completó. Si quedó incompleta y el visor no
alcanzó a escribirlo, el backend guarda `unknown` y el tesista lo anota después desde el
dashboard. El backend no infiere el motivo a partir de los eventos.

### 5.2 Sesión completa vs. incompleta

`scenes_completed` distingue una sesión completa de una abandonada. La abandonada es un dato
válido: el backend la marca `incomplete` y no la descarta.

Si la app se cierra sin escribir esta línea, queda `incomplete` con motivo `unknown`.

## 6. Contrato HTTP

### `POST /api/sessions/ingest`

Cuerpo: `application/x-ndjson`, el mismo contenido del `.jsonl`.

```
Authorization:  Bearer <DEVICE_TOKEN>
Tamaño máximo:  2 MB
```

Respuestas:

| Código | Situación |
|---|---|
| `200` | Aceptada (nueva o ya existente — el visor no distingue) |
| `400` | La cabecera no supera validación. El visor no debe reintentar. |
| `401` | Token inválido |
| `413` | Supera 2 MB |
| `500` | Error del backend. El visor **debe reintentar**. |

Respuesta `200`:

```json
{
  "client_id": "0192f3a4-...",
  "status": "accepted",
  "duplicate": false,
  "events_received": 30,
  "invalid_events": 0
}
```

`duplicate: true` indica que ya existía. El visor elimina el archivo del outbox en ambos casos.

### `POST /api/sessions/ingest-batch`

Recibe varias sesiones para el rescate manual por USB.

```json
{
  "sessions": [ "<contenido de un .jsonl>", "<otro>" ]
}
```

Cada elemento se procesa por separado y la respuesta informa el resultado por `client_id`:

```json
{
  "results": [
    { "client_id": "0192f3a4-...", "status": "accepted", "duplicate": false },
    { "client_id": "0192f3a5-...", "status": "rejected", "error": "invalid header at line 1" }
  ]
}
```

### Estrategia de reintento en el visor

1. Al cerrar la sesión, intentar `POST /api/sessions/ingest`.
2. Si falla por red o `5xx`: dejar el archivo en `outbox/` y reintentar al abrir la app o
   cada 5 minutos.
3. Si `400`: mover a `outbox/rejected/` y no reintentar. Requiere revisión humana.
4. Nunca borrar el `.jsonl` original hasta recibir `200`.

## 7. Ejemplo completo

Ver [`fixtures/session-01-complete.jsonl`](../fixtures/session-01-complete.jsonl).

## 8. Cambios de versión

`contract_version` es semver:

- **Parche**: campos opcionales nuevos. Se aceptan versiones anteriores.
- **Menor**: enumeraciones ampliadas. Los valores desconocidos se guardan sin interpretar.
- **Mayor**: campos obligatorios nuevos o renombrados. Se rechaza con `400`.

El backend acepta `1.x`. Un `2.x` se rechaza explícitamente para no corromper datos.
