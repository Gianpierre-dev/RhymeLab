import { describe, expect, it } from 'vitest';
import { analizarVerso } from '../src/index';
import { silabasDe } from './ayudas';

describe('offsets sobre el texto original', () => {
  it('respeta los espacios iniciales', () => {
    const texto = '  tu alma';
    expect(silabasDe(texto)).toBe('tu-al-ma');
    expect(analizarVerso(texto).silabas[0]?.inicio).toBe(2);
  });

  it('conserva las mayúsculas del texto', () => {
    expect(silabasDe('ÁRBOL')).toBe('ÁR-BOL');
  });

  it('acepta tildes escritas como letra más marca combinante', () => {
    const texto = 'canción'.normalize('NFD');
    expect(silabasDe(texto)).toBe(`can-${'ción'.normalize('NFD')}`);
  });

  it('acepta ñ y ü escritas como letra más marca combinante', () => {
    const texto = 'pingüino niño'.normalize('NFD');
    const esperado = ['pin', 'güi', 'no', 'ni', 'ño'].map((s) => s.normalize('NFD')).join('-');
    expect(silabasDe(texto)).toBe(esperado);
  });

  it('salta emojis sin desplazar los offsets', () => {
    const texto = '🔥 fuego 🔥';
    expect(silabasDe(texto)).toBe('fue-go');
    expect(analizarVerso(texto).silabas[0]?.inicio).toBe(3);
  });

  it.each([
    'Camino solo por la calle, hermano',
    'ÁRBOL, canción; ¿qué más?',
    'pingüino, niño y búho en el Paraguay',
    'psicología de la acción extra',
    '🔥 fuego 🔥 y alma',
  ])('las sílabas de cada palabra reconstruyen la palabra: %s', (texto) => {
    const { palabras } = analizarVerso(texto);
    expect(palabras.length).toBeGreaterThan(0);
    for (const palabra of palabras) {
      const reconstruida = palabra.silabas
        .map((silaba) => texto.slice(silaba.inicio, silaba.fin))
        .join('');
      expect(reconstruida).toBe(texto.slice(palabra.inicio, palabra.fin));
    }
  });
});
