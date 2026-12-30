# Historial, compartir, búsqueda y estadísticas (Fase 11 de RhymeLab)

Objetivo: rutas de la API y pantallas de la aplicación para el historial de versiones, los enlaces compartidos, la búsqueda, las estadísticas de entrenamiento y los estímulos propios.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas" y "Fase 11". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Historial.** "Historial: lista de versiones de una letra, vista previa y restaurar."
- **S2 Compartir.** "Compartir: enlace de solo lectura con token aleatorio, revocable y con vencimiento opcional. Muestra la letra con su resaltado."
- **S3 Búsqueda.** "Búsqueda de texto en todas las letras del usuario."
- **S4 Estadísticas.** "Estadísticas de entrenamiento a partir de `sesion_entrenamiento`: sesiones, minutos y racha de días."
- **S5 Estímulos propios.** "Estímulos propios del usuario, que se suman al banco base."

Criterio de aceptación (Checkpoint 11): "tests de cada ruta, incluido que un enlace revocado o vencido responde 404. Verificado en el navegador a ancho de escritorio y de celular. Commit."

## Tasks

- [x] T1 · S1-S5 · delegada · Rutas de la API y contratos, con tests contra PGlite · commit: `feat(api): historial, enlaces compartidos, búsqueda, estadísticas y estímulos propios`
- [x] T2 · S1-S5 · delegada · Pantallas en `paquetes/estudio` y sincronización de estímulos y sesiones · commit: `feat(estudio): historial, enlaces compartidos, búsqueda, estadísticas y estímulos propios`

Ruta de T1: delegada, en paralelo con la Fase 7 (superficies disjuntas: `paquetes/contratos` y `paquetes/api` contra `paquetes/estudio` y `paquetes/ritmo`). Riesgo previsto: ítem 2 (la lectura por enlace compartido es la única ruta de datos sin sesión): lleva verificador independiente y revisión nativa.

## Log

- **L1 (29/12/2026)** Petición original: "quiero tener mi bd para tener persistencia y todo lo que me pueda ofrecer!". Inicio: "quiero que termines todo de una".
- **L8** Evidencia y decisiones de T2. Suite completa del repositorio: 2007 tests, tipos y ESLint sin errores (ejecutados por el orquestador). En navegador (build de producción, 1440 y 390 px): historial con vista previa y restauración, con cabecera y pie fijos con 29 versiones; enlace compartido abierto sin sesión y con resaltado, y 404 al revocar o vencer; búsqueda paginada; estadísticas tras una sesión real; estímulo propio que llega a un segundo perfil. JavaScript inicial: 156,5 KB con Brotli; página pública: 38,2 KB. Decisiones: el token pasa del fragmento a `history.state` (recargar funciona, pero la dirección visible deja de servir para compartir); sin cuenta o sin red, la búsqueda es local con las reglas del servidor copiadas; en un conflicto de sesiones queda la más larga; el fondo de una confirmación cubre también el diálogo que la abre. Límites: el favicon está declarado y responde 200 en ambas páginas, pero no se vio en una pestaña real (navegador sin ventana); la letra compartida no trae las pronunciaciones de la libreta, la tolerancia ni el alcance, así que su resaltado puede diferir del que ve el dueño; las estadísticas sin cuenta solo tienen tests. Riesgo: ítems 1, 2 y 3.
- **L7** Verificación independiente de T1 y tanda de correcciones. Resistieron el aislamiento entre usuarios, el enlace público (404 idéntico en todos los casos, token solo resumido y fuera de los registros), la búsqueda con 24 entradas hostiles y el tope de la ruta de rimas. Bloqueante corregido: restaurar perdía para siempre el texto vigente si se había guardado menos de 5 minutos después de la versión anterior; ahora se archiva siempre antes de restaurar, en la misma transacción, y la poda respeta la versión archivada y la restaurada. Menores corregidos: los signos ASCII separan palabras en la búsqueda; el reenvío de una restauración se reconoce antes de buscar la versión; la migración normaliza a NFC; se rechazan fechas inexistentes, y una sesión no puede terminar antes de empezar (duración con 60 s de tolerancia, `LIMITES.desfaseDeDuracion`). Migración `0003` editada en su sitio (no hay base desplegada): conserva las sesiones previas y reemplaza los tokens previos por su resumen. 451 tests de `contratos` y `api` en verde, con los del verificador como pruebas de regresión. Para las pantallas: una sesión con fin anterior al inicio hace que el servidor rechace el envío completo (el cliente debe guardar como fin el mayor entre inicio y fin), y tras restaurar conviene volver a pedir el historial. Riesgo: ítems 1, 2 y 3.
- **L2** Decisiones de diseño:
  - **Token del enlace.** 32 bytes aleatorios en base64url; en la base se guarda solo su resumen SHA-256, de modo que leer la tabla no permite abrir enlaces. El token se muestra una sola vez, al crearlo.
  - **Enlace revocado, vencido, inexistente o de una letra eliminada: 404**, con la misma respuesta en los cuatro casos. La ruta pública tiene su propio límite de uso por IP y no devuelve nada más que el título, el texto, las rimas manuales, los acentos forzados y el perfil con que se pinta: ningún dato del dueño.
  - **El enlace muestra la letra actual**, no una copia congelada en el momento de compartir.
  - **Restaurar** una versión crea un guardado nuevo de la letra con el contenido de esa versión (pasa por la misma regla de versión conocida y de conflicto que la sincronización); no borra el historial posterior.
  - **Búsqueda** con la búsqueda de texto de PostgreSQL (configuración sin diccionario de idioma, para que sirva a español e inglés a la vez y no dependa de extensiones), sobre título y texto, con resaltado del fragmento y paginación.
  - **Sesiones de entrenamiento y estímulos propios** se sincronizan con el mismo mecanismo de recursos que libretas y letras (envío de cambios y lectura por cursor), en lugar de rutas a medida; las estadísticas se calculan en el servidor a partir de las sesiones, con la zona horaria que envía el cliente para la racha de días.
  - **Cuotas.** Enlaces por usuario, estímulos por usuario y sesiones por usuario llevan tope, como libretas y letras.
