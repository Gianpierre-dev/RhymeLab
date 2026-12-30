import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import {
  ID_DE_AJUSTES,
  type ClaseDeArchivo,
  type DatosDeAjuste,
  type DatosDeEstimulo,
  type DatosDeLetra,
  type DatosDeLibreta,
  type DatosDePista,
  type DatosDeSesionDeEntrenamiento,
  type DatosDeToma,
  type Recurso,
  type RespuestaDeEnvio,
  type RespuestaDeSubida,
  type RespuestaDeTraida,
  type ResultadoDeCambio,
} from '@rhymelab/contratos';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { crearAplicacion } from '../src/aplicacion';
import * as esquema from '../src/bd/esquema';
import type { ConfiguracionDeApp } from '../src/configuracion';
import { AlmacenamientoFalso } from './almacenamiento-falso';

export const ORIGEN = 'http://localhost:5173';
export const CONTRASENA = 'una-clave-larga-1';
const MIGRACIONES = fileURLToPath(new URL('../migraciones', import.meta.url));

export const MINUTO = 60_000;

const CONFIGURACION: ConfiguracionDeApp = {
  secretoSesion: 'secreto-de-pruebas-con-mas-de-32-caracteres',
  origenApp: ORIGEN,
  cabeceraIp: '',
  directorioApp: '',
};

/** Reloj que solo avanza cuando la prueba lo pide. */
export class RelojDePrueba {
  #ahora = Date.now();
  readonly leer = () => new Date(this.#ahora);
  avanzar(milisegundos: number): void {
    this.#ahora += milisegundos;
  }
}

export interface Peticion {
  readonly metodo?: string;
  readonly cuerpo?: unknown;
  readonly cookie?: string;
  readonly ip?: string;
  readonly cabeceras?: Record<string, string>;
}

let contadorDeIp = 0;
/** Cada usuario de prueba llega desde su propia IP, para no compartir límites. */
export function ipNueva(): string {
  contadorDeIp += 1;
  return `10.0.${Math.floor(contadorDeIp / 250)}.${(contadorDeIp % 250) + 1}`;
}

interface OpcionesDeEntorno {
  /** Por defecto hay un almacenamiento en memoria. */
  readonly conAlmacenamiento?: boolean;
  readonly origenDelAlmacenamiento?: string;
}

export async function crearEntorno(
  cambios: Partial<ConfiguracionDeApp> = {},
  { conAlmacenamiento = true, origenDelAlmacenamiento }: OpcionesDeEntorno = {},
) {
  const cliente = await PGlite.create();
  const bd = drizzle({ client: cliente, schema: esquema });
  await migrate(bd, { migrationsFolder: MIGRACIONES });
  const reloj = new RelojDePrueba();
  const almacenamiento = new AlmacenamientoFalso(reloj.leer);
  const app = crearAplicacion({
    bd,
    reloj: reloj.leer,
    configuracion: { ...CONFIGURACION, ...cambios },
    almacenamiento: conAlmacenamiento ? almacenamiento : undefined,
    origenDelAlmacenamiento,
  });

  async function pedir(ruta: string, peticion: Peticion = {}): Promise<Response> {
    const { metodo = 'GET', cuerpo, cookie, ip = '10.9.9.9', cabeceras } = peticion;
    const headers = new Headers({ origin: ORIGEN });
    if (cuerpo !== undefined) headers.set('content-type', 'application/json');
    if (cookie !== undefined) headers.set('cookie', cookie);
    for (const [nombre, valor] of Object.entries(cabeceras ?? {})) headers.set(nombre, valor);
    return app.request(
      ruta,
      { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) },
      { ipConexion: ip },
    );
  }

  async function registrar(nombre = 'Ana'): Promise<UsuarioDePrueba> {
    const email = `${randomUUID()}@prueba.test`;
    const respuesta = await pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre, email, contrasena: CONTRASENA },
      ip: ipNueva(),
    });
    if (respuesta.status !== 201) {
      throw new Error(`El registro respondió ${respuesta.status}: ${await respuesta.text()}`);
    }
    const { usuario } = (await respuesta.json()) as { usuario: { id: string } };
    return new UsuarioDePrueba(usuario.id, email, cookieDe(respuesta), pedir);
  }

  return { app, bd, reloj, almacenamiento, pedir, registrar, cerrar: () => cliente.close() };
}

