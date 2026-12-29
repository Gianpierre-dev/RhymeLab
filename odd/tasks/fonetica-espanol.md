# Fonética del español (Fase 1 de RhymeLab)

Objetivo: paquete `motor` con el análisis fonético y métrico de un verso en español. Rama `feat/fonetica-espanol`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle completo de las reglas: `docs/especificacion.md`, Fase 1.

## Specs

- **S1 Perfil fonético.** Ajustes `distincionZ`, `sFinal`, `adoComoAo`; preajustes `latino`, `castellano`, `caribeno`. Cada preajuste con su tabla de tests. (Especificación 1.1)
- **S2 Grafema → fonema.** Petición original: "seseo (`z, ce, ci -> s`), yeísmo (`ll -> y`), betacismo (`v -> b`), oclusivas (`qu -> k`, `c+a/o/u -> k`, `gue/gui -> ge/gi`), `h` muda, y preservación de dígrafos distintivos (`ch`, `rr`)". Más `r` fuerte, `g`/`j`, `ñ`, `x`, `y` vocálica y grupos iniciales mudos. (1.2)
- **S3 Silabeo.** Petición original: "diptongos, triptongos, hiatos (vocales abiertas contiguas y vocales cerradas tónicas `í, ú`) y grupos consonánticos inseparables (`bl, br, cl, cr, dr, fl, fr, gl, gr, pl, pr, tr, ch, ll, rr`)". Más `tl`. (1.3)
- **S4 Acento prosódico.** Petición original: "detección de sílaba tónica en agudas, graves, esdrújulas y sobresdrújulas, excluyendo palabras funcionales átonas (*el, la, de, que, y, en, por, con*) para evitar falsos positivos". Más lista cerrada de átonas, `-mente`, última palabra del verso y reglas de contexto. (1.4)
- **S5 Métrica.** Petición original: "conteo de sílabas gramaticales vs. sílabas métricas reales al encadenar vocal final + vocal inicial entre palabras contiguas (ej. *"tu alma"* = 3 gramaticales / 2 métricas)". Más `h` muda, conjunción `y`, y los casos sin sinalefa. (1.5)
- **S6 Offsets.** `inicio` y `fin` en unidades UTF-16 sobre el texto recibido, intervalo `[inicio, fin)`; `texto.slice(inicio, fin)` devuelve el fragmento exacto de cada sílaba, también con tildes descompuestas, `ñ`, `ü`, mayúsculas y emojis.

Criterio de aceptación (Checkpoint 1): tests en verde, typecheck y lint sin errores. Commit.

## Tasks

- [x] T1 · S1-S6 · inline · Estructura del workspace, tests y motor fonético del español · commit: `feat(motor): análisis fonético y métrico del español` en `feat/fonetica-espanol`

Ruta: inline. Es una sola unidad de comportamiento; no hay unidades paralelas ni motivo de contexto para delegar.

## Log

- **L1 (29/12/2026)** Petición original, fragmento de la Fase 1: "Antes de construir cualquier interfaz, diseña e implementa un módulo independiente para análisis fonético en español latino. 1. **Suite de Pruebas Primero:** Escribe una batería exhaustiva de tests unitarios (mínimo 40 casos) [...] **Checkpoint 1:** Ejecuta los tests y verifica que el 100% pasen antes de tocar la capa visual."
- **L2** "reescribe el prompt con esas correcciones" → se fijaron las reglas detalladas de la especificación.
- **L3** "quiero hacer las cosas bien desde un inicio, quiero abordar todo. Las palabras en ingles también, no solo 3 o 6 palabras" → perfil fonético dentro del motor desde la Fase 1; inglés en la Fase 2.
- **L4** "solo considera ingles y español por el momento, y que no haya límite de silabas".
- **L5** "quiero tener mi bd para tener persistencia y todo lo que me pueda ofrecer!" y "considera rendimiento, otimización de recursos que sea ligero y rápido" → stack de la especificación.
- **L6** "dale qué sigue+" → se inicia la Fase 1.
- **L8** Evidencia. RED: los 5 archivos de test fallaron con "Cannot find module '../src/index'". GREEN: `pnpm test` 159 tests en verde; `pnpm typecheck` y `pnpm lint` sin errores. Se fijó TypeScript 6 porque typescript-eslint 8.79 no admite TypeScript 7. Riesgo: ninguno. Siguiente paso: Fase 2 (inglés, siglas, números y diccionario del usuario).
- **L7** Decisiones tomadas al implementar, no pedidas de forma explícita: sin sinalefa tras `y` final de diptongo (*muy alto*) ni ante vocal cerrada inicial que hace de consonante (*la hierba*); grupos iniciales `ps, gn, mn, pt` con primera consonante muda; `s` final tras consonante no cuenta como `s` final para el acento (*robots*).
