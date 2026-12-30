# API, base de datos y sincronización (Fase 8 de RhymeLab)

Objetivo: paquetes `contratos` y `api` con el servidor, el modelo de datos, la autenticación y la sincronización; después, el cliente de sincronización en `estudio`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas", "Presupuestos de rendimiento" y "Fase 8". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Modelo.** "Modelo: `usuario`, `libreta`, `letra`, `letra_version`, `rima_manual`, `rima_manual_rango`, `acento_forzado`, `pronunciacion_usuario`, `pronunciacion_silaba`, `ajuste_usuario`, `pista`, `toma`, `estimulo`, `sesion_entrenamiento`, `enlace_compartido`, más las tablas de sesión de la librería de autenticación." "Tablas y columnas en español, normalizadas. No se guarda el resultado del análisis: se recalcula."
- **S2 Aislamiento.** "Toda consulta filtra por el usuario de la sesión. Ninguna ruta lee ni escribe sin sesión, salvo registro, ingreso y enlaces compartidos."
- **S3 Sincronización.** "el cliente envía sus cambios pendientes con la versión que conocía. Si la versión del servidor es otra, el servidor no sobrescribe: guarda el cambio como una letra nueva marcada como copia en conflicto y lo informa."
- **S4 Versiones.** "Cada guardado sincronizado de una letra crea una fila en `letra_version`, con un mínimo de 5 minutos entre versiones consecutivas."
- **S5 Límite de intentos.** "Límite de intentos en ingreso y registro."
- **S6 Stack.** Hono sobre Bun, escrito contra estándares web; PostgreSQL con Drizzle y migraciones; Better Auth (email y contraseña, sesión en cookie `httpOnly`); sesiones, límite de intentos y búsqueda en Postgres, sin Redis; esquemas Valibot en `contratos`; el proceso de la API sirve también los archivos estáticos de la app.
- **S7 Cliente.** La app sincroniza en segundo plano con la API; el editor nunca espera a la red.

Criterio de aceptación (Checkpoint 8): "tests de integración contra PGlite: un usuario no puede leer ni modificar datos de otro (un caso por recurso), el conflicto de versiones conserva ambas letras, y las rutas sin sesión responden 401. En el navegador, con dos perfiles del mismo usuario, un cambio hecho en uno aparece en el otro. Memoria de la API reportada. Commit propio para esta fase."

## Tasks

- [x] T1 · S1-S6 · delegada · Paquetes `contratos` y `api`: esquema, migraciones, autenticación, rutas de sincronización y tests contra PGlite · commit: `feat(api): servidor con autenticación, modelo de datos y sincronización`
- [ ] T2 · S7 · pendiente · Cliente de sincronización en `estudio` (depende de la copia local de la Fase 6)

Ruta de T1: delegada en paralelo con el reproductor (superficies disjuntas: `paquetes/contratos` y `paquetes/api` contra `paquetes/estudio`). Riesgo: ítem 2 (autenticación y permisos): lleva verificador independiente y revisión nativa.

## Log

- **L1 (29/12/2026)** Petición original: "quiero tener mi bd para tener persistencia y todo lo que me pueda ofrecer!". Inicio: "quiero que termines todo de una".
- **L3** Evidencia de T1. `pnpm test`: 1097 tests en verde en 46 archivos; `pnpm typecheck` y `pnpm lint` sin errores. Versiones: hono 5.0.6, better-auth 1.7.32, drizzle-orm 0.45.4, valibot 1.6.0, pglite 0.6.4, bun 1.5.0 (como dependencia de desarrollo; funcionó). Memoria en Windows: 65 MB en reposo y de 98 a 105 MB con 50 peticiones por segundo. Rutas: `POST /api/registro`, `POST /api/ingreso`, `POST /api/salida`, `GET /api/sesion`, `POST` y `GET /api/sincronizacion/:recurso`, `GET /api/sincronizacion/:recurso/:id`. Recursos sincronizados: `libretas`, `letras`, `ajustes`. Estados de un cambio: `aplicado`, `copia_en_conflicto` (letras), `conflicto`, `inexistente`, `rechazado`. Reglas para el cliente: registro nuevo con `versionConocida: 0`; libretas antes que letras; reenviar un cambio sin respuesta con el mismo `idCambio`. Test primero incompleto: muchos tests fallaron al inicio por ruta inexistente y no por su aserción; se compensó quitando a propósito el filtro por usuario, la exigencia de sesión y la idempotencia (los tests lo detectaron); no se hizo con conflicto, 5 minutos ni límite de intentos.
- **L4** Decisiones del escritor aceptadas: clave primaria `(usuario_id, id)` con claves foráneas compuestas; el handler de Better Auth no se publica; CSRF por `Origin` exacto y `SameSite=Strict`; límites de ingreso cada 15 minutos (10 por cuenta e IP, 30 por IP, 50 por cuenta) y de registro (10 por IP cada hora); borrado lógico; `letra_version` guarda título y texto. La migración se editó a mano para dos `ON DELETE SET NULL` limitados a una columna: hay que conservarlo si se regenera.
- **L5** Riesgos abiertos: los bloqueos entre conexiones simultáneas no están demostrados (PGlite usa una sola conexión; falta probar contra PostgreSQL real); sin `CABECERA_IP` detrás del proxy todos comparten el límite por IP; el registro revela si un email existe (no hay verificación de email ni recuperación de contraseña); se puede bloquear temporalmente el ingreso a una cuenta ajena con 50 intentos; no hay CSP; en Railway hay que definir `ANFITRION`. Riesgo: ítem 2 (autenticación y permisos) e ítem 4 (concurrencia en la sincronización).
- **L2** Decisiones de diseño:
  - **Bun como dependencia de desarrollo del workspace**, no instalado en la máquina. El código de la API usa solo estándares web y un punto de entrada mínimo por runtime; los tests corren en Vitest sobre Node con PGlite.
  - **Identificadores generados en el cliente** (UUID) y número de versión por registro, como pide la Fase 6, para que la sincronización sea idempotente: reenviar el mismo cambio no duplica.
  - **Borrado lógico** (marca de eliminado con su versión) en los recursos sincronizados, para que un borrado llegue a los otros dispositivos.
  - **Sincronización por recurso con dos operaciones**: enviar cambios pendientes y traer los cambios posteriores a un cursor del servidor.
  - **Sin credenciales reales**: la conexión y los secretos llegan por variables de entorno documentadas en un `.env` de desarrollo con valores locales; no se crea ninguna base remota.
