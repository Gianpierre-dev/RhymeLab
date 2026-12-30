import { describe, expect, it, vi } from 'vitest';
import { ErrorDeApi, FallaDeConexion, pedir } from '../src/red/cliente';
import { duracion, erroresDeFormulario, mensajeDeError } from '../src/red/mensajes';

const responder = (respuesta: Response) =>
  vi.fn<typeof fetch>(() => Promise.resolve(respuesta));

describe('pedir', () => {
  it('envía el cuerpo como JSON a una ruta del mismo origen y devuelve el de la respuesta', async () => {
    const buscar = responder(Response.json({ bien: true }));
    expect(await pedir('/api/x', { metodo: 'POST', cuerpo: { a: 1 }, buscar })).toEqual({ bien: true });
    const [ruta, opciones] = buscar.mock.calls[0] ?? [];
    expect(ruta).toBe('/api/x');
    expect(opciones).toMatchObject({ method: 'POST', body: '{"a":1}', credentials: 'same-origin' });
    expect(new Headers(opciones?.headers).get('content-type')).toBe('application/json');
  });

  it('una respuesta sin cuerpo da null', async () => {
    expect(await pedir('/api/salida', { buscar: responder(new Response(null, { status: 204 })) })).toBeNull();
  });

  it('traduce un error de la API, con la espera que indica', async () => {
    const cuerpo = { error: { codigo: 'demasiados_intentos', mensaje: 'Demasiados intentos.' } };
    const buscar = responder(Response.json(cuerpo, { status: 429, headers: { 'retry-after': '90' } }));
    const error: unknown = await pedir('/api/x', { buscar }).catch((motivo: unknown) => motivo);
    expect(error).toBeInstanceOf(ErrorDeApi);
    expect(error).toMatchObject({ estado: 429, codigo: 'demasiados_intentos', esperaSegundos: 90 });
  });

  it('un error que no viene de la API también se entiende', async () => {
    const buscar = responder(new Response('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(pedir('/api/x', { buscar })).rejects.toMatchObject({
      estado: 502,
      codigo: 'error_interno',
      esperaSegundos: null,
    });
  });

  it('sin red falla con su propio error, y cancelar no se confunde con eso', async () => {
    const sinRed = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(pedir('/api/x', { buscar: sinRed })).rejects.toBeInstanceOf(FallaDeConexion);
    const cancelada = vi.fn<typeof fetch>(() =>
      Promise.reject(new DOMException('Cancelada', 'AbortError')),
    );
    await expect(pedir('/api/x', { buscar: cancelada })).rejects.toHaveProperty('name', 'AbortError');
  });
});

describe('mensajes', () => {
  it('dice cuánto esperar en palabras', () => {
    expect(duracion(1)).toBe('1 segundo');
    expect(duracion(45)).toBe('45 segundos');
    expect(duracion(60)).toBe('1 minuto');
    expect(duracion(61)).toBe('2 minutos');
    expect(duracion(3600)).toBe('1 hora');
    expect(duracion(3700)).toBe('2 horas');
  });

  it('un 429 dice cuánto falta si el servidor lo indicó', () => {
    const con = new ErrorDeApi(429, 'demasiados_intentos', 'Espera unos minutos.', [], 600);
    expect(mensajeDeError(con)).toBe('Demasiados intentos. Vuelve a probar en 10 minutos.');
    const sin = new ErrorDeApi(429, 'demasiados_intentos', 'Espera unos minutos.');
    expect(mensajeDeError(sin)).toBe('Espera unos minutos.');
  });

  it('sin conexión, lo dice', () => {
    expect(mensajeDeError(new FallaDeConexion())).toBe(
      'No hay conexión con el servidor. Revisa tu red y vuelve a intentarlo.',
    );
  });

  it('un 400 reparte los detalles por campo', () => {
    const error = new ErrorDeApi(400, 'datos_invalidos', 'Revisa los datos enviados.', [
      { campo: 'email', mensaje: 'El email no es válido.' },
      { campo: 'email', mensaje: 'Otro' },
      { campo: 'contrasena', mensaje: 'Muy corta.' },
    ]);
    expect(erroresDeFormulario(error)).toEqual({
      general: '',
      campos: { email: 'El email no es válido.', contrasena: 'Muy corta.' },
    });
    expect(erroresDeFormulario(new ErrorDeApi(400, 'json_invalido', 'No es JSON.')).general).toBe('No es JSON.');
  });

  it('un 409 va en el email, y un 401 no dice cuál de los dos falla', () => {
    expect(
      erroresDeFormulario(new ErrorDeApi(409, 'email_registrado', 'Ya existe una cuenta con ese email.')),
    ).toEqual({ general: '', campos: { email: 'Ya existe una cuenta con ese email.' } });
    expect(
      erroresDeFormulario(new ErrorDeApi(401, 'credenciales_invalidas', 'El email o la contraseña no son correctos.')),
    ).toEqual({ general: 'El email o la contraseña no son correctos.', campos: {} });
  });
});
