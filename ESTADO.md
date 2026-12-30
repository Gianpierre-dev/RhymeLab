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

- **Fase 5, reproductor de beats.** Paquete puro `paquetes/ritmo` (rejilla, loop, tap tempo, detección de BPM, planificador) y reproductor en la aplicación: carga de pista, forma de onda con rejilla, loop por compases, tempo, velocidad y tono independientes, y beat sintetizado. Detalle en `odd/tasks/reproductor-de-beats.md`.

- **Fase 6, entrenador de freestyle y copia local.** Entrenador sincronizado con el reloj de audio (por segundos o por compases), cuatro bancos de estímulos, y guardado automático en IndexedDB de libretas, letras, ajustes y pista, con cola de cambios pendientes de sincronizar. Detalle en `odd/tasks/entrenador-y-copia-local.md`.

- **Fase 7, grabación.** Vista con la letra pintada y la barra activa por compás, cuenta de entrada, calibración de latencia, tomas por letra con volúmenes separados y exportación de la mezcla a WAV. Sin probar con micrófono y parlantes reales. Detalle en `odd/tasks/grabacion.md`.

- **Fase 8, cuenta y sincronización.** Paquetes `paquetes/contratos` y `paquetes/api` (Hono sobre Bun, PostgreSQL con Drizzle, Better Auth, sincronización con detección de conflictos, cuotas y límite de intentos) y, en la aplicación, cuenta opcional con una base local por cuenta y sincronización entre dispositivos. Probado en navegador con dos perfiles. Detalle en `odd/tasks/api-y-sincronizacion.md`.

- **Fase 9, biblioteca en la nube.** Subida y descarga con URL prefirmadas, pistas y tomas sincronizadas, límites de espacio, y respaldo y descarga en segundo plano desde la aplicación. Probado con un almacenamiento de pruebas; falta Wasabi real. Detalle en `odd/tasks/biblioteca-en-la-nube.md`.

- **Fase 10, sugeridor de rimas.** Tabla de 673.485 palabras con sus claves de rima, ruta de consulta (mediana de 0,44 ms) y panel de sugerencias en el editor. Detalle en `odd/tasks/sugeridor-de-rimas.md`.

- **Fase 11, historial, compartir, búsqueda y estadísticas.** Versiones con restauración, enlaces de solo lectura con su página pública, búsqueda en todas las letras, estadísticas de entrenamiento y estímulos propios. Detalle en `odd/tasks/historial-compartir-busqueda-estadisticas.md`.

- **Fase 12, cierre.** `README.md`, generadores con Bun y verificación independiente de la aplicación: encontró cuatro defectos de pérdida o mezcla de datos locales (borrados remotos y traslado al ingresar), ya corregidos. Detalle en `odd/tasks/api-y-sincronizacion.md`, L11. Suite completa: 2309 tests.

- **Resaltado y ecos (30/12/2026).** Los colores de rima se reparten por cercanía, las rimas de 3 sílabas o más llevan relleno y las finales asonantes de 1 sílaba se ocultan por defecto. El motor detecta además ecos de consonantes (`paquetes/motor/src/ecos.ts`): una palabra, o dos seguidas, que repite al menos 4 consonantes y el 80 % de las del fragmento más largo de otro en el mismo verso o en el vecino, en cualquier orden (*atravesar* / *tras haber*). Se muestran con un trazo neutro bajo el de la rima y se pueden ocultar. Detecta también calcos de sonido (`paquetes/motor/src/calcos.ts`): el mismo tramo de 4 sonidos o más en el mismo verso o en el vecino, sin mirar los espacios ni el acento. Cubre el calambur (*medio* / *me dio*), el sonido dentro de otra palabra (*atravesar* / *besado*, *ojos* / *enojos*) y el acento corrido (*hábitat* / *habitar*). Se muestran con un trazo por encima del texto.

## En curso

Nada. Las 12 fases están en producción en https://rhymelab-production.up.railway.app (ver «Entorno»).

## Pendiente

- Un texto apartado al cerrar la pestaña cuya letra ya no existe se conserva en el navegador, pero no se recupera ni se muestra: hace falta guardar con él el título y la libreta para poder devolverlo como letra.
- Una subida muy lenta que termina después de la hora de reserva deja un archivo huérfano en el almacenamiento.
- La migración `0004` no tiene vuelta atrás.
- La API no expone el espacio usado; la aplicación solo muestra cuántas pistas y tomas están respaldadas.
- El enlace compartido se limpia de la barra de direcciones al abrirlo, así que no se puede copiar desde ahí.
- La espera entre pestañas durante el ingreso no tiene test automático.
- El benchmark 3 del motor (límite de 50 ms) puede fallar por pocos milisegundos con la máquina cargada.

