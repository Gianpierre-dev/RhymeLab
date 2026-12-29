# Especificación de RhymeLab

Estudio para escribir rap y poesía, entrenar freestyle y grabarse sobre un beat, en español e inglés.

El trabajo se hace por fases. Cada fase termina con un checkpoint verificado y un commit; no se avanza con un checkpoint en rojo. Este documento es la fuente de verdad de todas las fases; cada fase tiene además su documento de tareas en `odd/tasks/`.

## Decisiones técnicas fijadas

- TypeScript en modo estricto en todos los paquetes, sin `any`. pnpm workspaces, Vite y Vitest.
- Paquetes (en `paquetes/`):
  - `motor`: análisis fonético y rima. Puro: sin DOM ni dependencias de navegador ni de UI.
  - `ritmo`: rejilla de compases, tap tempo y detección de BPM. Puro.
  - `datos`: scripts que generan, en tiempo de build, el diccionario de inglés adaptado.
  - `contratos`: esquemas Valibot y tipos compartidos entre API y app.
  - `api`: servidor.
  - `estudio`: aplicación web. Importa `motor` y `ritmo`; nunca al revés.
- El motor no carga archivos: los diccionarios y las correcciones del usuario le llegan como argumentos.
- App: Svelte 5 con Vite (sin SvelteKit), primitivas accesibles de Bits UI, Tailwind 4 con el tema definido como tokens en variables CSS. Estado con runas; sin librería de estado.
- Editor sobre CodeMirror 6: decoraciones por offset, su historial para deshacer/rehacer y un gutter propio. No se usa `textarea` con capa superpuesta ni `contenteditable` manual.
- Audio con Web Audio API y AudioWorklet; forma de onda en canvas propio. Cambio de velocidad y tono con Signalsmith Stretch (WASM; licencia a verificar), cargado solo cuando se usa.
- Persistencia local primero: la app lee y escribe en IndexedDB y sincroniza en segundo plano con la API. El editor nunca espera a la red.
- API con Hono sobre Bun, escrita contra estándares web para poder ejecutarse también en Node. PostgreSQL con Drizzle y migraciones. Autenticación con Better Auth (email y contraseña, sesión en cookie `httpOnly`). Sesiones, límite de intentos y búsqueda de texto se resuelven en Postgres; no se agregan Redis ni un servicio de búsqueda.
- Audio (beats y tomas) en Wasabi con URLs prefirmadas.
- Un solo servicio desplegable en Railway más Postgres: el proceso de la API sirve también los archivos estáticos de la app, precomprimidos con Brotli y con caché inmutable para los archivos con hash.
- Service worker que guarda la app y el diccionario de inglés para abrir sin red.
- Tablas y columnas en español, normalizadas. No se guarda el resultado del análisis: se recalcula.
- Nombres de código en español. Textos de interfaz en español neutro (tuteo).

## Presupuestos de rendimiento

Se miden y se reportan en el checkpoint indicado; no se dan por cumplidos sin medir.

- Análisis de una estrofa de 16 versos: mediana por debajo de 10 ms (checkpoint 3).
- Análisis de una letra de 96 versos con alcance `todo`: mediana por debajo de 50 ms (checkpoint 3).
- JavaScript inicial de la app, comprimido, sin contar el diccionario ni el módulo de velocidad y tono: por debajo de 200 KB (checkpoint 4). El reproductor, el entrenador, la grabación y el panel de sugerencias se cargan bajo demanda.
- Cargar el diccionario de inglés no bloquea el hilo principal más de 50 ms (checkpoint 4).
- Detección de BPM: error de hasta 1 BPM sobre pistas de prueba sintéticas de tempo conocido (checkpoint 5).
- Grabación: desfase entre voz y beat de hasta 10 ms tras calibrar, medido con una prueba de lazo (checkpoint 7).
- Memoria del proceso de la API en reposo y bajo 50 peticiones por segundo: reportar el valor (checkpoint 8).
- Consulta del sugeridor con la tabla completa: por debajo de 50 ms (checkpoint 10).

