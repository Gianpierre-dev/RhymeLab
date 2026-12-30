import { randomUUID } from 'node:crypto';
import {
  CUOTAS,
  esquemaRespuestaDeConfirmacion,
  esquemaRespuestaDeDescarga,
  esquemaRespuestaDeSubida,
  LIMITES,
  type RespuestaDeConfirmacion,
  type RespuestaDeDescarga,
} from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { archivo } from '../src/bd/esquema';
import {
  confirmar,
  crearEntorno,
  MINUTO,
  pedirSubida,
  pistaDePrueba,
  subidaDePrueba,
  subirArchivo,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

const HORA = 60 * MINUTO;
const MB = 1024 * 1024;

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});
afterEach(() => {
  entorno.almacenamiento.caido = false;
  entorno.almacenamiento.alConsultar = () => Promise.resolve();
  entorno.almacenamiento.alBorrar = () => Promise.resolve();
});

const pedir = (cambios: Record<string, unknown> = {}, usuario = ana) =>
  usuario.pedir('/api/biblioteca/subidas', { metodo: 'POST', cuerpo: subidaDePrueba(cambios) });
const descargar = (id: string, usuario = ana) =>
  usuario.pedir(`/api/biblioteca/archivos/${id}/descarga`);
const filaDe = async (id: string) =>
  (await entorno.bd.select().from(archivo).where(eq(archivo.id, id)))[0];
const claveDe = async (id: string) => (await filaDe(id))?.clave ?? 'no hay fila';

async function esperarError(respuesta: Response, estado: number, codigo: string): Promise<void> {
  expect([respuesta.status, await respuesta.json()]).toMatchObject([estado, { error: { codigo } }]);
}

/** Ocupa espacio directamente en la base: hacerlo por la API tardaría demasiado. */
async function ocupar(bytes: number, usuario = ana): Promise<void> {
  const ahora = entorno.reloj.leer();
  await entorno.bd.insert(archivo).values({
    usuarioId: usuario.id,
    id: randomUUID(),
    clave: randomUUID(),
    clase: 'pista',
    nombre: 'a.mp3',
    tipoMime: 'audio/mpeg',
    tamanoBytes: bytes,
    creadoEn: ahora,
    confirmadoEn: ahora,
  });
}

describe('subir un archivo', () => {
  it('pedir, subir, confirmar y descargar', async () => {
    const pedida = await pedir({ nombre: '../mi beat.mp3' });
    expect(pedida.status).toBe(201);
    const subida = v.parse(esquemaRespuestaDeSubida, await pedida.json());
    expect(subida.cabeceras).toEqual({ 'content-type': 'audio/mpeg' });
    expect(Date.parse(subida.venceEn) - entorno.reloj.leer().getTime()).toBe(15 * MINUTO);
    expect(Date.parse(subida.confirmarAntesDe) - entorno.reloj.leer().getTime()).toBe(HORA);
    expect(entorno.almacenamiento.poner(subida.url, 'audio/mpeg', 1_000)).toBe(true);

    const confirmada = await confirmar(ana, subida.archivoId);
    expect(confirmada.status).toBe(200);
    const { archivoId, usarAntesDe } = v.parse(
      esquemaRespuestaDeConfirmacion,
      await confirmada.json(),
    );
    expect(archivoId).toBe(subida.archivoId);
    expect(Date.parse(usarAntesDe ?? '') - entorno.reloj.leer().getTime()).toBe(24 * HORA);

    const descargada = await descargar(archivoId);
    expect(descargada.status).toBe(200);
    const descarga = v.parse(esquemaRespuestaDeDescarga, await descargada.json());
    expect(descarga).toMatchObject({ nombre: 'mi beat.mp3', tipo: 'audio/mpeg', bytes: 1_000 });
    expect(entorno.almacenamiento.bajar(descarga.url)).toEqual({
      tipo: 'audio/mpeg',
      bytes: 1_000,
      disposicion: `attachment; filename="mi beat.mp3"; filename*=UTF-8''mi%20beat.mp3`,
    });
  });

  it('la clave la genera el servidor, con el usuario como prefijo, y no se repite', async () => {
    const subidas = [await pedirSubida(ana), await pedirSubida(ana)];
    const claves = await Promise.all(subidas.map(({ archivoId }) => claveDe(archivoId)));
    for (const clave of claves) expect(clave).toMatch(new RegExp(`^${ana.id}/[0-9a-f-]{36}$`));
    expect(new Set(claves).size).toBe(2);
    await esperarError(await pedir({ clave: 'otro/objeto' }), 400, 'datos_invalidos');
  });

  it('la URL no acepta otro tipo ni otro tamaño', async () => {
    const { url } = await pedirSubida(ana);
    expect(entorno.almacenamiento.poner(url, 'text/html', 1_000)).toBe(false);
    expect(entorno.almacenamiento.poner(url, 'audio/mpeg', 1_001)).toBe(false);
    expect(entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000)).toBe(true);
  });
});

