import 'fake-indexeddb/auto';
import { LIMITES, type CodigoDeError, type NuevaSubida } from '@rhymelab/contratos';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import type { Almacen, ArchivoGuardado } from '../src/almacen/tipos';
import { ErrorDeApi, FallaDeConexion } from '../src/red/cliente';
import { bajar, porBajar } from '../src/respaldo/bajada';
import { ColaDeArchivos } from '../src/respaldo/cola-de-archivos';
import { claveDe, estadosDe } from '../src/respaldo/estados';
import { ArchivoImposible, clasificarFalla } from '../src/respaldo/fallas';
import {
  conSesion,
  crearRedDeArchivos,
  ErrorDeAlmacenamiento,
  type Descarga,
  type RedDeArchivos,
} from '../src/respaldo/red-de-archivos';
import { admitir, porSubir, RECHAZOS_MAXIMOS, Subidor } from '../src/respaldo/subida';
import { Respaldador } from '../src/respaldo/respaldador';
import { textoDeRespaldo } from '../src/respaldo/texto-de-estado';
import {
  ARCHIVO_ID,
  ARCHIVO_LOCAL,
  asentar,
  bytesDe,
  PISTA,
  PISTA_ID,
  TOMA,
  TOMA_ID,
} from './archivos-de-prueba';

const error = (estado: number, codigo: CodigoDeError, espera: number | null = null) =>
  new ErrorDeApi(estado, codigo, 'Mensaje del servidor.', [], espera);

/** Una API con su almacenamiento, en memoria. Cada operación puede fallar una vez. */
class RedFalsa implements RedDeArchivos {
  readonly pasos: string[] = [];
  readonly objetos = new Map<string, Blob>();
  readonly reservas = new Map<string, NuevaSubida>();
  readonly confirmados = new Set<string>();
  readonly fallas = new Map<string, Error[]>();
  ahora = Date.parse('2026-12-29T10:00:00.000Z');
  descarga: Partial<Descarga> = {};
  #siguiente = 0;

  fallar(paso: string, ...errores: Error[]): void {
    this.fallas.set(paso, errores);
  }

  #dar(paso: string): void {
    this.pasos.push(paso);
    const falla = this.fallas.get(paso)?.shift();
    if (falla !== undefined) throw falla;
  }

  async pedirSubida(nueva: NuevaSubida) {
    await Promise.resolve();
    this.#dar('pedir');
    this.#siguiente += 1;
    const archivoId = `archivo-${this.#siguiente}`;
    this.reservas.set(archivoId, nueva);
    return {
      archivoId,
      url: `https://almacen.prueba/${archivoId}?firma=secreta`,
      cabeceras: { 'content-type': nueva.tipo },
      venceEn: new Date(this.ahora + 15 * 60_000).toISOString(),
      confirmarAntesDe: new Date(this.ahora + 60 * 60_000).toISOString(),
    };
  }

  async enviar({ url }: { readonly url: string }, archivo: Blob) {
    await Promise.resolve();
    this.#dar('enviar');
    this.objetos.set(new URL(url).pathname.slice(1), archivo);
  }

  async confirmar(archivoId: string) {
    await Promise.resolve();
    this.#dar('confirmar');
    if (!this.reservas.has(archivoId)) throw error(404, 'no_encontrado');
    if (!this.objetos.has(archivoId)) {
      this.reservas.delete(archivoId);
      throw error(409, 'subida_incompleta');
    }
    this.confirmados.add(archivoId);
    return { archivoId, usarAntesDe: null };
  }

  async pedirDescarga(archivoId: string) {
    await Promise.resolve();
    this.#dar('pedirDescarga');
    const objeto = this.objetos.get(archivoId);
    if (objeto === undefined) throw error(404, 'no_encontrado');
    return {
      url: `https://almacen.prueba/${archivoId}?firma=secreta`,
      venceEn: new Date(this.ahora + 60_000).toISOString(),
      nombre: 'beat.wav',
      tipo: 'audio/wav',
      bytes: objeto.size,
    };
  }

  async traer({ url }: { readonly url: string }): Promise<Descarga> {
    await Promise.resolve();
    this.#dar('traer');
    const bytes = this.objetos.get(new URL(url).pathname.slice(1)) ?? new Blob();
    return { bytes, tipo: 'audio/wav', ...this.descarga };
  }
}

