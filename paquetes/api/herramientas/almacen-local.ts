/**
 * Almacenamiento de archivos para desarrollo, en memoria: el subconjunto de S3 que usa la API, con
 * el CORS que tendría el bucket real. Escucha solo en este equipo y al cerrarlo se pierde todo.
 *
 *   pnpm exec bun paquetes/api/herramientas/almacen-local.ts
 *
 * Lee las mismas `ALMACEN_*` que `servidor-local.ts`; solo hace falta `ALMACEN_PUNTO_DE_ACCESO`,
 * por ejemplo `http://127.0.0.1:9000`. `ORIGEN_APP` es desde dónde se abre la app.
 */
import { firmarUrl } from '../src/almacenamiento/firma';
import type { ConfiguracionDeAlmacenamiento } from '../src/configuracion';

const ANFITRION = '127.0.0.1';
const TAMANO_MAXIMO = 64 * 1024 * 1024;
const METODOS_DEL_NAVEGADOR = ['PUT', 'GET'];
const CABECERAS_DEL_NAVEGADOR = ['content-type'];

type Entorno = Readonly<Record<string, string | undefined>>;
type Metodo = 'GET' | 'PUT' | 'HEAD' | 'DELETE';

interface Objeto {
  readonly bytes: ArrayBuffer;
  readonly tipo: string;
}

/** `undefined` si no se indicó dónde está: la biblioteca en la nube queda sin configurar. */
export function leerAlmacenLocal(entorno: Entorno): ConfiguracionDeAlmacenamiento | undefined {
  const puntoDeAcceso = entorno.ALMACEN_PUNTO_DE_ACCESO ?? '';
  if (puntoDeAcceso === '') return undefined;
  return {
    puntoDeAcceso,
    region: entorno.ALMACEN_REGION ?? 'us-east-1',
    bucket: entorno.ALMACEN_BUCKET ?? 'rhymelab-local',
    claveDeAcceso: entorno.ALMACEN_CLAVE_DE_ACCESO ?? 'solo-para-desarrollo',
    claveSecreta: entorno.ALMACEN_CLAVE_SECRETA ?? 'solo-para-desarrollo-en-este-equipo',
  };
}

const fallar = (estado: number, codigo: string) =>
  new Response(`<Error><Code>${codigo}</Code></Error>`, {
    status: estado,
    headers: { 'content-type': 'application/xml' },
  });

/** `20261229T100000Z` */
function leerFecha(texto: string): Date {
  const [, ...partes] = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(texto) ?? [];
  const [ano, mes, dia, hora, minuto, segundo] = partes.map(Number);
  return new Date(Date.UTC(ano ?? 0, (mes ?? 1) - 1, dia, hora, minuto, segundo));
}

/** Vuelve a firmar lo que llegó, con el mismo módulo que la API, y compara. */
async function comprobarFirma(
  configuracion: ConfiguracionDeAlmacenamiento,
  peticion: Request,
  url: URL,
): Promise<Response | null> {
  const leer = (nombre: string) => url.searchParams.get(`X-Amz-${nombre}`) ?? '';
  const fecha = leerFecha(leer('Date'));
  const segundos = Number(leer('Expires'));
  if (!(Date.now() < fecha.getTime() + segundos * 1_000)) return fallar(403, 'AccessDenied');

  const nombres = leer('SignedHeaders').split(';').filter((nombre) => nombre !== 'host');
  const propios = [...url.searchParams].filter(([nombre]) => !nombre.startsWith('X-Amz-'));
  const esperada = await firmarUrl(
    configuracion,
    {
      metodo: peticion.method as Metodo,
      origen: configuracion.puntoDeAcceso,
      ruta: decodeURIComponent(url.pathname),
      consulta: Object.fromEntries(propios),
      cabeceras: Object.fromEntries(
        nombres.map((nombre) => [nombre, peticion.headers.get(nombre) ?? '']),
      ),
      segundos,
    },
    fecha,
  );
  const firma = new URL(esperada).searchParams.get('X-Amz-Signature');
  return firma === leer('Signature') ? null : fallar(403, 'SignatureDoesNotMatch');
}

function responderConsultaPrevia({ headers }: Request, origenApp: string): Response {
  const metodo = headers.get('access-control-request-method') ?? '';
  const pedidas = (headers.get('access-control-request-headers') ?? '').split(',');
  const seAdmite =
    headers.get('origin') === origenApp &&
    METODOS_DEL_NAVEGADOR.includes(metodo) &&
    pedidas.every((nombre) => ['', ...CABECERAS_DEL_NAVEGADOR].includes(nombre.trim()));
  if (!seAdmite) return fallar(403, 'AccessForbidden');
  return new Response(null, {
    headers: {
      'access-control-allow-origin': origenApp,
      'access-control-allow-methods': METODOS_DEL_NAVEGADOR.join(', '),
      'access-control-allow-headers': CABECERAS_DEL_NAVEGADOR.join(', '),
    },
  });
}

export function crearAlmacenLocal(configuracion: ConfiguracionDeAlmacenamiento, origenApp: string) {
  const objetos = new Map<string, Objeto>();

  async function atender(peticion: Request, url: URL): Promise<Response> {
    if (!url.pathname.startsWith(`/${configuracion.bucket}/`)) return fallar(404, 'NoSuchBucket');
    const rechazo = await comprobarFirma(configuracion, peticion, url);
    if (rechazo !== null) return rechazo;

    if (peticion.method === 'PUT') {
      const tipo = peticion.headers.get('content-type') ?? 'binary/octet-stream';
      objetos.set(url.pathname, { bytes: await peticion.arrayBuffer(), tipo });
      return new Response(null);
    }
    if (peticion.method === 'DELETE') {
      objetos.delete(url.pathname);
      return new Response(null, { status: 204 });
    }
    const objeto = objetos.get(url.pathname);
    if (objeto === undefined) return fallar(404, 'NoSuchKey');
    const disposicion = url.searchParams.get('response-content-disposition');
    return new Response(objeto.bytes, {
      headers: {
        'content-type': objeto.tipo,
        ...(disposicion !== null && { 'content-disposition': disposicion }),
      },
    });
  }

  return async (peticion: Request): Promise<Response> => {
    const url = new URL(peticion.url);
    if (peticion.method === 'OPTIONS') return responderConsultaPrevia(peticion, origenApp);
    const respuesta = await atender(peticion, url);
    if (peticion.headers.get('origin') === origenApp) {
      respuesta.headers.set('access-control-allow-origin', origenApp);
    }
    // Sin la consulta: ahí va la firma.
    const { method: metodo } = peticion;
    console.info(`${metodo} ${respuesta.status} ${url.pathname} (${objetos.size} guardados)`);
    return respuesta;
  };
}

const configuracion = leerAlmacenLocal({
  ALMACEN_PUNTO_DE_ACCESO: 'http://127.0.0.1:9000',
  ...process.env,
});

// Bun levanta el servidor que describe la exportación por defecto, solo si este es el archivo de entrada.
export default configuracion && {
  hostname: ANFITRION,
  port: Number(new URL(configuracion.puntoDeAcceso).port),
  maxRequestBodySize: TAMANO_MAXIMO,
  fetch: crearAlmacenLocal(configuracion, process.env.ORIGEN_APP ?? 'http://localhost:5173'),
};
