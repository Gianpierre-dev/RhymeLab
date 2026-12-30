import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { archivo, letra, libreta } from '../src/bd/esquema';
import {
  crearEntorno,
  letraDePrueba,
  ORIGEN,
  subidaDePrueba,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

/** Únicas rutas que responden sin sesión. Ampliar esta lista es una decisión de seguridad. */
const PUBLICAS = [
  'POST /api/registro',
  'POST /api/ingreso',
  'GET /api/letra-compartida',
  // La consulta la plataforma al desplegar. Solo dice si la base contesta.
  'GET /salud',
];
/** Sirven los archivos de la app, que no contienen datos. */
const ARCHIVOS = ['GET /assets/*', 'GET /*'];

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno({ directorioApp: 'carpeta-que-no-existe' });
  ana = await entorno.registrar();
});
afterAll(() => entorno.cerrar());

/** Todo lo registrado, menos lo que se aplica a cualquier método de un prefijo. */
function rutas() {
  const unicas = new Map(
    entorno.app.routes
      .filter(({ method, path }) => !(method === 'ALL' && path.endsWith('*')))
      .map(({ method, path }) => [`${method} ${path}`, { metodo: method, ruta: path }]),
  );
  return [...unicas].map(([nombre, ruta]) => ({ nombre, ...ruta }));
}

describe('rutas sin sesión', () => {
  it('todas responden 401, salvo las públicas', async () => {
    const privadas = rutas().filter(({ nombre }) => ![...PUBLICAS, ...ARCHIVOS].includes(nombre));
    expect(privadas.map(({ nombre }) => nombre).sort()).toEqual([
      'DELETE /api/enlaces/:id',
      'GET /api/biblioteca/archivos/:id/descarga',
      'GET /api/busqueda',
      'GET /api/estadisticas',
      'GET /api/letras/:id/enlaces',
      'GET /api/letras/:id/versiones',
      'GET /api/letras/:id/versiones/:version',
      'GET /api/rimas',
      'GET /api/sesion',
      'GET /api/sincronizacion/:recurso',
      'GET /api/sincronizacion/:recurso/:id',
      'POST /api/biblioteca/subidas',
      'POST /api/biblioteca/subidas/:id/confirmacion',
      'POST /api/letras/:id/enlaces',
      'POST /api/letras/:id/versiones/:version/restauracion',
      'POST /api/salida',
      'POST /api/sincronizacion/:recurso',
    ]);

    for (const { metodo, ruta, nombre } of privadas) {
      const respuesta = await entorno.pedir(ruta.replace(':recurso', 'letras'), {
        metodo,
        cuerpo: metodo === 'GET' ? undefined : {},
      });
      expect(respuesta.status, nombre).toBe(401);
      expect(await respuesta.json(), nombre).toEqual({
        error: { codigo: 'sin_sesion', mensaje: 'Inicia sesión para continuar.' },
      });
    }
  });

  it('las públicas existen', () => {
    expect(rutas().map(({ nombre }) => nombre)).toEqual(expect.arrayContaining(PUBLICAS));
  });

  it('una ruta de la API que no existe tampoco se distingue sin sesión', async () => {
    expect((await entorno.pedir('/api/no-existe')).status).toBe(401);
    const conSesion = await ana.pedir('/api/no-existe');
    expect(conSesion.status).toBe(404);
    expect(await conSesion.json()).toMatchObject({ error: { codigo: 'no_encontrado' } });
  });

  it('variantes de la ruta no saltan la sesión', async () => {
    const deLaPublica = ['/api/letra-compartida/', '/api/letra-compartida/../sesion'];
    for (const ruta of ['/API/sesion', '/api//sesion', '/api/sesion/', '/api/%73esion', ...deLaPublica]) {
      expect((await entorno.pedir(ruta)).status, ruta).not.toBe(200);
    }
  });
});