## Fase 1: fonética del español

En todas las fases del motor los tests se escriben antes que la implementación, como tablas de casos (entrada → salida esperada). Cada regla tiene al menos un caso, y cada ejemplo citado aquí es un caso.

### 1.1 Perfil fonético

| Ajuste | Valores | Efecto |
|---|---|---|
| `distincionZ` | `false` / `true` | Con `true`, `z`, `ce`, `ci` son un fonema distinto de `s` |
| `sFinal` | `plena` / `omitida` | Con `omitida`, la `s` final de sílaba no cuenta para la rima |
| `adoComoAo` | `false` / `true` | Con `true`, `-ado` final se pronuncia `-ao` (dos sílabas pasan a una) |

Preajustes: `latino` (false, plena, false; por defecto), `castellano` (true, plena, false), `caribeno` (false, omitida, true). Cada preajuste tiene su propia tabla de tests.

### 1.2 Grafema → fonema

- Yeísmo: `ll` → `y`. Betacismo: `v` → `b`. `h` muda.
- `qu` → `k`; `c` ante `a/o/u` o consonante → `k`.
- `g` ante `e/i` y `j` → `j`; `gue/gui` → `ge/gi`; `güe/güi` con `u` pronunciada.
- `ch` y `rr` son fonemas propios. `r` inicial de palabra o tras `n`, `l`, `s` suena `rr` (rosa, enredo, alrededor, Israel).
- `ñ` es fonema propio.
- `x` → `ks`; inicial de palabra → `s` (xilófono); excepciones con `j`: México, mexicano, Oaxaca, Texas y derivados.
- `y` es vocal `i` cuando es la conjunción o va al final de palabra (rey, muy, estoy); en otro caso es consonante.
- En los grupos iniciales `ps`, `gn`, `mn`, `pt` la primera consonante es muda.

### 1.3 Silabeo

- Diptongos, triptongos e hiatos según la norma ortográfica: dos vocales abiertas forman hiato; una cerrada con tilde junto a una abierta forma hiato; `ui` y `iu` siempre son diptongo; la `h` intercalada no rompe el diptongo (ahu-mar) ni crea uno donde hay hiato (pro-hí-bo).
- Una vocal cerrada átona entre dos abiertas va con la segunda (a-hue-car).
- Grupos inseparables: `bl, br, cl, cr, dr, fl, fr, gl, gr, pl, pr, tr, tl`. Los dígrafos `ch, ll, rr` nunca se parten.
- Límite conocido: no se separa por prefijo (sub-rayar se silabea su-bra-yar).

### 1.4 Acento prosódico

- Sílaba tónica por reglas ortográficas: agudas, graves, esdrújulas y sobresdrújulas. La `y` final cuenta como consonante (es-TOY). Una `s` final precedida de consonante no cuenta como `s` final (ro-BOTS).
- Palabras átonas, como lista cerrada: artículos `el, la, los, las, lo`; posesivos antepuestos `mi, tu, su, mis, tus, sus`; clíticos `me, te, se, lo, la, le, los, las, les, nos`; preposiciones `a, de, en, con, por, sin, para, tras, desde, sobre, entre, hasta`; conjunciones `y, e, o, u, ni, que, si, pero, mas, aunque, porque, pues`; relativos sin tilde `que, quien, donde, cuando, como, cual`; contracciones `al, del`.
- La forma con tilde diacrítica es tónica. `un` y `una` son tónicas.
- Los adverbios en `-mente` tienen dos tónicas: la del adjetivo base y `men`. No se tratan como adverbios las palabras cuya base tiene una sola sílaba (demente) ni una lista de excepciones (verbos en `-mentar` y adjetivos como vehemente).
- Contexto:
  - La última palabra de cada verso se trata siempre como tónica, aunque esté en la lista de átonas.
  - `como`, `para`, `entre` y `sobre` son tónicas (verbo) cuando van precedidas de un clítico, de `no` o de un pronombre sujeto (*yo como*, *no para*).
  - `sobre` es tónica (sustantivo) cuando va precedida de artículo o determinante (*el sobre*).
