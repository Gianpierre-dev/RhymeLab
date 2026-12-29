/**
 * Una letra del texto con su posición. Agrupa la letra base con sus marcas
 * combinantes, de modo que «o» + tilde combinante es una sola unidad.
 */
export interface Unidad {
  /** Letra normalizada: minúscula; conserva solo tilde aguda, diéresis en `u` y `ñ`. */
  readonly letra: string;
  readonly inicio: number;
  readonly fin: number;
}

const MARCA_COMBINANTE = /^\p{M}$/u;
const TILDE_AGUDA = '\u0301';
const DIERESIS = '\u0308';
const VIRGULILLA = '\u0303';
const VOCALES_BASE = 'aeiou';
const VOCALES_CON_TILDE = 'áéíóú';

function normalizarLetra(crudo: string): string {
  const descompuesta = crudo.toLowerCase().normalize('NFD');
  const base = descompuesta.charAt(0);
  if (base === '') return '';

  const indiceVocal = VOCALES_BASE.indexOf(base);
  if (indiceVocal >= 0) {
    if (descompuesta.includes(TILDE_AGUDA)) return VOCALES_CON_TILDE.charAt(indiceVocal);
    if (base === 'u' && descompuesta.includes(DIERESIS)) return 'ü';
    return base;
  }
  if (base === 'n' && descompuesta.includes(VIRGULILLA)) return 'ñ';
  return base;
}

/** Divide `texto[inicio, fin)` en unidades, sin modificar el texto. */
export function descomponerEnUnidades(texto: string, inicio: number, fin: number): Unidad[] {
  const crudas: { crudo: string; inicio: number; fin: number }[] = [];
  let posicion = inicio;

  for (const caracter of texto.slice(inicio, fin)) {
    const anterior = crudas.at(-1);
    if (anterior !== undefined && MARCA_COMBINANTE.test(caracter)) {
      anterior.crudo += caracter;
      anterior.fin += caracter.length;
    } else {
      crudas.push({ crudo: caracter, inicio: posicion, fin: posicion + caracter.length });
    }
    posicion += caracter.length;
  }

  return crudas.map((cruda) => ({
    letra: normalizarLetra(cruda.crudo),
    inicio: cruda.inicio,
    fin: cruda.fin,
  }));
}
