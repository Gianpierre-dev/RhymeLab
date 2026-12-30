import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { firmarUrl, type PeticionAFirmar } from '../../src/almacenamiento/firma';
import { crearAlmacenamientoS3 } from '../../src/almacenamiento/s3';
import { disposicionDeDescarga, sanearNombre } from '../../src/biblioteca/nombre-de-archivo';

const CREDENCIALES = {
  region: 'eu-central-1',
  claveDeAcceso: 'CLAVE-DE_PRUEBA',
  claveSecreta: 'secreta/con+signos=0123456789',
};
const AHORA = new Date('2027-02-28T23:59:59.999Z');
const FECHA = '20270228T235959Z';
const ALCANCE = '20270228/eu-central-1/s3/aws4_request';

const hmac = (clave: string | Buffer, texto: string) =>
  createHmac('sha256', clave).update(texto, 'utf8').digest();

/** Codificación de la norma, byte a byte, sin `encodeURIComponent`. */
function codificar(texto: string): string {
  return [...Buffer.from(texto, 'utf8')]
    .map((byte) => {
      const signo = String.fromCharCode(byte);
      if (/[A-Za-z0-9\-._~]/.test(signo)) return signo;
      return `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
    })
    .join('');
}

/** Recalcula la firma como el servidor: desde la URL recibida y las cabeceras que llegan. */
function firmaEsperada(metodo: string, url: string, cabeceras: Record<string, string>): string {
  const [base = '', consulta = ''] = url.split('?');
  const { host } = new URL(url);
  const ruta = decodeURIComponent(base.slice(base.indexOf(host) + host.length));
  const pares = consulta
    .split('&')
    .map((par) => par.split('=').map(decodeURIComponent) as [string, string])
    .filter(([nombre]) => nombre !== 'X-Amz-Signature')
    .map(([nombre, valor]) => [codificar(nombre), codificar(valor)] as const)
    .sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const todas: Record<string, string> = { ...cabeceras, host };
  const nombres = (new URL(url).searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
  const canonica = [
    metodo,
    ruta.split('/').map(codificar).join('/'),
    pares.map(([nombre, valor]) => `${nombre}=${valor}`).join('&'),
    ...nombres.map((nombre) => `${nombre}:${todas[nombre] ?? ''}`),
    '',
    nombres.join(';'),
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const resumen = createHash('sha256').update(canonica, 'utf8').digest('hex');
  const aFirmar = ['AWS4-HMAC-SHA256', FECHA, ALCANCE, resumen].join('\n');
  let clave = hmac(`AWS4${CREDENCIALES.claveSecreta}`, '20270228');
  for (const parte of ['eu-central-1', 's3', 'aws4_request']) clave = hmac(clave, parte);
  return hmac(clave, aFirmar).toString('hex');
}

const firmaDe = (url: string) => new URL(url).searchParams.get('X-Amz-Signature');
const firmar = (cambios: Partial<PeticionAFirmar>) =>
  firmarUrl(
    CREDENCIALES,
    { metodo: 'GET', origen: 'https://s3.test', ruta: '/b/o', segundos: 60, ...cambios },
    AHORA,
  );

describe('firma recalculada de forma independiente', () => {
  it.each([
    '/b/con espacio',
    '/b/a+b',
    '/b/100%25 %',
    '/b/x//y/',
    '/b/canción ñ 日本 🎤',
    "/b/!'()*;:@&=$,?#[]~_-.",
  ])('ruta %s', async (ruta) => {
    const url = await firmar({ ruta });
    expect(firmaDe(url)).toBe(firmaEsperada('GET', url, {}));
    expect(decodeURIComponent(new URL(url).pathname)).toBe(ruta);
  });

  it.each(['https://s3.test:9443', 'http://127.0.0.1:9000', 'https://cubo.s3.test'])(
    'origen %s: firma el anfitrión con su puerto',
    async (origen) => {
      const url = await firmar({ origen });
      expect(firmaDe(url)).toBe(firmaEsperada('GET', url, {}));
    },
  );

  it.each(['mi beat.mp3', `"; x="y`, 'canción 🎤+%&=.mp3', "l'été (1)*!.mp3", 'a\r\nset-cookie: x'])(
    'disposición con el nombre %j',
    async (nombre) => {
      const disposicion = disposicionDeDescarga(sanearNombre(nombre, 'audio/mpeg'));
      expect(disposicion).toMatch(/^attachment; filename="[\w .()'-]+"; filename\*=UTF-8''[\w.~%-]+$/);
      const url = await firmar({ consulta: { 'response-content-disposition': disposicion } });
      expect(firmaDe(url)).toBe(firmaEsperada('GET', url, {}));
      expect(new URL(url).searchParams.get('response-content-disposition')).toBe(disposicion);
    },
  );
});

describe('qué garantiza la URL de subida', () => {
  const s3 = crearAlmacenamientoS3(
    { ...CREDENCIALES, puntoDeAcceso: 'https://s3.test', bucket: 'cubo' },
    { reloj: () => AHORA },
  );

  it('la firma solo coincide con el mismo método, tipo y tamaño', async () => {
    const { url } = await s3.firmarSubida({ clave: 'u/o', tipo: 'audio/wav', bytes: 1_000 });
    const con = (metodo: string, tipo: string, bytes: string) =>
      firmaEsperada(metodo, url, { 'content-type': tipo, 'content-length': bytes });
    expect(firmaDe(url)).toBe(con('PUT', 'audio/wav', '1000'));
    expect(firmaDe(url)).not.toBe(con('PUT', 'audio/wav', '1001'));
    expect(firmaDe(url)).not.toBe(con('PUT', 'text/html', '1000'));
    expect(firmaDe(url)).not.toBe(con('GET', 'audio/wav', '1000'));
    expect(url).not.toContain(CREDENCIALES.claveSecreta);
    expect(url).not.toContain(encodeURIComponent(CREDENCIALES.claveSecreta));
  });
});

describe('nombres hostiles', () => {
  it.each([
    ['../../etc/passwd', 'passwd.mp3'],
    ['C:\\musica\\tema.MP3', 'tema.MP3'],
    ['..', 'audio.mp3'],
    ['', 'audio.mp3'],
    ['   ', 'audio.mp3'],
    ['/', 'audio.mp3'],
    ['.mp3', 'mp3.mp3'],
    ['tema.exe', 'tema.exe.mp3'],
    ['tema\u202E3pm.exe', 'tema3pm.exe.mp3'],
    ['a\0b\r\nc.mp3', 'abc.mp3'],
    ['\uD83D\u200B\uDE00.mp3', 'mp3.mp3'],
  ])('%j queda como %j', (nombre, esperado) => {
    expect(sanearNombre(nombre, 'audio/mpeg')).toBe(esperado);
  });

  it('uno larguísimo de emojis se corta sin partirlos', () => {
    const nombre = sanearNombre('🎤'.repeat(127), 'audio/wav');
    expect([...nombre]).toHaveLength(120);
    expect(() => disposicionDeDescarga(nombre)).not.toThrow();
  });
});
