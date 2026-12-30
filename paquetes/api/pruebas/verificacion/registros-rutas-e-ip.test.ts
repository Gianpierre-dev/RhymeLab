import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { claveDeIp } from '../../src/autenticacion/direccion-ip';
import { registrarFallo } from '../../src/http/registro-de-fallos';
import { crearEntorno, type Entorno } from '../ayudas';

const SECRETO = 'Zk3vQ9xLr7TbWm2NpYs8HcJd5FgAeUi4';
const TROZOS = Array.from({ length: SECRETO.length - 5 }, (_, i) => SECRETO.slice(i, i + 6));

function registrar(error: unknown, peticion = 'GET /api/sesion') {
  const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
  const inicio = performance.now();
  registrarFallo(error, peticion);
  const duracion = performance.now() - inicio;
  const escrito = espia.mock.calls.flat().map(String).join('\n');
  espia.mockRestore();
  return { duracion, escrito };
}

const sinSecreto = (escrito: string) => TROZOS.every((trozo) => !escrito.includes(trozo));

describe('saneado: secretos alrededor del corte', () => {
  // Se ocultan en pocas letras, así que lo que rodea al carácter 2000 llega a la salida.
  const RELLENOS = { opaco: 'a1'.repeat(1_000), email: `${'q'.repeat(200)}@prueba.test ` };

  it.each(['', '"', '=', '(', ':', ',', '.', "'", '\n', '\u00A0'])(
    'con el separador %j no se escribe ningún trozo',
    (separador) => {
      for (let posicion = 1_955; posicion <= 2_005; posicion += 1) {
        for (const relleno of [
          `Falló ${RELLENOS.opaco}`.slice(0, posicion - 1),
          `Falló ${RELLENOS.email.repeat(12)}`.slice(0, posicion - 1),
        ]) {
          for (const cola of ['', ' fin', `${separador} ${'z '.repeat(500)}`]) {
            const { escrito } = registrar(new Error(`${relleno} ${separador}${SECRETO}${cola}`));
            expect(sinSecreto(escrito), `${posicion} ${escrito}`).toBe(true);
          }
        }
      }
    },
  );

  it('los parámetros de la consulta no aparecen aunque empiecen cerca del corte', () => {
    for (let posicion = 1_980; posicion <= 2_005; posicion += 1) {
      const mensaje = `Failed query: ${'a1'.repeat(1_100).slice(0, posicion - 15)}\nparams: verso privado`;
      expect(registrar(new Error(mensaje)).escrito).not.toContain('verso');
    }
  });

  it('en la petición y en cada causa', () => {
    const raiz = new Error(`token ${SECRETO}`);
    const fuera = new Error(`Bearer ${SECRETO}.${SECRETO}`, { cause: raiz });
    const { escrito } = registrar(fuera, `GET /api/x/${SECRETO}/${'a1'.repeat(5_000)}`);
    expect(sinSecreto(escrito)).toBe(true);
    expect(sinSecreto(registrar(fuera, `GET /api/x/${SECRETO}`).escrito)).toBe(true);
  });
});

describe('saneado: costo con 200 000 caracteres', () => {
  it.each([
    'a1', '@', '%', 'a', '/a', '/a-', 'a@a', ' ', '\n', '\t', 'params:', '\u0000', '😀', ' at :1:1', '\n at x:1:1',
  ])('repetir %j', (trozo) => {
    const texto = trozo.repeat(Math.ceil(200_000 / trozo.length));
    const cadena = new Error(texto, { cause: new Error(texto, { cause: new Error(texto) }) });
    registrar(cadena, texto);
    const { duracion, escrito } = registrar(cadena, texto);
    expect(duracion).toBeLessThan(150);
    expect(escrito.length).toBeLessThan(10_000);
  });

  it('un tramo analizable entero de 2000 caracteres', () => {
    for (const trozo of ['a', '1', '/a', 'a-', '@', 'a@']) {
      const texto = trozo.repeat(2_000).slice(0, 2_000);
      registrar(new Error(texto), texto);
      expect(registrar(new Error(texto), texto).duracion, trozo).toBeLessThan(100);
    }
  });
});

