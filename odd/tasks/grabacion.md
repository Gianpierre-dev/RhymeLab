# Grabación (Fase 7 de RhymeLab)

Objetivo: grabarse sobre el beat viendo la letra con sus rimas pintadas y la barra activa, en `paquetes/estudio`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Fase 7". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Vista de grabación.** "Vista de grabación: la letra con sus rimas pintadas y el conteo de cada barra, y la barra activa que avanza con el compás (una línea por compás, con desfase ajustable)."
- **S2 Captura.** "Captura del micrófono con AudioWorklet, alineada al reloj del beat, con cuenta de entrada de un compás. Cancelación de eco, supresión de ruido y ganancia automática desactivadas."
- **S3 Latencia.** "Calibración de latencia: valor estimado más ajuste manual, guardado por dispositivo."
- **S4 Tomas.** "Tomas por letra: escuchar con el beat, volumen de voz y de beat, borrar y exportar la mezcla."

Criterio de aceptación (Checkpoint 7): "tests de la alineación y de la mezcla. Desfase medido con una prueba de lazo. Verificado en el navegador a ancho de escritorio y de celular. Commit."

Fuera de alcance (especificación): "Efectos sobre la voz (autotune, reverb, ecualización) y edición de la toma (cortar, pegar)."

## Tasks

- [x] T1 · S1-S4 · delegada · Vista de grabación, captura alineada, calibración de latencia y tomas con mezcla y exportación · commit: `feat(estudio): grabación sobre el beat con tomas, latencia y exportación de la mezcla`

Ruta: delegada a un único escritor, en paralelo con la verificación del endurecimiento de la API (superficies disjuntas: `paquetes/estudio` y `paquetes/ritmo` contra `paquetes/api`).

## Log

- **L1 (29/12/2026)** Petición original: "quiero consider esto también porque me quiero grabar y ver las lineas con las metricas pintadas y que soporte cualquier tipo de beat". Inicio: "quiero que termines todo de una".
- **L2** Decisiones de diseño:
  - **Matemática pura en `paquetes/ritmo`.** La alineación (de la marca de tiempo de captura a la posición en la pista, con latencia de entrada y de salida), la barra activa según el compás y el desfase, y la mezcla (ganancias, suma, límite sin recorte y codificación WAV) son funciones puras con tests; el navegador solo las conecta.
  - **Formato de la toma.** Se guarda como PCM sin comprimir (WAV mono a la frecuencia del contexto) en IndexedDB, con el identificador de la letra, la posición de inicio en la pista, la latencia aplicada, el BPM, el compás y la velocidad con que se grabó. La exportación de la mezcla es un WAV estéreo generado con `OfflineAudioContext`.
  - **Latencia.** El valor estimado sale de `outputLatency`, `baseLatency` y la latencia que informa la pista de entrada; el ajuste manual se suma. Se guarda por dispositivo con la clave que ya expone el almacén (`leerDispositivo`), no se sincroniza.
  - **Prueba de lazo.** El navegador automatizado no tiene micrófono real: la medición se hace con el dispositivo de audio falso de Chromium y con un lazo interno (la salida del beat entra como fuente de captura), y se informa cuál de los dos se usó. La medición con micrófono y parlantes reales queda como comprobación manual.
  - **Tomas locales.** Las tomas viven en la copia local; subirlas a la nube es la Fase 9.
  - **Velocidad y tono.** La toma se graba a la velocidad y el tono activos y se reproduce con el beat en esas mismas condiciones; si el usuario los cambia después, la vista lo avisa y ofrece volver a los de la toma.
- **L3** Evidencia de T1. `pnpm test`: 1494 tests en verde (escritor); 576 de `ritmo` y `estudio` repetidos por el orquestador, con typecheck de la aplicación y lint sin errores. Navegador (Chromium, 1440 y 390 px): la barra activa cambia cada 2,0 s a 120 BPM y salta las líneas vacías; cuenta de entrada de un compás; los tres procesados del micrófono en `false`; el micrófono se libera al terminar, cancelar o salir. Captura probada con el dispositivo falso de Chromium. Prueba de lazo con lazo interno (salida del beat como micrófono, 80 ms de atraso añadido): 97,1 a 97,2 ms sin compensar, 34,1 ms con la latencia estimada (63 ms) y 0,1 a 1,2 ms calibrada; pista de clics 3,7 ms calibrada; a velocidad 1,25 y tono +2, 1,9 ms. WAV exportado: PCM de 16 bits, 48 kHz, 2 canales. JavaScript inicial 145,7 KB con Brotli; la grabación descarga 18,9 KB bajo demanda.
- **L4** Decisiones del escritor aceptadas: la toma se guarda sin recortar la latencia (se puede corregir después con «Usar la latencia actual»); si la pista es otra, solo suena la voz y no se exporta; borrar una letra o una libreta borra sus tomas y el diálogo lo avisa; las tomas se cortan a los 10 minutos; calibración manual de ±300 ms; a 390 px el título de la letra pasa a su propia línea. `Reproductor.reproducir` admite ahora punto de inicio y espera.
- **L5** Límites y lo no comprobado: micrófono y parlantes reales, Firefox, Safari y celular físico; `src/grabacion/` y los componentes no tienen tests automáticos; cambiar velocidad, tono o loop mientras suena un loop reinicia la cuenta de vueltas de la barra activa. Riesgo: ítem 1 (migración de IndexedDB y borrado en cascada de tomas), ítem 3 (`Reproductor.reproducir` es código compartido), ítem 4 (coordinación entre micrófono, reloj y guardado) e ítem 6 (captura y componentes sin tests). La verificación independiente se hace una sola vez al final de las fases de `paquetes/estudio`.