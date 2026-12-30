import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cuenta, sesion, usuario } from '../src/bd/esquema';
import { CONTRASENA, cookieDe, crearEntorno, ipNueva, type Entorno } from './ayudas';

let entorno: Entorno;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());

describe('registro', () => {
  it('crea la cuenta con el email normalizado y abre la sesión', async () => {
    const respuesta = await entorno.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: ' Gian ', email: '  Gian@Prueba.TEST ', contrasena: CONTRASENA },
      ip: ipNueva(),
    });

    expect(respuesta.status).toBe(201);
    const cuerpo = (await respuesta.json()) as { usuario: { id: string } };
    expect(cuerpo).toEqual({
      usuario: { id: expect.any(String) as string, nombre: 'Gian', email: 'gian@prueba.test' },
    });

    const [fila] = await entorno.bd.select().from(usuario).where(eq(usuario.id, cuerpo.usuario.id));
    expect(fila).toMatchObject({ nombre: 'Gian', email: 'gian@prueba.test' });
    const [credencial] = await entorno.bd
      .select()
      .from(cuenta)
      .where(eq(cuenta.usuarioId, cuerpo.usuario.id));
    expect(credencial?.contrasena).toBeTruthy();
    expect(credencial?.contrasena).not.toContain(CONTRASENA);

    const [cookie] = respuesta.headers.getSetCookie();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).not.toMatch(/Secure/i);
  });

  it('rechaza un email ya registrado aunque cambien las mayúsculas', async () => {
    const existente = await entorno.registrar();
    const respuesta = await entorno.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Otra', email: existente.email.toUpperCase(), contrasena: CONTRASENA },
      ip: ipNueva(),
    });

    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toEqual({
      error: { codigo: 'email_registrado', mensaje: 'Ya existe una cuenta con ese email.' },
    });
    expect(respuesta.headers.getSetCookie()).toEqual([]);
    const filas = await entorno.bd
      .select()
      .from(usuario)
      .where(eq(usuario.email, existente.email));
    expect(filas).toHaveLength(1);
  });

  it('valida la entrada, dice qué campo falla y no crea nada', async () => {
    const antes = await entorno.bd.$count(usuario);
    const respuesta = await entorno.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: '', email: 'no-es-email', contrasena: 'corta', rol: 'admin' },
      ip: ipNueva(),
    });

    expect(respuesta.status).toBe(400);
    const texto = await respuesta.text();
    const { error } = JSON.parse(texto) as {
      error: { codigo: string; detalles: { campo: string }[] };
    };
    expect(error.codigo).toBe('datos_invalidos');
    expect(new Set(error.detalles.map(({ campo }) => campo))).toEqual(
      new Set(['nombre', 'email', 'contrasena', 'rol']),
    );
    expect(texto).not.toContain('corta');
    expect(await entorno.bd.$count(usuario)).toBe(antes);
  });
});

describe('ingreso, sesión y salida', () => {
  it('ingresa con el email escrito de otra forma y reconoce la sesión', async () => {
    const ana = await entorno.registrar('Ana');
    const ingreso = await entorno.pedir('/api/ingreso', {
      metodo: 'POST',
      cuerpo: { email: ` ${ana.email.toUpperCase()} `, contrasena: CONTRASENA },
      ip: ipNueva(),
    });

    expect(ingreso.status).toBe(200);
    const esperado = { usuario: { id: ana.id, nombre: 'Ana', email: ana.email } };
    expect(await ingreso.json()).toEqual(esperado);

    const actual = await entorno.pedir('/api/sesion', { cookie: cookieDe(ingreso) });
    expect(actual.status).toBe(200);
    expect(await actual.json()).toEqual(esperado);
  });

  it('responde igual si falla la contraseña o si la cuenta no existe', async () => {
    const ana = await entorno.registrar();
    const intentar = (email: string) =>
      entorno.pedir('/api/ingreso', {
        metodo: 'POST',
        cuerpo: { email, contrasena: 'otra-clave-larga' },
        ip: ipNueva(),
      });

    const [conCuenta, sinCuenta] = [await intentar(ana.email), await intentar('nadie@prueba.test')];
    expect(conCuenta.status).toBe(401);
    expect(sinCuenta.status).toBe(401);
    const cuerpo = await conCuenta.json();
    expect(cuerpo).toEqual({
      error: {
        codigo: 'credenciales_invalidas',
        mensaje: 'El email o la contraseña no son correctos.',
      },
    });
    expect(await sinCuenta.json()).toEqual(cuerpo);
    expect(conCuenta.headers.getSetCookie()).toEqual([]);
  });

  it('la salida invalida la sesión también en el servidor', async () => {
    const ana = await entorno.registrar();
    const salida = await ana.pedir('/api/salida', { metodo: 'POST' });

    expect(salida.status).toBe(204);
    expect(await entorno.bd.$count(sesion, eq(sesion.usuarioId, ana.id))).toBe(0);
    expect((await ana.pedir('/api/sesion')).status).toBe(401);
  });

  it('una cookie alterada no abre ninguna sesión', async () => {
    const ana = await entorno.registrar();
    const respuesta = await entorno.pedir('/api/sesion', { cookie: `${ana.cookie}x` });
    expect(respuesta.status).toBe(401);
  });

  it('no escribe contraseñas en los registros', async () => {
    const metodos = ['log', 'info', 'warn', 'error', 'debug'] as const;
    const espias = metodos.map((metodo) => vi.spyOn(console, metodo).mockImplementation(() => {}));
    await entorno.pedir('/api/ingreso', {
      metodo: 'POST',
      cuerpo: { email: 'nadie@prueba.test', contrasena: 'clave-que-no-debe-salir' },
      ip: ipNueva(),
    });
    const escrito = JSON.stringify(espias.flatMap((espia) => espia.mock.calls));
    for (const espia of espias) espia.mockRestore();
    expect(escrito).not.toContain('clave-que-no-debe-salir');
  });
});

describe('cookies en producción', () => {
  it('llevan Secure cuando la app usa https', async () => {
    const origen = 'https://rhymelab.test';
    const seguro = await crearEntorno({ origenApp: origen });
    const respuesta = await seguro.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Ana', email: 'ana@prueba.test', contrasena: CONTRASENA },
      cabeceras: { origin: origen },
    });
    expect(respuesta.status).toBe(201);
    const cookies = respuesta.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) expect(cookie).toMatch(/; Secure/i);
    await seguro.cerrar();
  });
});
