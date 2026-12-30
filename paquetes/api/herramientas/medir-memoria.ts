/**
 * Mide la memoria del proceso de la API en reposo y con 50 peticiones por segundo.
 * La base es PGlite en este proceso, expuesta en 127.0.0.1; la API corre aparte.
 */
import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const ANFITRION = '127.0.0.1';
const PUERTO_BD = 54_329;
const PUERTO_API = 54_330;
const ORIGEN = `http://${ANFITRION}:${PUERTO_API}`;
const PETICIONES_POR_SEGUNDO = 50;
const SEGUNDOS = 30;

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

async function memoriaDe(proceso: ChildProcess): Promise<number> {
  const respuesta = once(proceso, 'message');
  proceso.send('memoria');
  const [bytes] = (await respuesta) as [number];
  return Math.round(bytes / 1024 / 1024);
}

function escribir(ruta: string, cuerpo: unknown, cookie = ''): Promise<Response> {
  return fetch(`${ORIGEN}${ruta}`, {
    method: 'POST',
    headers: { origin: ORIGEN, 'content-type': 'application/json', cookie },
    body: JSON.stringify(cuerpo),
  });
}

async function esperarServidor(): Promise<void> {
  for (let intento = 0; intento < 100; intento += 1) {
    try {
      await fetch(`${ORIGEN}/api/sesion`);
      return;
    } catch {
      await esperar(100);
    }
  }
  throw new Error('El servidor no respondió');
}

async function registrar(): Promise<string> {
  const email = `${crypto.randomUUID()}@prueba.test`;
  const cuerpo = { nombre: 'Medición', email, contrasena: 'clave-de-medicion' };
  const respuesta = await escribir('/api/registro', cuerpo);
  if (respuesta.status !== 201) throw new Error(`Registro: ${respuesta.status}`);
  return respuesta.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

function cambio(id: string, datos: unknown) {
  const idCambio = crypto.randomUUID();
  return { cambios: [{ idCambio, id, versionConocida: 0, eliminado: false, datos }] };
}

function letra(libretaId: string) {
  return {
    libretaId,
    titulo: 'Medición',
    texto: 'mente frágil, siempre ágil\n'.repeat(96),
    rimasManuales: [],
    acentosForzados: [],
    copiaDe: null,
  };
}

/** Mitad guardados de letras de 96 versos, mitad traídas. */
async function cargar(cookie: string): Promise<Map<number, number>> {
  const libretaId = crypto.randomUUID();
  const libreta = { nombre: 'Medición', pronunciaciones: [] };
  await escribir('/api/sincronizacion/libretas', cambio(libretaId, libreta), cookie);

  const estados = new Map<number, number>();
  const pendientes: Promise<void>[] = [];
  const inicio = performance.now();
  for (let i = 0; i < PETICIONES_POR_SEGUNDO * SEGUNDOS; i += 1) {
    await esperar(Math.max(0, inicio + (i * 1000) / PETICIONES_POR_SEGUNDO - performance.now()));
    const peticion =
      i % 2 === 0
        ? escribir('/api/sincronizacion/letras', cambio(crypto.randomUUID(), letra(libretaId)), cookie)
        : fetch(`${ORIGEN}/api/sincronizacion/letras?limite=20`, { headers: { cookie } });
    pendientes.push(
      peticion.then(async (respuesta) => {
        await respuesta.arrayBuffer();
        estados.set(respuesta.status, (estados.get(respuesta.status) ?? 0) + 1);
      }),
    );
  }
  await Promise.all(pendientes);
  console.info(`Duración: ${((performance.now() - inicio) / 1000).toFixed(1)} s`);
  return estados;
}

function lanzar(archivo: string): ChildProcess {
  return fork(fileURLToPath(new URL(archivo, import.meta.url)), [], {
    env: {
      ...process.env,
      ENTORNO: 'desarrollo',
      PORT: String(PUERTO_API),
      ANFITRION,
      DATABASE_URL: `postgres://postgres:postgres@${ANFITRION}:${PUERTO_BD}/postgres`,
      CONEXIONES_BD: '1',
      SECRETO_SESION: 'solo-desarrollo-no-usar-en-produccion',
      ORIGEN_APP: ORIGEN,
    },
  });
}

const base = await PGlite.create();
const servidorDeBase = new PGLiteSocketServer({ db: base, host: ANFITRION, port: PUERTO_BD });
await servidorDeBase.start();

const [codigo] = (await once(lanzar('../src/migrar.ts'), 'exit')) as [number | null];
if (codigo !== 0) throw new Error('Fallaron las migraciones');
const api = lanzar('./servidor-medido.ts');

try {
  await esperarServidor();
  await esperar(3_000);
  console.info(`En reposo, recién iniciada: ${await memoriaDe(api)} MB`);
  const cookie = await registrar();
  const estados = await cargar(cookie);
  console.info(`Con ${PETICIONES_POR_SEGUNDO} peticiones/s: ${await memoriaDe(api)} MB`);
  console.info('Respuestas por estado:', Object.fromEntries(estados));
  await esperar(10_000);
  console.info(`En reposo, tras la carga: ${await memoriaDe(api)} MB`);
} finally {
  api.kill();
  await servidorDeBase.stop();
  await base.close();
}
