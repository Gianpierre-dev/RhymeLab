import { describe, expect, it } from 'vitest';
import { crearAlmacenamientoS3 } from '../src/almacenamiento/s3';

const CONFIGURACION = {
  puntoDeAcceso: 'https://s3.wasabisys.com',
  region: 'us-east-1',
  bucket: 'rhymelab-pruebas',
  claveDeAcceso: 'CLAVEDEPRUEBA123',
  claveSecreta: 'secreta-de-pruebas-0123456789',
};
const AHORA = new Date('2027-01-02T03:04:05.678Z');
const CLAVE = 'usuario/objeto';

interface Llamada {
  readonly url: URL;
  readonly metodo: string;
  readonly opciones: RequestInit;
}

/** Almacenamiento real con una red simulada. */
function crear(responder: () => Response | Promise<Response>) {
  const llamadas: Llamada[] = [];
  const pedir = (entrada: string | URL | Request, opciones: RequestInit = {}) => {
    const url = new URL(entrada instanceof Request ? entrada.url : entrada);
    llamadas.push({ url, metodo: opciones.method ?? 'GET', opciones });
    return Promise.resolve().then(responder);
  };
  const reloj = () => AHORA;
  return { llamadas, s3: crearAlmacenamientoS3(CONFIGURACION, { reloj, pedir }) };
}

const respuesta = (status: number, headers: Record<string, string> = {}) => () =>
  new Response(null, { status, headers });

describe('URL para el navegador', () => {
  it('la subida va al objeto, vence en 15 minutos y firma tipo y tamaño', async () => {
    const { s3, llamadas } = crear(respuesta(500));
    const { url, venceEn } = await s3.firmarSubida({ clave: CLAVE, tipo: 'audio/mpeg', bytes: 9 });
    const { origin, pathname, searchParams } = new URL(url);
    expect(`${origin}${pathname}`).toBe(
      'https://s3.wasabisys.com/rhymelab-pruebas/usuario/objeto',
    );
    expect(searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(searchParams.get('X-Amz-Expires')).toBe('900');
    expect(venceEn.getTime() - AHORA.getTime()).toBe(900_000);
    expect(llamadas).toEqual([]);
  });

  it('la descarga vence en 15 minutos y fija la disposición del contenido', async () => {
    const { s3, llamadas } = crear(respuesta(500));
    const disposicion = 'attachment; filename="a.mp3"';
    const { url, venceEn } = await s3.firmarDescarga({ clave: CLAVE, disposicion });
    const { searchParams } = new URL(url);
    expect(searchParams.get('response-content-disposition')).toBe(disposicion);
    expect(searchParams.get('X-Amz-Expires')).toBe('900');
    expect(venceEn.getTime() - AHORA.getTime()).toBe(900_000);
    expect(llamadas).toEqual([]);
  });
});

describe('consultar un objeto', () => {
  it('usa un HEAD firmado y devuelve su tamaño', async () => {
    const { s3, llamadas } = crear(respuesta(200, { 'content-length': '1234' }));
    expect(await s3.consultar(CLAVE)).toEqual({ bytes: 1234 });
    expect(llamadas).toMatchObject([
      { metodo: 'HEAD', url: { pathname: '/rhymelab-pruebas/usuario/objeto' } },
    ]);
    expect(llamadas[0]?.url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(llamadas[0]?.opciones).toMatchObject({ redirect: 'manual' });
    expect(llamadas[0]?.opciones.signal).toBeInstanceOf(AbortSignal);
  });

  it('un 404 significa que no existe', async () => {
    expect(await crear(respuesta(404)).s3.consultar(CLAVE)).toBeNull();
  });

  it.each([
    ['un 403', respuesta(403)],
    ['una redirección', respuesta(307, { location: 'https://otro.test' })],
    ['un 500', respuesta(500)],
    ['una respuesta sin tamaño', respuesta(200)],
    ['un tamaño imposible', respuesta(200, { 'content-length': 'x' })],
  ])('%s es un fallo, no un objeto que falta', async (_nombre, responder) => {
    await expect(crear(responder).s3.consultar(CLAVE)).rejects.toThrow(
      /^el almacenamiento no pudo consultar un objeto/,
    );
  });
});

describe('borrar un objeto', () => {
  it.each([204, 200, 404])('un %i lo da por borrado', async (estado) => {
    const { s3, llamadas } = crear(respuesta(estado));
    await expect(s3.borrar(CLAVE)).resolves.toBeUndefined();
    expect(llamadas).toMatchObject([
      { metodo: 'DELETE', url: { pathname: '/rhymelab-pruebas/usuario/objeto' } },
    ]);
  });

  it.each([403, 307, 500])('un %i es un fallo', async (estado) => {
    await expect(crear(respuesta(estado)).s3.borrar(CLAVE)).rejects.toThrow(
      `el almacenamiento no pudo borrar un objeto: respondió ${estado}`,
    );
  });

  it('descarta el cuerpo de un error para no retener la conexión', async () => {
    const conCuerpo = new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 });
    await expect(crear(() => conCuerpo).s3.borrar(CLAVE)).rejects.toThrow('respondió 403');
    expect(conCuerpo.bodyUsed).toBe(true);
  });
});

it('un fallo de red no arrastra la URL, la clave del objeto ni las credenciales', async () => {
  const { s3, llamadas } = crear(() => {
    throw new TypeError(`fetch failed: ${llamadas[0]?.url.href ?? ''}`, {
      cause: Object.assign(new Error(`connect ${CONFIGURACION.claveSecreta}`), {
        code: 'ECONNREFUSED',
      }),
    });
  });
  const error = await s3.consultar(CLAVE).then(
    () => undefined,
    (fallo: unknown) => fallo,
  );
  if (!(error instanceof Error)) throw new Error('Se esperaba un fallo');
  expect(error.message).toBe('el almacenamiento no pudo consultar un objeto: ECONNREFUSED');
  expect(error.cause).toBeUndefined();
  expect(`${error.stack}`).not.toMatch(/X-Amz|secreta-de-pruebas|usuario\/objeto/);
});
