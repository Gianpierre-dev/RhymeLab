import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limiteIntentos, usuario } from '../src/bd/esquema';
import {
  CONTRASENA,
  cookieDe,
  cookieDeDispositivo,
  crearEntorno,
  ipNueva,
  MINUTO,
  type Entorno,
} from './ayudas';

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

  it('agrupa las redes IPv6 /64 de un mismo /56, y no las de otro', async () => {
    const estados = await estadosDe(31, (i) =>
      ingresar(`v56-${i}@prueba.test`, 'mala', `2001:db8:9:ab${i.toString(16).padStart(2, '0')}::1`),
    );
    expect(estados[29]).toBe(401);
    expect(estados[30]).toBe(429);
    const { status } = await ingresar('v56@prueba.test', 'mala', '2001:db8:9:ac00::1');
    expect(status).toBe(401);
  });

  it('la clave del límite y la cuenta usan la misma forma del email', async () => {
    const email = `kiko-${randomUUID()}@prueba.test`;
    const registro = await entorno.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Kiko', email, contrasena: CONTRASENA },
      ip: ipNueva(),
    });
    expect(registro.status).toBe(201);

    // El signo Kelvin (U+212A) es una «k» para `toLowerCase`: es la misma cuenta.
    const formas = [
      email,
      email.toUpperCase(),
      `\t ${email}\n`,
      `\u212A${email.slice(1)}`,
      `\u00A0${email.toUpperCase().replaceAll('K', '\u212A')}`,
    ];
    for (const forma of formas) {
      expect((await ingresar(forma, CONTRASENA, ipNueva())).status, forma).toBe(200);
    }
    const ip = ipNueva();
    const estados = await estadosDe(11, (i) => ingresar(formas[i % formas.length] ?? '', 'mala', ip));
    expect(estados).toEqual([...Array<number>(10).fill(401), 429]);

    const claves = (await entorno.bd.select().from(limiteIntentos)).map(({ clave }) => clave);
    const deKiko = claves.filter((clave) => clave.toLowerCase().includes(email.slice(1)));
    expect(new Set(deKiko.map((clave) => clave.split(':').at(-1)))).toEqual(new Set([email]));

    // Las letras con tilde no se admiten en un email, compuestas ni descompuestas.
    for (const forma of ['jos\u00E9@prueba.test', 'jose\u0301@prueba.test']) {
      expect((await ingresar(forma, 'mala', ipNueva())).status).toBe(400);
    }
  });
});