- Un acento forzado por el usuario (sección 3.4) gana sobre cualquier regla.

### 1.5 Métrica

- Sílabas gramaticales: suma de las sílabas de cada palabra.
- Sílabas métricas: gramaticales menos una por cada sinalefa. Hay sinalefa cuando una palabra termina en sonido vocálico y la siguiente empieza en sonido vocálico. La `h` muda no la impide (*la hora* = 3 / 2). La puntuación no la impide. Varias seguidas se cuentan una por unión (*iba a Europa* = 6 / 4).
- La conjunción `y` cuenta como vocal; entre dos vocales produce una sola reducción (*calla y espera* = 6 / 5).
- No hay sinalefa cuando la `y` final cierra un diptongo (*muy alto* = 3 / 3) ni cuando la palabra siguiente empieza con una vocal cerrada que hace de consonante (*la hierba* = 3 / 3, *la huella* = 3 / 3).
- No se aplica el ajuste de final de verso (aguda +1, esdrújula −1).
- Caso de referencia: *tu alma* = 3 / 2.

**Checkpoint 1:** tests en verde, typecheck y lint sin errores. Commit.

## Fase 2: inglés, siglas, números y diccionario del usuario

### 2.1 Fuente y generación

- La fuente es el CMU Pronouncing Dictionary completo. Se verifica su licencia y se registra en el README junto con la de cualquier otra lista usada.
- Un script de `datos` lo convierte a un archivo compacto con la pronunciación ya adaptada a cómo lo pronuncia un hablante de español.
- Formato consultable sin parsear: bloque de texto ordenado más índice numérico, con búsqueda binaria. No se convierte en un mapa de objetos en memoria.
- Cada entrada guarda sus sílabas, y cada sílaba guarda: sus fonemas adaptados, su vocal núcleo, si es tónica y qué letras de la palabra escrita cubre. Ejemplo: `freestyle` → `free` (`fri`, tónica) + `style` (`stail`, tónica).

### 2.2 Tabla de adaptación (ARPAbet → fonemas del motor)

| ARPAbet | Resultado | | ARPAbet | Resultado |
|---|---|---|---|---|
| AA, AE, AH tónica | `a` | | TH | `t` |
| EH | `e` | | DH | `d` |
| IH, IY | `i` | | SH | `ch` |
| AO | `o` | | ZH, JH | `y` |
| UH, UW | `u` | | Z | `s` |
| AY | `ai` | | V | `b` |
| EY | `ei` | | HH | `j` |
| OW | `ou` | | NG | `n` |
| AW | `au` | | W | `u` semivocal |
| OY | `oi` | | Y | `y` |
| ER | `er` | | resto | igual |

- La vocal neutra átona (AH sin acento) toma la vocal con la que está escrita (`level` → `lébel`).
- Los diptongos resultantes forman una sola sílaba cuyo núcleo es la vocal abierta.
- Acento primario y secundario de CMU marcan sílaba tónica.

### 2.3 Cómo se decide la lectura de cada palabra

En este orden; gana la primera que aplique:

1. Diccionario del usuario (2.6).
2. Palabra solo inglesa: está en CMU y no es una forma válida del español → lectura inglesa adaptada.
3. Palabra ambigua: está en CMU y también es español (*come, me, son, real, once, sin, dime*) → se lee en español, salvo que todas sus palabras vecinas inmediatas sean solo inglesas (*come on* → inglés).
4. Sigla (2.4).
5. Número en dígitos (2.5).
6. Reglas del español.

