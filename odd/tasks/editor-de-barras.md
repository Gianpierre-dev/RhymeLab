# Editor de barras (Fase 4 de RhymeLab)

Objetivo: primera versión de la aplicación web `paquetes/estudio`, con el editor de letras que resalta las rimas en vivo. Rama `feat/editor-de-barras`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas", "Presupuestos de rendimiento" y "Fase 4".

## Specs

- **S1 Margen.** "Margen izquierdo: número de barra y conteo `gramaticales / métricas` por verso."
- **S2 Resaltado.** "Resaltado en vivo por `idGrupo` con una paleta de alto contraste sobre fondo oscuro (contraste AA). Las coincidencias aproximadas se distinguen de las exactas con un trazo distinto, no solo con el color."
- **S3 Edición nativa.** "La edición se comporta como texto nativo: selección, cursor, deshacer/rehacer y pegado como texto plano."
- **S4 Filtros.** "Filtros: todas las rimas, solo multisilábicas, y esqueleto vocálico del verso al pasar el cursor."
- **S5 Ajustes.** "Ajustes de análisis a la vista: perfil fonético, tolerancia y alcance."
- **S6 Diccionario.** "El diccionario de inglés se carga en segundo plano. Mientras llega, el editor ya funciona; al llegar, se vuelve a analizar."
- **S7 Palabra.** "Al hacer clic en una palabra: cómo se leyó, sus sílabas, y acciones para cambiar el acento o editar la pronunciación."
- **S8 Rima manual.** "Con dos o más fragmentos seleccionados: acción "Marcar como rima", y su inversa para quitarla."
- **S9 Rangos que siguen al texto.** "Los rangos de rimas manuales y acentos forzados siguen al texto cuando se edita antes de ellos, y se eliminan si se borra su contenido."
- **S10 Estilo.** "Estilo de DAW oscuro, responsivo."

Criterio de aceptación (Checkpoint 4): "verificado en el navegador a ancho de escritorio y de celular con una letra de 32 barras que mezcla español e inglés: se escribe sin retraso, deshacer devuelve el texto exacto, pegar texto con formato entra limpio, y una rima manual sobrevive a editar los versos anteriores. Presupuestos de JavaScript inicial y de carga del diccionario medidos. Commit."

## Tasks

- [x] T1 · S1-S10 · delegada · Paquete `estudio` con el editor, su lógica probada y la interfaz · commit: `feat(estudio): editor de barras con resaltado de rimas en vivo`
- [x] T2 · Checkpoint 4 · delegada · Verificación en navegador (escritorio y celular) y medición de presupuestos · commit: `fix(estudio): correcciones del checkpoint 4 tras verificar en navegador`

Ruta de T1: delegada a un único escritor. Motivo: respaldo de contexto de la sesión principal.

## Log

- **L1 (29/12/2026)** Petición original: "**Editor de Barras (`LyricEditor`):** Margen izquierdo con número de barra y conteo silábico (gramatical y métrico con sinalefas). Resaltado en tiempo real por `rhymeGroupId` usando una paleta de colores de alto contraste, manteniendo intacta la experiencia nativa de edición (selección, cursor, deshacer/rehacer, pegado limpio). Controles para filtrar qué visualizar (todas las rimas, solo multisilábicas, o inspeccionar el esqueleto vocálico al pasar el cursor)." Inicio de la fase: "sigue el plan nomas".
- **L2** Decisiones de diseño tomadas al planificar:
  - **Dónde vive la lógica.** Todo lo que se puede probar sin navegador va en módulos puros de `paquetes/estudio/src` (colores por grupo, filtros, construcción de decoraciones a partir del análisis, traslado de rangos ante una edición, texto del margen) y se prueba con Vitest. Los componentes Svelte y la extensión de CodeMirror solo conectan.
  - **Análisis.** En el hilo principal, con `crearAnalizador()`, en cada cambio de texto (tarda alrededor de 1 ms por estrofa). Sin espera artificial.
  - **Densidad del resaltado.** El motor pinta más de la mitad de las sílabas (`odd/tasks/rima.md`, L9). Además de los dos filtros pedidos, el editor tiene un control "Largo mínimo de las rimas internas" (2, 3 o 4 sílabas de núcleo; 2 por defecto), que solo oculta tramos en la vista. Las rimas finales siempre se muestran. Supuesto propio, para decidir el valor por defecto con el editor a la vista.
  - **"Solo multisilábicas".** Muestra los tramos de 2 sílabas o más.
  - **Correcciones.** Rimas manuales, acentos forzados y diccionario del usuario viven en memoria en esta fase; la persistencia es de la Fase 6.
  - **Diccionario de inglés.** Los archivos de `paquetes/datos/generado` se sirven como archivos estáticos y se piden con `fetch` tras el primer render.
  - **Marca.** No hay logo: se crea uno simple (símbolo cuadrado) y se usa como favicon.