describe('IPv6 por /56', () => {
  it('agrupa el /56 y separa los vecinos, en cualquier forma escrita', () => {
    const clave = claveDeIp('2001:db8:1:ab00::');
    for (const ip of ['2001:db8:1:abff:ffff:ffff:ffff:ffff', '2001:0DB8:0001:AB12::9', '2001:db8:1:ab::1']) {
      const esperada = ip === '2001:db8:1:ab::1' ? claveDeIp('2001:db8:1:0::') : clave;
      expect(claveDeIp(ip), ip).toBe(esperada);
    }
    for (const ip of ['2001:db8:1:ac00::', '2001:db8:1:aaff::1', '2001:db8:2:ab00::', '2001:db9:1:ab00::']) {
      expect(claveDeIp(ip), ip).not.toBe(clave);
    }
    expect(claveDeIp('2001:db8::1')).toBe(claveDeIp('2001:db8:0:0:5::'));
  });

  it('IPv4 y sus formas mapeadas no cambian', () => {
    expect(claveDeIp('203.0.113.7')).toBe('203.0.113.7');
    expect(claveDeIp('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(claveDeIp('::FFFF:203.0.113.7')).toBe('203.0.113.7');
    expect(claveDeIp('203.0.113.8')).not.toBe(claveDeIp('203.0.113.7'));
  });
});

describe('archivos estáticos', () => {
  let entorno: Entorno;
  beforeAll(async () => {
    const raiz = await mkdtemp(join(tmpdir(), 'rhymelab-verificacion-'));
    const app = join(raiz, 'app');
    await mkdir(join(app, 'assets'), { recursive: true });
    await writeFile(join(raiz, 'secreto.txt'), 'fuera de la app');
    await writeFile(join(app, 'index.html'), 'INDICE');
    entorno = await crearEntorno({ directorioApp: app });
  });
  afterAll(() => entorno.cerrar());

  it('ninguna ruta rara sale de la carpeta ni da 500', async () => {
    const n = encodeURIComponent('ñ');
    const rutas = [
      '/%252e%252e/secreto.txt',
      '/..%252fsecreto.txt',
      '/..%255csecreto.txt',
      '/..%5c..%5csecreto.txt',
      '/assets/..%2f..%2fsecreto.txt',
      '/assets/..%5c..%5csecreto.txt',
      `/${'a/'.repeat(500)}..%2f..%2fsecreto.txt`,
      `/${'..%2f'.repeat(300)}secreto.txt`,
      '//secreto.txt',
      '/%ff',
      '/%',
      '/%ff%00',
      '/a:b',
      '/assets',
      '/assets/',
      '/index.html/x',
      '/index.html/x.js',
      `/${n.repeat(128)}`,
      `/%ff${n.repeat(300)}`,
      `/${'a/'.repeat(600)}`,
      `/assets/${'a/'.repeat(5_000)}x.js`,
    ];
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const variantes: Record<string, string>[] = [{}, { 'accept-encoding': 'br, gzip, zstd' }];
    for (const ruta of rutas) {
      for (const cabeceras of variantes) {
        const respuesta = await entorno.pedir(ruta, { cabeceras });
        expect([200, 404], `${ruta.slice(0, 60)} ${respuesta.status}`).toContain(respuesta.status);
        expect(await respuesta.text(), ruta.slice(0, 60)).not.toContain('fuera de la app');
      }
    }
    expect(espia).not.toHaveBeenCalled();
    espia.mockRestore();
  });

  it('el tope no afecta a las rutas normales de la app: 255 bytes sí, 256 no', async () => {
    const n = encodeURIComponent('ñ');
    expect((await entorno.pedir(`/${'a'.repeat(255)}`)).status).toBe(200);
    expect((await entorno.pedir(`/${'a'.repeat(256)}`)).status).toBe(404);
    expect((await entorno.pedir(`/${n.repeat(127)}`)).status).toBe(200);
    expect((await entorno.pedir(`/${n.repeat(128)}`)).status).toBe(404);
  });
});

describe('observaciones sobre el saneado', () => {
  it('un email codificado en la ruta no se escribe', () => {
    expect(registrar(new Error('x'), 'GET /api/x/ana%40prueba.test').escrito).not.toContain('ana%40');
  });

  it('un token de 32 letras sin ningún dígito no se escribe', () => {
    const soloLetras = 'ZkavQbxLrcTbWmdNpYseHcJdfFgAeUig';
    expect(registrar(new Error(`sesión ${soloLetras}`)).escrito).not.toContain(soloLetras);
  });

  it('un resumen en mayúsculas con dígitos no se escribe', () => {
    const resumen = 'A3F09C1D77E2B4A6C8D0E1F2A3B4C5D6';
    expect(registrar(new Error(`firma ${resumen}`)).escrito).not.toContain(resumen);
  });
});