- Para separar "solo inglesa" de "ambigua", el script de `datos` cruza CMU contra una lista amplia de formas del español (incluidas conjugaciones) con licencia abierta. El archivo generado marca cada entrada con una de las dos clases; el motor no necesita un léxico del español en tiempo de ejecución.
- Precisiones al orden:
  - Las siglas de la tabla fija (2.4) se resuelven antes que el diccionario de inglés, porque CMU trae lecturas propias para `mc`, `og` o `la`. En un verso escrito todo en mayúsculas, `LA` es el artículo.
  - Las partículas del español (la lista de átonas de 1.4, salvo `sin`) nunca se leen en inglés, aunque sus vecinas sean inglesas (*el flow*).
  - De CMU se omiten las letras sueltas, salvo `a` e `i`, para que la conjunción `y` no se lea como letra inglesa.
  - La versión sin tildes de una forma del español también cuenta como español (*corazon*), porque es habitual omitirlas al escribir.
- El léxico del español sale del diccionario ortográfico RLA-ES de LibreOffice (variante de Perú), expandiendo sus afijos. Se usa solo al generar.
- Casos de referencia: `flow` → `flou`; `beat` → `bit`; `cash` → `kach`, que rima en asonante con *más*; `flow` / `show` riman en consonante.

### 2.4 Siglas

- Palabra en mayúsculas de 2 a 5 letras que no está en ningún diccionario.
- Si se puede silabear como español (ONU, OVNI), se lee como palabra.
- Si no, se deletrea con los nombres de las letras en español (DNI → de-ene-i).
- Una tabla corta fija las que se leen en inglés: MC, DJ, OG, VIP, LA, NY.

### 2.5 Números en dígitos

- Un número escrito con dígitos se lee siempre, como sus palabras en español (*24* → veinticuatro); si hay diccionario de inglés y sus palabras vecinas inmediatas son solo inglesas, en inglés.
- Los separadores (`/`, `.`, `,`) cortan: *24/7* son dos números. Con ceros a la izquierda o más de 12 cifras se lee cifra por cifra.
- Todas las sílabas de un número comparten el rango del número completo en el texto; es la única excepción al invariante de offsets por sílaba.

### 2.6 Diccionario del usuario

- Entradas palabra → sílabas (fonemas, núcleo, tónica), con el mismo formato que el diccionario de inglés. Se guarda por libreta.
- Cubre nombres propios, jerga, marcas y cualquier lectura que el usuario quiera corregir.

### 2.7 Alcance de idiomas

- El motor contempla solo español e inglés. Las palabras de cualquier otro idioma se leen con reglas del español.

**Checkpoint 2:** tests de la tabla de adaptación, del orden de decisión, de las siglas y de los números. Un test recorre el archivo generado completo y comprueba que las letras de las sílabas de cada entrada reconstruyen la palabra. Se reporta el tamaño del archivo, comprimido y sin comprimir. Commit.

## Fase 3: rima

### 3.1 Definiciones

- **Esqueleto vocálico**: la vocal núcleo de cada sílaba (en un diptongo, la abierta; en `iu/ui`, la segunda). *siempre* → `e-e`.
- **Tramo**: sílabas gramaticales consecutivas dentro de un mismo verso, sin límite de longitud: puede abarcar el verso entero. Puede cruzar palabras; nunca cruza versos. Las sinalefas no fusionan sílabas dentro de un tramo.
- **Rima final**: el tramo desde la última sílaba tónica del verso hasta su final.
- **Rima interna**: tramo en cualquier otra posición.
- **Dónde empieza y termina un tramo**: una rima se busca desde una sílaba tónica hasta el final de su palabra, y de ahí se extiende. Todo tramo detectado termina en la última sílaba de una palabra que tiene al menos una sílaba tónica dentro del tramo; el inicio puede caer en mitad de una palabra (*maginando todo*).
- **Núcleo**: la parte del tramo que va desde su primera sílaba tónica hasta su final. Las átonas que la extensión suma a la izquierda se resaltan, pero no cuentan para el largo mínimo.
- **Largo mínimo**:
  - Dos tramos finales: el núcleo puede medir 1 sílaba, asonante o consonante.
  - Cualquier otro par: el núcleo mide 2 sílabas o más. Puede medir 1 sílaba solo si la rima es consonante y la parte que rima incluye al menos una consonante común (*amor* / *dolor* sí; *no* / *yo* no).

