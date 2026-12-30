import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limiteIntentos } from '../../src/bd/esquema';
import {
  CONTRASENA,
  cookieDe,
  cookieDeDispositivo,
  crearEntorno,
  ipNueva,
  MINUTO,
  type Entorno,
} from '../ayudas';

let entorno: Entorno;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());

interface Intento {
  readonly cookie?: string;
  readonly ip?: string;
  readonly cabeceras?: Record<string, string>;
}

function ingresar(
  email: string,
  contrasena: string,
  { ip = ipNueva(), ...resto }: Intento = {},
  donde: Entorno = entorno,
) {
  return donde.pedir('/api/ingreso', {
    metodo: 'POST',
    cuerpo: { email, contrasena },
    ip,
    ...resto,
  });
}

async function estados(cantidad: number, intento: (i: number) => Promise<Response>) {
  const lista: number[] = [];
  for (let i = 0; i < cantidad; i += 1) lista.push((await intento(i)).status);
  return lista;
}

async function dispositivoDe(email: string, donde: Entorno = entorno) {
  return cookieDeDispositivo(await ingresar(email, CONTRASENA, {}, donde));
}

/** Gasta el tope global: desde aquí, 401 o 200 con una cookie significa que se la reconoció. */
async function agotarCuenta(email: string, donde: Entorno = entorno) {
  const lista = await estados(51, () => ingresar(email, 'mala', {}, donde));
  // Un ingreso correcto previo sin cookie también cuenta, así que el tope puede llegar antes.
  expect(lista.at(-1)).toBe(429);
}

describe('cuándo se emite la cookie', () => {
  it('nunca sin acertar la contraseña', async () => {
    const ana = await entorno.registrar();
    const buena = await dispositivoDe(ana.email);
    const respuestas = [
      await ingresar(ana.email, 'mala'),
      await ingresar(ana.email, 'mala', { cookie: buena }),
      await ingresar('nadie@prueba.test', CONTRASENA),
      await ingresar('nadie@prueba.test', CONTRASENA, { cookie: buena }),
      await ingresar('no-es-un-email', CONTRASENA),
      await ingresar(ana.email, CONTRASENA, { cabeceras: { origin: 'https://ajeno.test' } }),
      // Registrar un email que ya existe no debe dar una cookie de esa cuenta.
      await entorno.pedir('/api/registro', {
        metodo: 'POST',
        cuerpo: { nombre: 'Otro', email: ana.email, contrasena: 'otra-clave-larga' },
        ip: ipNueva(),
      }),
    ];
    expect(respuestas.map(({ status }) => status)).toEqual([401, 401, 401, 401, 400, 403, 409]);
    for (const { headers } of respuestas) expect(headers.getSetCookie()).toEqual([]);
  });

  it('acompaña a la cookie de sesión sin pisarla', async () => {
    const ana = await entorno.registrar();
    const respuesta = await ingresar(ana.email, CONTRASENA);
    expect(cookieDe(respuesta)).not.toBe('');
    expect(cookieDeDispositivo(respuesta)).toMatch(
      /^rhymelab\.dispositivo=[\da-f-]{36}\.\d+\.[\w-]{43}$/,
    );
  });
});

describe('firma', () => {
  it('no vale firmada con otro secreto, ni la firma de la sesión', async () => {
    const otro = await crearEntorno({ secretoSesion: 'otro-secreto-de-pruebas-de-mas-de-32-caracteres' });
    const ana = await entorno.registrar();
    const enOtro = await otro.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Ana', email: ana.email, contrasena: CONTRASENA },
      ip: ipNueva(),
    });
    const ajena = cookieDeDispositivo(enOtro);
    expect(ajena).not.toBe('');
    await agotarCuenta(ana.email);
    const firmaDeSesion = decodeURIComponent(ana.cookie.split('=')[1] ?? '').split('.')[1] ?? '';
    const conSesion = `rhymelab.dispositivo=${randomUUID()}.9999999999.${firmaDeSesion
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .slice(0, 43)}`;
    for (const cookie of [ajena, conSesion]) {
      expect((await ingresar(ana.email, CONTRASENA, { cookie })).status).toBe(429);
    }
    await otro.cerrar();
    // Crea una segunda base con todas las migraciones y agota los 50 intentos de la cuenta.
  }, 30_000);

  it('cada forma malformada se ignora sin fallar', async () => {
    const ana = await entorno.registrar();
    const buena = await dispositivoDe(ana.email);
    await agotarCuenta(ana.email);
    const [nombre = '', valor = ''] = buena.split('=');
    const [id = '', vence = '', firma = ''] = valor.split('.');
    // El último carácter base64url de 32 bytes tiene bits sobrantes: no debe haber dos formas válidas.
    const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const ultimo = alfabeto.indexOf(firma.at(-1) ?? '');
    const equivalente = `${firma.slice(0, -1)}${alfabeto[ultimo ^ 1] ?? ''}`;
    const malas = [
      `${id}.${vence}.${equivalente}`,
      `${id.toUpperCase()}.${vence}.${firma}`,
      `${id}.0${vence}.${firma}`,
      `${id}.999999999999.${firma}`,
      `${id}.${vence}.${firma.slice(0, 42)}`,
      `${id}.${vence}.${firma.slice(0, 42)}%C3%B1`,
      `${id}.${vence}.${firma}%0A`,
      `${id}.${vence}.${'A'.repeat(43)}`,
      `.${vence}.${firma}`,
      'x'.repeat(7_000),
    ].filter((v) => v !== valor);
    for (const mala of malas) {
      const { status } = await ingresar(ana.email, CONTRASENA, { cookie: `${nombre}=${mala}` });
      expect(status, mala.slice(0, 100)).toBe(429);
    }
    expect((await ingresar(ana.email, CONTRASENA, { cookie: buena })).status).toBe(200);
  });

  it('vence en el segundo exacto', async () => {
    const propio = await crearEntorno();
    const ana = await propio.registrar();
    const cookie = await dispositivoDe(ana.email, propio);
    const vence = Number(cookie.split('.')[2]);
    propio.reloj.avanzar((vence - 2) * 1000 - propio.reloj.leer().getTime());
    await agotarCuenta(ana.email, propio);
    expect((await ingresar(ana.email, 'mala', { cookie }, propio)).status).toBe(401);
    propio.reloj.avanzar(2_000);
    expect((await ingresar(ana.email, CONTRASENA, { cookie }, propio)).status).toBe(429);
    await propio.cerrar();
  });

  it('se reconoce con el email escrito de otra forma, y la forma no da un contador nuevo', async () => {
    const ana = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    const formas = [ana.email, ana.email.toUpperCase(), `  ${ana.email}\t`, `\u00A0${ana.email}`];
    const lista = await estados(12, (i) =>
      ingresar(formas[i % formas.length] ?? '', 'mala', { cookie }),
    );
    expect(lista).toEqual([...Array<number>(10).fill(401), 429, 429]);
  });
});

