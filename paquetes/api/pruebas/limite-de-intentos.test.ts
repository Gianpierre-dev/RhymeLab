import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limiteIntentos, usuario } from '../src/bd/esquema';
import { CONTRASENA, crearEntorno, ipNueva, MINUTO, type Entorno } from './ayudas';

let entorno: Entorno;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());

function ingresar(email: string, contrasena: string, ip: string, cabeceras = {}) {
  return entorno.pedir('/api/ingreso', {
    metodo: 'POST',
    cuerpo: { email, contrasena },
    ip,
    cabeceras,
  });
}

async function estadosDe(cantidad: number, intento: (i: number) => Promise<Response>) {
  const estados: number[] = [];
  for (let i = 0; i < cantidad; i += 1) estados.push((await intento(i)).status);
  return estados;
}

describe('límite de intentos de ingreso', () => {
  it('no se esquiva con mayúsculas ni espacios, y se libera al pasar la ventana', async () => {
    const ana = await entorno.registrar();
    const ip = ipNueva();
    const formas = [ana.email, ana.email.toUpperCase(), `  ${ana.email}`, `${ana.email} `];
    const estados = await estadosDe(10, (i) =>
      ingresar(formas[i % formas.length] ?? ana.email, 'clave-equivocada', ip),
    );
    expect(estados).toEqual(Array(10).fill(401));

    const bloqueado = await ingresar(` ${ana.email.toUpperCase()} `, CONTRASENA, ip);
    expect(bloqueado.status).toBe(429);
    expect(Number(bloqueado.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await bloqueado.json()).toEqual({
      error: {
        codigo: 'demasiados_intentos',
        mensaje: 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
      },
    });
    expect(bloqueado.headers.getSetCookie()).toEqual([]);

    const claves = await entorno.bd.select().from(limiteIntentos);
    const deAna = claves.filter(({ clave }) => clave.includes(ana.email));
    expect(deAna.map(({ clave }) => clave).sort()).toEqual([
      `ingreso:cuenta:${ana.email}`,
      `ingreso:cuenta-ip:${ip}:${ana.email}`,
    ].sort());

    entorno.reloj.avanzar(16 * MINUTO);
    expect((await ingresar(ana.email, CONTRASENA, ip)).status).toBe(200);
  });

  it('frena a una IP que prueba muchas cuentas', async () => {
    const ip = ipNueva();
    const estados = await estadosDe(31, (i) => ingresar(`a${i}@prueba.test`, 'clave-mala', ip));
    expect(estados.slice(0, 30)).toEqual(Array(30).fill(401));
    expect(estados[30]).toBe(429);
  });

  it('frena los intentos sobre una cuenta repartidos entre muchas IP', async () => {
    const estados = await estadosDe(51, () => ingresar('blanco@prueba.test', 'mala', ipNueva()));
    expect(estados.slice(0, 50)).toEqual(Array(50).fill(401));
    expect(estados[50]).toBe(429);
  });

  it('los intentos simultáneos cuentan todos', async () => {
    const ip = ipNueva();
    const respuestas = await Promise.all(
      Array.from({ length: 14 }, () => ingresar('rafaga@prueba.test', 'mala', ip)),
    );
    const estados = respuestas.map(({ status }) => status);
    expect(estados.filter((estado) => estado === 401)).toHaveLength(10);
    expect(estados.filter((estado) => estado === 429)).toHaveLength(4);
  });

  it('un ingreso correcto reinicia la cuenta de fallos de esa persona', async () => {
    const ana = await entorno.registrar();
    const ip = ipNueva();
    await estadosDe(9, () => ingresar(ana.email, 'mala', ip));
    expect((await ingresar(ana.email, CONTRASENA, ip)).status).toBe(200);
    expect((await ingresar(ana.email, 'mala', ip)).status).toBe(401);
    expect((await ingresar(ana.email, CONTRASENA, ip)).status).toBe(200);
  });

  it('ignora las cabeceras de IP que inventa el cliente si no hay proxy configurado', async () => {
    const ip = ipNueva();
    const estados = await estadosDe(11, (i) =>
      ingresar('cabecera@prueba.test', 'mala', ip, {
        'x-forwarded-for': `1.2.3.${i}`,
        'x-real-ip': `1.2.3.${i}`,
      }),
    );
    expect(estados[10]).toBe(429);
  });

  it('agrupa las direcciones IPv6 de una misma red', async () => {
    const estados = await estadosDe(31, (i) =>
      ingresar(`v6-${i}@prueba.test`, 'mala', `2001:db8:1:2::${i.toString(16)}`),
    );
    expect(estados[30]).toBe(429);
  });
});

describe('límite de intentos de registro', () => {
  it('frena a una IP que crea muchas cuentas y no guarda la que sobra', async () => {
    const ip = ipNueva();
    const antes = await entorno.bd.$count(usuario);
    const estados = await estadosDe(11, (i) =>
      entorno.pedir('/api/registro', {
        metodo: 'POST',
        cuerpo: { nombre: 'Bot', email: `bot${i}@prueba.test`, contrasena: CONTRASENA },
        ip,
      }),
    );
    expect(estados).toEqual([...Array<number>(10).fill(201), 429]);
    expect(await entorno.bd.$count(usuario)).toBe(antes + 10);
  });
});

describe('con un proxy de confianza', () => {
  it('usa la IP de la cabecera configurada', async () => {
    const conProxy = await crearEntorno({ cabeceraIp: 'x-real-ip' });
    const intentar = (ip: string, i: number) =>
      conProxy.pedir('/api/ingreso', {
        metodo: 'POST',
        cuerpo: { email: `p${i}@prueba.test`, contrasena: 'mala' },
        cabeceras: { 'x-real-ip': ip },
      });
    const estados = await estadosDe(31, (i) => intentar('1.1.1.1', i));
    expect(estados[30]).toBe(429);
    expect((await intentar('2.2.2.2', 99)).status).toBe(401);
    await conProxy.cerrar();
  });

  it('si la cabecera falta o no trae una IP, cuenta la de la conexión', async () => {
    const conProxy = await crearEntorno({ cabeceraIp: 'x-forwarded-for' });
    const intentar = (i: number, ip: string) =>
      conProxy.pedir('/api/ingreso', {
        metodo: 'POST',
        cuerpo: { email: `n${i}@prueba.test`, contrasena: 'mala' },
        ip,
        cabeceras: i % 2 === 0 ? {} : { 'x-forwarded-for': `1.2.3.4, inventada-${i}` },
      });
    const ip = ipNueva();
    const estados = await estadosDe(31, (i) => intentar(i, ip));
    expect(estados[29]).toBe(401);
    expect(estados[30]).toBe(429);
    expect((await intentar(99, ipNueva())).status).toBe(401);
    await conProxy.cerrar();
  });
});
