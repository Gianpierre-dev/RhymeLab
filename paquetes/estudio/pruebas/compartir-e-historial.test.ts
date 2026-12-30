import type { DatosDeLetra, ResultadoDeCambio } from '@rhymelab/contratos';
import { describe, expect, it, vi } from 'vitest';
import { recogerToken, situacionDeEnlace, urlDeEnlace, vencimientoEn } from '../src/compartir/enlace';
import { falloDeLectura } from '../src/compartida/lectura';
import { restaurar, type PasosDeRestauracion } from '../src/historial/restaurar';
import { ErrorDeApi, FallaDeConexion, pedir } from '../src/red/cliente';

const TOKEN = 'k3Jd-_9ZxQvB7nMf2LsT8wRyUoPaGhEi1CbNmVc0XqW';
const LETRA_ID = '33333333-3333-4333-8333-333333333333';

describe('enlace compartido', () => {
  it('lleva el token solo en el fragmento', () => {
    const url = new URL(urlDeEnlace('https://rhymelab.test', TOKEN));
    expect(url.hash).toBe(`#${TOKEN}`);
    expect(`${url.pathname}${url.search}`).toBe('/compartida.html');
  });

  it('se recoge del fragmento, que manda sobre lo recordado', () => {
    expect(recogerToken(`#${TOKEN}`, null)).toBe(TOKEN);
    expect(recogerToken(`#${TOKEN}`, { token: 'x'.repeat(43) })).toBe(TOKEN);
  });

  it('al recargar sin fragmento usa lo recordado en la entrada del historial', () => {
    expect(recogerToken('', { token: TOKEN })).toBe(TOKEN);
  });

  it('un enlace cortado o ajeno no da token', () => {
    for (const fragmento of ['', '#', '#corto', `#${TOKEN}%20`, `#${TOKEN}\n`, '#<script>']) {
      expect(recogerToken(fragmento, null)).toBeNull();
    }
    for (const estado of [undefined, 3, {}, { token: 4 }, { token: 'corto' }]) {
      expect(recogerToken('', estado)).toBeNull();
    }
  });

  it('dice en qué situación está cada enlace', () => {
    const enlace = { id: LETRA_ID, creadoEn: '2026-12-01T00:00:00.000Z', venceEn: null, revocadoEn: null };
    const ahora = Date.parse('2026-12-29T10:00:00.000Z');
    expect(situacionDeEnlace(enlace, ahora)).toBe('activo');
    expect(situacionDeEnlace({ ...enlace, venceEn: '2026-12-29T10:00:01.000Z' }, ahora)).toBe('activo');
    expect(situacionDeEnlace({ ...enlace, venceEn: '2026-12-29T10:00:00.000Z' }, ahora)).toBe('vencido');
    expect(
      situacionDeEnlace({ ...enlace, venceEn: '2026-12-02T00:00:00.000Z', revocadoEn: '2026-12-01T01:00:00.000Z' }, ahora),
    ).toBe('revocado');
  });

  it('el vencimiento se cuenta en días desde ahora, y «nunca» no lleva fecha', () => {
    const ahora = Date.parse('2026-12-29T10:00:00.000Z');
    expect(vencimientoEn(7, ahora)).toBe('2027-01-05T10:00:00.000Z');
    expect(vencimientoEn(null, ahora)).toBeNull();
  });
});

describe('pedir para las pantallas nuevas', () => {
  it('envía cabeceras propias sin la sesión, y admite DELETE', async () => {
    const buscar = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));
    await pedir('/api/letra-compartida', {
      cabeceras: { 'x-enlace-compartido': TOKEN },
      sinSesion: true,
      buscar,
    });
    await pedir('/api/enlaces/1', { metodo: 'DELETE', buscar });
    const [[, publica], [, borrado]] = buscar.mock.calls as [string, RequestInit][];
    expect(publica.credentials).toBe('omit');
    expect(new Headers(publica.headers).get('x-enlace-compartido')).toBe(TOKEN);
    expect(borrado).toMatchObject({ method: 'DELETE', credentials: 'same-origin' });
  });
});

