import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { crearAplicacion } from '../src/aplicacion';
import { conectar } from '../src/bd/conexion';
import { CONTRASENA, cookieDe, letraDePrueba, libretaDePrueba, ORIGEN } from './ayudas';

/*
 * El resto de las pruebas usa el controlador de PGlite; producción usa postgres.js.
 * El servidor de socket comparte un solo proceso de Postgres y mezcla las sentencias
 * sin nombre de conexiones distintas, así que se usa una: esto comprueba el
 * controlador, no los bloqueos entre transacciones.
 */
let base: PGlite;
let servidor: PGLiteSocketServer;
let conexion: ReturnType<typeof conectar>;
let app: ReturnType<typeof crearAplicacion>;

beforeAll(async () => {
  base = await PGlite.create();
  servidor = new PGLiteSocketServer({ db: base, host: '127.0.0.1', port: 0, maxConnections: 10 });
  await servidor.start();
  const url = `postgres://postgres:postgres@${servidor.getServerConn()}/postgres`;
  conexion = conectar({ url, conexiones: 1 });
  await migrate(conexion.bd, {
    migrationsFolder: fileURLToPath(new URL('../migraciones', import.meta.url)),
  });
  app = crearAplicacion({
    bd: conexion.bd,
    reloj: () => new Date(),
    configuracion: {
      secretoSesion: 'secreto-de-pruebas-con-mas-de-32-caracteres',
      origenApp: ORIGEN,
      cabeceraIp: '',
      directorioApp: '',
    },
  });
});
afterAll(async () => {
  await conexion.cerrar();
  await servidor.stop();
  await base.close();
});

async function pedir(ruta: string, cookie = '', cuerpo?: unknown): Promise<Response> {
  const headers = { origin: ORIGEN, cookie, 'content-type': 'application/json' };
  const opciones = { method: cuerpo === undefined ? 'GET' : 'POST', headers };
  return app.request(
    ruta,
    cuerpo === undefined ? opciones : { ...opciones, body: JSON.stringify(cuerpo) },
    { ipConexion: '10.1.1.1' },
  );
}

it('registro, sincronización y límites funcionan con postgres.js', async () => {
  const email = 'ana@prueba.test';
  const registro = await pedir('/api/registro', '', { nombre: 'Ana', email, contrasena: CONTRASENA });
  expect(registro.status).toBe(201);
  const cookie = cookieDe(registro);
  const enviar = async (recurso: string, id: string, versionConocida: number, datos: unknown) => {
    const cambio = { idCambio: randomUUID(), id, versionConocida, eliminado: false, datos };
    const respuesta = await pedir(`/api/sincronizacion/${recurso}`, cookie, { cambios: [cambio] });
    expect(respuesta.status).toBe(200);
    return ((await respuesta.json()) as { resultados: { estado: string }[] }).resultados[0]?.estado;
  };

  const libretaId = randomUUID();
  const id = randomUUID();
  expect(await enviar('libretas', libretaId, 0, libretaDePrueba())).toBe('aplicado');
  expect(await enviar('letras', id, 0, letraDePrueba(libretaId))).toBe('aplicado');
  const estados = await Promise.all(
    ['uno', 'dos', 'tres', 'cuatro'].map((texto) =>
      enviar('letras', id, 1, letraDePrueba(libretaId, { texto })),
    ),
  );
  expect(estados.filter((estado) => estado === 'aplicado')).toHaveLength(1);
  expect(estados.filter((estado) => estado === 'copia_en_conflicto')).toHaveLength(3);

  const traida = await pedir('/api/sincronizacion/letras', cookie);
  const { registros, cursor } = (await traida.json()) as { registros: unknown[]; cursor: unknown };
  expect(registros).toHaveLength(4);
  expect(cursor).toBe(6);

  // Eliminar la libreta numera sus letras con parámetros que postgres.js debe tipar bien.
  const borrado = { idCambio: randomUUID(), id: libretaId, versionConocida: 1, eliminado: true };
  const eliminacion = await pedir('/api/sincronizacion/libretas', cookie, { cambios: [borrado] });
  expect(await eliminacion.json()).toMatchObject({ resultados: [{ estado: 'aplicado' }] });
  const eliminadas = await pedir(`/api/sincronizacion/letras?desde=${String(cursor)}`, cookie);
  expect(await eliminadas.json()).toMatchObject({
    registros: Array(4).fill({ eliminado: true }),
    cursor: 11,
    hayMas: false,
  });

  const intentos = await Promise.all(
    Array.from({ length: 14 }, () => pedir('/api/ingreso', '', { email, contrasena: 'mala' })),
  );
  expect(intentos.filter(({ status }) => status === 429)).toHaveLength(4);
});