describe('qué gana quien roba la cookie', () => {
  it('10 intentos cada 15 minutos aunque cambie de IP, también en ráfaga', async () => {
    const ana = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    const rafaga = await Promise.all(
      Array.from({ length: 25 }, () => ingresar(ana.email, 'mala', { cookie })),
    );
    expect(rafaga.filter(({ status }) => status === 401)).toHaveLength(10);
    expect((await ingresar(ana.email, CONTRASENA, { cookie })).status).toBe(429);
    entorno.reloj.avanzar(14 * MINUTO);
    expect((await ingresar(ana.email, 'mala', { cookie })).status).toBe(429);
    entorno.reloj.avanzar(2 * MINUTO);
    expect(await estados(11, () => ingresar(ana.email, 'mala', { cookie }))).toEqual([
      ...Array<number>(10).fill(401),
      429,
    ]);
  });

  it('el límite por IP también rige con cookies válidas', async () => {
    const ip = ipNueva();
    const lista: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const usuario = await entorno.registrar();
      const cookie = await dispositivoDe(usuario.email);
      lista.push(...(await estados(8, () => ingresar(usuario.email, 'mala', { cookie, ip }))));
    }
    expect(lista).toEqual([...Array<number>(30).fill(401), 429, 429]);
  });

  it('no sirve para otra cuenta ni reinicia sus contadores', async () => {
    const ana = await entorno.registrar();
    const beto = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    const ip = ipNueva();
    expect(await estados(10, () => ingresar(beto.email, 'mala', { cookie, ip }))).not.toContain(429);
    // Ingresar en la cuenta propia desde la misma IP no limpia el contador ajeno.
    expect((await ingresar(ana.email, CONTRASENA, { cookie, ip })).status).toBe(200);
    expect((await ingresar(beto.email, 'mala', { cookie, ip })).status).toBe(429);
    const claves = (await entorno.bd.select().from(limiteIntentos)).map(({ clave }) => clave);
    expect(claves.filter((c) => c.includes('dispositivo') && c.includes(beto.email))).toEqual([]);
  });

  it('inventar identificadores no multiplica los intentos', async () => {
    const ana = await entorno.registrar();
    const firma = 'A'.repeat(43);
    const ip = ipNueva();
    const lista = await estados(11, () =>
      ingresar(ana.email, 'mala', {
        ip,
        cookie: `rhymelab.dispositivo=${randomUUID()}.9999999999.${firma}`,
      }),
    );
    expect(lista[10]).toBe(429);
  });
});

describe('enumeración', () => {
  it('con una cookie ajena, una cuenta que existe y una que no responden igual', async () => {
    const ana = await entorno.registrar();
    const beto = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    const observar = async (email: string) => {
      const ip = ipNueva();
      const vistos: unknown[] = [];
      for (let i = 0; i < 12; i += 1) {
        const respuesta = await ingresar(email, 'mala', { cookie, ip });
        vistos.push([respuesta.status, await respuesta.text(), [...respuesta.headers]]);
      }
      return vistos;
    };
    expect(await observar(beto.email)).toEqual(await observar(`${randomUUID()}@prueba.test`));
  });

  it('bloqueado, la contraseña correcta y la incorrecta responden igual', async () => {
    const ana = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    await estados(10, () => ingresar(ana.email, 'mala', { cookie }));
    const ver = async (contrasena: string) => {
      const respuesta = await ingresar(ana.email, contrasena, { cookie });
      return [respuesta.status, await respuesta.text(), [...respuesta.headers]];
    };
    expect(await ver(CONTRASENA)).toEqual(await ver('mala'));
  });
});
