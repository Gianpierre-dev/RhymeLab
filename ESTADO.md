# Estado de RhymeLab

Última actualización: 29/12/2026.

## Qué es

Estudio para escribir rap y poesía, entrenar freestyle y grabarse sobre un beat, en español e inglés.
La especificación completa de las 12 fases está en `docs/especificacion.md`.

## Hecho

- **Fase 1, fonética del español.** Paquete `paquetes/motor`: grafema a fonema con perfil fonético, silabeo, acento prosódico y conteo de sílabas gramaticales y métricas con sinalefas. 159 tests en verde, typecheck y lint sin errores. Publicado en `main`.

- **Fase 2, inglés, siglas, números y diccionario del usuario.** Paquete `paquetes/datos` que genera el diccionario de inglés adaptado a partir de CMUdict (123.983 palabras, 687 KB con brotli) y lectura en el motor según el orden de la especificación 2.3. 434 tests en verde. Detalle y mediciones en `odd/tasks/ingles-siglas-numeros.md`.

- **Fase 3, rima.** `analizarLetra` y `crearAnalizador` en el motor: rimas finales e internas sin límite de sílabas, tolerancia estricta o flexible, alcance configurable, rimas manuales y acentos forzados. 620 tests en verde. Estrofa de 16 versos en 1 ms y letra de 96 versos en 8 ms. Detalle en `odd/tasks/rima.md`.

- **Fase 4, editor de barras.** Aplicación `paquetes/estudio` (Svelte 5, CodeMirror 6, Tailwind 4, Bits UI): margen con barra y conteo, resaltado por grupo de rima, filtros, panel de palabra, rimas manuales y carga del diccionario en segundo plano. Verificado en navegador a 1440 y 390 px. JavaScript inicial 131,7 KB con Brotli; carga del diccionario 9,6 ms. Detalle en `odd/tasks/editor-de-barras.md`.

- **Fase 5, reproductor de beats.** Paquete puro `paquetes/ritmo` (rejilla, loop, tap tempo, detección de BPM, planificador) y reproductor en la aplicación: carga de pista, forma de onda con rejilla, loop por compases, tempo, velocidad y tono independientes, y beat sintetizado. Detalle en `odd/tasks/reproductor-de-beats.md`.

- **Fase 6, entrenador de freestyle y copia local.** Entrenador sincronizado con el reloj de audio (por segundos o por compases), cuatro bancos de estímulos, y guardado automático en IndexedDB de libretas, letras, ajustes y pista, con cola de cambios pendientes de sincronizar. Detalle en `odd/tasks/entrenador-y-copia-local.md`.

- **Fase 7, grabación.** Vista con la letra pintada y la barra activa por compás, cuenta de entrada, calibración de latencia, tomas por letra con volúmenes separados y exportación de la mezcla a WAV. Sin probar con micrófono y parlantes reales. Detalle en `odd/tasks/grabacion.md`.

- **Fase 8, cuenta y sincronización.** Paquetes `paquetes/contratos` y `paquetes/api` (Hono sobre Bun, PostgreSQL con Drizzle, Better Auth, sincronización con detección de conflictos, cuotas y límite de intentos) y, en la aplicación, cuenta opcional con una base local por cuenta y sincronización entre dispositivos. Probado en navegador con dos perfiles. Detalle en `odd/tasks/api-y-sincronizacion.md`.

- **Fase 9, biblioteca en la nube (servidor).** Subida y descarga con URL prefirmadas, pistas y tomas sincronizadas y límites de espacio. Probado con un almacenamiento falso; falta Wasabi real. Detalle en `odd/tasks/biblioteca-en-la-nube.md`.

- **Fase 10, sugeridor de rimas.** Tabla de 673.485 palabras con sus claves de rima, ruta de consulta (mediana de 0,44 ms) y panel de sugerencias en el editor. Detalle en `odd/tasks/sugeridor-de-rimas.md`.

- **Fase 11, historial, compartir, búsqueda y estadísticas.** Versiones con restauración, enlaces de solo lectura con su página pública, búsqueda en todas las letras, estadísticas de entrenamiento y estímulos propios. Detalle en `odd/tasks/historial-compartir-busqueda-estadisticas.md`.

## En curso

- **Fase 9, biblioteca en la nube en la aplicación** (tarea T2 de `odd/tasks/biblioteca-en-la-nube.md`).

## Pendiente

- Fase 12: cierre (README, verificación independiente de la aplicación y limpieza).

## Límites conocidos del motor

- No separa sílabas por prefijo: *subrayar* se silabea su-bra-yar.
- Las reglas de contexto solo miran la palabra anterior: *tú como siempre* marca «como» como verbo.
- Varias palabras ambiguas juntas se leen en español: *real time*, *come to me*.
- La adaptación del inglés es literal según la tabla: `rock` sale `rak`.
- El apóstrofo final no se reconoce: *livin'* se lee como *livin*.

## Pendiente de entorno

- Bun es una dependencia de desarrollo del workspace; no hace falta instalarlo en la máquina.
- Falta una base PostgreSQL real (Railway) para probar la concurrencia entre conexiones: los tests corren contra PGlite, que usa una sola conexión.
- Faltan el bucket y las credenciales de Wasabi (variables `ALMACEN_*`). El bucket necesita CORS con el origen de la aplicación, los métodos `PUT` y `GET` y la cabecera `content-type`; la clave necesita `s3:ListBucket`; sin versionado.
- En Railway hay que definir `ANFITRION` y `CABECERA_IP`.
- La tabla del sugeridor se carga con `pnpm generar:rimas` y `pnpm --filter @rhymelab/api cargar:rimas`; falta probar la carga contra PostgreSQL real.
- Falta elegir la licencia bajo la que se usa la lista de palabras del español (RLA-ES: GPL 3, LGPL 3 o MPL 1.1).
- Falta probar la grabación con micrófono y parlantes reales, y en Firefox, Safari y un celular.

## Cómo trabajar

- `pnpm install`
- `pnpm test`, `pnpm typecheck`, `pnpm lint`
- TypeScript está fijado en la rama 6 porque typescript-eslint todavía no admite la 7.