### 3.2 Cuándo riman dos tramos

Con tolerancia `estricta`:

- mismo esqueleto vocálico;
- mismo patrón de tónicas, con al menos una tónica.

Con tolerancia `flexible`, además se acepta:

- en sílabas átonas, `e` equivale a `i` y `o` equivale a `u`; las tónicas deben ser iguales;
- una sílaba átona distinta en tramos de 4 o más, siempre que no sea la primera ni la última;
- patrón de tónicas distinto, siempre que coincida la última tónica del tramo.

En ambas:

- Tipo `consonante` si coinciden todos los fonemas desde la primera vocal tónica del tramo hasta su final; `asonante` en caso contrario. Con tolerancia `flexible`, la `s` y la `n` finales se ignoran en esta comparación.
- Cada tramo indica si su coincidencia fue `exacta` o `aproximada`.
- Repetir la misma palabra no es rima: dos tramos riman solo si al menos una posición tónica alineada pertenece a palabras distintas. *de la casa* / *que la casa* no riman; *caminando solo* / *imaginando solo* y *sentimiento* / *pensamiento* sí.
- En tolerancia `flexible`, la sílaba átona distinta no puede estar dentro de la palabra de la que parte la rima (*cántaro* / *sábelo* no riman).

### 3.3 Extensión, alcance y solapamientos

- **Rima máxima:** un par de tramos se reporta con su mayor longitud posible; no se reporta si puede extenderse una sílaba más hacia cualquiera de los dos lados y seguir rimando.
- **Alcance:** `alcanceVersos` admite un número o `todo` (4 por defecto). Se mide en versos, sin contar líneas vacías; las estrofas no lo cortan.
- A más de 4 versos de distancia, dos tramos solo riman si su núcleo mide 3 sílabas o más, o si ambos son rima final.
- Una sílaba pertenece como máximo a un tramo. Gana el más largo; en empate, la coincidencia exacta sobre la aproximada; después, el que termina más cerca del final del verso. Un par que pierde un solapamiento conserva la parte libre si todavía rima.
- Un grupo puede tener tramos de distinto largo: si un tramo aceptado contiene, terminando en la misma sílaba, la parte que rima con un tercero, ese tercero entra al mismo grupo.
- `analizarLetra` devuelve un verso por cada línea del texto, incluidas las vacías; `indice` es el número de línea desde 0 e `idGrupo` empieza en 1.
- La relación "rima con" es transitiva. Cada grupo recibe un `idGrupo` por orden de primera aparición, de modo que el mismo texto con las mismas opciones produce siempre los mismos identificadores.
- La búsqueda usa un índice por clave de tramo y extensión; no se comparan todos los pares de tramos.

Casos de referencia: *mente frágil* / *siempre ágil* comparten grupo (`e-e-a-i`, 4 sílabas, asonante, exacta). *caminando solo* / *imaginando todo* comparten grupo sobre 6 sílabas (`a-i-a-o-o-o`).

### 3.4 Correcciones por posición

El motor recibe, además del texto:

- **Rimas manuales:** conjuntos de rangos `[inicio, fin)` que el usuario marcó como rima entre sí. Se ajustan a límites de sílaba, forman un grupo con origen `manual` y ganan cualquier solapamiento.
- **Acentos forzados:** rangos de una palabra con la sílaba tónica que el usuario eligió, o ninguna.

### 3.5 Contrato de salida

