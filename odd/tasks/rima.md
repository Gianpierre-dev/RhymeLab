# Rima (Fase 3 de RhymeLab)

Objetivo: que el motor analice una letra completa y devuelva, por verso, sus sílabas y sus tramos de rima agrupados. Rama `feat/rima`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle completo de las reglas: `docs/especificacion.md`, Fase 3 (secciones 3.1 a 3.6).

## Specs

- **S1 Definiciones** (3.1). Esqueleto vocálico; tramo como "sílabas gramaticales consecutivas dentro de un mismo verso, sin límite de longitud: puede abarcar el verso entero"; rima final "desde la última sílaba tónica del verso hasta su final. Es el único que puede medir 1 sílaba"; rima interna de 2 sílabas o más.
- **S2 Cuándo riman dos tramos** (3.2). Tolerancia `estricta`: "mismo esqueleto vocálico" y "mismo patrón de tónicas, con al menos una tónica". Tolerancia `flexible`: las tres aceptaciones adicionales de la especificación. Tipo `consonante` o `asonante`; coincidencia `exacta` o `aproximada`. "Dos tramos formados por las mismas palabras no riman."
- **S3 Extensión, alcance y solapamientos** (3.3). Rima máxima; `alcanceVersos` número o `todo` (4 por defecto), "sin contar líneas vacías; las estrofas no lo cortan"; a más de 4 versos solo tramos de 3 sílabas o más o ambos finales; "Una sílaba pertenece como máximo a un tramo"; grupos transitivos con `idGrupo` por orden de primera aparición; búsqueda con índice y extensión, sin comparar todos los pares.
- **S4 Casos de referencia.** "*mente frágil* / *siempre ágil* comparten grupo (`e-e-a-i`, 4 sílabas, asonante, exacta). *caminando solo* / *imaginando todo* comparten grupo sobre 6 sílabas (`a-i-a-o-o-o`)." Además `cash` rima en asonante con *más* y `flow` / `show` riman en consonante (con el diccionario de inglés).
- **S5 Correcciones por posición** (3.4). Rimas manuales y acentos forzados.
- **S6 Contrato de salida** (3.5). `analizarLetra(texto, opciones)` con los tipos de la especificación, sin `maxSilabas`. Offsets UTF-16 `[inicio, fin)` sobre el texto recibido, también con `\r\n`, emojis y palabras en inglés.
- **S7 Rendimiento** (3.6). Los tres benchmarks, con sus límites de 10 ms y 50 ms de mediana, y memoización de la fonética por verso.
- **S8 Sin regresiones.** `analizarVerso` conserva su comportamiento: los 434 tests existentes siguen en verde sin cambiar sus valores esperados.

Criterio de aceptación (Checkpoint 3): "tests del motor completos en verde, los tres benchmarks dentro del límite, typecheck y lint sin errores. Commit."

## Tasks

- [x] T1 · S1-S8 · delegada · Análisis de letra completa: tramos, comparación, índice y extensión, solapamientos, grupos, correcciones por posición, memoización y benchmarks · commit: `feat(motor): detección de rimas sobre la letra completa`

Ruta: delegada a un único escritor. Motivo: respaldo de contexto de la sesión principal. Es una sola unidad de comportamiento; no se parte.

## Log