export type Entorno = Awaited<ReturnType<typeof crearEntorno>>;

/** Lo que se declara al pedir una subida. */
export function subidaDePrueba(cambios: Record<string, unknown> = {}) {
  return { clase: 'pista', nombre: 'beat.mp3', tipo: 'audio/mpeg', bytes: 1_000, ...cambios };
}

/** Pide una subida, sin subir nada todavía. */
export async function pedirSubida(
  usuario: UsuarioDePrueba,
  cambios: Record<string, unknown> = {},
): Promise<RespuestaDeSubida> {
  const cuerpo = subidaDePrueba(cambios);
  const respuesta = await usuario.pedir('/api/biblioteca/subidas', { metodo: 'POST', cuerpo });
  if (respuesta.status !== 201) {
    throw new Error(`La subida respondió ${respuesta.status}: ${await respuesta.text()}`);
  }
  return (await respuesta.json()) as RespuestaDeSubida;
}

export function confirmar(usuario: UsuarioDePrueba, id: string): Promise<Response> {
  return usuario.pedir(`/api/biblioteca/subidas/${id}/confirmacion`, { metodo: 'POST' });
}

/** Los tres pasos de una subida. Devuelve el identificador del archivo confirmado. */
export async function subirArchivo(
  { almacenamiento }: Pick<Entorno, 'almacenamiento'>,
  usuario: UsuarioDePrueba,
  clase: ClaseDeArchivo,
  bytes = 1_000,
): Promise<string> {
  const { archivoId, url } = await pedirSubida(usuario, {
    clase,
    bytes,
    nombre: `${clase}.wav`,
    tipo: 'audio/wav',
  });
  if (!almacenamiento.poner(url, 'audio/wav', bytes)) throw new Error('El PUT no se aceptó');
  const { status } = await confirmar(usuario, archivoId);
  if (status !== 200) throw new Error(`La confirmación respondió ${status}`);
  return archivoId;
}

function buscarCookie(respuesta: Response, nombre: RegExp): string {
  const cookies = respuesta.headers.getSetCookie().map((cookie) => cookie.split(';')[0] ?? '');
  return cookies.find((cookie) => nombre.test(cookie)) ?? '';
}

/** Cookie de sesión de una respuesta, lista para reenviarla. */
export function cookieDe(respuesta: Response): string {
  return buscarCookie(respuesta, /session_token=/);
}

/** Cookie que reconoce al navegador, aparte de la sesión. */
export function cookieDeDispositivo(respuesta: Response): string {
  return buscarCookie(respuesta, /dispositivo=/);
}

export interface DatosPorRecurso {
  libretas: DatosDeLibreta;
  letras: DatosDeLetra;
  ajustes: DatosDeAjuste;
  sesiones: DatosDeSesionDeEntrenamiento;
  estimulos: DatosDeEstimulo;
  pistas: DatosDePista;
  tomas: DatosDeToma;
}

type CambioDePrueba<D> = {
  readonly idCambio?: string;
  readonly id: string;
  readonly versionConocida: number;
} & ({ readonly datos: D } | { readonly eliminado: true });

function completar<D>(cambio: CambioDePrueba<D>) {
  return { idCambio: randomUUID(), eliminado: false, ...cambio };
}

export class UsuarioDePrueba {
  constructor(
    readonly id: string,
    readonly email: string,
    readonly cookie: string,
    private readonly pedirAlServidor: Entorno['pedir'],
  ) {}

  pedir(ruta: string, peticion: Peticion = {}): Promise<Response> {
    return this.pedirAlServidor(ruta, { cookie: this.cookie, ...peticion });
  }

  enviarCrudo(recurso: Recurso, cuerpo: unknown): Promise<Response> {
    return this.pedir(`/api/sincronizacion/${recurso}`, { metodo: 'POST', cuerpo });
  }

