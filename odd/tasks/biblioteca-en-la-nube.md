# Biblioteca en la nube (Fase 9 de RhymeLab)

Objetivo: respaldo de beats y tomas en almacenamiento compatible con S3 (Wasabi), con URL prefirmadas, y su uso desde la aplicación.
Entrega: `ask-on-risk`. Runner: Vitest (`pnpm test`), más `pnpm typecheck` y `pnpm lint`.
Detalle: `docs/especificacion.md`, "Decisiones técnicas fijadas" y "Fase 9". Los textos de las specs son los de esa sección, sin cambios.

## Specs

- **S1 Subida.** "Beats y tomas se suben al almacenamiento con una URL prefirmada; la base guarda su clave, nombre, duración y, para las pistas, BPM, compás y primer tiempo."
- **S2 Local primero.** "La copia local en IndexedDB sigue siendo la que se reproduce; la nube es respaldo y otros dispositivos."
- **S3 Límites.** "Límite de tamaño por archivo y de espacio total por usuario, validados en el servidor."

Criterio de aceptación (Checkpoint 9): "tests de emisión de URLs y de los límites. En el navegador, una pista subida en un perfil se reproduce en otro con su rejilla. Commit."

## Tasks

- [x] T1 · S1, S3 · delegada · Firma de URL, rutas de subida y descarga, registro de pistas y tomas y límites, con tests · commit: `feat(api): biblioteca en la nube con URL prefirmadas, pistas y tomas sincronizadas y límites de espacio`
- [ ] T2 · S1-S2 · pendiente · Subida y descarga en segundo plano desde `paquetes/estudio` (depende de T1 y del cliente de sincronización)

Ruta de T1: delegada, en paralelo con el cliente de sincronización (superficies disjuntas: `paquetes/contratos` y `paquetes/api` contra `paquetes/estudio`). Riesgo previsto: ítem 2 (credenciales del almacenamiento y acceso a archivos por usuario): lleva verificador independiente y revisión nativa.

## Log

- **L1 (29/12/2026)** Petición original: "quiero tener mi bd para tener persistencia y todo lo que me pueda ofrecer!". Inicio: "quiero que termines todo de una".
- **L2** Decisiones de diseño:
  - **Sin credenciales reales.** No hay bucket ni claves de Wasabi todavía. La firma (AWS Signature V4 por consulta) se implementa con Web Crypto, sin dependencias, y se prueba contra los vectores públicos de la documentación de AWS y con un almacenamiento falso en memoria. La prueba contra Wasabi real queda pendiente de que Gian entregue las credenciales.
  - **Configuración por entorno:** punto de acceso, región, bucket, clave de acceso y clave secreta. Si faltan, la API arranca igual y las rutas de la biblioteca responden que el almacenamiento no está configurado; nada más cambia.
  - **Clave del objeto.** La genera el servidor con el identificador del usuario como prefijo y un identificador aleatorio; el cliente nunca elige ni envía una clave. Toda lectura y borrado comprueba que el registro es del usuario de la sesión.
  - **Subida en tres pasos:** pedir (el servidor valida tipo, tamaño declarado y espacio disponible, reserva el espacio y devuelve una URL de `PUT` de vida corta que fija tipo y tamaño), subir directo al almacenamiento, y confirmar (el servidor comprueba con una consulta `HEAD` firmada que el objeto existe y que su tamaño es el declarado; si no, lo descarta). Las reservas sin confirmar vencen y liberan su espacio.
  - **Descarga** con URL de `GET` de vida corta, solo para registros confirmados del usuario.
  - **Pistas y tomas** viajan como recursos sincronizados para sus metadatos (igual que libretas y letras); el archivo va aparte por la URL prefirmada.
  - **Límites iniciales:** 50 MB por archivo y 2 GB por usuario, como constantes con nombre; tipos admitidos: los de la Fase 5 para pistas (`.mp3`, `.wav`, `.ogg`) y WAV para tomas.