- **L3** Evidencia de T1. 364 tests de `contratos` y `api` en verde (repetidos por el orquestador); ESLint y tipos de esos dos paquetes sin errores según el escritor. Migración `0003_historial_y_enlaces` (tablas `sesion_estimulo` y `letra_busqueda` con índice GIN; columnas nuevas en `sesion_entrenamiento`, que falla si esa tabla ya tuviera filas; `token` pasa a `resumen_token`).
- **L4** Contrato para las pantallas (T2). Todas las rutas exigen sesión salvo la pública y dan 404 si la letra es ajena, está eliminada o no existe.
  - `GET /api/letras/:id/versiones` → `{ versiones: [{ version, titulo, creadoEn, caracteres }] }`.
  - `GET /api/letras/:id/versiones/:version` → `{ version, titulo, creadoEn, texto }`.
  - `POST /api/letras/:id/versiones/:version/restauracion` con `{ idCambio, versionConocida }` → resultado de cambio igual que en la sincronización.
  - `POST /api/letras/:id/enlaces` con `{ venceEn?: ISO | null }` → 201 `{ enlace, token }` (409 `cuota_excedida`); `GET /api/letras/:id/enlaces` → `{ enlaces: [{ id, creadoEn, venceEn, revocadoEn }] }`; `DELETE /api/enlaces/:id` → 204.
  - `GET /api/letra-compartida` (pública) con la cabecera `x-enlace-compartido: <token>` → `{ titulo, texto, rimasManuales, acentosForzados, perfil }`; 404 uniforme y 429. La página lleva el token en el fragmento de la URL (`#token`), para que no llegue al servidor en la ruta ni a los registros.
  - `GET /api/busqueda` con `texto`, `desde` y `limite` (20 por defecto) → `{ resultados: [{ id, libretaId, titulo, actualizadoEn, fragmento: [{ texto, resaltado }] }], hayMas }`.
  - `GET /api/estadisticas` con `zona` (IANA) → `{ sesiones, minutos, rachaActual, mejorRacha }`.
  - Recursos de sincronización nuevos: `estimulos` (`{ modo, texto }`) y `sesiones` (`{ modo, intervalo: { unidad, cada }, iniciadaEn, finalizadaEn, duracionSegundos, estimulos[] }`), sin copia en conflicto.
- **L5** Cuotas y límites: estímulos 2000, sesiones 10 000, enlaces activos 100; estímulo de 120 caracteres; búsqueda de 200 caracteres y 30 por página; 120 lecturas públicas por IP y 300 búsquedas por usuario cada 5 minutos.
- **L6** Decisiones del escritor y riesgos: eliminar una letra o su libreta revoca sus enlaces y recuperarla no los reabre; la búsqueda es por palabras completas, ignora tildes y distingue la ñ; el resaltado compartido puede diferir del que ve el dueño (no se envían su tolerancia ni su diccionario); el historial no guarda correcciones, así que al restaurar solo se conservan las de tramos que no cambian. Pendiente de corregir: al restaurar, un texto guardado hace menos de 5 minutos puede no estar en el historial y perderse. Sin probar contra PostgreSQL real: la concurrencia y la migración. Riesgo: ítem 2 (lectura pública por token), ítem 1 (migración sobre tablas existentes), ítem 3 (`Sincronizador`, `AccesoDeUsuario` y guardado de letras compartidos) e ítem 4 (bloqueo de la cuota de enlaces).