## Límites conocidos del motor

- No separa sílabas por prefijo: *subrayar* se silabea su-bra-yar.
- Las reglas de contexto solo miran la palabra anterior: *tú como siempre* marca «como» como verbo.
- Varias palabras ambiguas juntas se leen en español: *real time*, *come to me*.
- La adaptación del inglés es literal según la tabla: `rock` sale `rak`.
- El apóstrofo final no se reconoce: *livin'* se lee como *livin*.
- Los ecos de consonantes solo comparan fragmentos de una o dos palabras, y no detectan la aliteración clásica: una misma consonante repetida al inicio de varias palabras.
- Los calcos se marcan por sílabas enteras, así que el trazo puede cubrir un sonido de más: en *enojos* frente a *ojos* se marca *nojos*. Tampoco distinguen una flexión de un juego: *mano* / *manos* cuenta como calco.
- No se detectan la anáfora, la epífora ni el retruécano, y nada que dependa del significado (doble sentido, antítesis).
- Un grupo de rima reúne tramos que terminan igual; cada tramo se reparte en ramas (`paquetes/motor/src/ramas-de-rima.ts`) y el editor pinta con otro color la parte que solo comparte con algunos del grupo: en *la mano* / *tras tanto* / *de barro* / *que guardo*, las colas van de un color y *de* / *que* de otro. Con tolerancia flexible, una rima que admite una átona distinta puede quedar en ramas separadas a partir de esa sílaba.

## Entorno

- Bun es una dependencia de desarrollo del workspace; no hace falta instalarlo en la máquina.
- Railway: proyecto `rhymelab` creado el 30/12/2026 con un servicio `Postgres` (PostgreSQL 18, volumen de 50 GB), enlazado a este repositorio con el CLI. Tiene las migraciones aplicadas y la tabla de rimas cargada (673.485 filas). La base solo tiene red privada: la dirección pública que se abrió para la puesta a punto se cerró el mismo día. Para volver a entrar desde fuera hay que crear un proxy TCP (`railway tcp-proxy create --port 5432 --service Postgres`) y cerrarlo al terminar.
- Producción: servicio `rhymelab` desplegado el 30/12/2026 en https://rhymelab-production.up.railway.app con el `Dockerfile` de la raíz (la API sirve la aplicación precomprimida y aplica las migraciones al arrancar). Desde el 30/12/2026 cada push a `main` despliega, con chequeo de salud en `/salud` (comprueba que la base contesta); la infraestructura está en `.railway/railway.ts` y las variables, solo en el servicio. Probado en el sitio desplegado: registro, sincronización entre dos perfiles, sugeridor (373 ms de mediana vista desde el navegador, casi todo red), pista subida a Wasabi y reproducida, enlace compartido, 20 ediciones simultáneas (la más lenta, 2,4 s) y cookies con `Secure`, `HttpOnly` y `SameSite=Strict`. La API envía una política de seguridad de contenido que solo admite código propio y conexiones con la aplicación y el almacenamiento.
- Wasabi (us-east-1, sin versionado): `rhymelab-biblioteca` para producción, con CORS solo para el dominio del servicio, y `rhymelab-desarrollo` para desarrollo, con CORS para `http://localhost:5173`. Cada uno tiene su usuario (`rhymelab-produccion`, `rhymelab-desarrollo`) con una clave que solo alcanza a su bucket; se comprobó que ninguna puede leer ni escribir en el otro. La de producción está en las variables del servicio y la de desarrollo en `paquetes/api/.env.local`, sin versionar.
- La tabla del sugeridor se carga con `pnpm generar:rimas` y `pnpm --filter @rhymelab/api cargar:rimas`.
- La lista de palabras del español (RLA-ES) se usa bajo MPL 1.1.
- Falta probar la grabación con micrófono y parlantes reales, y en Firefox, Safari y un celular.

## Cómo trabajar

- `pnpm install`
- `pnpm test`, `pnpm typecheck`, `pnpm lint`
- TypeScript está fijado en la rama 6 porque typescript-eslint todavía no admite la 7.
