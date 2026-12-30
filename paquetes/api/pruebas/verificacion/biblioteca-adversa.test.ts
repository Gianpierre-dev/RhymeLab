import { randomUUID } from 'node:crypto';
import { CUOTAS, LIMITES, type Recurso } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearAlmacenamientoS3 } from '../../src/almacenamiento/s3';
import { crearAplicacion } from '../../src/aplicacion';
import { archivo, pista, toma, usuario as tablaUsuario } from '../../src/bd/esquema';
import { leerConfiguracion } from '../../src/configuracion';
import {
  confirmar,
  crearEntorno,
  MINUTO,
  ORIGEN,
  pedirSubida,
  pistaDePrueba,
  subidaDePrueba,
  subirArchivo,
  tomaDePrueba,
  type Entorno,
  type UsuarioDePrueba,
} from '../ayudas';

const HORA = 60 * MINUTO;
const MAXIMO = LIMITES.bytesPorArchivo;

let entorno: Entorno;
let ana: UsuarioDePrueba;
let beto: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar('Ana');
  beto = await entorno.registrar('Beto');
});
afterEach(() => {
  entorno.almacenamiento.caido = false;
  vi.restoreAllMocks();
});

const pedir = (cambios: Record<string, unknown>, quien = ana) =>
  quien.pedir('/api/biblioteca/subidas', { metodo: 'POST', cuerpo: subidaDePrueba(cambios) });
const descargar = (id: string, quien = ana) =>
  quien.pedir(`/api/biblioteca/archivos/${id}/descarga`);
const filasDe = (quien: UsuarioDePrueba) =>
  entorno.bd.select().from(archivo).where(eq(archivo.usuarioId, quien.id));
const eliminar = (recurso: Recurso, id: string, versionConocida: number) =>
  ana.enviar(recurso, { id, versionConocida, eliminado: true });

function objetosDe(quien: UsuarioDePrueba) {
  return [...entorno.almacenamiento.objetos].filter(([clave]) => clave.startsWith(`${quien.id}/`));
}
const bytesGuardados = (quien: UsuarioDePrueba) =>
  objetosDe(quien).reduce((total, [, { bytes }]) => total + bytes, 0);

async function crearPista(archivoId: string) {
  const id = randomUUID();
  await ana.enviar('pistas', { id, versionConocida: 0, datos: pistaDePrueba(archivoId) });
  return id;
}

async function crearToma(letraId: string) {
  const id = randomUUID();
  const datos = tomaDePrueba(letraId, await subirArchivo(entorno, ana, 'toma'));
  expect(await ana.enviar('tomas', { id, versionConocida: 0, datos })).toMatchObject({
    estado: 'aplicado',
  });
  return id;
}

describe('S3: el espacio guardado de verdad no pasa de 2 GB', () => {
  it('descartando reservas y subiendo después con sus URL todavía vigentes', async () => {
    const urls: string[] = [];
    for (let i = 0; i < 45; i++) {
      const respuesta = await pedir({ bytes: MAXIMO });
      // Descartarlas no deja pedir más: siguen contando mientras su URL sirva.
      expect(respuesta.status).toBe(i < CUOTAS.subidasEnCurso ? 201 : 409);
      if (respuesta.status !== 201) continue;
      const { archivoId, url } = (await respuesta.json()) as { archivoId: string; url: string };
      urls.push(url);
      // Sin objeto: descarta la reserva, pero la URL sigue sirviendo.
      expect((await confirmar(ana, archivoId)).status).toBe(409);
    }
    expect(urls).toHaveLength(CUOTAS.subidasEnCurso);
    for (const url of urls) entorno.almacenamiento.poner(url, 'audio/mpeg', MAXIMO);
    expect(bytesGuardados(ana)).toBeLessThanOrEqual(CUOTAS.bytesPorUsuario);
  });
});

