import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORES_DE_GRUPO } from '../src/logica/colores';
import { contraste, mezclar } from '../src/logica/contraste';

const CSS = readFileSync(new URL('../src/estilos/tema.css', import.meta.url), 'utf8');
const AA_TEXTO = 4.5;
const AA_CONTROL = 3;

function token(nombre: string): string {
  const valor = new RegExp(`--${nombre}:\\s*([^;]+);`).exec(CSS)?.[1];
  if (valor === undefined) throw new Error(`Falta el token «${nombre}» en tema.css`);
  return valor;
}

const GRUPOS = Array.from({ length: COLORES_DE_GRUPO }, (_, indice) => indice + 1);
const OPACIDAD = Number.parseFloat(token('opacidad-rima')) / 100;

/** Distancia entre dos colores en OKLab, que se aproxima a la percibida. */
function distancia(uno: string, otro: string): number {
  const oklab = (color: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((desde) => {
      const canal = Number.parseInt(color.slice(desde, desde + 2), 16) / 255;
      return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const b = oklab(otro);
  return Math.hypot(...oklab(uno).map((valor, indice) => valor - (b[indice] ?? 0)));
}

describe('contraste', () => {
  it('va de 1 a 21, sin importar el orden', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contraste('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contraste('#45bdff', '#45bdff')).toBe(1);
  });

  it('distingue el gris más claro que cumple AA sobre blanco del que no', () => {
    expect(contraste('#767676', '#ffffff')).toBeGreaterThanOrEqual(AA_TEXTO);
    expect(contraste('#777777', '#ffffff')).toBeLessThan(AA_TEXTO);
  });

  it('mezcla un color sobre un fondo según su opacidad', () => {
    expect(mezclar('#ffffff', '#000000', 0.5)).toBe('#808080');
    expect(mezclar('#ff0000', '#0000ff', 1)).toBe('#ff0000');
    expect(mezclar('#ff0000', '#0000ff', 0)).toBe('#0000ff');
  });

  it('rechaza un color que no es hexadecimal de seis cifras', () => {
    expect(() => contraste('red', '#000000')).toThrow('red');
  });
});

describe('paleta de grupos', () => {
  it('tiene al menos 12 colores, y el tema define exactamente esos', () => {
    expect(COLORES_DE_GRUPO).toBeGreaterThanOrEqual(12);
    expect(CSS.match(/--color-grupo-\d+:/g)).toHaveLength(COLORES_DE_GRUPO);
  });

  it.each(GRUPOS)('el color %i cumple AA sobre el fondo, resaltado y seleccionado', (grupo) => {
    const color = token(`color-grupo-${grupo}`);
    for (const base of [token('color-fondo'), token('color-seleccion')]) {
      expect(contraste(color, base)).toBeGreaterThanOrEqual(AA_TEXTO);
      expect(contraste(color, mezclar(color, base, OPACIDAD))).toBeGreaterThanOrEqual(AA_TEXTO);
    }
  });

  it('no tiene dos colores que se confundan', () => {
    const colores = GRUPOS.map((grupo) => token(`color-grupo-${grupo}`));
    const parecidos = colores.flatMap((uno, i) =>
      colores
        .slice(i + 1)
        .filter((otro) => distancia(uno, otro) < 0.06)
        .map((otro) => `${uno} ${otro}`),
    );
    expect(parecidos).toEqual([]);
  });
});

describe('colores de la interfaz', () => {
  it.each(['color-fondo', 'color-panel', 'color-realce'])('el texto cumple AA sobre %s', (base) => {
    for (const texto of ['color-texto', 'color-tenue', 'color-aviso']) {
      expect(contraste(token(texto), token(base))).toBeGreaterThanOrEqual(AA_TEXTO);
    }
    expect(contraste(token('color-control'), token(base))).toBeGreaterThanOrEqual(AA_CONTROL);
  });

  it('la opción activa se lee y el texto seleccionado también', () => {
    expect(contraste(token('color-sobre-activo'), token('color-activo'))).toBeGreaterThanOrEqual(
      AA_TEXTO,
    );
    expect(contraste(token('color-texto'), token('color-seleccion'))).toBeGreaterThanOrEqual(
      AA_TEXTO,
    );
  });
});