  /** Envía un cambio y devuelve su resultado. */
  async enviar<R extends Recurso>(
    recurso: R,
    cambio: CambioDePrueba<DatosPorRecurso[R]>,
  ): Promise<ResultadoDeCambio<DatosPorRecurso[R]>> {
    const respuesta = await this.enviarCrudo(recurso, { cambios: [completar(cambio)] });
    if (respuesta.status !== 200) {
      throw new Error(`El envío respondió ${respuesta.status}: ${await respuesta.text()}`);
    }
    const { resultados } = (await respuesta.json()) as RespuestaDeEnvio<DatosPorRecurso[R]>;
    const [resultado] = resultados;
    if (resultado === undefined || resultados.length !== 1) throw new Error('Falta el resultado');
    return resultado;
  }

  async traer<R extends Recurso>(
    recurso: R,
    consulta = '',
  ): Promise<RespuestaDeTraida<DatosPorRecurso[R]>> {
    const respuesta = await this.pedir(`/api/sincronizacion/${recurso}${consulta}`);
    if (respuesta.status !== 200) {
      throw new Error(`La traída respondió ${respuesta.status}: ${await respuesta.text()}`);
    }
    return (await respuesta.json()) as RespuestaDeTraida<DatosPorRecurso[R]>;
  }

  /** Crea una libreta vacía y devuelve su identificador. */
  async crearLibreta(): Promise<string> {
    const id = randomUUID();
    await this.enviar('libretas', { id, versionConocida: 0, datos: libretaDePrueba() });
    return id;
  }

  /** Crea una letra en una libreta nueva y devuelve su identificador. */
  async crearLetra(cambios: Partial<DatosDeLetra> = {}): Promise<string> {
    const id = randomUUID();
    const datos = letraDePrueba(cambios.libretaId ?? (await this.crearLibreta()), cambios);
    await this.enviar('letras', { id, versionConocida: 0, datos });
    return id;
  }
}

export function libretaDePrueba(cambios: Partial<DatosDeLibreta> = {}): DatosDeLibreta {
  return { nombre: 'Cuaderno', pronunciaciones: [], ...cambios };
}

export function letraDePrueba(
  libretaId: string,
  cambios: Partial<DatosDeLetra> = {},
): DatosDeLetra {
  return {
    libretaId,
    titulo: 'Sin título',
    texto: 'mente frágil\nsiempre ágil',
    rimasManuales: [],
    acentosForzados: [],
    copiaDe: null,
    ...cambios,
  };
}

export function sesionDePrueba(
  cambios: Partial<DatosDeSesionDeEntrenamiento> = {},
): DatosDeSesionDeEntrenamiento {
  const { iniciadaEn = '2026-12-01T15:00:00.000Z', duracionSegundos = 300 } = cambios;
  const fin = Date.parse(iniciadaEn) + duracionSegundos * 1000;
  return {
    modo: 'conceptos',
    intervalo: { unidad: 'compases', cada: 4 },
    iniciadaEn,
    finalizadaEn: new Date(fin).toISOString(),
    duracionSegundos,
    estimulos: ['la calle', 'el tiempo', 'la calle'],
    ...cambios,
  };
}

export function pistaDePrueba(
  archivoId: string,
  cambios: Partial<DatosDePista> = {},
): DatosDePista {
  return {
    nombre: 'beat.mp3',
    archivoId,
    duracionSegundos: 183.4567,
    bpm: 101.5,
    compas: { pulsos: 3, figura: 4 },
    primerTiempo: 0.31,
    ...cambios,
  };
}

export function tomaDePrueba(
  letraId: string,
  archivoId: string,
  cambios: Partial<DatosDeToma> = {},
): DatosDeToma {
  return {
    letraId,
    archivoId,
    duracionSegundos: 12.345,
    inicioDePista: -1.5,
    latencia: 0.0971,
    desfase: -2,
    beat: {
      pista: { nombre: 'beat.mp3', duracion: 183.4567 },
      ajustes: {
        bpm: 93.7,
        compas: { pulsos: 6, figura: 8 },
        primerTiempo: 0.29,
        loopActivo: true,
        loop: { compasInicial: 8, compases: 4 },
        velocidad: 1.25,
        tono: -2,
      },
    },
    grabadaEn: '2026-12-20T10:00:00.123Z',
    ...cambios,
  };
}

export const AJUSTE_DE_PRUEBA: DatosDeAjuste = {
  perfil: 'latino',
  tolerancia: 'estricta',
  alcanceVersos: 4,
};

export { ID_DE_AJUSTES };
