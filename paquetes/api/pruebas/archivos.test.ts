import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearEntorno, type Entorno } from './ayudas';

const INDICE = '<!doctype html><title>RhymeLab</title>';
const GUION = 'console.log("hola")';

let entorno: Entorno;
beforeAll(async () => {
  const raiz = await mkdtemp(join(tmpdir(), 'rhymelab-archivos-'));
  const app = join(raiz, 'app');
  await mkdir(join(app, 'assets'), { recursive: true });
  await writeFile(join(raiz, 'secreto.txt'), 'fuera de la app');
  await writeFile(join(app, 'index.html'), INDICE);
  await writeFile(join(app, 'icon.svg'), '<svg/>');
  await writeFile(join(app, 'assets', 'index-a1b2c3.js'), GUION);
  await writeFile(join(app, 'assets', 'index-a1b2c3.js.br'), brotliCompressSync(GUION));
  entorno = await crearEntorno({ directorioApp: app });
});
afterAll(() => entorno.cerrar());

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
