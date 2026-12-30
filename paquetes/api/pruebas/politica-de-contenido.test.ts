import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearEntorno, type Entorno } from './ayudas';

const ALMACEN = 'https://s3.us-east-1.wasabisys.com';

/** Cada directiva de la política, con sus fuentes en el orden en que llegan. */
async function leerPolitica(entorno: Entorno, ruta: string): Promise<Map<string, string[]>> {
  const { headers } = await entorno.pedir(ruta);
  const directivas = (headers.get('content-security-policy') ?? '')
    .split(';')
    .map((directiva) => directiva.trim().split(/\s+/))
    .filter(([nombre]) => nombre !== undefined && nombre !== '');
  return new Map(directivas.map(([nombre = '', ...fuentes]) => [nombre, fuentes]));
}

describe('política de seguridad de contenido', () => {
  let conAlmacen: Entorno;
  let sinAlmacen: Entorno;
  beforeAll(async () => {
    conAlmacen = await crearEntorno({}, { origenDelAlmacenamiento: ALMACEN });
    sinAlmacen = await crearEntorno();
  });
  afterAll(async () => {
    await conAlmacen.cerrar();
    await sinAlmacen.cerrar();
  });

  it('solo ejecuta código propio, y permite compilar WebAssembly', async () => {
    const politica = await leerPolitica(conAlmacen, '/api/sesion');
    expect(politica.get('default-src')).toEqual(["'self'"]);
    expect(politica.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(politica.get('worker-src')).toEqual(["'self'"]);
    expect(politica.get('object-src')).toEqual(["'none'"]);
  });

  it('el navegador solo se conecta con la aplicación y con el almacenamiento', async () => {
    const politica = await leerPolitica(conAlmacen, '/api/sesion');
    expect(politica.get('connect-src')).toEqual(["'self'", ALMACEN]);
  });

  it('sin almacenamiento, solo se conecta con la aplicación', async () => {
    const politica = await leerPolitica(sinAlmacen, '/api/sesion');
    expect(politica.get('connect-src')).toEqual(["'self'"]);
  });

  it('admite los estilos que escribe el editor y las tomas que viven en memoria', async () => {
    const politica = await leerPolitica(conAlmacen, '/api/sesion');
    expect(politica.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(politica.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
    expect(politica.get('media-src')).toEqual(["'self'", 'blob:']);
    expect(politica.get('font-src')).toEqual(["'self'"]);
  });

  it('no deja incrustar la aplicación en otro sitio ni enviar formularios fuera', async () => {
    const politica = await leerPolitica(conAlmacen, '/api/sesion');
    expect(politica.get('frame-ancestors')).toEqual(["'self'"]);
    expect(politica.get('form-action')).toEqual(["'self'"]);
    expect(politica.get('base-uri')).toEqual(["'self'"]);
  });
});