describe('página pública: por qué no se ve la letra', () => {
  it('un enlace no disponible no se reintenta ni dice la causa', () => {
    const fallo = falloDeLectura(new ErrorDeApi(404, 'no_encontrado', 'No existe.'));
    expect(fallo).toMatchObject({ titulo: 'Este enlace no está disponible', sePuedeReintentar: false });
  });

  it('demasiados intentos dice cuánto esperar', () => {
    const fallo = falloDeLectura(new ErrorDeApi(429, 'demasiados_intentos', 'Espera.', [], 90));
    expect(fallo).toMatchObject({ titulo: 'Demasiados intentos', sePuedeReintentar: true });
    expect(fallo.detalle).toContain('2 minutos');
  });

  it('sin conexión se puede reintentar', () => {
    const fallo = falloDeLectura(new FallaDeConexion('Sin red'));
    expect(fallo).toMatchObject({ titulo: 'No se pudo abrir la letra', sePuedeReintentar: true });
    expect(fallo.detalle).toContain('No hay conexión');
  });
});

describe('restaurar una versión', () => {
  const pasosPrevios: string[] = [];
  const aplicado: ResultadoDeCambio<DatosDeLetra> = {
    idCambio: LETRA_ID,
    id: LETRA_ID,
    estado: 'aplicado',
    version: 8,
  };

  function pasos(cambios: Partial<PasosDeRestauracion> = {}): PasosDeRestauracion {
    pasosPrevios.length = 0;
    return {
      ponerAlDia: () => {
        pasosPrevios.push('al día');
        return Promise.resolve();
      },
      leerLetra: () => Promise.resolve({ version: 7, pendiente: false }),
      enviar: (versionConocida) => {
        pasosPrevios.push(`enviar sobre ${versionConocida}`);
        return Promise.resolve(aplicado);
      },
      ...cambios,
    };
  }

  it('sube lo pendiente, restaura sobre esa versión y trae el resultado', async () => {
    expect(await restaurar(pasos())).toEqual({ estado: 'restaurada', alDia: true });
    expect(pasosPrevios).toEqual(['al día', 'enviar sobre 7', 'al día']);
  });

  it('si no se puede subir, no restaura y dice por qué', async () => {
    const enviar = vi.fn<PasosDeRestauracion['enviar']>();
    const ponerAlDia = () => Promise.reject(new FallaDeConexion('Sin red'));
    const desenlace = await restaurar(pasos({ ponerAlDia, enviar }));
    expect(desenlace).toMatchObject({ estado: 'sinSubir' });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('si la letra sigue con cambios sin subir, tampoco restaura', async () => {
    const enviar = vi.fn<PasosDeRestauracion['enviar']>();
    const leerLetra = () => Promise.resolve({ version: 7, pendiente: true });
    expect(await restaurar(pasos({ leerLetra, enviar }))).toMatchObject({ estado: 'sinSubir' });
    expect(enviar).not.toHaveBeenCalled();
  });

  it('si la letra ya no existe aquí, lo dice', async () => {
    expect(await restaurar(pasos({ leerLetra: () => Promise.resolve(undefined) }))).toEqual({
      estado: 'eliminada',
    });
  });

  it('si justo cambió en otro dispositivo, avisa que quedó en una copia', async () => {
    const registro = { id: LETRA_ID, version: 9, actualizadoEn: '', eliminado: false, datosOmitidos: true } as const;
    const enviar = () =>
      Promise.resolve({
        idCambio: LETRA_ID,
        id: LETRA_ID,
        estado: 'copia_en_conflicto',
        copia: registro,
        actual: registro,
      } as const);
    expect(await restaurar(pasos({ enviar }))).toEqual({ estado: 'enCopia', alDia: true });
  });

  it('un rechazo del servidor no se cuenta como restaurada', async () => {
    const enviar = () =>
      Promise.resolve({
        idCambio: LETRA_ID,
        id: LETRA_ID,
        estado: 'rechazado',
        motivo: 'cuota_excedida',
      } as const);
    await expect(restaurar(pasos({ enviar }))).rejects.toThrow('no admitió');
  });

  it('si se restauró pero no se pudo traer, no lo da por fallido', async () => {
    const ponerAlDia = vi
      .fn<PasosDeRestauracion['ponerAlDia']>()
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new FallaDeConexion('Sin red'));
    expect(await restaurar(pasos({ ponerAlDia }))).toEqual({ estado: 'restaurada', alDia: false });
  });
});
