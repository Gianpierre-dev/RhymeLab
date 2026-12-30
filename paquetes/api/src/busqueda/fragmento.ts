import type { TrozoDeTexto } from '@rhymelab/contratos';
import { normalizar } from './normalizar';

const LARGO = 200;
/** Lo que se muestra antes de la primera coincidencia. */
const CONTEXTO = 60;
const PALABRA = /[\p{L}\p{M}\p{N}]+/gu;
const SEGUNDA_MITAD = /[\uDC00-\uDFFF]/;

/** Si la posición cae en medio de un emoji, la corre a su comienzo. */
function sinPartir(texto: string, posicion: number): number {
  return SEGUNDA_MITAD.test(texto.charAt(posicion)) ? posicion - 1 : posicion;
}

/** Empieza un poco antes de la coincidencia, en un comienzo de palabra si lo hay. */
function inicioPara(texto: string, coincidencia: number): number {
  if (coincidencia <= CONTEXTO) return 0;
  const inicio = sinPartir(texto, coincidencia - CONTEXTO);
  return inicio + texto.slice(inicio, coincidencia).search(/\s/) + 1;
}

/** Parte del texto alrededor de la primera palabra buscada, con todas ellas marcadas. */
export function crearFragmento(texto: string, consulta: string): TrozoDeTexto[] {
  const buscadas = new Set(normalizar(consulta).match(PALABRA) ?? []);
  const trozos: TrozoDeTexto[] = [];
  let ultimo: number | undefined;
  let fin = 0;
  const agregar = (hasta: number, resaltado: boolean) => {
    const trozo = texto.slice(ultimo, Math.min(hasta, fin));
    if (trozo !== '') trozos.push({ texto: trozo, resaltado });
    ultimo = hasta;
  };

  for (const { 0: palabra, index } of texto.matchAll(PALABRA)) {
    if (ultimo !== undefined && index >= fin) break;
    if (!buscadas.has(normalizar(palabra))) continue;
    if (ultimo === undefined) {
      ultimo = inicioPara(texto, index);
      fin = sinPartir(texto, ultimo + LARGO);
    }
    agregar(index, false);
    agregar(index + palabra.length, true);
  }

  if (ultimo === undefined) fin = sinPartir(texto, LARGO);
  agregar(fin, false);
  return trozos;
}
