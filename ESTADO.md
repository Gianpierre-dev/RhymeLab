# Estado de RhymeLab

Última actualización: 29/12/2026.

## Qué es

Estudio para escribir rap y poesía, entrenar freestyle y grabarse sobre un beat, en español e inglés.
La especificación completa de las 12 fases está en `docs/especificacion.md`.

## Hecho

- **Fase 1, fonética del español.** Paquete `paquetes/motor`: grafema a fonema con perfil fonético, silabeo, acento prosódico y conteo de sílabas gramaticales y métricas con sinalefas. 159 tests en verde, typecheck y lint sin errores. Publicado en `main`.

## En curso

- **Fase 2, inglés, siglas, números y diccionario del usuario.** Rama `feat/ingles-siglas-numeros`. Tareas en `odd/tasks/ingles-siglas-numeros.md`.

## Pendiente

- Fase 3: rima.
- Fase 4: editor de barras.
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

## Cómo trabajar

- `pnpm install`
- `pnpm test`, `pnpm typecheck`, `pnpm lint`
- TypeScript está fijado en la rama 6 porque typescript-eslint todavía no admite la 7.