let almacen: Almacen;
let red: RedFalsa;
let subidor: Subidor;
let duracionMedida: () => Promise<number>;
let nombreDeLaBase: string;

const nuevoSubidor = () =>
  new Subidor({
    respaldo: almacen.respaldo,
    red,
    ahora: () => red.ahora,
    medirDuracion: () => duracionMedida(),
  });

const elUnico = async (): Promise<ArchivoGuardado> => {
  const [archivo] = await almacen.respaldo.listar();
  if (archivo === undefined) throw new Error('No hay ningún archivo');
  return archivo;
};

beforeEach(async () => {
  nombreDeLaBase = crypto.randomUUID();
  almacen = await abrirAlmacen({ nombre: nombreDeLaBase });
  red = new RedFalsa();
  duracionMedida = () => Promise.resolve(42);
  subidor = nuevoSubidor();
});

describe('qué se puede respaldar', () => {
  it.each([
    ['beat.mp3', 'audio/mpeg'],
    ['Beat.WAV', 'audio/wav'],
    ['beat.ogg', 'audio/ogg'],
  ])('una pista %s se declara como %s, diga lo que diga el navegador', (nombre, tipo) => {
    const archivo = new Blob(['datos'], { type: 'video/raro' });
    expect(admitir({ ...ARCHIVO_LOCAL, nombre, archivo })).toEqual({
      admitido: true,
      nueva: { clase: 'pista', tipo, nombre, bytes: 5 },
    });
  });

  it('una toma siempre es WAV', () => {
    const toma: ArchivoGuardado = { ...ARCHIVO_LOCAL, recurso: 'tomas', nombre: 'Toma 1.wav' };
    expect(admitir(toma)).toMatchObject({ admitido: true, nueva: { clase: 'toma', tipo: 'audio/wav' } });
  });

  it('dice por qué uno se queda solo aquí', () => {
    // Un `Blob` real de 50 MB haría lenta la prueba.
    const enorme = Object.defineProperty(new Blob(['x']), 'size', {
      value: LIMITES.bytesPorArchivo + 1,
    });
    expect(admitir({ ...ARCHIVO_LOCAL, archivo: enorme })).toEqual({
      admitido: false,
      motivo: 'Pesa más de 50 MB.',
    });
    expect(admitir({ ...ARCHIVO_LOCAL, archivo: new Blob() })).toMatchObject({ admitido: false });
    expect(admitir({ ...ARCHIVO_LOCAL, nombre: 'beat.flac' })).toEqual({
      admitido: false,
      motivo: 'Solo se respaldan archivos MP3, WAV u OGG.',
    });
  });

  it('solo sube lo que falta y se puede', () => {
    const lista: ArchivoGuardado[] = [
      ARCHIVO_LOCAL,
      { ...ARCHIVO_LOCAL, id: 'respaldada', archivoId: ARCHIVO_ID },
      { ...ARCHIVO_LOCAL, id: 'flac', nombre: 'beat.flac' },
      { ...ARCHIVO_LOCAL, id: 'rechazada', rechazos: RECHAZOS_MAXIMOS },
    ];
    expect(porSubir(lista).map(({ id }) => id)).toEqual([PISTA_ID]);
  });

  it('solo baja lo que no está aquí', () => {
    const falta: ArchivoGuardado = { ...ARCHIVO_LOCAL, archivo: null, archivoId: ARCHIVO_ID };
    expect(porBajar([ARCHIVO_LOCAL, falta])).toEqual([falta]);
  });
});

