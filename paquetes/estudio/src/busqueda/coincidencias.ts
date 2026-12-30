import type { TrozoDeTexto } from '@rhymelab/contratos';

/*
 * Las reglas con que busca la API (`paquetes/api/src/busqueda`), para que buscar sin cuenta o sin
 * red encuentre lo mismo. Si cambian allá, deben cambiar aquí.
 */

/** Letras que se buscan igual con o sin su signo. La ñ se conserva: «año» no es «ano». */
const EQUIVALENTES: Readonly<Record<string, string>> = {
  a: 'áàâäã',
  e: 'éèêë',
  i: 'íìîï',
  o: 'óòôöõ',
  u: 'úùûü',
  c: 'ç',
};
const SIN_SIGNO = new Map(
  Object.entries(EQUIVALENTES).flatMap(([letra, variantes]) =>
    [...variantes].map((variante): [string, string] => [variante, letra]),
  ),
);
const CON_SIGNO = new RegExp(`[${[...SIN_SIGNO.keys()].join('')}]`, 'g');
const PUNTUACION = /[!-/:-@[-`{-~]/g;
/** Las palabras con que se arma y se resalta el fragmento. */
const PALABRA = /[\p{L}\p{M}\p{N}]+/gu;
/**
 * Las palabras con que se busca, como las separa PostgreSQL: «x²» son «x» y un signo, y un
 * carácter invisible en medio de una palabra no la parte.
 */
const PALABRA_BUSCABLE = /[\p{Alphabetic}\p{M}\p{Nd}][\p{Alphabetic}\p{M}\p{Nd}\p{Cf}]*/gu;

const LARGO = 200;
/** Lo que se muestra antes de la primera coincidencia. */
const CONTEXTO = 60;
const SEGUNDA_MITAD = /[\uDC00-\uDFFF]/;

function normalizar(texto: string): string {
  return texto
    .normalize('NFC')
    .toLowerCase()
    .replace(PUNTUACION, ' ')
    .replace(CON_SIGNO, (letra) => SIN_SIGNO.get(letra) ?? letra);
}

export function palabrasDe(texto: string): string[] {
  return normalizar(texto).match(PALABRA_BUSCABLE) ?? [];
}

const formasDe = (texto: string): string[] => normalizar(texto).match(PALABRA) ?? [];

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
  const buscadas = new Set(formasDe(consulta));
  const coincidencias = [...texto.matchAll(PALABRA)]
    .map(({ 0: palabra, index }) => ({ inicio: index, fin: index + palabra.length, palabra }))
    .filter(({ palabra }) => formasDe(palabra).some((forma) => buscadas.has(forma)));

  const inicio = inicioPara(texto, coincidencias[0]?.inicio ?? 0);
  const fin = sinPartir(texto, inicio + LARGO);
  const trozos: TrozoDeTexto[] = [];
  let ultimo = inicio;
  const agregar = (hasta: number, resaltado: boolean) => {
    const trozo = texto.slice(ultimo, Math.min(hasta, fin));
    if (trozo !== '') trozos.push({ texto: trozo, resaltado });
    ultimo = hasta;
  };
  for (const coincidencia of coincidencias.filter((una) => una.inicio < fin)) {
    agregar(coincidencia.inicio, false);
    agregar(coincidencia.fin, true);
  }
  if (ultimo < fin) agregar(fin, false);
  return trozos;
}
