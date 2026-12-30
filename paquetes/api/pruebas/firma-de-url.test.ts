import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { firmarUrl, type PeticionAFirmar } from '../src/almacenamiento/firma';

/** Credenciales de ejemplo de la documentación de AWS: no pertenecen a nadie. */
const EJEMPLO = {
  region: 'us-east-1',
  claveDeAcceso: 'AKIAIOSFODNN7EXAMPLE',
  claveSecreta: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};
const FECHA = new Date('2013-05-24T00:00:00.000Z');

/** La misma firma, escrita de nuevo a partir de la URL y sin usar nada del módulo. */
function recalcular(url: string, metodo: string, cabeceras: Record<string, string> = {}): string {
  const { host, pathname, searchParams } = new URL(url);
  const codificar = (texto: string) =>
    [...Buffer.from(texto, 'utf8')]
      .map((byte) => {
        const letra = String.fromCharCode(byte);
        if (/[A-Za-z0-9\-._~]/.test(letra)) return letra;
        return `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
      })
      .join('');
  const consulta = [...searchParams]
    .filter(([nombre]) => nombre !== 'X-Amz-Signature')
    .map(([nombre, valor]) => [codificar(nombre), codificar(valor)] as const)
    .sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map(([nombre, valor]) => `${nombre}=${valor}`)
    .join('&');
  const todas: Record<string, string> = { ...cabeceras, host };
  const firmadas = (searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
  const canonica = [
    metodo,
    pathname,
    consulta,
    ...firmadas.map((nombre) => `${nombre}:${todas[nombre] ?? '(falta)'}`),
    '',
    firmadas.join(';'),
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const fecha = searchParams.get('X-Amz-Date') ?? '';
  const [, dia = '', region = '', servicio = '', cierre = ''] = (
    searchParams.get('X-Amz-Credential') ?? ''
  ).split('/');
  const hmac = (clave: string | Buffer, texto: string) =>
    createHmac('sha256', clave).update(texto).digest();
  const deDia = hmac(`AWS4${EJEMPLO.claveSecreta}`, dia);
  const clave = hmac(hmac(hmac(deDia, region), servicio), cierre);
  const resumen = createHash('sha256').update(canonica).digest('hex');
  const aFirmar = [
    'AWS4-HMAC-SHA256',
    fecha,
    [dia, region, servicio, cierre].join('/'),
    resumen,
  ].join('\n');
  return hmac(clave, aFirmar).toString('hex');
}

const firmaDe = (url: string) => new URL(url).searchParams.get('X-Amz-Signature');

describe('firma de URL con AWS Signature V4', () => {
  it('da la URL del ejemplo público de AWS («Authenticating Requests: Using Query Parameters»)', async () => {
    const url = await firmarUrl(
      EJEMPLO,
      {
        metodo: 'GET',
        origen: 'https://examplebucket.s3.amazonaws.com',
        ruta: '/test.txt',
        segundos: 86_400,
      },
      FECHA,
    );
    expect(url).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z' +
        '&X-Amz-Expires=86400' +
        '&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
    // El recálculo de las demás pruebas también da el valor publicado.
    expect(recalcular(url, 'GET')).toBe(firmaDe(url));
  });

  const PUT: PeticionAFirmar = {
    metodo: 'PUT',
    origen: 'https://s3.wasabisys.com',
    ruta: '/bucket/usuario/objeto',
    cabeceras: { 'content-type': 'audio/mpeg', 'content-length': '1000' },
    segundos: 900,
  };

  it('un PUT firma el tipo y el tamaño, ordenados con el host', async () => {
    const url = await firmarUrl(EJEMPLO, PUT, FECHA);
    expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).toBe(
      'content-length;content-type;host',
    );
    expect(firmaDe(url)).toBe(recalcular(url, 'PUT', PUT.cabeceras));
  });

  it('cambiar el método, el tipo, el tamaño, la ruta o la fecha cambia la firma', async () => {
    const conCabeceras = (cabeceras: Record<string, string>) => ({
      ...PUT,
      cabeceras: { ...PUT.cabeceras, ...cabeceras },
    });
    const variantes = [
      firmarUrl(EJEMPLO, PUT, FECHA),
      firmarUrl(EJEMPLO, { ...PUT, metodo: 'GET' }, FECHA),
      firmarUrl(EJEMPLO, conCabeceras({ 'content-type': 'audio/wav' }), FECHA),
      firmarUrl(EJEMPLO, conCabeceras({ 'content-length': '1001' }), FECHA),
      firmarUrl(EJEMPLO, { ...PUT, ruta: '/bucket/otro/objeto' }, FECHA),
      firmarUrl(EJEMPLO, PUT, new Date(FECHA.getTime() + 1_000)),
    ];
    const firmas = (await Promise.all(variantes)).map(firmaDe);
    expect(new Set(firmas).size).toBe(variantes.length);
  });

  it('codifica la consulta y la ruta como pide la norma, sin codificar las barras', async () => {
    const peticion: PeticionAFirmar = {
      metodo: 'GET',
      origen: 'http://127.0.0.1:9000',
      ruta: "/bucket/ñandú (1)'*!+.mp3",
      consulta: { 'response-content-disposition': `attachment; filename="a b.mp3"; x=~'()*!+/ñ` },
      segundos: 300,
    };
    const url = await firmarUrl(EJEMPLO, peticion, FECHA);
    expect(url).toContain('/bucket/%C3%B1and%C3%BA%20%281%29%27%2A%21%2B.mp3?');
    expect(url).toContain('filename%3D%22a%20b.mp3%22%3B%20x%3D~%27%28%29%2A%21%2B%2F%C3%B1');
    expect(new URL(url).host).toBe('127.0.0.1:9000');
    expect(firmaDe(url)).toBe(recalcular(url, 'GET'));
  });

  it('ordena la consulta por nombre, no por «nombre=valor»', async () => {
    // `-` va antes que `=`: ordenando la cadena entera, `a-b` quedaría primero.
    const consulta = { 'a-b': '2', a: '1' };
    const url = await firmarUrl(EJEMPLO, { ...PUT, metodo: 'GET', cabeceras: {}, consulta }, FECHA);
    expect(url).toMatch(/&a=1&a-b=2&X-Amz-Signature=/);
    expect(firmaDe(url)).toBe(recalcular(url, 'GET'));
  });

  it('la clave secreta no aparece en la URL', async () => {
    const url = await firmarUrl(EJEMPLO, PUT, FECHA);
    expect(url).toContain('X-Amz-Signature=');
    expect(decodeURIComponent(url)).not.toContain(EJEMPLO.claveSecreta);
  });
});