describe('objetos que reaparecen tras eliminar su registro', () => {
  it('se borran al volver el usuario pasada la hora, de a diez por petición', async () => {
    const urls: string[] = [];
    const pistas: string[] = [];
    // Las confirmadas no gastan el tope de subidas en curso: así llegan a ser doce.
    for (let i = 0; i < 12; i++) {
      const { archivoId, url } = await pedirSubida(ana);
      urls.push(url);
      entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
      await confirmar(ana, archivoId);
      pistas.push(await crearPista(archivoId));
    }
    for (const id of pistas) await eliminar('pistas', id, 1);
    expect(objetosDe(ana)).toHaveLength(0);
    for (const url of urls) entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    expect(objetosDe(ana)).toHaveLength(12);
    entorno.reloj.avanzar(HORA);
    // Otra persona no los limpia.
    await pedirSubida(beto);
    expect(objetosDe(ana)).toHaveLength(12);
    await pedirSubida(ana);
    expect(objetosDe(ana)).toHaveLength(2);
    await pedirSubida(ana);
    expect(objetosDe(ana)).toHaveLength(0);
  });
});

describe('tamaños y confirmaciones', () => {
  it.each([-1, '1000', null, 1e300, Number.MAX_SAFE_INTEGER, 0.1, [1]])(
    'bytes %j responde 400 y no reserva',
    async (bytes) => {
      expect((await pedir({ bytes })).status).toBe(400);
      expect(await filasDe(ana)).toEqual([]);
    },
  );

  it('un objeto mayor que lo declarado se descarta y su espacio no se cuenta', async () => {
    const { archivoId } = await pedirSubida(ana);
    entorno.almacenamiento.objetos.set(`${ana.id}/${archivoId}`, { bytes: 9e9, tipo: 'audio/mpeg' });
    expect((await confirmar(ana, archivoId)).status).toBe(409);
    expect(objetosDe(ana)).toEqual([]);
    expect((await confirmar(ana, archivoId)).status).toBe(404);
  });

  it('dos confirmaciones simultáneas dan lo mismo y cuentan una vez', async () => {
    const { archivoId, url } = await pedirSubida(ana);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    const respuestas = await Promise.all([confirmar(ana, archivoId), confirmar(ana, archivoId)]);
    expect(respuestas.map(({ status }) => status)).toEqual([200, 200]);
    expect(await respuestas[0]?.json()).toEqual(await respuestas[1]?.json());
    expect(await filasDe(ana)).toHaveLength(1);
  });

  it('números extremos de una pista no rompen el servidor', async () => {
    const archivoId = await subirArchivo(entorno, ana, 'pista');
    const datos = pistaDePrueba(archivoId, { bpm: 5e-324, duracionSegundos: 1e-300, primerTiempo: -0 });
    const cambio = { idCambio: randomUUID(), id: randomUUID(), versionConocida: 0, eliminado: false };
    const { status } = await ana.enviarCrudo('pistas', { cambios: [{ ...cambio, datos }] });
    expect([200, 400]).toContain(status);
  });
});