```ts
function analizarLetra(texto: string, opciones: OpcionesAnalisis): AnalisisLetra;

interface OpcionesAnalisis {
  perfil: PerfilFonetico;
  tolerancia: 'estricta' | 'flexible';
  alcanceVersos: number | 'todo';
  diccionarioIngles?: DiccionarioPronunciacion;
  diccionarioUsuario?: DiccionarioPronunciacion;
  rimasManuales?: Rango[][];
  acentosForzados?: AcentoForzado[];
}

interface AnalisisLetra {
  versos: VersoAnalizado[];
}

interface VersoAnalizado {
  indice: number;
  inicio: number;
  fin: number;
  silabasGramaticales: number;
  silabasMetricas: number;
  silabas: Silaba[];
  tramos: TramoRima[];
}

interface Silaba {
  inicio: number;
  fin: number;
  fonemas: string;
  nucleo: 'a' | 'e' | 'i' | 'o' | 'u';
  tonica: boolean;
  sinalefaConSiguiente: boolean;
  lectura: 'espanol' | 'ingles' | 'sigla' | 'numero' | 'usuario';
}

interface TramoRima {
  idGrupo: number;
  tipo: 'consonante' | 'asonante';
  coincidencia: 'exacta' | 'aproximada';
  origen: 'detectada' | 'manual';
  cantidadSilabas: number;
  esFinal: boolean;
  esqueleto: string;
  inicio: number;
  fin: number;
}
```

- `inicio` y `fin` son offsets en unidades UTF-16 sobre el texto recibido, sin modificarlo, con intervalo semiabierto `[inicio, fin)`.
- Invariante con test: `texto.slice(inicio, fin)` devuelve exactamente el fragmento de cada sílaba, tramo y verso, también con tildes, `ñ`, `ü`, emojis, palabras en inglés y saltos `\r\n`.
- Sin `diccionarioIngles`, el motor funciona igual y lee todo con reglas del español.

### 3.6 Rendimiento

- Benchmark 1: estrofa fija de 16 versos de unas 12 sílabas, alcance 4, ambas tolerancias: mediana por debajo de 10 ms.
- Benchmark 2: letra fija de 96 versos, alcance `todo`, tolerancia `flexible`: mediana por debajo de 50 ms.
- Benchmark 3: letra fija de 96 versos con un estribillo de 4 versos repetido 6 veces y versos casi idénticos entre sí, alcance `todo`, tolerancia `flexible`: mediana por debajo de 50 ms.
- La fonética se memoiza por verso según su contenido y las opciones que la afectan.

**Checkpoint 3:** tests del motor completos en verde, los tres benchmarks dentro del límite, typecheck y lint sin errores. Commit.

## Fase 4: editor de barras

- Margen izquierdo: número de barra y conteo `gramaticales / métricas` por verso.
- Resaltado en vivo por `idGrupo` con una paleta de alto contraste sobre fondo oscuro (contraste AA). Las coincidencias aproximadas se distinguen de las exactas con un trazo distinto, no solo con el color.
- La edición se comporta como texto nativo: selección, cursor, deshacer/rehacer y pegado como texto plano.
- Filtros: todas las rimas, solo multisilábicas, y esqueleto vocálico del verso al pasar el cursor.
- Ajustes de análisis a la vista: perfil fonético, tolerancia y alcance.
- El diccionario de inglés se carga en segundo plano. Mientras llega, el editor ya funciona; al llegar, se vuelve a analizar.
- Al hacer clic en una palabra: cómo se leyó, sus sílabas, y acciones para cambiar el acento o editar la pronunciación.
- Con dos o más fragmentos seleccionados: acción "Marcar como rima", y su inversa para quitarla.
- Los rangos de rimas manuales y acentos forzados siguen al texto cuando se edita antes de ellos, y se eliminan si se borra su contenido.
- Estilo de DAW oscuro, responsivo.