- **L3** Límite de esta sesión: no se levanta un servidor de desarrollo (regla "NUNCA abrir puertos") ni se ejecuta un build de producción (regla "Never build after changes") sin el visto bueno de Gian. T1 se entrega con tests, typecheck y lint; T2 queda a la espera de esa decisión.
- **L4** Evidencia de T1. `pnpm test`: 733 tests en verde en 25 archivos (620 previos y 113 nuevos); `pnpm typecheck`: 0 errores y 0 advertencias, incluidos los `.svelte`; `pnpm lint`: sin errores. Los tres repetidos por la sesión principal. De los 113 tests nuevos, 104 se vieron fallar antes de implementar; 9 pasaban desde el inicio y 2 se corrigieron después. El estado de la app, el margen y los componentes no tienen tests en el repositorio. Prueba extra del escritor en jsdom, fuera del repositorio: sin errores de consola. Riesgo: ninguno (paquete nuevo).
- **L5** Decisiones del escritor aceptadas: interfaz sin color de acento (el color es de las rimas); al agotarse los 12 colores se repiten variando el trazo; acción «Sumar fragmento» para marcar rimas en celular o con teclado; deshacer recupera también las correcciones; al marcar un fragmento ya marcado los conjuntos se unen; las rimas manuales van en negrita y el mínimo de internas no las oculta; la pronunciación se edita con los fonemas del motor separados por guiones. Pendiente de revisar con el editor a la vista: las rimas internas de 1 sílaba (*amor* / *dolor*) quedan siempre ocultas porque el mínimo más bajo es 2.
- **L7 (29/12/2026)** "quiero que termines todo de una": se toma como autorización para el servidor de desarrollo en localhost y un build solo para medir. Checkpoint 4 verificado en Chromium con Playwright a 1440 y 390 px: los 11 puntos pasan. Mediciones: JavaScript inicial 131,7 KB en Brotli y 151,8 KB en gzip (límite 200 KB); carga del diccionario con nuevo análisis y dibujo, mediana 9,6 ms (límite 50 ms); análisis por pulsación 0,4 ms y 8,7 ms hasta el dibujo. Corregido: pegar un portapapeles que solo trae HTML, alineación del conteo del margen, encabezado en celular y espacio de la tipografía; se agregó la opción "1 (todas)" al mínimo de internas. 737 tests en verde. Abierto: con la CPU frenada 4 veces la carga del diccionario tarda 94,9 ms de mediana (casi todo es el nuevo análisis); falta probar en un teléfono real el dedo y el teclado en pantalla; el fondo de la selección es tenue; no se miró el favicon en la pestaña (el archivo responde 200).
- **L6** Sin comprobar hasta abrir el navegador: carga de `ingles.txt` e `ingles.idx`, peso del JavaScript inicial (límite 200 KB), bloqueo al cargar el diccionario (límite 50 ms), escritura sin retraso con 32 barras, pegado desde Word o una web, selección múltiple, alineación del margen, trazos, vista de celular, diálogo con cabecera y pie fijos, y favicon. pnpm ignoró el script de instalación de `esbuild@0.28.2`: falta aprobarlo antes de levantar Vite.