describe('validación de lo declarado', () => {
  it.each([
    ['un tipo no admitido', { tipo: 'text/html' }, 'tipo'],
    ['una toma que no es WAV', { clase: 'toma', tipo: 'audio/mpeg' }, 'tipo'],
    ['una clase que no existe', { clase: 'foto' }, 'clase'],
    ['un archivo vacío', { bytes: 0 }, 'bytes'],
    ['un tamaño con decimales', { bytes: 1.5 }, 'bytes'],
    ['más de 50 MB', { bytes: LIMITES.bytesPorArchivo + 1 }, 'bytes'],
    ['un nombre enorme', { nombre: 'a'.repeat(300) }, 'nombre'],
  ])('rechaza %s', async (_nombre, cambios, campo) => {
    const respuesta = await pedir(cambios);
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({
      error: { codigo: 'datos_invalidos', detalles: [{ campo }] },
    });
    expect(await entorno.bd.$count(archivo, eq(archivo.usuarioId, ana.id))).toBe(0);
  });

  it('admite 50 MB justos, y MP3, WAV y OGG para las pistas', async () => {
    expect(LIMITES.bytesPorArchivo).toBe(50 * MB);
    for (const tipo of ['audio/mpeg', 'audio/wav', 'audio/ogg']) {
      expect((await pedir({ tipo, bytes: LIMITES.bytesPorArchivo })).status).toBe(201);
    }
    expect((await pedir({ clase: 'toma', tipo: 'audio/wav' })).status).toBe(201);
  });
});