**Checkpoint 4:** verificado en el navegador a ancho de escritorio y de celular con una letra de 32 barras que mezcla español e inglés: se escribe sin retraso, deshacer devuelve el texto exacto, pegar texto con formato entra limpio, y una rima manual sobrevive a editar los versos anteriores. Presupuestos de JavaScript inicial y de carga del diccionario medidos. Commit.

## Fase 5: reproductor de beats

- Carga de archivos locales `.mp3`, `.wav`, `.ogg` y forma de onda en un canvas propio con picos precalculados; clic para saltar a un punto.
- Compás configurable (4/4, 3/4, 6/8, 5/4, 7/8 y otros) y loops de cualquier cantidad de compases.
- BPM a mano, con `Tap Tempo` (promedio de los últimos intervalos; se reinicia tras 2 segundos sin pulsar) o detectado: la detección propone BPM y primer tiempo, con botones de mitad y doble, y el usuario confirma.
- **Primer tiempo:** el usuario marca en la forma de onda dónde cae el primer golpe. BPM, compás y primer tiempo definen la rejilla.
- Velocidad y tono independientes; la rejilla sigue a la velocidad elegida.
- Sin pista cargada, un beat sintetizado con Web Audio API al BPM y compás activos.
- Todo evento sonoro y todo límite de compás se programa contra `AudioContext.currentTime` con un planificador con anticipación. No se usa `setInterval` ni `setTimeout` como reloj musical.

**Checkpoint 5:** tests unitarios de la matemática de rejilla, loop, tap tempo y detección de BPM (pistas sintéticas). En el navegador, un loop de 4 compases repite sin corte audible ni deriva tras 2 minutos. Commit.

## Fase 6: entrenador de freestyle y copia local

- Cambio de estímulo cada N segundos o cada N compases, usando el mismo reloj de audio que el reproductor. En modo compases, el cambio cae exactamente en el límite del compás.
- Cuatro modos: *Palabras aleatorias*, *Conceptos/Temáticas*, *Terminaciones* y *Objetos/Situaciones*. Banco en español neutro, en archivos tipados, con al menos 100 entradas por modo y sin repetir un estímulo hasta agotar el banco.
- Guardado automático en IndexedDB, con espera tras la última pulsación:
  - libretas, cada una con su diccionario del usuario;
  - letras, cada una con sus rimas manuales y acentos forzados;
  - ajustes, incluidos perfil, tolerancia y alcance;
  - pistas cargadas (el archivo como `Blob`, con su BPM, compás y primer tiempo).
- Cada registro local lleva un identificador generado en el cliente, un número de versión y una marca de pendiente de sincronizar. La capa de persistencia expone una sola interfaz; la app no sabe si el dato ya subió.

**Checkpoint 6:** tests de la rotación de estímulos y de la capa de persistencia. En el navegador, al recargar la página se recuperan la letra con sus correcciones, los ajustes y la pista con su rejilla. Commit.

## Fase 7: grabación

- Vista de grabación: la letra con sus rimas pintadas y el conteo de cada barra, y la barra activa que avanza con el compás (una línea por compás, con desfase ajustable).
- Captura del micrófono con AudioWorklet, alineada al reloj del beat, con cuenta de entrada de un compás. Cancelación de eco, supresión de ruido y ganancia automática desactivadas.
- Calibración de latencia: valor estimado más ajuste manual, guardado por dispositivo.
- Tomas por letra: escuchar con el beat, volumen de voz y de beat, borrar y exportar la mezcla.

**Checkpoint 7:** tests de la alineación y de la mezcla. Desfase medido con una prueba de lazo. Verificado en el navegador a ancho de escritorio y de celular. Commit.

## Fase 8: API, base de datos y sincronización