describe('origen de las peticiones', () => {
  const cuerpo = {
    cambios: [
      {
        idCambio: crypto.randomUUID(),
        id: crypto.randomUUID(),
        versionConocida: 0,
        eliminado: false,
        datos: { nombre: 'Ajena', pronunciaciones: [] },
      },
    ],
  };

  it.each([['https://malo.test'], ['null'], ['']])(
    'rechaza una escritura con cookie desde el origen «%s»',
    async (origin) => {
      const respuesta = await ana.pedir('/api/sincronizacion/libretas', {
        metodo: 'POST',
        cuerpo,
        cabeceras: { origin },
      });
      expect(respuesta.status).toBe(403);
      expect(await respuesta.json()).toMatchObject({ error: { codigo: 'origen_no_permitido' } });
      expect(await entorno.bd.$count(libreta)).toBe(0);
    },
  );

  it.each(['/api/biblioteca/subidas', `/api/biblioteca/subidas/${randomUUID()}/confirmacion`])(
    'rechaza un POST con cookie a %s desde otro origen',
    async (ruta) => {
      const respuesta = await ana.pedir(ruta, {
        metodo: 'POST',
        cuerpo: subidaDePrueba(),
        cabeceras: { origin: 'https://malo.test' },
      });
      expect(respuesta.status).toBe(403);
      expect(await entorno.bd.$count(archivo)).toBe(0);
    },
  );

  it('CORS solo se abre para el origen configurado', async () => {
    const propio = await ana.pedir('/api/sesion');
    expect(propio.headers.get('access-control-allow-origin')).toBe(ORIGEN);
    expect(propio.headers.get('access-control-allow-credentials')).toBe('true');

    const ajeno = await ana.pedir('/api/sesion', { cabeceras: { origin: 'https://malo.test' } });
    expect(ajeno.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('las respuestas de la API no se guardan en caché', async () => {
    expect((await ana.pedir('/api/sesion')).headers.get('cache-control')).toBe('no-store');
  });
});

describe('fallos inesperados', () => {
  it('responden 500 sin detalles, no registran la letra y deshacen lo guardado', async () => {
    const roto = await crearEntorno();
    const usuario = await roto.registrar();
    const libretaId = await usuario.crearLibreta();
    await roto.bd.execute(sql`alter table letra_version drop column titulo`);
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});

    const respuesta = await usuario.enviarCrudo('letras', {
      cambios: [
        {
          idCambio: randomUUID(),
          id: randomUUID(),
          versionConocida: 0,
          eliminado: false,
          datos: letraDePrueba(libretaId, { texto: 'verso privado' }),
        },
      ],
    });
    const registrado = espia.mock.calls.flat().map(String).join('\n');
    espia.mockRestore();

    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({
      error: {
        codigo: 'error_interno',
        mensaje: 'Algo falló en el servidor. Vuelve a intentarlo.',
      },
    });
    expect(registrado).toContain('letra_version');
    expect(registrado).not.toContain('verso privado');
    expect(await roto.bd.$count(letra)).toBe(0);
    await roto.cerrar();
  });
});

describe('cuerpo de las peticiones', () => {
  const enviar = (body: string, tipo: string, ruta = '/api/sincronizacion/libretas') =>
    entorno.app.request(ruta, {
      method: 'POST',
      headers: { origin: ORIGEN, cookie: ana.cookie, 'content-type': tipo },
      body,
    });

  it('rechaza un JSON mal formado', async () => {
    const respuesta = await enviar('{', 'application/json');
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'json_invalido' } });
  });

  it('rechaza lo que no es JSON', async () => {
    const respuesta = await enviar('a=1', 'application/x-www-form-urlencoded');
    expect(respuesta.status).toBe(415);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'tipo_de_contenido_invalido' } });
  });

  it.each([
    ['/api/sincronizacion/libretas', 3_000_000],
    ['/api/ingreso', 20_000],
  ])('limita el tamaño en %s', async (ruta, bytes) => {
    const respuesta = await enviar(JSON.stringify('a'.repeat(bytes)), 'application/json', ruta);
    expect(respuesta.status).toBe(413);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'cuerpo_demasiado_grande' } });
  });
});