describe('espacio por usuario', () => {
  it('no pasa de 2 GB contando las subidas en curso, y es de cada usuario', async () => {
    expect(CUOTAS.bytesPorUsuario).toBe(2 * 1024 * MB);
    await ocupar(CUOTAS.bytesPorUsuario - 3_000);
    expect((await pedir({ bytes: 1_000 })).status).toBe(201);
    await esperarError(await pedir({ bytes: 2_001 }), 409, 'espacio_insuficiente');
    expect((await pedir({ bytes: 2_000 })).status).toBe(201);
    await esperarError(await pedir({ bytes: 1 }), 409, 'espacio_insuficiente');
    expect((await pedir({ bytes: 2_001 }, await entorno.registrar())).status).toBe(201);
  });

  it('dos peticiones simultáneas no se pasan entre las dos', async () => {
    // PGlite usa una sola conexión: esto no demuestra el bloqueo entre transacciones de Postgres.
    await ocupar(CUOTAS.bytesPorUsuario - 1_000);
    const respuestas = await Promise.all([pedir({ bytes: 600 }), pedir({ bytes: 600 })]);
    expect(respuestas.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('una reserva vencida libera su espacio, y su objeto se borra en la siguiente subida', async () => {
    await ocupar(CUOTAS.bytesPorUsuario - 1_000);
    const { archivoId, url } = await pedirSubida(ana, { bytes: 1_000 });
    const clave = await claveDe(archivoId);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    entorno.reloj.avanzar(HORA - 1);
    await esperarError(await pedir({ bytes: 1_000 }), 409, 'espacio_insuficiente');
    entorno.reloj.avanzar(1);
    expect((await pedir({ bytes: 1_000 })).status).toBe(201);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
    expect(await filaDe(archivoId)).toBeUndefined();
  });

  it('un archivo confirmado que nadie usa se borra al día', async () => {
    const id = await subirArchivo(entorno, ana, 'pista');
    const clave = await claveDe(id);
    entorno.reloj.avanzar(24 * HORA - 1);
    expect((await descargar(id)).status).toBe(200);
    entorno.reloj.avanzar(1);
    expect((await descargar(id)).status).toBe(404);
    await pedirSubida(ana);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
  });

  it('limita las subidas sin confirmar a la vez', async () => {
    const subidas = [];
    for (let i = 0; i < CUOTAS.subidasEnCurso; i++) subidas.push(await pedirSubida(ana));
    await esperarError(await pedir(), 409, 'demasiadas_subidas');
    const [primera] = subidas;
    if (primera === undefined) throw new Error('Falta la subida');
    entorno.almacenamiento.poner(primera.url, 'audio/mpeg', 1_000);
    expect((await confirmar(ana, primera.archivoId)).status).toBe(200);
    expect((await pedir()).status).toBe(201);
  });
});

describe('confirmar', () => {
  it('sin objeto: lo descarta, y el espacio se libera cuando vence su URL', async () => {
    await ocupar(CUOTAS.bytesPorUsuario - 1_000);
    const { archivoId, url } = await pedirSubida(ana);
    const clave = await claveDe(archivoId);
    await esperarError(await confirmar(ana, archivoId), 409, 'subida_incompleta');
    await esperarError(await confirmar(ana, archivoId), 404, 'no_encontrado');

    entorno.reloj.avanzar(15 * MINUTO);
    // Es el último instante de la URL: el objeto todavía puede llegar.
    expect(entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000)).toBe(true);
    await esperarError(await pedir({ bytes: 1 }), 409, 'espacio_insuficiente');
    entorno.reloj.avanzar(MINUTO);
    expect((await pedir({ bytes: 1_000 })).status).toBe(201);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
  });

  it('descartar subidas no deja lugar a otras mientras sus URL sirvan', async () => {
    for (let i = 0; i < CUOTAS.subidasEnCurso; i++) {
      const { archivoId } = await pedirSubida(ana);
      await esperarError(await confirmar(ana, archivoId), 409, 'subida_incompleta');
    }
    await esperarError(await pedir(), 409, 'demasiadas_subidas');
    entorno.reloj.avanzar(16 * MINUTO);
    expect((await pedir()).status).toBe(201);
  });

  it('con otro tamaño: borra el objeto y no lo registra', async () => {
    const { archivoId } = await pedirSubida(ana);
    const clave = await claveDe(archivoId);
    entorno.almacenamiento.objetos.set(clave, { bytes: 999, tipo: 'audio/mpeg' });
    await esperarError(await confirmar(ana, archivoId), 409, 'subida_incompleta');
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
    expect((await descargar(archivoId)).status).toBe(404);
    expect((await filaDe(archivoId))?.confirmadoEn ?? null).toBeNull();
  });

  it('repetirla devuelve lo mismo', async () => {
    const id = await subirArchivo(entorno, ana, 'pista');
    const leer = async () => (await (await confirmar(ana, id)).json()) as RespuestaDeConfirmacion;
    const primera = await leer();
    expect(primera.usarAntesDe).not.toBeNull();
    entorno.reloj.avanzar(MINUTO);
    expect(await leer()).toEqual(primera);
  });

  it('una reserva vencida ya no se confirma, aunque venza durante la consulta', async () => {
    const { archivoId, url } = await pedirSubida(ana);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    entorno.almacenamiento.alConsultar = () => {
      entorno.reloj.avanzar(HORA);
      return Promise.resolve();
    };
    await esperarError(await confirmar(ana, archivoId), 404, 'no_encontrado');
    expect((await descargar(archivoId)).status).toBe(404);
  });

  it('si el almacenamiento falla, conserva la reserva para reintentar', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { archivoId, url } = await pedirSubida(ana);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    entorno.almacenamiento.caido = true;
    await esperarError(await confirmar(ana, archivoId), 502, 'almacenamiento_no_disponible');
    const registrado = espia.mock.calls.flat().map(String).join('\n');
    espia.mockRestore();
    expect(registrado).toContain('el almacenamiento no pudo consultar un objeto');
    expect(registrado).not.toContain(url);

    entorno.almacenamiento.caido = false;
    expect((await confirmar(ana, archivoId)).status).toBe(200);
  });
});

describe('descargar', () => {
  it('solo archivos confirmados', async () => {
    const { archivoId } = await pedirSubida(ana);
    await esperarError(await descargar(archivoId), 404, 'no_encontrado');
    await esperarError(await descargar(randomUUID()), 404, 'no_encontrado');
    await esperarError(await descargar('no-es-un-id'), 404, 'no_encontrado');
  });

  it('la URL vence a los 15 minutos', async () => {
    const id = await subirArchivo(entorno, ana, 'pista');
    const descarga = (await (await descargar(id)).json()) as RespuestaDeDescarga;
    entorno.reloj.avanzar(15 * MINUTO);
    expect(entorno.almacenamiento.bajar(descarga.url)).toBeDefined();
    entorno.reloj.avanzar(1);
    expect(entorno.almacenamiento.bajar(descarga.url)).toBeUndefined();
  });
});

describe('borrado de objetos', () => {
  const enviarPista = (id: string, versionConocida: number, archivoId: string) =>
    ana.enviar('pistas', { id, versionConocida, datos: pistaDePrueba(archivoId) });

  it('al eliminar un registro con su URL vigente, sigue ocupando espacio hasta que vence', async () => {
    await ocupar(CUOTAS.bytesPorUsuario - 1_000);
    const { archivoId, url } = await pedirSubida(ana);
    const clave = await claveDe(archivoId);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    await confirmar(ana, archivoId);
    const id = randomUUID();
    await enviarPista(id, 0, archivoId);
    await ana.enviar('pistas', { id, versionConocida: 1, eliminado: true });
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);

    expect(entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000)).toBe(true);
    await esperarError(await pedir({ bytes: 1 }), 409, 'espacio_insuficiente');
    entorno.reloj.avanzar(16 * MINUTO);
    expect((await pedir({ bytes: 1_000 })).status).toBe(201);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
  });

  it('eliminar registros recién subidos tampoco elude el tope de subidas en curso', async () => {
    for (let i = 0; i < CUOTAS.subidasEnCurso; i++) {
      const id = randomUUID();
      await enviarPista(id, 0, await subirArchivo(entorno, ana, 'pista'));
      await ana.enviar('pistas', { id, versionConocida: 1, eliminado: true });
    }
    await esperarError(await pedir(), 409, 'demasiadas_subidas');
  });

  it('una subida empezada antes de vencer su URL y terminada después también se borra', async () => {
    const { archivoId } = await pedirSubida(ana);
    const clave = await claveDe(archivoId);
    await confirmar(ana, archivoId);
    entorno.reloj.avanzar(16 * MINUTO);
    await pedirSubida(ana);
    entorno.almacenamiento.objetos.set(clave, { bytes: 1_000, tipo: 'audio/mpeg' });
    entorno.reloj.avanzar(HORA);
    await pedirSubida(ana);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
    expect(await filaDe(archivoId)).toBeUndefined();
  });

  it('con el almacenamiento colgado, sincronizar responde igual y el borrado termina después', async () => {
    const archivoId = await subirArchivo(entorno, ana, 'pista');
    const clave = await claveDe(archivoId);
    const id = randomUUID();
    await enviarPista(id, 0, archivoId);
    entorno.reloj.avanzar(2 * HORA);

    let soltar = () => {};
    const colgado = new Promise<void>((resolver) => {
      soltar = resolver;
    });
    entorno.almacenamiento.alBorrar = () => colgado;
    const espera = new Promise((resolver) => setTimeout(resolver, 2_000, 'sin respuesta'));
    const envio = ana.enviar('pistas', { id, versionConocida: 1, eliminado: true });
    try {
      expect(await Promise.race([envio, espera])).toMatchObject({ estado: 'aplicado', version: 2 });
      expect((await filaDe(archivoId))?.borrarDesde).toBeInstanceOf(Date);
    } finally {
      soltar();
      await envio;
    }
    await vi.waitFor(async () => expect(await filaDe(archivoId)).toBeUndefined());
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
  });

  it('si falla, sigue ocupando espacio y se reintenta más tarde', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const archivoId = await subirArchivo(entorno, ana, 'pista');
    const clave = await claveDe(archivoId);
    const id = randomUUID();
    await enviarPista(id, 0, archivoId);
    await ocupar(CUOTAS.bytesPorUsuario - 1_000);
    entorno.reloj.avanzar(2 * HORA);

    entorno.almacenamiento.caido = true;
    const borrado = await ana.enviar('pistas', { id, versionConocida: 1, eliminado: true });
    expect(borrado).toMatchObject({ estado: 'aplicado', version: 2 });
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(true);
    expect((await filaDe(archivoId))?.borrarDesde).toBeInstanceOf(Date);

    entorno.almacenamiento.caido = false;
    // Todavía no toca reintentar.
    await esperarError(await pedir({ bytes: 1_000 }), 409, 'espacio_insuficiente');
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(true);
    entorno.reloj.avanzar(10 * MINUTO);
    expect((await pedir({ bytes: 1_000 })).status).toBe(201);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
    expect(await filaDe(archivoId)).toBeUndefined();
  });

  it('volver a subir con la URL todavía vigente no deja un objeto suelto', async () => {
    const { archivoId, url } = await pedirSubida(ana);
    const clave = await claveDe(archivoId);
    entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000);
    await confirmar(ana, archivoId);
    const id = randomUUID();
    await enviarPista(id, 0, archivoId);
    await ana.enviar('pistas', { id, versionConocida: 1, eliminado: true });
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);

    expect(entorno.almacenamiento.poner(url, 'audio/mpeg', 1_000)).toBe(true);
    entorno.reloj.avanzar(HORA);
    await pedirSubida(ana);
    expect(entorno.almacenamiento.objetos.has(clave)).toBe(false);
    expect(await filaDe(archivoId)).toBeUndefined();
  });

  it('solo borra objetos del usuario que hace la petición', async () => {
    const beto = await entorno.registrar('Beto');
    const { archivoId } = await pedirSubida(beto);
    const clave = await claveDe(archivoId);
    entorno.reloj.avanzar(2 * HORA);
    await pedirSubida(ana);
    expect(entorno.almacenamiento.borrados).not.toContain(clave);
    await pedirSubida(beto);
    expect(entorno.almacenamiento.borrados).toContain(clave);
  });
});