- **L3** Evidencia de T1. 549 tests de `contratos` y `api` en verde, tipos y ESLint sin errores (repetidos por el orquestador). La firma reproduce la URL del ejemplo público de AWS para `GET`; el caso `PUT` con cabeceras se recalcula en el test con `node:crypto`. Sin probar: Wasabi real y la concurrencia entre conexiones (PGlite usa una sola).
- **L4** Contrato para la aplicación (T2). Todas las rutas exigen sesión; errores comunes: 401, 503 `almacenamiento_no_configurado` y 403 por origen en los `POST`.
  - `POST /api/biblioteca/subidas` con `{ clase: pista|toma, tipo, nombre, bytes }` → 201 `{ archivoId, url, cabeceras, venceEn, confirmarAntesDe }`; 400 `datos_invalidos`; 409 `espacio_insuficiente` o `demasiadas_subidas`; 429.
  - `POST /api/biblioteca/subidas/:id/confirmacion` → `{ archivoId, usarAntesDe|null }`; 404; 409 `subida_incompleta`; 502 `almacenamiento_no_disponible` (reintentable).
  - `GET /api/biblioteca/archivos/:id/descarga` → `{ url, venceEn, nombre, tipo, bytes }`; 404; 429.
  - Recursos de sincronización: `pistas` (`{ nombre, archivoId, duracionSegundos, bpm, compas{pulsos,figura}, primerTiempo }`) y `tomas` (`{ letraId, archivoId, duracionSegundos, inicioDePista, latencia, desfase, beat{...}, grabadaEn }`), sin copia en conflicto; rechazos nuevos `archivo_inexistente` y `letra_inexistente`. El borrado del archivo ocurre al eliminar la pista o la toma.
  - Flujo del cliente: elegir `tipo` (`audio/mpeg`, `audio/wav`, `audio/ogg`; tomas solo WAV), pedir la subida, `PUT` del `Blob` a `url` con `cabeceras` tal cual y sin cookies, confirmar (ante 404 o `subida_incompleta`, pedir otra), y sincronizar el registro antes de `usarAntesDe` (la letra antes que la toma).
- **L5** Configuración y límites. Variables `ALMACEN_PUNTO_DE_ACCESO`, `ALMACEN_REGION`, `ALMACEN_BUCKET`, `ALMACEN_CLAVE_DE_ACCESO`, `ALMACEN_CLAVE_SECRETA` (sin ninguna la API arranca; con solo algunas no arranca y nombra las que faltan). Migración `0004_biblioteca_en_la_nube`. 50 MB por archivo, 2 GB por usuario, 10 subidas sin confirmar, 500 pistas, 2000 tomas; URL de 15 min, reserva de 1 h, archivo confirmado sin usar 24 h; 120 subidas por hora y 300 descargas cada 15 min. CORS del bucket: origen `ORIGEN_APP`, métodos `PUT` y `GET`, cabecera `content-type`. La clave necesita `s3:ListBucket`; sin versionado.
- **L8** Revisión nativa del tramo de firma, almacenamiento, archivos y limpieza (lentes de riesgo y resiliencia): aprobada, con cinco avisos no bloqueantes. Corregidos en línea: la confirmación ahora tiene límite de uso (300 cada 15 minutos por usuario) y las respuestas del almacenamiento descartan su cuerpo. Quedan abiertos: un `PUT` empezado antes de vencer la URL y terminado pasada la hora de la reserva deja un objeto huérfano que ninguna cuota cuenta; y la migración `0004` agrega y elimina columnas en un solo paso, sin vuelta atrás (aceptado porque no hay ninguna base desplegada).
- **L7** Verificación independiente de T1 y tanda de correcciones. Resistieron el aislamiento (lo ajeno y lo inexistente responden igual; la clave del objeto es `usuarioId/uuid`), la firma frente a un cálculo propio, los nombres de archivo y los secretos en registros y errores. Bloqueante corregido: la cuota de 2 GB se eludía subiendo con las URL de reservas ya descartadas (45 ciclos dejaban 2 359 296 000 bytes); ahora toda reserva descartada, vencida o con su registro eliminado sigue contando para el espacio y para el tope de subidas en curso hasta que vence su URL (16 minutos: 15 más uno por diferencia de relojes) y su objeto se borra; si el borrado falla, sigue contando y se reintenta. Menores corregidos: la limpieza retrasa la respuesta como máximo 250 ms (2 s al pedir una subida) y sigue después con sus errores registrados; `codificarConsulta` ordena por nombre codificado y luego por valor. El escritor adaptó dos tests del verificador que chocaban con el tope nuevo (el de 45 ciclos ahora comprueba que solo se aceptan 10; el espacio lo prueban los tests nuevos de `biblioteca.test.ts`). 605 tests de `contratos` y `api` en verde. Para la aplicación: el espacio de un archivo recién subido y eliminado se libera desde 16 minutos después de pedir la subida; tras 10 subidas fallidas seguidas, `demasiadas_subidas` puede durar hasta 16 minutos, así que conviene reintentar el `PUT` con la misma URL antes de confirmar. Abierto: la URL de subida no es de un solo uso, nadie inspecciona el contenido, y los objetos de una cuenta borrada quedarían huérfanos (no existe ruta que borre cuentas). Riesgo: ítems 1, 2 y 4.
- **L6** Decisiones y riesgos del escritor: eliminar una letra o una libreta elimina sus tomas y recuperarla no las devuelve; la limpieza de reservas y objetos solo corre cuando el usuario vuelve a usar la API (pueden quedar objetos huérfanos); una toma WAV larga puede pasar de 50 MB (unos 9 min en mono de 16 bits a 48 kHz). Riesgo: ítems 1, 2, 3 y 4.
