# Entrenador de freestyle y copia local (Fase 6 de RhymeLab)

Objetivo: entrenador de freestyle sincronizado con el reloj de audio y guardado automático en IndexedDB, en `paquetes/estudio`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Fase 6". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Cambio de estímulo.** "Cambio de estímulo cada N segundos o cada N compases, usando el mismo reloj de audio que el reproductor. En modo compases, el cambio cae exactamente en el límite del compás."
- **S2 Banco.** "Cuatro modos: *Palabras aleatorias*, *Conceptos/Temáticas*, *Terminaciones* y *Objetos/Situaciones*. Banco en español neutro, en archivos tipados, con al menos 100 entradas por modo y sin repetir un estímulo hasta agotar el banco."
- **S3 Guardado.** "Guardado automático en IndexedDB, con espera tras la última pulsación: libretas, cada una con su diccionario del usuario; letras, cada una con sus rimas manuales y acentos forzados; ajustes, incluidos perfil, tolerancia y alcance; pistas cargadas (el archivo como `Blob`, con su BPM, compás y primer tiempo)."
- **S4 Registro local.** "Cada registro local lleva un identificador generado en el cliente, un número de versión y una marca de pendiente de sincronizar. La capa de persistencia expone una sola interfaz; la app no sabe si el dato ya subió."

Criterio de aceptación (Checkpoint 6): "tests de la rotación de estímulos y de la capa de persistencia. En el navegador, al recargar la página se recuperan la letra con sus correcciones, los ajustes y la pista con su rejilla. Commit."

## Tasks

- [x] T1 · S1-S4 · delegada · Entrenador, bancos de estímulos, capa de persistencia y navegación de libretas y letras · commit: `feat(estudio): entrenador de freestyle y copia local en IndexedDB`

Ruta: delegada a un único escritor, en paralelo con la verificación de la API (superficies disjuntas).

## Log

- **L1 (29/12/2026)** Petición original: "**Entrenador de Freestyle (`FreestyleTrainer`):** Temporizador sincronizado por segundos o por compases según el BPM activo (ej. cambio cada 4 compases o cada N segundos). Banco de estímulos en español con distintos modos: *Palabras aleatorias*, *Conceptos/Temáticas*, *Terminaciones* y *Objetos/Situaciones*." y "**Persistencia Local:** Guardado automático de libretas, letras y ajustes del usuario en el navegador sin requerir backend obligatorio." Inicio: "quiero que termines todo de una".
- **L2** Decisiones de diseño:
  - **Formas iguales a las del servidor.** Los datos de libreta, letra y ajustes usan los tipos de `@rhymelab/contratos` (ya implementados en la Fase 8), para que la sincronización no tenga que traducir. El identificador es un UUID generado en el cliente y la versión es la última conocida del servidor (0 si nunca subió).
  - **Una sola interfaz de almacén**, con una implementación sobre IndexedDB y pruebas con `fake-indexeddb` (ya instalado). Cada escritura marca el registro como pendiente y lo anota en una cola de cambios con su `idCambio`; el cliente de sincronización (tarea posterior) consume esa cola.
  - **Borrado lógico** local, igual que en el servidor.
  - **Navegación mínima.** Con varias libretas y letras hace falta elegir cuál se edita: lista de libretas y letras, crear, renombrar y borrar con confirmación.
  - **Rotación.** Orden barajado por modo con una semilla, sin repetir hasta agotar; al agotarse se vuelve a barajar sin repetir de inmediato el último.
  - **Sesiones de entrenamiento.** Cada sesión (inicio, fin, modo, estímulos mostrados) se guarda localmente: la Fase 11 saca de ahí las estadísticas.
- **L3** Evidencia de T1. `pnpm test`: 1313 tests en verde en 60 archivos; `pnpm typecheck` y `pnpm lint` sin errores (repetidos por el orquestador). En navegador (Chromium, 1440 y 390 px): al recargar vuelven el texto, la rima manual, el acento forzado, la pronunciación, el perfil, la tolerancia, el alcance, el filtro y la pista con 101,5 BPM, 3/4 y primer tiempo 0,31 s; cerrar la pestaña justo después de escribir no pierde texto; 222 cambios seguidos por compases a 400 BPM en 3/4 con 0 ms de diferencia respecto al límite del compás; el estímulo aparece en pantalla 9,3 ms después (mediana); salieron los 139 estímulos de *Terminaciones* antes de repetirse. JavaScript inicial 143,6 KB con Brotli (límite 200); el entrenador se carga bajo demanda (6,5 KB).
- **L4** Decisiones del escritor aceptadas: el guardado espera 600 ms con un máximo de 4 s; al ocultar o cerrar la pestaña lo pendiente se aparta en `localStorage` y se recupera al abrir; se guarda una sola pista (cargar otra reemplaza la anterior) y se recupera al abrir Beat o Entrenar, porque el audio exige un gesto del usuario; las escrituras seguidas de un registro se juntan en un solo cambio, que queda congelado al tomarlo para reenviarse idéntico.
- **L5** Interfaz para la sincronización: `abrirAlmacen()` en `paquetes/estudio/src/almacen/`; `cambios.tomar(recurso, limite?)` devuelve cambios con la forma de los contratos y `cambios.confirmar(idCambio, version)` fija la versión. Falta un método para aplicar registros que lleguen del servidor y resolver conflictos (tarea T2 de `api-y-sincronizacion.md`). Pistas y sesiones entran en la cola pero los contratos solo sincronizan libretas, letras y ajustes.
- **L6** Límites y lo no comprobado: con la misma letra abierta en dos pestañas gana la última escritura; sin pista cargada no se guardan el BPM ni el compás del beat sintetizado; no se probó en celular físico, Safari, Firefox ni con lector de pantalla. Test primero incompleto: los 44 tests del almacén fallaron por «no implementado» y se compensó rompiendo 10 reglas a propósito (las 10 se detectan); los componentes, `copia-local.svelte.ts` y `entrenador.svelte.ts` no tienen tests unitarios. Riesgo: ítem 3 (`Dialogo`, `Estudio` y `Reproductor` son código compartido; sus tests anteriores siguen en verde).