describe('límite de uso', () => {
  it('frena quien pide URL de subida sin parar', async () => {
    const estados: number[] = [];
    const { subidasEnCurso } = CUOTAS;
    // Las rechazadas por el tope de subidas en curso también gastan intentos.
    for (let i = 0; i < 120; i++) estados.push((await pedir({ bytes: 1 })).status);
    expect(estados).toEqual([
      ...Array<number>(subidasEnCurso).fill(201),
      ...Array<number>(120 - subidasEnCurso).fill(409),
    ]);
    const frenada = await pedir({ bytes: 1 });
    expect(frenada.status).toBe(429);
    expect(Number(frenada.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('frena quien pide URL de descarga sin parar', async () => {
    const estados: number[] = [];
    for (let i = 0; i < 301; i++) estados.push((await descargar(randomUUID())).status);
    expect(estados).toEqual([...Array<number>(300).fill(404), 429]);
  });

  it('frena quien confirma subidas sin parar', async () => {
    const estados: number[] = [];
    for (let i = 0; i < 301; i++) estados.push((await confirmar(ana, randomUUID())).status);
    expect(estados).toEqual([...Array<number>(300).fill(404), 429]);
  });
});

describe('sin almacenamiento configurado', () => {
  it('la biblioteca responde 503 y el resto funciona igual', async () => {
    const sinAlmacen = await crearEntorno({}, { conAlmacenamiento: false });
    const usuario = await sinAlmacen.registrar();
    const id = randomUUID();
    for (const respuesta of [
      await pedir({}, usuario),
      await confirmar(usuario, id),
      await descargar(id, usuario),
    ]) {
      await esperarError(respuesta, 503, 'almacenamiento_no_configurado');
    }
    const letraId = await usuario.crearLetra();
    expect((await usuario.traer('letras')).registros).toMatchObject([{ id: letraId }]);
    expect((await usuario.traer('pistas')).registros).toEqual([]);
    const pista = { id, versionConocida: 0, datos: pistaDePrueba(randomUUID()) };
    expect(await usuario.enviar('pistas', pista)).toMatchObject({ motivo: 'archivo_inexistente' });
    const borrada = { id: letraId, versionConocida: 1, eliminado: true } as const;
    expect(await usuario.enviar('letras', borrada)).toMatchObject({ estado: 'aplicado' });
    await sinAlmacen.cerrar();
  });
});
