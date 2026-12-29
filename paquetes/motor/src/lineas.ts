import type { Rango } from './tipos';

/**
 * Divide el texto en líneas por `\n` o `\r\n`, sin incluir el salto en el rango.
 * Un texto vacío es una línea vacía.
 */
export function dividirEnLineas(texto: string): Rango[] {
  const lineas: Rango[] = [];
  let inicio = 0;

  for (;;) {
    const salto = texto.indexOf('\n', inicio);
    if (salto < 0) {
      lineas.push({ inicio, fin: texto.length });
      return lineas;
    }
    const conRetorno = salto > inicio && texto[salto - 1] === '\r';
    lineas.push({ inicio, fin: conRetorno ? salto - 1 : salto });
    inicio = salto + 1;
  }
}
