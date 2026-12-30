# RhymeLab

Estudio para escribir rap y poesía, entrenar freestyle y grabarse sobre un beat, en español e inglés.

La especificación completa está en `docs/especificacion.md`, el estado del proyecto en `ESTADO.md` y el detalle de cada fase, con sus decisiones y mediciones, en `odd/tasks/`.

## Qué hace

- **Editor de barras.** Resalta las rimas mientras escribes (finales, internas y multisilábicas, sin límite de sílabas) y muestra por barra las sílabas gramaticales y las métricas con sinalefas. También marca los ecos de consonantes entre palabras vecinas (*atravesar* / *tras haber*) y los sonidos que se repiten con otra división de palabras u otro acento (*medio* / *me dio*, *hábitat* / *habitar*).
- **Reproductor de beats.** Carga una pista local, detecta o marca su tempo, dibuja la rejilla de compases en cualquier compás, y permite loops, velocidad y tono independientes. Sin pista, hay un beat sintetizado.
- **Entrenador de freestyle.** Estímulos que cambian por segundos o por compases, con bancos propios y estadísticas.
- **Grabación.** Tomas de voz sobre el beat, con la letra pintada y la barra activa siguiendo el compás, y exportación de la mezcla.
- **Cuenta opcional.** Sin cuenta, todo vive en el navegador. Con cuenta, se sincroniza entre dispositivos y suma historial de versiones, enlaces compartidos, búsqueda, sugerencias de rimas y respaldo de pistas y tomas.

## Estructura

Workspace de pnpm con seis paquetes en `paquetes/`:

| Paquete | Contenido |
|---|---|
| `motor` | Fonética, silabeo, acento, métrica y rima. TypeScript puro, sin dependencias de navegador ni de interfaz. |
| `ritmo` | Rejilla de compases, loop, tap tempo, detección de BPM, planificador, mezcla y WAV. Puro. |
| `datos` | Genera el diccionario de inglés y la tabla de rimas a partir de sus fuentes. |
| `contratos` | Esquemas compartidos entre la API y la aplicación. |
| `api` | Servidor: cuentas, sincronización, historial, compartir, búsqueda, rimas y biblioteca. |
| `estudio` | Aplicación web. |

## Decisiones técnicas

- **TypeScript estricto en todos los paquetes.** El contrato del motor (posiciones, sílabas, tramos) lo consumen el editor, la API y las pruebas; un campo mal alineado falla al compilar en vez de verse como un resaltado corrido.
- **Motor y ritmo puros.** No conocen el navegador ni la interfaz, así que se prueban en Node y se reutilizan en el servidor.
- **Svelte 5 con Vite, sin SvelteKit.** Compila a actualizaciones directas del DOM; el JavaScript inicial pesa 159 KB con Brotli (presupuesto: 200 KB) y el reproductor, el entrenador, la grabación y las pantallas de la cuenta se cargan bajo demanda.
- **CodeMirror 6 para el editor.** Da decoraciones por posición, historial de deshacer propio y margen, que es lo que exige resaltar en vivo sin romper la edición nativa.
- **Web Audio directo.** El reloj del `AudioContext` es la única fuente de tiempo de la aplicación: el reproductor, el entrenador y la grabación se programan contra él, no contra temporizadores.
- **Local primero.** La aplicación lee y escribe en IndexedDB; el servidor es respaldo y otros dispositivos. Por eso escribir no depende de la red.
- **Hono sobre Bun, PostgreSQL con Drizzle.** Sesiones, límites de uso y búsqueda de texto se resuelven en PostgreSQL; no hay Redis ni un servicio de búsqueda. Un solo servicio desplegable sirve la API y los archivos de la aplicación.
- **Diccionario de inglés generado en la compilación.** La adaptación del inglés a sonidos del español se calcula una vez; en ejecución es una búsqueda binaria sobre un bloque de texto, sin convertirlo en objetos en memoria.
- **El sugeridor recibe la clave de rima ya calculada.** El motor corre en el navegador; el servidor no carga diccionarios.
- **URL prefirmadas para los archivos.** Las pistas y las tomas van del navegador al almacenamiento sin pasar por la API. La firma es propia, sin SDK.

## Entorno local

Requisitos: Node 22 o superior y pnpm 10. Bun se instala como dependencia del workspace.

```bash
pnpm install
pnpm dev          # aplicación en http://localhost:5173, sin servidor
pnpm test         # suite completa
pnpm typecheck
pnpm lint
```

La aplicación funciona sola. Para usar la cuenta hace falta la API con una base PostgreSQL:

```bash
pnpm --filter @rhymelab/api dev:migrar   # aplica las migraciones
pnpm --filter @rhymelab/api dev          # API en http://127.0.0.1:3000
```

Para probar sin PostgreSQL ni almacenamiento, `paquetes/api/herramientas/servidor-local.ts` levanta la API sobre una base en memoria y `almacen-local.ts` un almacenamiento de pruebas, ambos en `127.0.0.1`.

La tabla del sugeridor de rimas no se versiona. Se genera y se carga así:

```bash
pnpm generar:rimas
pnpm --filter @rhymelab/api dev:cargar-rimas
```

## Variables de entorno de la API

En desarrollo se leen de `paquetes/api/.env`. Las credenciales reales van en `paquetes/api/.env.local`, que tiene prioridad y no se versiona porque el repositorio es público. En producción se definen en el servicio; los comandos `iniciar`, `migrar` y `cargar:rimas` no leen ese archivo.

