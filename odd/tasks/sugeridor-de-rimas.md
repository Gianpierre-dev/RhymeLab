# Sugeridor de rimas (Fase 10 de RhymeLab)

Objetivo: tabla de palabras con sus claves de rima, ruta de consulta en la API y panel de sugerencias en el editor.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas", "Presupuestos de rendimiento" y "Fase 10". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Tabla.** "Tabla `palabra_rima`: palabra, idioma, cantidad de sílabas, clave de rima final consonante, clave asonante (esqueleto y patrón de tónicas) y frecuencia de uso. Se llena con un script que pasa por el `motor` una lista de formas del español y el diccionario de inglés de la Fase 2."
- **S2 Índices.** "Índices por clave consonante y por clave asonante."
- **S3 Consulta.** "Ruta de consulta: recibe la clave ya calculada por el motor en el navegador y devuelve coincidencias ordenadas por frecuencia, filtrables por idioma, tipo de rima y cantidad de sílabas. El servidor no carga diccionarios."
- **S4 Panel.** "En el editor: sobre una palabra o un tramo seleccionado, panel con sugerencias; clic para insertar."

Criterio de aceptación (Checkpoint 10): "tests de la consulta con casos de referencia (*frágil* devuelve *ágil*; *flow* devuelve *show*). Consulta medida con la tabla completa cargada. Commit." Presupuesto: "Consulta del sugeridor con la tabla completa: por debajo de 50 ms (checkpoint 9)."

## Tasks

- [x] T1 · S1-S3 · delegada · Claves de rima en el motor, tabla, script de carga y ruta de consulta · commit: `feat(api): sugeridor de rimas con claves del motor, tabla y ruta de consulta`
- [x] T2 · S4 · delegada · Panel de sugerencias en el editor, cargado bajo demanda. En navegador: *frágil* ofrece *ágil*, Enter reemplaza, Ctrl+Z recupera y no hay consultas al escribir · commit: `feat(estudio): cuenta, sincronización entre dispositivos y panel de sugerencias de rimas`

Ruta de T1: delegada, en paralelo con la Fase 7 (superficies disjuntas: `paquetes/motor`, `paquetes/datos`, `paquetes/contratos` y `paquetes/api` contra `paquetes/estudio` y `paquetes/ritmo`).

## Log

- **L1 (29/12/2026)** Petición original: "quiero tener mi bd para tener persistencia y todo lo que me pueda ofrecer!" (el sugeridor fue una de las cosas ofrecidas y aceptadas en el plan). Inicio: "quiero que termines todo de una".
- **L2** Decisiones de diseño:
  - **Las claves las calcula el motor**, con una función pura exportada que usan tanto el script de carga como el navegador, para que la clave de la consulta y la de la tabla no puedan divergir. Clave consonante: sonidos desde la vocal tónica final hasta el fin de la palabra. Clave asonante: vocales desde la tónica final más el patrón de tónicas.
  - **La ruta exige sesión**, como el resto de la API (S2 de la Fase 8); no es pública.
  - **La tabla es global**, no por usuario: no lleva `usuario_id`.
  - **Frecuencia.** Se usa la que traigan las fuentes ya presentes en `paquetes/datos`; si una fuente no trae frecuencia, se documenta el criterio de orden que la reemplaza. No se descarga ninguna fuente nueva sin registrar su licencia.
  - **Carga.** El script genera un archivo de carga (no escribe en ninguna base remota); cargarlo en la base real es un paso que ejecuta Gian con su `DATABASE_URL`.
- **L3** Evidencia de T1. 918 tests en verde en `motor`, `datos`, `contratos` y `api` (repetidos por el orquestador); `typecheck` y `lint` sin errores según el escritor. Tabla completa: 673 485 filas (549 502 en español y 123 983 en inglés), CSV de 24,6 MB, tabla de 45 MB e índices de 149 MB. Consulta en PGlite con la tabla completa: mediana 0,44 ms y percentil 95 de 0,89 ms en 400 consultas variadas; 1,54 ms y 3,47 ms en las claves más comunes con filtros; ruta completa 1,24 ms de mediana. Plan: recorrido por el índice de la clave, sin ordenación. Migración `0002_palabra_rima.sql`.
- **L4** Contrato para el panel (T2). Motor: `calcularClavesDeRima(texto, { rango?, diccionarioIngles?, diccionarioUsuario?, acentosForzados? })` devuelve `{ palabra, cantidadSilabas, claveConsonante, claveAsonante }` o `null`; con `rango`, `texto` es el verso completo; siempre usa el perfil latino, igual que la tabla. Ruta `GET /api/rimas` con sesión: `clave` y `tipo` (`consonante` o `asonante`) obligatorios; `idioma`, `silabas` (1 a 20), `excluir` y `limite` (1 a 100, 40 por defecto) opcionales; responde `{ sugerencias: [{ palabra, idioma, silabas, claveConsonante }] }`; 400 también por parámetro desconocido, 401 sin sesión y 429 al pasar de 200 consultas cada 5 minutos por usuario; sin paginación. `asonante` incluye las consonantes: se distinguen comparando `claveConsonante`. Conviene enviar `idioma`.
- **L5** Límites y pendientes. Ninguna fuente trae frecuencia de uso: `frecuencia` es una estimación (entradas con plural o femenino, luego conjugaciones, luego derivados; en inglés, cantidad de derivados) y se cuelan apellidos y abreviaturas; una lista de frecuencias con licencia abierta lo corregiría sin cambiar el esquema. Las formas del español salen de RLA-ES (GPL 3, LGPL 3 o MPL 1.1), que antes solo se usaba para clasificar y ahora se guarda en la base y se muestra: falta que Gian confirme la licencia elegida y anotarla en el README. `cargar:rimas` no se probó contra un PostgreSQL real. Carga: `pnpm generar:rimas`, aplicar migraciones y `pnpm --filter @rhymelab/api cargar:rimas` con `DATABASE_URL`; reemplaza la tabla en una transacción. Test primero incompleto: no se vieron en rojo *flow* → *show*, el 401, el origen ni cinco tests de carga. Riesgo: ítem 6 (la carga con el controlador real de PostgreSQL no tiene test).