describe('aislamiento', () => {
  it('lo ajeno y lo inexistente responden igual', async () => {
    const reservado = await pedirSubida(beto);
    const confirmado = await subirArchivo(entorno, beto, 'pista');
    const leer = async (respuesta: Response) => [respuesta.status, await respuesta.text()];
    const nada = randomUUID();
    for (const ajeno of [reservado.archivoId, confirmado, confirmado.toUpperCase()]) {
      expect(await leer(await descargar(ajeno))).toEqual(await leer(await descargar(nada)));
      expect(await leer(await confirmar(ana, ajeno))).toEqual(await leer(await confirmar(ana, nada)));
    }
    const letraDeBeto = await beto.crearLetra();
    const propio = await subirArchivo(entorno, ana, 'toma');
    const resultados = [];
    for (const letraId of [letraDeBeto, randomUUID()]) {
      const datos = tomaDePrueba(letraId, propio);
      const { estado, ...resto } = await ana.enviar('tomas', { id: nada, versionConocida: 0, datos });
      resultados.push({ estado, ...resto, idCambio: '' });
    }
    expect(resultados[0]).toEqual(resultados[1]);
    expect((await descargar(confirmado, beto)).status).toBe(200);
    expect(objetosDe(beto)).toHaveLength(1);
  });

  it('usar o eliminar el id de una pista ajena no toca la ajena', async () => {
    const archivoId = await subirArchivo(entorno, beto, 'pista');
    const id = randomUUID();
    await beto.enviar('pistas', { id, versionConocida: 0, datos: pistaDePrueba(archivoId) });
    expect(await eliminar('pistas', id, 1)).toMatchObject({ estado: 'inexistente' });
    const propio = await subirArchivo(entorno, ana, 'pista');
    const mia = { id, versionConocida: 0, datos: pistaDePrueba(propio) };
    expect(await ana.enviar('pistas', mia)).toMatchObject({ estado: 'aplicado' });
    await eliminar('pistas', id, 1);
    expect((await beto.traer('pistas')).registros).toMatchObject([{ id, datos: { archivoId } }]);
    expect((await descargar(archivoId, beto)).status).toBe(200);
  });

  it('las rutas nuevas exigen sesión, y los POST el origen de la app', async () => {
    const id = randomUUID();
    const rutas = [
      ['POST', '/api/biblioteca/subidas'],
      ['POST', `/api/biblioteca/subidas/${id}/confirmacion`],
      ['GET', `/api/biblioteca/archivos/${id}/descarga`],
    ] as const;
    for (const [metodo, ruta] of rutas) {
      const cuerpo = metodo === 'POST' ? subidaDePrueba() : undefined;
      expect((await entorno.pedir(ruta, { metodo, cuerpo })).status).toBe(401);
      if (metodo === 'GET') continue;
      const cabeceras = { origin: 'https://otro.test' };
      expect((await ana.pedir(ruta, { metodo, cuerpo, cabeceras })).status).toBe(403);
    }
  });
});

describe('borrados en cascada', () => {
  it('eliminar la libreta libera el espacio; recuperar la letra no deja tomas colgando', async () => {
    const libretaId = await ana.crearLibreta();
    const letras = [await ana.crearLetra({ libretaId }), await ana.crearLetra({ libretaId })];
    for (const letraId of letras) await crearToma(letraId);
    const { cursor } = await ana.traer('letras');
    await eliminar('libretas', libretaId, 1);
    expect(objetosDe(ana)).toEqual([]);
    expect((await filasDe(ana)).every(({ borrarDesde }) => borrarDesde !== null)).toBe(true);
    const { registros } = await ana.traer('letras', `?desde=${cursor}`);
    expect(registros.map(({ id }) => id)).toEqual(letras);
    expect(registros.every(({ version, eliminado }) => version === 2 && eliminado)).toBe(true);
    const filas = await entorno.bd.select().from(toma).where(eq(toma.usuarioId, ana.id));
    expect(new Set(filas.map(({ cambio }) => cambio)).size).toBe(2);
    expect(filas.every(({ archivoId, eliminadoEn }) => archivoId === null && eliminadoEn)).toBeTruthy();
    entorno.reloj.avanzar(HORA);
    await pedirSubida(ana);
    expect(await filasDe(ana)).toHaveLength(1);
  });

  it('borrar un usuario deja la base coherente, pero sus objetos quedan en el almacenamiento', async () => {
    await crearPista(await subirArchivo(entorno, ana, 'pista'));
    await crearToma(await ana.crearLetra());
    await entorno.bd.delete(tablaUsuario).where(eq(tablaUsuario.id, ana.id));
    expect(await filasDe(ana)).toEqual([]);
    expect(await entorno.bd.$count(pista, eq(pista.usuarioId, ana.id))).toBe(0);
    expect(await entorno.bd.$count(toma, eq(toma.usuarioId, ana.id))).toBe(0);
    expect(objetosDe(ana)).toHaveLength(2);
  });
});

