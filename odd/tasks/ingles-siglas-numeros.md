# Inglés, siglas, números y diccionario del usuario (Fase 2 de RhymeLab)

Objetivo: que el motor lea palabras en inglés, siglas y números en dígitos, y acepte un diccionario del usuario. Rama `feat/ingles-siglas-numeros`.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle completo de las reglas: `docs/especificacion.md`, Fase 2 (secciones 2.1 a 2.7).

## Specs

- **S1 Fuente y generación.** "La fuente es el CMU Pronouncing Dictionary completo." Un script del paquete `datos` lo convierte a un archivo compacto con la pronunciación adaptada. Formato "consultable sin parsear: bloque de texto ordenado más índice numérico, con búsqueda binaria. No se convierte en un mapa de objetos en memoria." Cada sílaba guarda fonemas, núcleo, si es tónica y qué letras de la palabra escrita cubre: `freestyle` → `free` (`fri`, tónica) + `style` (`stail`, tónica). Licencias verificadas y anotadas. (Especificación 2.1)
- **S2 Tabla de adaptación ARPAbet → fonemas del motor**, tal como está en la especificación 2.2, incluida la vocal neutra átona que "toma la vocal con la que está escrita (`level` → `lébel`)", los diptongos como una sola sílaba con núcleo en la vocal abierta, y acento primario y secundario como tónica.
- **S3 Orden de lectura de cada palabra** (2.3): diccionario del usuario; solo inglesa; ambigua (español salvo que todas sus vecinas inmediatas sean solo inglesas: *come on* → inglés); sigla; número; reglas del español. El archivo generado marca cada entrada como solo inglesa o ambigua; el motor no usa un léxico del español en ejecución. Casos de referencia: `flow` → `flou`; `beat` → `bit`; `cash` → `kach`.
- **S4 Siglas** (2.4): mayúsculas de 2 a 5 letras fuera de los diccionarios; silabeable como español → palabra (ONU, OVNI); si no, deletreo con nombres de letras en español (DNI → de-ene-i); tabla fija leída en inglés: MC, DJ, OG, VIP, LA, NY.
- **S5 Números en dígitos** (2.5): "*24* → veinticuatro; si sus palabras vecinas inmediatas son solo inglesas, en inglés." Todas las sílabas de un número comparten el rango del número completo.
- **S6 Diccionario del usuario** (2.6): entradas palabra → sílabas con el mismo formato; gana sobre todo lo demás.
- **S7 Sin regresiones.** Sin diccionario de inglés el motor se comporta igual que en la Fase 1: los 159 tests existentes siguen en verde sin cambiar sus valores esperados.

Criterio de aceptación (Checkpoint 2): "tests de la tabla de adaptación, del orden de decisión, de las siglas y de los números. Un test recorre el archivo generado completo y comprueba que las letras de las sílabas de cada entrada reconstruyen la palabra. Se reporta el tamaño del archivo, comprimido y sin comprimir. Commit."

## Tasks

- [x] T1 · S1-S2 · delegada · Paquete `datos`: descarga con suma de verificación, adaptación, alineación de letras por sílaba, clasificación solo inglesa/ambigua y archivo compacto generado · commits: `chore(datos): diccionario de inglés generado a partir de CMUdict` (archivo generado, aparte para que el código entre en el presupuesto de la revisión nativa) y `feat(datos): generador del diccionario de inglés adaptado`
- [x] T2 · S3-S7 · delegada · Motor: lector del formato compacto, orden de lectura, siglas, números, diccionario del usuario y átonas del inglés · commit: `feat(motor): lectura de inglés, siglas, números y diccionario del usuario`

Ruta: delegada a un único escritor, en secuencia (T2 depende del formato de T1). Motivo: respaldo de contexto de la sesión principal, que ya carga todo el diseño y la Fase 1.

## Log

- **L1 (29/12/2026)** "quiero hacer las cosas bien desde un inicio, quiero abordar todo. Las palabras en ingles también, no solo 3 o 6 palabras"
- **L2** "solo considera ingles y español por el momento, y que no haya límite de silabas"
- **L3** Sobre números en dígitos y otros puntos fuera de alcance: "quiero consider esto también porque me quiero grabar y ver las lineas con las metricas pintadas y que soporte cualquier tipo de beat"
- **L4** "dale" → se inicia la Fase 2.
- **L5** Decisiones de diseño tomadas al planificar, no pedidas de forma explícita:
  - El archivo generado se versiona en el repositorio para que los tests no dependan de la red; las fuentes crudas se descargan a una caché ignorada por git, con URL fija a un commit y suma SHA-256.
  - `analizarVerso` pasa a recibir un objeto de opciones (`perfil`, `diccionarioIngles`, `diccionarioUsuario`) en lugar del perfil suelto.
  - Lista cerrada de palabras átonas del inglés (artículos, preposiciones, auxiliares, pronombres), con la misma regla de última palabra del verso.
  - Una palabra con apóstrofo interno (*don't*) se toma como un solo token solo si está en el diccionario de inglés.
  - En números, los separadores (`/`, `.`, `,`) cortan: *24/7* son dos números.
- **L6** Desvíos del escritor aceptados por la sesión principal: tabla fija de siglas antes que el diccionario de inglés; las partículas del español nunca se leen en inglés (salvo `sin`); se omiten de CMU las letras sueltas menos `a` e `i`.
- **L7** Desvío rechazado y corregido: los números y las siglas dependían de que hubiera diccionario de inglés. Ahora se leen siempre.
- **L8** Corrección agregada: la forma sin tildes de una palabra española cuenta como español (*corazon* se leía en inglés).
- **L9** Evidencia. `pnpm test`: 434 tests en verde en 11 archivos (repetido por la sesión principal); `pnpm typecheck` y `pnpm lint` sin errores; `pnpm generar:diccionario` termina bien. Comparación con el motor de la Fase 1 sobre 8.764 versos y 3 perfiles: 0 diferencias. En T1 el código se escribió antes que los tests; en T2 y en las correcciones, los tests primero.
- **L10** Mediciones. `ingles.txt`: 2.444 KB sin comprimir, 842,6 KB con gzip, 686,7 KB con brotli. `ingles.idx`: 30,3 KB, 24,1 KB y 18,0 KB. 123.983 entradas, 6.076 ambiguas, 94 descartadas por alineación, 1.975 omitidas por no ser consultables. Carga en Node: 1,1 ms de mediana. En navegador se mide en el checkpoint 4.
- **L11** Fuentes. CMUdict, `github.com/cmusphinx/cmudict`, commit `74790861f652b15e4ac49015a90074ad62a27690`, licencia tipo BSD de dos cláusulas (aviso conservado en `paquetes/datos/generado/LICENCIA-CMUDICT.txt`). RLA-ES de `github.com/LibreOffice/dictionaries`, carpeta `es`, commit `762abe74008b94b2ff06db6f4024b59a8254c467`, GPL 3 / LGPL 3 / MPL 1.1; solo se usa al generar.
- **L12** Límites conocidos: varias palabras ambiguas juntas se leen en español (*real time*); la adaptación es literal (`rock` → `rak`); el apóstrofo final no se reconoce (*livin'*); sin diccionario de inglés, una palabra inglesa corta en mayúsculas se deletrea; palabras comunes de 2 a 5 letras en mayúsculas reciben la etiqueta `sigla` aunque sus sílabas no cambian. Pendiente para la Fase 12: anotar las licencias en el README. Riesgo: ninguno. Siguiente paso: Fase 3 (rima).