describe('dispositivo reconocido', () => {
  const DIA = 24 * 60 * MINUTO;

  function ingresarCon(email: string, contrasena: string, cookie?: string, ip = ipNueva()) {
    return entorno.pedir('/api/ingreso', {
      metodo: 'POST',
      cuerpo: { email, contrasena },
      ip,
      cookie,
    });
  }

  /** Un atacante gasta el tope global de la cuenta desde varias IP. */
  async function agotarCuenta(email: string) {
    const estados = await estadosDe(51, () => ingresarCon(email, 'mala'));
    expect(estados[50]).toBe(429);
  }

  async function dispositivoDe(email: string): Promise<string> {
    const cookie = cookieDeDispositivo(await ingresarCon(email, CONTRASENA));
    expect(cookie).not.toBe('');
    return cookie;
  }

  it('el dueño ingresa desde su navegador aunque un atacante agote el tope de la cuenta', async () => {
    const ana = await entorno.registrar();
    const dispositivo = await dispositivoDe(ana.email);
    await agotarCuenta(ana.email);

    expect((await ingresarCon(ana.email, CONTRASENA)).status).toBe(429);
    const ingreso = await ingresarCon(` ${ana.email.toUpperCase()}`, CONTRASENA, dispositivo);
    expect(ingreso.status).toBe(200);
    const sesion = await entorno.pedir('/api/sesion', { cookie: cookieDe(ingreso) });
    expect(await sesion.json()).toMatchObject({ usuario: { id: ana.id } });
    // El ingreso del dueño no le devuelve intentos al atacante.
    expect((await ingresarCon(ana.email, 'mala')).status).toBe(429);
  });

  it('el navegador que creó la cuenta ya queda reconocido', async () => {
    const email = `${randomUUID()}@prueba.test`;
    const registro = await entorno.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Ana', email, contrasena: CONTRASENA },
      ip: ipNueva(),
    });
    await agotarCuenta(email);
    const dispositivo = cookieDeDispositivo(registro);
    expect((await ingresarCon(email, CONTRASENA, dispositivo)).status).toBe(200);
  });

  it('una cookie de otra cuenta, alterada o inventada no da ninguna ventaja', async () => {
    const ana = await entorno.registrar();
    const beto = await entorno.registrar();
    const buena = await dispositivoDe(ana.email);
    const deBeto = await dispositivoDe(beto.email);
    await agotarCuenta(ana.email);

    const [nombre = '', valor = ''] = buena.split('=');
    const [id = '', vence = '', firma = ''] = valor.split('.');
    const otraFirma = `${firma.startsWith('A') ? 'B' : 'A'}${firma.slice(1)}`;
    const alteradas = [
      deBeto,
      `${nombre}=${randomUUID()}.${vence}.${firma}`,
      `${nombre}=${id}.${Number(vence) + 1}.${firma}`,
      `${nombre}=${id}.${vence}.${otraFirma}`,
      `${nombre}=${id}.${vence}.${firma}A`,
      `${nombre}=${id}.${vence}.`,
      `${nombre}=${id}.${vence}`,
      `${nombre}=`,
      `${nombre}=%E0%A4%A`,
    ];
    for (const cookie of alteradas) {
      expect((await ingresarCon(ana.email, CONTRASENA, cookie)).status, cookie).toBe(429);
    }
    expect((await ingresarCon(ana.email, CONTRASENA, buena)).status).toBe(200);
  });

  it('una cookie vencida deja de valer, y cada ingreso la renueva', async () => {
    const ana = await entorno.registrar();
    const primera = await dispositivoDe(ana.email);
    entorno.reloj.avanzar(89 * DIA);
    const renovada = cookieDeDispositivo(await ingresarCon(ana.email, CONTRASENA, primera));
    entorno.reloj.avanzar(2 * DIA);
    await agotarCuenta(ana.email);
    expect((await ingresarCon(ana.email, CONTRASENA, primera)).status).toBe(429);
    expect((await ingresarCon(ana.email, CONTRASENA, renovada)).status).toBe(200);
  });

  it('el dispositivo tiene su propio tope, que no depende de la IP', async () => {
    const ana = await entorno.registrar();
    const dispositivo = await dispositivoDe(ana.email);
    const fallar = () => ingresarCon(ana.email, 'mala', dispositivo);
    expect(await estadosDe(9, fallar)).toEqual(Array(9).fill(401));
    // Acertar reinicia la cuenta, y la cookie renovada sigue siendo el mismo dispositivo.
    const renovada = cookieDeDispositivo(await ingresarCon(ana.email, CONTRASENA, dispositivo));
    expect(renovada.split('.').slice(0, 2)).toHaveLength(2);
    expect(renovada.split('=')[1]?.split('.')[0]).toBe(dispositivo.split('=')[1]?.split('.')[0]);
    expect(await estadosDe(10, fallar)).toEqual(Array(10).fill(401));
    for (const cookie of [dispositivo, renovada]) {
      expect((await ingresarCon(ana.email, CONTRASENA, cookie)).status).toBe(429);
    }
    // Sin la cookie, el dueño usa los límites de siempre.
    expect((await ingresarCon(ana.email, CONTRASENA)).status).toBe(200);
  });

  it('la cookie no lleva datos personales y sobrevive a la salida', async () => {
    const seguro = await crearEntorno({ origenApp: 'https://rhymelab.test' });
    const cabeceras = { origin: 'https://rhymelab.test' };
    const email = 'ana@prueba.test';
    const cuerpo = { nombre: 'Ana', email, contrasena: CONTRASENA };
    const registro = await seguro.pedir('/api/registro', { metodo: 'POST', cuerpo, cabeceras });
    const { usuario: creado } = (await registro.json()) as { usuario: { id: string } };
    const cookie = registro.headers.getSetCookie().find((c) => c.includes('dispositivo=')) ?? '';
    expect(cookie).toMatch(/^__Secure-rhymelab\.dispositivo=/);
    for (const atributo of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) {
      expect(cookie.split('; ')).toContain(atributo);
    }
    expect(cookie).toContain(`Max-Age=${90 * 24 * 60 * 60}`);
    expect(decodeURIComponent(cookie)).not.toMatch(new RegExp(`ana|${creado.id}`, 'i'));

    const salida = await seguro.pedir('/api/salida', {
      metodo: 'POST',
      cookie: cookieDe(registro),
      cabeceras,
    });
    expect(salida.status).toBe(204);
    expect(cookieDeDispositivo(salida)).toBe('');
    await seguro.cerrar();
  });

  it('por sí sola no abre una sesión', async () => {
    const ana = await entorno.registrar();
    const cookie = await dispositivoDe(ana.email);
    expect((await entorno.pedir('/api/sesion', { cookie })).status).toBe(401);
    expect((await ingresarCon(ana.email, 'mala', cookie)).status).toBe(401);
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
