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

## En curso

- **Fase 5, reproductor de beats.** Hecho el paquete puro `paquetes/ritmo` (rejilla, loop, tap tempo, detección de BPM, planificador). Falta el reproductor en la aplicación. Tareas en `odd/tasks/reproductor-de-beats.md`.

## Pendiente

- Fase 5: reproductor de beats.
- Fase 6: entrenador de freestyle y copia local.
- Fase 7: grabación.
- Fase 8: API, base de datos y sincronización.
- Fase 9: biblioteca en la nube.
- Fase 10: sugeridor de rimas.
- Fase 11: historial, compartir, búsqueda y estadísticas.
- Fase 12: cierre.

## Límites conocidos del motor

- No separa sílabas por prefijo: *subrayar* se silabea su-bra-yar.
- Las reglas de contexto solo miran la palabra anterior: *tú como siempre* marca «como» como verbo.
- Varias palabras ambiguas juntas se leen en español: *real time*, *come to me*.
- La adaptación del inglés es literal según la tabla: `rock` sale `rak`.
- El apóstrofo final no se reconoce: *livin'* se lee como *livin*.

## Pendiente de entorno

- Bun no está instalado en esta máquina; hace falta antes de la Fase 8. Cuando esté, el script `generar:diccionario` pasa de `tsx` a Bun.

## Cómo trabajar

- `pnpm install`
- `pnpm test`, `pnpm typecheck`, `pnpm lint`
- TypeScript está fijado en la rama 6 porque typescript-eslint todavía no admite la 7.