describe('secretos', () => {
  const SECRETA = 'claveMuySecreta0123456789abcdef';
  const FALLOS: Record<string, (url: string) => Response> = {
    'error de red que repite la URL': (url) => {
      throw new TypeError(`fetch failed ${url} ${SECRETA}`);
    },
    'tiempo agotado': (url) => {
      throw new DOMException(`se agotó ${url}`, 'TimeoutError');
    },
    'un 403 que repite la URL': (url) => new Response(null, { status: 403, statusText: url }),
    'sin tamaño': () => new Response(null, { status: 200 }),
  };

  it.each(Object.entries(FALLOS))('%s: ni registro ni respuesta los llevan', async (_n, responder) => {
    const urls: string[] = [];
    const almacenamiento = crearAlmacenamientoS3(
      {
        puntoDeAcceso: 'https://s3.test',
        region: 'us-east-1',
        bucket: 'cubo',
        claveDeAcceso: 'ACCESO123',
        claveSecreta: SECRETA,
      },
      {
        reloj: entorno.reloj.leer,
        pedir: ((url: string) => {
          urls.push(url);
          return Promise.resolve().then(() => responder(url));
        }) as typeof fetch,
      },
    );
    const app = crearAplicacion({
      bd: entorno.bd,
      reloj: entorno.reloj.leer,
      almacenamiento,
      configuracion: {
        secretoSesion: 'secreto-de-pruebas-con-mas-de-32-caracteres',
        origenApp: ORIGEN,
        cabeceraIp: '',
        directorioApp: '',
      },
    });
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const llamar = (ruta: string, cuerpo?: unknown) =>
      app.request(
        `/api/biblioteca/${ruta}`,
        {
          method: 'POST',
          headers: { origin: ORIGEN, cookie: ana.cookie, 'content-type': 'application/json' },
          body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
        },
        { ipConexion: '10.8.8.8' },
      );
    const pedida = await llamar('subidas', subidaDePrueba());
    const texto = await pedida.text();
    expect(pedida.status).toBe(201);
    expect(texto).not.toContain(SECRETA);
    const { archivoId } = JSON.parse(texto) as { archivoId: string };
    const respuesta = await llamar(`subidas/${archivoId}/confirmacion`);
    expect(respuesta.status).toBe(502);
    // Vencida la reserva, la siguiente petición intenta borrar y también falla.
    entorno.reloj.avanzar(2 * HORA);
    expect((await llamar('subidas', subidaDePrueba())).status).toBe(201);
    expect(urls).toHaveLength(2);
    const visible = `${await respuesta.text()}\n${espia.mock.calls.flat().map(String).join('\n')}`;
    // Un 200 sin tamaño no sirve para confirmar, pero sí para borrar.
    expect(espia).toHaveBeenCalledTimes(_n === 'sin tamaño' ? 1 : 2);
    expect(visible).not.toMatch(/X-Amz|claveMuySecreta|ACCESO123|s3\.test/);
    expect(visible).not.toContain(archivoId);
  });

  it('una configuración parcial nombra lo que falta sin imprimir valores', () => {
    const base = {
      ENTORNO: 'desarrollo',
      PORT: '3000',
      DATABASE_URL: 'postgres://u:clavebd@h/b',
      SECRETO_SESION: 'x'.repeat(40),
      ORIGEN_APP: ORIGEN,
    };
    expect(leerConfiguracion(base).almacenamiento).toBeUndefined();
    let mensaje = '';
    try {
      leerConfiguracion({ ...base, ALMACEN_CLAVE_SECRETA: SECRETA, ALMACEN_REGION: 'us-east-1' });
    } catch (error) {
      mensaje = String(error);
    }
    for (const falta of ['PUNTO_DE_ACCESO', 'BUCKET', 'CLAVE_DE_ACCESO']) {
      expect(mensaje).toContain(`ALMACEN_${falta}`);
    }
    expect(mensaje).not.toMatch(/ALMACEN_CLAVE_SECRETA|ALMACEN_REGION|claveMuySecreta|clavebd/);
    const conRuta = { ...base, ALMACEN_PUNTO_DE_ACCESO: 'https://s3.test/ruta' };
    expect(() => leerConfiguracion(conRuta)).toThrow('ALMACEN_PUNTO_DE_ACCESO');
  });
});