describe('subir', () => {
  beforeEach(() => almacen.pistas.guardar(PISTA_ID, PISTA));

  it('pide, envía, confirma y deja el registro listo para sincronizar', async () => {
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'confirmar']);
    expect([...red.reservas.values()]).toEqual([
      { clase: 'pista', tipo: 'audio/wav', nombre: 'beat.wav', bytes: 4 },
    ]);
    expect(await elUnico()).toMatchObject({
      archivoId: 'archivo-1',
      duracionSegundos: 61.5,
      subidaEmpezada: null,
    });
    expect((await almacen.cambios.tomar('pistas')).map(({ id }) => id)).toEqual([PISTA_ID]);
  });

  it('mide cuánto dura una pista de antes, sin pedir nada si no se puede leer', async () => {
    await almacen.pistas.guardar(PISTA_ID, { ...PISTA, duracionSegundos: undefined });
    duracionMedida = () => Promise.reject(new Error('dañado'));
    await expect(subidor.subir(await elUnico())).rejects.toBeInstanceOf(ArchivoImposible);
    expect(red.pasos).toEqual([]);
    duracionMedida = () => Promise.resolve(42);
    await subidor.subir(await elUnico());
    expect((await elUnico()).duracionSegundos).toBe(42);
  });

  it('si el envío se corta, repite el envío con el mismo permiso antes de confirmar', async () => {
    red.fallar('enviar', new FallaDeConexion('corte'));
    await expect(subidor.subir(await elUnico())).rejects.toBeInstanceOf(FallaDeConexion);
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'enviar', 'confirmar']);
    expect((await elUnico()).archivoId).toBe('archivo-1');
  });

  it('si el permiso ya venció, pide otro', async () => {
    red.fallar('enviar', new FallaDeConexion('corte'));
    await expect(subidor.subir(await elUnico())).rejects.toThrow();
    red.ahora += 16 * 60_000;
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'pedir', 'enviar', 'confirmar']);
    expect((await elUnico()).archivoId).toBe('archivo-2');
  });

  it('si el almacenamiento rechaza el permiso, la próxima vez pide otro', async () => {
    red.fallar('enviar', new ErrorDeAlmacenamiento(403));
    await expect(subidor.subir(await elUnico())).rejects.toBeInstanceOf(ErrorDeAlmacenamiento);
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'pedir', 'enviar', 'confirmar']);
  });

  it('si solo falla la confirmación, no vuelve a enviar el archivo', async () => {
    red.fallar('confirmar', error(502, 'almacenamiento_no_disponible'));
    await expect(subidor.subir(await elUnico())).rejects.toMatchObject({ estado: 502 });
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'confirmar', 'confirmar']);
  });

  it.each([
    ['subida_incompleta', 409],
    ['no_encontrado', 404],
  ] as const)('si al confirmar responde %s, la próxima vez pide otra', async (codigo, estado) => {
    red.fallar('confirmar', error(estado, codigo));
    await expect(subidor.subir(await elUnico())).rejects.toMatchObject({ codigo });
    expect((await elUnico()).subidaEmpezada).toBeNull();
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['pedir', 'enviar', 'confirmar', 'pedir', 'enviar', 'confirmar']);
  });

  /** Vuelve a abrir la base con otro subidor, sin nada en memoria. */
  async function recargar(): Promise<void> {
    almacen.cerrar();
    almacen = await abrirAlmacen({ nombre: nombreDeLaBase });
    subidor = nuevoSubidor();
    red.pasos.length = 0;
  }

  it('tras recargar a mitad del envío, lo descubre y sube otra vez en el mismo intento', async () => {
    red.fallar('enviar', new FallaDeConexion('corte'));
    await expect(subidor.subir(await elUnico())).rejects.toThrow();
    await recargar();
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['confirmar', 'pedir', 'enviar', 'confirmar']);
    expect((await elUnico()).archivoId).toBe('archivo-2');
  });

  it('tras recargar con el archivo ya enviado, solo confirma', async () => {
    red.fallar('confirmar', new FallaDeConexion('corte'));
    await expect(subidor.subir(await elUnico())).rejects.toThrow();
    await recargar();
    await subidor.subir(await elUnico());
    expect(red.pasos).toEqual(['confirmar']);
    expect((await elUnico()).archivoId).toBe('archivo-1');
  });

  it('la dirección firmada no queda en la base', async () => {
    red.fallar('enviar', new FallaDeConexion('corte'));
    await expect(subidor.subir(await elUnico())).rejects.toThrow();
    const base = await new Promise<IDBDatabase>((cumplir) => {
      const peticion = indexedDB.open(nombreDeLaBase);
      peticion.onsuccess = () => cumplir(peticion.result);
    });
    for (const tienda of base.objectStoreNames) {
      const todo = await new Promise((cumplir) => {
        const peticion = base.transaction(tienda).objectStore(tienda).getAll();
        peticion.onsuccess = () => cumplir(peticion.result);
      });
      expect(JSON.stringify(todo)).not.toContain('firma=');
    }
    base.close();
  });
});

