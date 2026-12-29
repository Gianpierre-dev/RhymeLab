import { describe, expect, it } from 'vitest';
import { PERFILES } from '../src/index';
import { fonemasDe } from './ayudas';

describe('grafema → fonema, perfil latino', () => {
  it.each([
    // seseo
    ['zapato', 'sa-pa-to'],
    ['cielo', 'sie-lo'],
    ['cena', 'se-na'],
    // yeísmo, betacismo, h muda
    ['calle', 'ka-ye'],
    ['vaca', 'ba-ka'],
    ['hola', 'o-la'],
    // oclusivas
    ['queso', 'ke-so'],
    ['quiero', 'kie-ro'],
    ['quórum', 'kuo-rum'],
    ['casa', 'ka-sa'],
    ['cuna', 'ku-na'],
    ['clave', 'kla-be'],
    ['acción', 'ak-sion'],
    // g y j
    ['gente', 'jen-te'],
    ['girar', 'ji-rar'],
    ['jamón', 'ja-mon'],
    ['guerra', 'ge-rra'],
    ['guitarra', 'gi-ta-rra'],
    ['pingüino', 'pin-gui-no'],
    ['gato', 'ga-to'],
    ['agua', 'a-gua'],
    // dígrafos y r fuerte
    ['chico', 'chi-ko'],
    ['perro', 'pe-rro'],
    ['pero', 'pe-ro'],
    ['rosa', 'rro-sa'],
    ['enredo', 'en-rre-do'],
    ['alrededor', 'al-rre-de-dor'],
    ['Israel', 'is-rra-el'],
    // ñ
    ['niño', 'ni-ño'],
    // x
    ['taxi', 'ta-ksi'],
    ['examen', 'e-ksa-men'],
    ['xilófono', 'si-lo-fo-no'],
    ['México', 'me-ji-ko'],
    // y vocálica y consonántica
    ['rey', 'rrei'],
    ['muy', 'mui'],
    ['y', 'i'],
    ['yo', 'yo'],
    ['playa', 'pla-ya'],
    // grupo inicial con primera consonante muda
    ['psicología', 'si-ko-lo-ji-a'],
  ])('%s → %s', (palabra, esperado) => {
    expect(fonemasDe(palabra)).toBe(esperado);
  });
});

describe('grafema → fonema, perfil castellano', () => {
  it.each([
    ['zapato', 'za-pa-to'],
    ['cielo', 'zie-lo'],
    ['cena', 'ze-na'],
    ['casa', 'ka-sa'],
  ])('%s → %s', (palabra, esperado) => {
    expect(fonemasDe(palabra, PERFILES.castellano)).toBe(esperado);
  });
});

describe('grafema → fonema, perfil caribeño', () => {
  it.each([
    ['estamos', 'e-ta-mo'],
    ['los', 'lo'],
    ['cansado', 'kan-sao'],
    ['sábado', 'sa-ba-do'],
    ['casa', 'ka-sa'],
  ])('%s → %s', (palabra, esperado) => {
    expect(fonemasDe(palabra, PERFILES.caribeno)).toBe(esperado);
  });
});