- Modelo: `usuario`, `libreta`, `letra`, `letra_version`, `rima_manual`, `rima_manual_rango`, `acento_forzado`, `pronunciacion_usuario`, `pronunciacion_silaba`, `ajuste_usuario`, `pista`, `toma`, `estimulo`, `sesion_entrenamiento`, `enlace_compartido`, más las tablas de sesión de la librería de autenticación.
- Toda consulta filtra por el usuario de la sesión. Ninguna ruta lee ni escribe sin sesión, salvo registro, ingreso y enlaces compartidos.
- Sincronización: el cliente envía sus cambios pendientes con la versión que conocía. Si la versión del servidor es otra, el servidor no sobrescribe: guarda el cambio como una letra nueva marcada como copia en conflicto y lo informa.
- Cada guardado sincronizado de una letra crea una fila en `letra_version`, con un mínimo de 5 minutos entre versiones consecutivas.
- Límite de intentos en ingreso y registro.

**Checkpoint 8:** tests de integración contra PGlite: un usuario no puede leer ni modificar datos de otro (un caso por recurso), el conflicto de versiones conserva ambas letras, y las rutas sin sesión responden 401. En el navegador, con dos perfiles del mismo usuario, un cambio hecho en uno aparece en el otro. Memoria de la API reportada. Commit propio para esta fase.

## Fase 9: biblioteca en la nube

- Beats y tomas se suben al almacenamiento con una URL prefirmada; la base guarda su clave, nombre, duración y, para las pistas, BPM, compás y primer tiempo.
- La copia local en IndexedDB sigue siendo la que se reproduce; la nube es respaldo y otros dispositivos.
- Límite de tamaño por archivo y de espacio total por usuario, validados en el servidor.

**Checkpoint 9:** tests de emisión de URLs y de los límites. En el navegador, una pista subida en un perfil se reproduce en otro con su rejilla. Commit.

## Fase 10: sugeridor de rimas

- Tabla `palabra_rima`: palabra, idioma, cantidad de sílabas, clave de rima final consonante, clave asonante (esqueleto y patrón de tónicas) y frecuencia de uso. Se llena con un script que pasa por el `motor` una lista de formas del español y el diccionario de inglés de la Fase 2.
- Índices por clave consonante y por clave asonante.
- Ruta de consulta: recibe la clave ya calculada por el motor en el navegador y devuelve coincidencias ordenadas por frecuencia, filtrables por idioma, tipo de rima y cantidad de sílabas. El servidor no carga diccionarios.
- En el editor: sobre una palabra o un tramo seleccionado, panel con sugerencias; clic para insertar.

**Checkpoint 10:** tests de la consulta con casos de referencia (*frágil* devuelve *ágil*; *flow* devuelve *show*). Consulta medida con la tabla completa cargada. Commit.

## Fase 11: historial, compartir, búsqueda y estadísticas

- Historial: lista de versiones de una letra, vista previa y restaurar.
- Compartir: enlace de solo lectura con token aleatorio, revocable y con vencimiento opcional. Muestra la letra con su resaltado.
- Búsqueda de texto en todas las letras del usuario.
- Estadísticas de entrenamiento a partir de `sesion_entrenamiento`: sesiones, minutos y racha de días.
- Estímulos propios del usuario, que se suman al banco base.

**Checkpoint 11:** tests de cada ruta, incluido que un enlace revocado o vencido responde 404. Verificado en el navegador a ancho de escritorio y de celular. Commit.

## Fase 12: cierre

- Suite completa, typecheck y lint sin errores.
- `README.md` conciso: decisiones técnicas y su porqué, fuentes de datos con sus licencias, límites conocidos del motor, variables de entorno y cómo levantar el entorno local.

## Fuera de alcance

- Beats con tempo variable (batería en vivo, cambios de tempo): la rejilla es de tempo constante.
- Detección automática del tipo de compás: se elige a mano.
- Efectos sobre la voz (autotune, reverb, ecualización) y edición de la toma (cortar, pegar).
- Idiomas distintos de español e inglés.