describe('bajar', () => {
  /** La pista llegó de otro dispositivo; su archivo está en la nube. */
  beforeEach(async () => {
    red.objetos.set(ARCHIVO_ID, PISTA.archivo ?? new Blob());
    await almacen.pistas.guardar(PISTA_ID, { ...PISTA, archivo: null, archivoId: ARCHIVO_ID });
  });

  const bajarla = async () => bajar(await elUnico(), { respaldo: almacen.respaldo, red });

  it('guarda el archivo con el tipo del servidor', async () => {
    await bajarla();
    const { archivo } = await elUnico();
    expect(await bytesDe(archivo)).toEqual([1, 2, 3, 250]);
    expect(archivo?.type).toBe('audio/wav');
    expect(red.pasos).toEqual(['pedirDescarga', 'traer']);
  });

  it('no guarda uno de otro tamaño ni de otro tipo', async () => {
    red.descarga = { bytes: new Blob(['x']) };
    await expect(bajarla()).rejects.toThrow('incompleto');
    red.descarga = { tipo: 'text/html' };
    await expect(bajarla()).rejects.toThrow('tipo');
    expect((await elUnico()).archivo).toBeNull();
  });

  it('acepta el tipo con parámetros y en mayúsculas', async () => {
    red.descarga = { tipo: 'Audio/WAV; charset=binary' };
    await bajarla();
    expect((await elUnico()).archivo).not.toBeNull();
  });

  it('si la nube no lo tiene, no se puede bajar', async () => {
    red.objetos.clear();
    await expect(bajarla()).rejects.toBeInstanceOf(ArchivoImposible);
  });
});

describe('qué hacer con cada falla', () => {
  it.each([
    ['sin espacio, parar', error(409, 'espacio_insuficiente'), { accion: 'parar', causa: 'sinEspacio' }],
    ['demasiadas subidas, esperar', error(409, 'demasiadas_subidas'), { accion: 'reintentar', esperaMs: 60_000 }],
    ['subida incompleta, pedir otra', error(409, 'subida_incompleta'), { accion: 'reintentar' }],
    ['confirmación desconocida, pedir otra', error(404, 'no_encontrado'), { accion: 'reintentar' }],
    ['almacenamiento caído, reintentar', error(502, 'almacenamiento_no_disponible'), { accion: 'reintentar' }],
    ['sin almacenamiento, no insistir', error(503, 'almacenamiento_no_configurado'), { accion: 'parar', causa: 'sinServicio' }],
    ['demasiados intentos, lo que pida', error(429, 'demasiados_intentos', 90), { accion: 'reintentar', esperaMs: 90_000 }],
    ['sin sesión, parar', error(401, 'sin_sesion'), { accion: 'parar', causa: 'sinSesion' }],
    ['contenido no admitido, dejarlo', error(400, 'datos_invalidos'), { accion: 'descartar', motivo: 'Mensaje del servidor.' }],
    ['sin conexión, reintentar', new FallaDeConexion('corte'), { accion: 'reintentar' }],
    ['permiso rechazado, reintentar', new ErrorDeAlmacenamiento(403), { accion: 'reintentar' }],
    ['archivo imposible, dejarlo', new ArchivoImposible('No se puede leer.'), { accion: 'descartar', motivo: 'No se puede leer.' }],
    ['algo inesperado, reintentar', new Error('?'), { accion: 'reintentar' }],
  ] as const)('%s', (_, falla, esperado) => {
    expect(clasificarFalla(falla)).toEqual(esperado);
  });
});

