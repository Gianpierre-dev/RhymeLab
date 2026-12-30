import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { crearEntorno, type Entorno } from './ayudas';

/** Linux, donde corre el servidor, falla así con los nombres largos; Windows dice que no existen. */
vi.mock('node:fs/promises', async (importarOriginal) => {
  const original = await importarOriginal<typeof import('node:fs/promises')>();
  const readFile = (ruta: string) => {
    if (basename(ruta).length <= 255) return original.readFile(ruta);
    const error = Object.assign(new Error('ENAMETOOLONG: name too long'), { code: 'ENAMETOOLONG' });
    return Promise.reject(error);
  };
  return { ...original, readFile };
});

const INDICE = '<!doctype html><title>RhymeLab</title>';
const GUION = 'console.log("hola")';

/** El módulo WebAssembly más pequeño: solo la firma y la versión. */
const MODULO = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

let raiz: string;
let entorno: Entorno;
beforeAll(async () => {
  raiz =await mkdtemp(join(tmpdir(), 'rhymelab-archivos-'));
  const app = join(raiz, 'app');
  await mkdir(join(app, 'assets'), { recursive: true });
  await writeFile(join(raiz, 'secreto.txt'), 'fuera de la app');
  await writeFile(join(app, 'index.html'), INDICE);
  await writeFile(join(app, 'icon.svg'), '<svg/>');
  await writeFile(join(app, 'assets', 'index-a1b2c3.js'), GUION);
  await writeFile(join(app, 'assets', 'index-a1b2c3.js.br'), brotliCompressSync(GUION));
  await writeFile(join(app, 'assets', 'motor-d4e5f6.wasm'), MODULO);
  await writeFile(join(app, 'assets', 'motor-d4e5f6.mjs'), GUION);
  await writeFile(join(app, 'motor.wasm'), MODULO);
  entorno = await crearEntorno({ directorioApp: app });
});
afterAll(async () => {
  await entorno.cerrar();
  await rm(raiz, { recursive: true });
});

describe('archivos de la app', () => {
  it('sirve los archivos con hash en Brotli y con caché inmutable', async () => {
    const respuesta = await entorno.pedir('/assets/index-a1b2c3.js', {
      cabeceras: { 'accept-encoding': 'gzip, br' },
    });
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-encoding')).toBe('br');
    expect(respuesta.headers.get('content-type')).toMatch(/^text\/javascript/);
    expect(respuesta.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(respuesta.headers.get('vary')).toMatch(/Accept-Encoding/i);
    const cuerpo = Buffer.from(await respuesta.arrayBuffer());
    expect(brotliDecompressSync(cuerpo).toString()).toBe(GUION);
  });

  it('sirve el original a quien no acepta Brotli', async () => {
    const respuesta = await entorno.pedir('/assets/index-a1b2c3.js');
    expect(respuesta.headers.get('content-encoding')).toBeNull();
    expect(await respuesta.text()).toBe(GUION);
  });

  it.each(['/', '/letras/123', '/ingreso'])('%s responde con la app, sin caché', async (ruta) => {
    const respuesta = await entorno.pedir(ruta);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toMatch(/^text\/html/);
    expect(respuesta.headers.get('cache-control')).toBe('no-cache');
    expect(await respuesta.text()).toBe(INDICE);

    const etag = respuesta.headers.get('etag') ?? '';
    const otra = await entorno.pedir(ruta, { cabeceras: { 'if-none-match': etag } });
    expect(otra.status).toBe(304);
  });

  it.each(['/assets/motor-d4e5f6.wasm', '/motor.wasm'])('%s se puede compilar', async (ruta) => {
    const respuesta = await entorno.pedir(ruta);
    expect(respuesta.status).toBe(200);
    // `WebAssembly.compileStreaming` exige este tipo exacto, sin parámetros.
    expect(respuesta.headers.get('content-type')).toBe('application/wasm');
    expect(new Uint8Array(await respuesta.arrayBuffer())).toEqual(MODULO);
  });

  it('sirve los módulos .mjs como JavaScript', async () => {
    const respuesta = await entorno.pedir('/assets/motor-d4e5f6.mjs');
    expect(respuesta.headers.get('content-type')).toMatch(/^text\/javascript/);
    expect(await respuesta.text()).toBe(GUION);
  });

  it('las cabeceras de seguridad no bloquean WebAssembly', async () => {
    const { headers } = await entorno.pedir('/');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    const politica = headers.get('content-security-policy');
    if (politica !== null) expect(politica).toContain("'wasm-unsafe-eval'");
  });

  it('una ruta con un carácter nulo no existe', async () => {
    for (const ruta of ['/%00', '/letras/%00', '/a%00.js', '/assets/%00', '/assets/a%00.js']) {
      expect((await entorno.pedir(ruta)).status, ruta).toBe(404);
    }
  });

  it('un nombre más largo de lo que admite el disco no existe, y no se registra como fallo', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const largo = 'a'.repeat(5_000);
    const estados: number[] = [];
    for (const ruta of [`/${largo}`, `/${largo}.js`, `/assets/${largo}.js`, `/letras/${largo}`]) {
      estados.push((await entorno.pedir(ruta)).status);
    }
    // El nombre cabe, pero el de su versión comprimida (`.br`) ya no.
    const justo = `/${'a'.repeat(251)}.js`;
    const cabeceras = { 'accept-encoding': 'br' };
    estados.push((await entorno.pedir(justo, { cabeceras })).status);
    const registrados = espia.mock.calls.length;
    espia.mockRestore();
    expect(estados).toEqual([404, 404, 404, 404, 404]);
    expect(registrados).toBe(0);
  });

  it('un archivo sin hash se revalida', async () => {
    const respuesta = await entorno.pedir('/icon.svg');
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('cache-control')).toBe('no-cache');
  });

  it('un archivo que falta responde 404 y no la página de la app', async () => {
    for (const ruta of ['/assets/index-viejo.js', '/no-esta.png']) {
      const respuesta = await entorno.pedir(ruta);
      expect(respuesta.status, ruta).toBe(404);
      expect(respuesta.headers.get('cache-control') ?? '', ruta).not.toMatch(/immutable/);
    }
  });

  it('no sale de su carpeta', async () => {
    for (const ruta of ['/../secreto.txt', '/%2e%2e/secreto.txt', '/..%2fsecreto.txt', '/..%5csecreto.txt']) {
      const respuesta = await entorno.pedir(ruta);
      expect(await respuesta.text(), ruta).not.toContain('fuera de la app');
    }
  });

  it('no tapa las rutas de la API', async () => {
    expect((await entorno.pedir('/api/sesion')).status).toBe(401);
    const ana = await entorno.registrar();
    const respuesta = await ana.pedir('/api/no-existe');
    expect(respuesta.status).toBe(404);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'no_encontrado' } });
  });
});
