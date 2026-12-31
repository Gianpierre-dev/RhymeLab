import { describe, expect, it } from 'vitest';
import { tonicasDe } from './ayudas';

describe('acento de palabra', () => {
  it.each([
    // agudas
    ['canción', ['ción']],
    ['reloj', ['loj']],
    ['cantar', ['tar']],
    ['papel', ['pel']],
    ['feliz', ['liz']],
    ['jamás', ['más']],
    ['estoy', ['toy']],
    ['robots', ['bots']],
    // graves
    ['casa', ['ca']],
    ['examen', ['xa']],
    ['árbol', ['ár']],
    ['canciones', ['cio']],
    ['joven', ['jo']],
    // esdrújulas y sobresdrújulas
    ['música', ['mú']],
    ['dímelo', ['dí']],
    ['cuéntamelo', ['cuén']],
    // adverbios en -mente
    ['rápidamente', ['rá', 'men']],
    ['solamente', ['so', 'men']],
    ['felizmente', ['liz', 'men']],
    // terminan en -mente pero no son adverbios
    ['demente', ['men']],
    ['alimente', ['men']],
    ['vehemente', ['men']],
  ])('%s → %j', (palabra, esperado) => {
    expect(tonicasDe(palabra)).toEqual(esperado);
  });
});

describe('palabras átonas dentro del verso', () => {
  it.each([
    ['el perro de la casa', ['pe', 'ca']],
    ['mi casa, tu casa', ['ca', 'ca']],
    ['tú y él', ['tú', 'él']],
    ['un día', ['un', 'dí']],
  ])('%s → %j', (verso, esperado) => {
    expect(tonicasDe(verso)).toEqual(esperado);
  });

  it('trata como tónica la última palabra del verso aunque sea átona', () => {
    expect(tonicasDe('vengo de')).toEqual(['ven', 'de']);
  });
});

describe('palabras que dependen del contexto', () => {
  it.each([
    ['yo como pan', ['yo', 'co', 'pan']],
    ['blanco como nieve', ['blan', 'nie']],
    ['no para nunca', ['no', 'pa', 'nun']],
    ['esto es para ti', ['es', 'es', 'ti']],
    ['que no entre nadie', ['no', 'en', 'na']],
    ['entre y que penetre', ['en', 'ne']],
    ['como o no como', ['co', 'no', 'co']],
    ['entre tú y yo', ['tú', 'yo']],
    ['el sobre azul', ['so', 'zul']],
    ['sobre la mesa', ['me']],
  ])('%s → %j', (verso, esperado) => {
    expect(tonicasDe(verso)).toEqual(esperado);
  });
});
