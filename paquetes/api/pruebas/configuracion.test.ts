import { describe, expect, it } from 'vitest';
import { claveDeIp } from '../src/autenticacion/direccion-ip';
import { leerConfiguracion } from '../src/configuracion';

const DESARROLLO = {
  ENTORNO: 'desarrollo',
  PORT: '3000',
  DATABASE_URL: 'postgres://rhymelab:rhymelab@127.0.0.1:5432/rhymelab',
  SECRETO_SESION: 'solo-desarrollo-no-usar-en-produccion',
  ORIGEN_APP: 'http://localhost:5173',
};
const PRODUCCION = {
  ...DESARROLLO,
  ENTORNO: 'produccion',
  SECRETO_SESION: 'x'.repeat(48),
  ORIGEN_APP: 'https://rhymelab.test',
  CABECERA_IP: 'x-real-ip',
};

describe('configuración', () => {
  it('lee los valores y completa los opcionales', () => {
    expect(leerConfiguracion(DESARROLLO)).toEqual({
      puerto: 3000,
      anfitrion: '127.0.0.1',
      urlBaseDeDatos: DESARROLLO.DATABASE_URL,
      conexionesBd: 10,
      secretoSesion: DESARROLLO.SECRETO_SESION,
      origenApp: 'http://localhost:5173',
      cabeceraIp: '',
      directorioApp: '',
    });
    expect(leerConfiguracion(PRODUCCION).origenApp).toBe('https://rhymelab.test');
  });

  it('nombra todo lo que falta', () => {
    expect(() => leerConfiguracion({})).toThrow(
      /ENTORNO[^]*PORT[^]*DATABASE_URL[^]*SECRETO_SESION[^]*ORIGEN_APP/,
    );
  });

  it.each([
    ['el secreto de desarrollo', { SECRETO_SESION: DESARROLLO.SECRETO_SESION }, /SECRETO_SESION/],
    ['un origen sin https', { ORIGEN_APP: 'http://rhymelab.test' }, /ORIGEN_APP/],
    ['un origen con ruta', { ORIGEN_APP: 'https://rhymelab.test/app' }, /ORIGEN_APP/],
    ['no saber si hay un proxy', { CABECERA_IP: '' }, /CABECERA_IP: .*SIN_PROXY=si/],
    ['una cabecera imposible', { CABECERA_IP: 'x real ip' }, /CABECERA_IP/],
    ['un secreto corto', { SECRETO_SESION: 'corto-y-visible' }, /SECRETO_SESION/],
  ])('en producción rechaza %s, sin mostrar el secreto', (_nombre, cambio, mensaje) => {
    const leer = () => leerConfiguracion({ ...PRODUCCION, ...cambio });
    expect(leer).toThrow(mensaje);
    expect(leer).not.toThrow(/corto-y-visible|solo-desarrollo-no-usar/);
  });

  it('en producción acepta no tener proxy si se declara', () => {
    const sinProxy = { ...PRODUCCION, CABECERA_IP: undefined, SIN_PROXY: 'si' };
    expect(leerConfiguracion(sinProxy).cabeceraIp).toBe('');
    expect(() => leerConfiguracion({ ...sinProxy, SIN_PROXY: 'no' })).toThrow(/CABECERA_IP/);
  });
});

describe('clave de IP', () => {
  it.each([
    ['10.0.0.1', '10.0.0.1'],
    ['::ffff:10.0.0.1', '10.0.0.1'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:0::/56'],
    ['2001:0DB8:1:2::9', '2001:db8:1:0::/56'],
    ['2001:db8:1:abcd::9', '2001:db8:1:ab00::/56'],
    ['2001:db8:1:ab00::9', '2001:db8:1:ab00::/56'],
    ['2001:db8:1:ac00::9', '2001:db8:1:ac00::/56'],
    ['::1', '0:0:0:0::/56'],
    [undefined, 'desconocida'],
    ['', 'desconocida'],
  ])('%s → %s', (ip, clave) => {
    expect(claveDeIp(ip)).toBe(clave);
  });
});