- **L1 (29/12/2026)** Petición original: "**Detección de Rimas y Multisilábicas:** Rima consonante y asonante desde la última vocal tónica. **Ventana deslizante multisilábica (2 a 5 sílabas):** detectar cadenas dentro del mismo verso y entre versos cercanos (ej. *"mente frágil"* / *"siempre ágil"*, *"caminando solo"* / *"imaginando todo"*), asignando un `rhymeGroupId` compartido."
- **L2** "solo considera ingles y español por el momento, y que no haya límite de silabas" → sin tope de sílabas por tramo.
- **L3** "sigue el plan nomas" → se inicia la Fase 3.
- **L4** Decisiones de diseño tomadas al planificar, para resolver lo que la especificación deja abierto:
  - **Líneas.** `analizarLetra` devuelve un verso por cada línea del texto, incluidas las vacías (sin sílabas ni tramos); `indice` es el número de línea desde 0. El alcance se mide contando solo los versos con sílabas.
  - **Opciones.** Todas las opciones son opcionales, con estos valores por defecto: perfil `latino`, tolerancia `estricta`, alcance 4.
  - **Dónde empieza una rima.** Una rima se busca a partir de una sílaba tónica: la semilla de una rima interna es una sílaba tónica y la sílaba que le sigue; la de una rima final es el tramo final completo. Desde la semilla, la extensión puede sumar sílabas átonas hacia ambos lados. Así una coincidencia que solo comparte una vocal tónica en mitad del verso no cuenta.
  - **Mismas palabras.** Dos tramos son "las mismas palabras" cuando las palabras completas que tocan son las mismas, en el mismo orden y en las mismas posiciones de sílaba. *sentimiento* / *pensamiento* sí riman aunque compartan `-miento`.
  - **Tramos de distinto largo en un grupo.** Si un tramo ya aceptado contiene, terminando en la misma sílaba, la parte que rima con un tercer tramo, ese tercero entra al mismo grupo y el tramo aceptado conserva su largo (*caminando solo* / *imaginando todo* / *poco*).
  - **Rimas manuales.** Sus rangos se amplían hasta cubrir sílabas completas y se asignan antes que las detectadas. Su tipo y su coincidencia se calculan comparando de verdad los tramos.
  - **Acentos forzados.** Cada uno indica el rango de una palabra y el índice de su sílaba tónica, o ninguno.
  - **Memoización.** `crearAnalizador()` devuelve un analizador con su propia caché por verso; `analizarLetra` suelta es la misma función sin caché compartida. El motor no guarda estado global.
- **L5** Tres reglas de L4 se corrigieron al ver el resultado, porque pintaban de más. Las vigentes están en la especificación 3.1 a 3.3:
  - "Mismas palabras" pasó a decidirse en las sílabas tónicas: riman solo si alguna tónica alineada es de palabras distintas (*de la casa* / *que la casa* dejaron de rimar).
  - Todo tramo termina al final de una palabra acentuada (*música* / *músico* dejaron de rimar por `músi`).
  - El largo mínimo se mide desde la primera tónica (núcleo). Fuera del final de verso, 1 sílaba vale solo si es consonante con consonante común (*amor* / *dolor*).
- **L6** Decisiones del escritor aceptadas: `idGrupo` desde 1; `esFinal` si el tramo llega al final del verso e incluye su última tónica; tipo y coincidencia de un tramo son los mejores que logra con otro de su grupo; un rango manual que cruza versos se parte por verso y si dos se pisan vale el primero; un acento forzado se ignora si su rango no es exactamente el de una palabra; la caché guarda la última letra y reconoce los diccionarios por identidad; en flexible la átona distinta no puede estar en la palabra de la semilla.
- **L7** Evidencia. `pnpm test`: 620 tests en verde en 18 archivos (repetido por la sesión principal); `pnpm typecheck` sin errores (repetido); `pnpm lint` sin errores. Búsqueda por índice comparada con fuerza bruta: 38.912 comparaciones, 0 diferencias. Errores introducidos a propósito: 27 de 27 detectados. Los tests de invariantes y los benchmarks se escribieron con la detección ya hecha; el resto se vio fallar primero.
- **L8** Benchmarks (i7-14700K, Node 24.13, mediana de 50 corridas tras calentamiento, diccionario de inglés cargado): estrofa de 16 versos 0,97 ms en estricta y 0,92 ms en flexible (límite 10 ms); letra de 96 versos 8,21 ms; letra con estribillo 8,69 ms (límite 50 ms). Caso extremo fuera de los benchmarks: 96 versos con todas las vocales en `a`, 93,2 ms.
- **L9** Límite abierto: densidad del resaltado. En las letras de prueba se pinta el 53 % de las sílabas en estricta (estrofa), 54 % (letra de 96) y 76 % (estribillo); en flexible 62 %, 64 % y 81 %. Lo que queda son asonancias de palabras llanas con núcleo de 2 sílabas (`prendo` / `vengo`, `barrio` / `asfalto`), que cumplen las reglas. Se decide en la Fase 4 con el editor a la vista: es una cuestión de qué mostrar, no de detección. Otros límites: tramos largos poco audibles en flexible; se pierden rimas en mosaico cuando las palabras no terminan a la vez. Riesgo: ninguno. Siguiente paso: Fase 4 (editor de barras).
