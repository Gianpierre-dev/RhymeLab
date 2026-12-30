# Reproductor de beats (Fase 5 de RhymeLab)

Objetivo: paquete puro `paquetes/ritmo` con la matemática musical y, sobre él, el reproductor de beats en `paquetes/estudio`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas", "Presupuestos de rendimiento" y "Fase 5". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Rejilla.** "Compás configurable (4/4, 3/4, 6/8, 5/4, 7/8 y otros) y loops de cualquier cantidad de compases." "BPM, compás y primer tiempo definen la rejilla." "Velocidad y tono independientes; la rejilla sigue a la velocidad elegida."
- **S2 Tap tempo.** "`Tap Tempo` (promedio de los últimos intervalos; se reinicia tras 2 segundos sin pulsar)".
- **S3 Detección.** "la detección propone BPM y primer tiempo, con botones de mitad y doble, y el usuario confirma." Presupuesto: "error de hasta 1 BPM sobre pistas de prueba sintéticas de tempo conocido".
- **S4 Planificador.** "Todo evento sonoro y todo límite de compás se programa contra `AudioContext.currentTime` con un planificador con anticipación. No se usa `setInterval` ni `setTimeout` como reloj musical."
- **S5 Pista y forma de onda.** "Carga de archivos locales `.mp3`, `.wav`, `.ogg` y forma de onda en un canvas propio con picos precalculados; clic para saltar a un punto." "**Primer tiempo:** el usuario marca en la forma de onda dónde cae el primer golpe."
- **S6 Beat sintetizado.** "Sin pista cargada, un beat sintetizado con Web Audio API al BPM y compás activos."
- **S7 Velocidad y tono.** Signalsmith Stretch (WASM; licencia a verificar), cargado solo cuando se usa.

Criterio de aceptación (Checkpoint 5): "tests unitarios de la matemática de rejilla, loop, tap tempo y detección de BPM (pistas sintéticas). En el navegador, un loop de 4 compases repite sin corte audible ni deriva tras 2 minutos. Commit."

## Tasks

- [x] T1 · S1-S4 · delegada · Paquete puro `ritmo`: rejilla, loop, tap tempo, detección de BPM, picos de forma de onda y cálculo de eventos del planificador · commit: `feat(ritmo): rejilla, loop, tap tempo, detección de BPM y planificador`
- [x] T2 · S4-S7 · delegada · Reproductor en `estudio`: motor de audio, forma de onda, controles y beat sintetizado · commit: `feat(estudio): reproductor de beats con rejilla, loop, tempo, velocidad y tono`

Ruta: T1 delegada en paralelo con la verificación del checkpoint 4 (superficies disjuntas: `paquetes/ritmo` y `paquetes/estudio`). T2 después de T1, porque depende de ella.

## Log

- **L1 (29/12/2026)** Petición original: "**Reproductor de Beats (`BeatDeck`):** Carga de archivos de audio locales (`.mp3`, `.wav`, `.ogg`) con visualización de forma de onda interactiva. Control de BPM manual y botón `Tap Tempo`, además de loops configurables por compases (4 u 8 compases). Un generador de pulso/beat sintetizado con Web Audio API como respaldo inmediato cuando no hay pista cargada." Ampliada después: "quiero consider esto también porque me quiero grabar y ver las lineas con las metricas pintadas y que soporte cualquier tipo de beat". Inicio: "quiero que termines todo de una".
- **L2** Decisiones de diseño:
  - **Tiempo en segundos de la pista original.** La rejilla se define sobre el audio sin estirar; la velocidad es un factor aparte que convierte a tiempo de reproducción.
  - **Compás.** `{ pulsos, figura }` (6/8 = 6 pulsos de corchea). El BPM cuenta negras, salvo que el usuario indique otra figura de pulso; la duración del compás sale de ahí.
  - **Planificador puro.** `ritmo` no conoce `AudioContext`: expone una función que, dado un intervalo `[desde, hasta)` de tiempo de audio y el estado (rejilla, loop, velocidad), devuelve los eventos que caen en él con su tiempo exacto. La app la llama con anticipación y programa los nodos.
- **L3** Evidencia de T1. `pnpm test`: 911 tests en verde en 33 archivos; `pnpm typecheck` y `pnpm lint` sin errores (repetidos por la sesión principal). Los 168 tests iniciales se vieron fallar antes de implementar; 3 casos sincopados agregados después ya pasaban. Detección sobre 17 pistas sintéticas de 60 a 180 BPM en 4/4 y 3/4: error máximo 0,003 BPM (límite 1) y primer tiempo a menos de 3 ms; barrido de 297 pistas sin fallos; 3 minutos a 44,1 kHz en 97 ms. Límites de la detección: busca entre 50 y 200 BPM y necesita 6 segundos de audio; con bombo sincopado a 110 BPM o más puede proponer la mitad (se corrige con el botón de doble); toma como primer tiempo el primer pulso que suena; en 6/8 detecta la negra con puntillo; solo se probó con audio sintético. Decisiones del escritor aceptadas: el tap promedia los últimos 8 intervalos; velocidad entre 0,25 y 4; `compasLineal` no se pliega con el loop. Riesgo: ninguno.
- **L4** Evidencia de T2 y Checkpoint 5 (Chromium con Playwright; mediciones sobre la señal grabada a la salida del motor). Beat sintetizado correcto en 4/4, 3/4, 6/8 y 7/8 con cambios en marcha. Pista WAV de 93 BPM: detección 93,0003 BPM y primer tiempo 0,3704 s (real 0,37). Loop de 4 compases durante 124 s (12 vueltas): desviación de los tiempos programados 0 µs; en el audio, el primer golpe de cada vuelta se desvía entre 0,013 y 0,032 ms sin crecer; sin cortes en las uniones. Velocidad y tono independientes (80 % → 440,4 Hz; +3 semitonos → 524,6 Hz a velocidad 1). JavaScript inicial 133,3 KB con Brotli; reproductor 12,9 KB y velocidad y tono 40,9 KB bajo demanda. `pnpm test` 1097 en verde, typecheck y lint sin errores. Signalsmith Stretch 1.3.2, licencia MIT (autor Geraint Luff; el paquete no trae archivo de licencia: copiar el texto al README). Sin comprobar: oír el audio con parlantes, `.mp3` y `.ogg` (misma vía de decodificación), el módulo de velocidad y tono desde el build, Firefox, Safari, celular real y pestaña oculta. La capa de audio, el estado del reproductor y los componentes no tienen tests unitarios. Límite: con velocidad o tono cambiados, el sonido junto al corte del loop puede mezclar algo de lo que sigue a la región. Para la Fase 8: el servidor debe servir `.mjs` como JavaScript y, si define CSP, permitir WebAssembly.
- **L5** Reloj compartido para el entrenador y la grabación: `const { reproductor } = await import('./reproductor.svelte')`; `reproductor.reloj.ahora`, `reproductor.reloj.posicion(instante?)`, `reproductor.reloj.suscribir({ empezar?, programar(eventos), cancelarDesde(instante) })` (los límites de compás llegan como eventos `tipo: 'compas'` hasta 2 s antes; para contar compases se cuentan eventos); `reproductor.contexto`, `reproductor.salida` y `reloj.latenciaDeSalida` para conectar la grabación.
- **L2b**
  - **Detección.** Envolvente de energía, autocorrelación para el tempo y fase por correlación con un tren de pulsos; recibe muestras mono (`Float32Array`) y frecuencia de muestreo. Devuelve BPM, primer tiempo y confianza.