| Variable | Uso |
|---|---|
| `ENTORNO` | `desarrollo` o `produccion`. |
| `PORT`, `ANFITRION` | Puerto y dirección de escucha. En Railway, `ANFITRION` debe ser `0.0.0.0`. |
| `DATABASE_URL`, `CONEXIONES_BD` | Conexión a PostgreSQL y tamaño del grupo de conexiones. |
| `SECRETO_SESION` | Firma las cookies. En producción se rechaza el valor de desarrollo. |
| `ORIGEN_APP` | Único origen que puede escribir con la cookie. |
| `CABECERA_IP`, `SIN_PROXY` | Cabecera con la IP del cliente que escribe el proxy de confianza. Obligatoria en producción, salvo `SIN_PROXY=si`. |
| `ALMACEN_PUNTO_DE_ACCESO`, `ALMACEN_REGION`, `ALMACEN_BUCKET`, `ALMACEN_CLAVE_DE_ACCESO`, `ALMACEN_CLAVE_SECRETA` | Almacenamiento compatible con S3. Vacías las cinco, la biblioteca en la nube responde 503 y lo demás funciona. Con solo algunas, la API no arranca. |
| `DIRECTORIO_APP` | Carpeta con la aplicación compilada que sirve la API. |

El bucket necesita CORS con el origen de la aplicación, los métodos `PUT` y `GET` y la cabecera `content-type`. No conviene activar el versionado.

Cada entorno tiene su bucket y su clave, y la clave solo alcanza a su bucket: `s3:GetObject`, `s3:PutObject` y `s3:DeleteObject` sobre sus objetos, y `s3:ListBucket` sobre el bucket (sin este, consultar un archivo que no existe responde 403 en vez de 404).

| Entorno | Bucket | Origen en CORS |
|---|---|---|
| Producción | `rhymelab-biblioteca` | El dominio del servicio |
| Desarrollo | `rhymelab-desarrollo` | `http://localhost:5173` |

El origen del almacenamiento entra en la política de seguridad de contenido (`paquetes/api/src/http/politica-de-contenido.ts`): el navegador solo se conecta con la aplicación y con él.

## Despliegue

Un solo servicio en Railway, construido con el `Dockerfile` de la raíz: instala el workspace, compila la aplicación, genera las versiones Brotli de sus archivos y arranca la API, que aplica las migraciones antes de atender.

Cada push a `main` despliega. La versión nueva recibe tráfico solo cuando responde al chequeo de salud (`GET /salud`, que comprueba que la base contesta); si no, sigue en servicio la anterior.

La infraestructura está descrita en `.railway/railway.ts`; las variables se definen en el servicio y no pasan por ese archivo.

```bash
railway config plan     # muestra qué cambiaría, sin tocar nada
railway config apply    # lo aplica
```

La base solo tiene red privada. La tabla del sugeridor se carga desde fuera abriendo un proxy TCP temporal en el servicio `Postgres`, ejecutando `cargar:rimas` con esa conexión y cerrándolo al terminar.

## Fuentes de datos y licencias

| Fuente | Uso | Licencia |
|---|---|---|
| [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) | Pronunciación del inglés. Su adaptación se distribuye en `paquetes/datos/generado/`, con el aviso en `LICENCIA-CMUDICT.txt`. | BSD de dos cláusulas |
| [RLA-ES](https://github.com/LibreOffice/dictionaries/tree/master/es), diccionario ortográfico del español (Perú) | Clasifica las palabras ambiguas entre español e inglés y aporta las formas del español a la tabla de rimas. El archivo de carga no se versiona ni se distribuye. | Se ofrece bajo GPL 3, LGPL 3 o MPL 1.1, a elección; aquí se usa bajo **MPL 1.1**. |
| [Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch) | Cambio de velocidad y de tono. | MIT |

Las fuentes se descargan de un commit fijo y se comprueban con su suma SHA-256 (`paquetes/datos/src/fuentes.ts`).

## Límites conocidos

**Motor**

- No separa sílabas por prefijo: *subrayar* se silabea su-bra-yar.
- Las reglas de contexto solo miran la palabra anterior: en *tú como siempre*, «como» se marca como verbo.
- Varias palabras ambiguas juntas se leen en español: *real time*, *come to me*. Se corrige forzando el idioma de la palabra.
- La adaptación del inglés es una convención fijada en una tabla: `rock` sale «rak». Se cambia una fila y se regenera.
- El apóstrofo final no se reconoce: *livin'* se lee como *livin*.
- Solo español e inglés. Las palabras de otros idiomas se leen con reglas del español.

**Audio**

- Solo tempo constante: una pista con cambios de tempo no encaja en la rejilla.
- La latencia de grabación depende del equipo; hay que calibrarla una vez.
- Las tomas se cortan a los 10 minutos, y una toma WAV de más de 50 MB no se respalda en la nube.

**Cuenta y nube**

- Al cerrar sesión, los datos de la cuenta quedan en ese navegador sin cifrar.
- Los tests del servidor corren sobre una base en memoria de una sola conexión: la concurrencia entre conexiones y la carga de la tabla de rimas no están probadas contra PostgreSQL real.
- El almacenamiento se probó con uno de pruebas que recalcula la firma, no contra Wasabi.
- El resaltado de una letra compartida puede diferir del que ve su dueño: no viajan sus pronunciaciones propias ni su tolerancia.
