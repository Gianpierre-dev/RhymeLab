/** Con la forma de un cambio de CodeMirror. */
export interface CambioDeTexto {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/** Primera mitad de un carácter que ocupa dos unidades, como un emoji. */
const abreCaracter = (texto: string, posicion: number) =>
  /[\uD800-\uDBFF]/.test(texto.charAt(posicion));

/** El tramo que hay que reemplazar para llegar de un texto a otro, o `null` si son iguales. */
export function cambioMinimo(antes: string, despues: string): CambioDeTexto | null {
  if (antes === despues) return null;
  const maximo = Math.min(antes.length, despues.length);
  let inicio = 0;
  while (inicio < maximo && antes[inicio] === despues[inicio]) inicio += 1;
  if (inicio > 0 && abreCaracter(antes, inicio - 1)) inicio -= 1;

  let final = 0;
  while (final < maximo - inicio && antes.at(-1 - final) === despues.at(-1 - final)) final += 1;
  if (final > 0 && abreCaracter(antes, antes.length - final - 1)) final -= 1;

  return {
    from: inicio,
    to: antes.length - final,
    insert: despues.slice(inicio, despues.length - final),
  };
}