describe('estado que se muestra', () => {
  const quieta = { enCurso: null, parada: null, descartados: new Map<string, string>() };
  const estadoDe = (
    archivo: ArchivoGuardado,
    subidas: Partial<typeof quieta> | object = {},
    bajadas: object = {},
  ) => estadosDe([archivo], { ...quieta, ...subidas }, { ...quieta, ...bajadas })?.get(archivo.id);
  const respaldada = { ...ARCHIVO_LOCAL, archivoId: ARCHIVO_ID, registrado: true };
  const porLlegar = { ...respaldada, archivo: null };

  it('sigue a cada archivo desde que se crea hasta que está en la nube', () => {
    expect(estadoDe(ARCHIVO_LOCAL)).toEqual({ fase: 'soloAqui' });
    expect(estadoDe(ARCHIVO_LOCAL, { enCurso: claveDe(ARCHIVO_LOCAL) })).toEqual({ fase: 'subiendo' });
    // El archivo llegó, pero otro dispositivo todavía no la vería.
    expect(estadoDe({ ...respaldada, registrado: false })).toEqual({ fase: 'subiendo' });
    expect(estadoDe(respaldada)).toEqual({ fase: 'respaldada' });
    expect(estadoDe(porLlegar)).toEqual({ fase: 'descargando' });
  });

  it('dice por qué algo no se respaldó', () => {
    const motivos = [
      estadoDe(ARCHIVO_LOCAL, { parada: 'sinEspacio' }),
      estadoDe(ARCHIVO_LOCAL, { descartados: new Map([[claveDe(ARCHIVO_LOCAL), 'Dañado.']]) }),
      estadoDe({ ...ARCHIVO_LOCAL, rechazos: RECHAZOS_MAXIMOS }),
      estadoDe({ ...respaldada, registrado: false, detenido: 'cuota_excedida' }),
      estadoDe(porLlegar, {}, { descartados: new Map([[claveDe(porLlegar), 'No está.']]) }),
    ];
    for (const estado of motivos) {
      expect(estado).toMatchObject({ fase: 'fallo', motivo: expect.stringMatching(/\.$/) as string });
    }
    expect(estadoDe({ ...ARCHIVO_LOCAL, nombre: 'beat.flac' })).toEqual({
      fase: 'soloAqui',
      motivo: 'Solo se respaldan archivos MP3, WAV u OGG.',
    });
  });

  it('una parada no cambia lo que ya está respaldado', () => {
    expect(estadoDe(respaldada, { parada: 'sinEspacio' })).toEqual({ fase: 'respaldada' });
  });

  it('sin almacenamiento en el servidor no dice nada', () => {
    expect(estadoDe(ARCHIVO_LOCAL, { parada: 'sinServicio' })).toBeUndefined();
    const parada = { ...quieta, parada: 'sinServicio' } as const;
    expect(estadosDe([ARCHIVO_LOCAL], quieta, parada)).toBeNull();
  });

  it('cada estado tiene su texto', () => {
    expect(textoDeRespaldo({ fase: 'soloAqui' })).toBe('Solo en este dispositivo');
    expect(textoDeRespaldo({ fase: 'subiendo' })).toBe('Subiendo');
    expect(textoDeRespaldo({ fase: 'respaldada' })).toBe('Respaldada');
    expect(textoDeRespaldo({ fase: 'descargando' })).toBe('Descargando');
    expect(textoDeRespaldo({ fase: 'soloAqui', motivo: 'Pesa más de 50 MB.' })).toBe(
      'Solo en este dispositivo. Pesa más de 50 MB.',
    );
  });
});

