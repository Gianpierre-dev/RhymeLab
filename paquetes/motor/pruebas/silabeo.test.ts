import { describe, expect, it } from 'vitest';
import { silabasDe } from './ayudas';

describe('silabeo', () => {
  it.each([
    // consonante simple y dígrafos
    ['casa', 'ca-sa'],
    ['perro', 'pe-rro'],
    ['calle', 'ca-lle'],
    ['muchacho', 'mu-cha-cho'],
    ['guerra', 'gue-rra'],
    ['queso', 'que-so'],
    // grupos inseparables
    ['hablar', 'ha-blar'],
    ['abrazo', 'a-bra-zo'],
    ['atlas', 'a-tlas'],
    ['atleta', 'a-tle-ta'],
    ['inglés', 'in-glés'],
    ['comprar', 'com-prar'],
    ['extra', 'ex-tra'],
    // grupos de tres y cuatro consonantes
    ['instante', 'ins-tan-te'],
    ['transporte', 'trans-por-te'],
    ['construir', 'cons-truir'],
    ['obstruir', 'obs-truir'],
    // dos consonantes separables
    ['acción', 'ac-ción'],
    ['alrededor', 'al-re-de-dor'],
    ['enredo', 'en-re-do'],
    ['taxi', 'ta-xi'],
    // diptongos
    ['ciudad', 'ciu-dad'],
    ['cuidado', 'cui-da-do'],
    ['aire', 'ai-re'],
    ['piano', 'pia-no'],
    ['guion', 'guion'],
    ['pingüino', 'pin-güi-no'],
    ['estoy', 'es-toy'],
    // triptongos
    ['buey', 'buey'],
    ['Paraguay', 'Pa-ra-guay'],
    ['limpiáis', 'lim-piáis'],
    // hiatos de vocales abiertas
    ['poeta', 'po-e-ta'],
    ['caos', 'ca-os'],
    // hiatos por vocal cerrada con tilde
    ['día', 'dí-a'],
    ['país', 'pa-ís'],
    ['baúl', 'ba-úl'],
    ['reír', 're-ír'],
    ['leían', 'le-í-an'],
    // h intercalada
    ['ahumar', 'ahu-mar'],
    ['prohíbo', 'pro-hí-bo'],
    ['búho', 'bú-ho'],
    ['alcohol', 'al-co-hol'],
    // vocal cerrada átona entre dos abiertas
    ['ahuecar', 'a-hue-car'],
    ['rehuir', 're-huir'],
  ])('%s → %s', (palabra, esperado) => {
    expect(silabasDe(palabra)).toBe(esperado);
  });
});