describe('red', () => {
  const llamadas: { url: string; opciones: RequestInit }[] = [];
  const responder = (respuesta: () => Response) => {
    llamadas.length = 0;
    return crearRedDeArchivos((url, opciones = {}) => {
      llamadas.push({ url: url as string, opciones });
      return Promise.resolve(respuesta());
    });
  };
  const subida = { url: 'https://almacen.prueba/uno?firma=secreta', cabeceras: { 'content-type': 'audio/wav' } };

  it('envía el archivo tal cual, sin credenciales ni procedencia', async () => {
    const archivo = new Blob(['datos']);
    await responder(() => new Response(null)).enviar(subida, archivo);
    expect(llamadas[0]?.url).toBe(subida.url);
    expect(llamadas[0]?.opciones).toMatchObject({
      method: 'PUT',
      headers: subida.cabeceras,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    expect(llamadas[0]?.opciones.body).toBe(archivo);
  });

  it('ningún error nombra la dirección firmada', async () => {
    const rechaza = responder(() => new Response('<Error/>', { status: 403 }));
    const corta = crearRedDeArchivos((url) =>
      Promise.reject(new TypeError(`Failed to fetch ${url as string}`)),
    );
    for (const red of [rechaza, corta]) {
      for (const intento of [
        () => red.enviar(subida, new Blob(['x'])),
        () => red.traer({ url: subida.url, bytes: 1 }),
      ]) {
        const falla = await intento().then(
          () => null,
          (razon: unknown) => razon as Error,
        );
        expect(falla).toBeInstanceOf(Error);
        expect(`${falla?.message} ${String(falla?.cause)}`).not.toContain('firma');
      }
    }
    await expect(rechaza.enviar(subida, new Blob())).rejects.toMatchObject({ estado: 403 });
    await expect(corta.enviar(subida, new Blob())).rejects.toBeInstanceOf(FallaDeConexion);
  });

  it('trae los bytes con el tipo que informa el almacenamiento', async () => {
    const red = responder(() => new Response('datos', { headers: { 'content-type': 'audio/wav' } }));
    const { bytes, tipo } = await red.traer({ url: subida.url, bytes: 5 });
    expect(bytes.size).toBe(5);
    expect(tipo).toBe('audio/wav');
    expect(llamadas[0]?.opciones).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
});

it('si la sesión es de otra cuenta, nada se le pide a la API', async () => {
  const ajena = conSesion(red, () => Promise.reject(error(401, 'sin_sesion')));
  const nueva: NuevaSubida = { clase: 'pista', tipo: 'audio/wav', nombre: 'beat.wav', bytes: 1 };
  await expect(ajena.pedirSubida(nueva)).rejects.toMatchObject({ estado: 401 });
  await expect(ajena.confirmar('uno')).rejects.toMatchObject({ estado: 401 });
  await expect(ajena.pedirDescarga('uno')).rejects.toMatchObject({ estado: 401 });
  expect(red.pasos).toEqual([]);
});

describe('las dos colas de un dispositivo', () => {
  let subidos: number;
  let bajados: number;
  let respaldador: Respaldador;

  beforeEach(() => {
    subidos = 0;
    bajados = 0;
    respaldador = new Respaldador({
      respaldo: almacen.respaldo,
      red,
      ahora: () => red.ahora,
      medirDuracion: () => Promise.resolve(1),
      hayConexion: () => true,
      reloj: { programar: () => () => undefined },
      alSubir: () => (subidos += 1),
      alBajar: () => (bajados += 1),
      alCambiar: () => undefined,
    });
  });

  it('sube lo de aquí y baja lo que llegó, y avisa de cada uno', async () => {
    red.objetos.set(ARCHIVO_ID, TOMA.audio ?? new Blob());
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    await almacen.tomas.guardar(TOMA_ID, { ...TOMA, audio: null, archivoId: ARCHIVO_ID });
    respaldador.revisar();
    await expect.poll(() => [subidos, bajados]).toEqual([1, 1]);
    const archivos = await almacen.respaldo.listar();
    expect(archivos.every(({ archivo, archivoId }) => archivo && archivoId)).toBe(true);
  });

  it('sin espacio espera, y sigue cuando se libera algo', async () => {
    await almacen.tomas.guardar(TOMA_ID, { ...TOMA, archivoId: ARCHIVO_ID });
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    await respaldador.alSincronizar();
    red.fallar('pedir', error(409, 'espacio_insuficiente'));
    respaldador.revisar();
    await expect.poll(() => respaldador.vista.subidas.parada).toBe('sinEspacio');

    await respaldador.alSincronizar();
    await asentar();
    expect(subidos).toBe(0);

    await almacen.tomas.borrar(TOMA_ID);
    await respaldador.alSincronizar();
    await expect.poll(() => subidos).toBe(1);
  });

  it('pedirlo a mano da otra oportunidad a los rechazados', async () => {
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    red.fallar('pedir', error(400, 'datos_invalidos'));
    respaldador.revisar();
    await expect.poll(() => respaldador.vista.subidas.descartados.size).toBe(1);
    await respaldador.reintentar();
    await expect.poll(() => subidos).toBe(1);
  });
});

it('la cola y el subidor juntos: una pista y una toma, de a una, con un corte en el medio', async () => {
  await almacen.pistas.guardar(PISTA_ID, PISTA);
  await almacen.tomas.guardar(TOMA_ID, TOMA);
  red.fallar('enviar', new FallaDeConexion('corte'));
  let reintentar: (() => void) | null = null;
  const cola = new ColaDeArchivos<ArchivoGuardado>({
    pendientes: async () => porSubir(await almacen.respaldo.listar()),
    claveDe,
    mover: (archivo) => subidor.subir(archivo),
    clasificar: clasificarFalla,
    alCambiar: () => undefined,
    hayConexion: () => true,
    reloj: {
      programar: (_, tarea) => {
        reintentar = tarea;
        return () => (reintentar = null);
      },
    },
  });
  cola.revisar();
  await expect.poll(() => reintentar).not.toBeNull();
  (reintentar as (() => void) | null)?.();
  await expect.poll(async () => porSubir(await almacen.respaldo.listar())).toEqual([]);
  await asentar();
  const archivos = await almacen.respaldo.listar();
  expect(archivos.map(({ archivoId }) => archivoId).toSorted()).toEqual(['archivo-1', 'archivo-2']);
  expect(red.pasos.filter((paso) => paso === 'pedir')).toHaveLength(2);
});
