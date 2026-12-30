import { isolateHistory } from '@codemirror/commands';
import { Transaction, type EditorState, type TransactionSpec } from '@codemirror/state';
import { sonIguales } from '../almacen/fusion';
import { cambioMinimo } from '../logica/cambio-minimo';
import type { Correcciones } from '../logica/correcciones';
import type { Reemplazo } from '../logica/sugerencias';
import { campoCorrecciones, fijarCorrecciones } from './estado';

/**
 * Lleva la letra a lo que llegó de otro dispositivo, o `null` si ya está así. Toca solo lo
 * distinto, para no mover el cursor, y no entra en el historial: deshacer es para lo propio.
 */
export function actualizarLetra(
  estado: EditorState,
  texto: string,
  correcciones: Correcciones,
): TransactionSpec | null {
  const cambio = cambioMinimo(estado.doc.toString(), texto);
  if (cambio === null && sonIguales(estado.field(campoCorrecciones), correcciones)) return null;
  return {
    ...(cambio !== null && { changes: cambio }),
    effects: fijarCorrecciones.of(correcciones),
    annotations: Transaction.addToHistory.of(false),
  };
}

/** Un paso de deshacer propio, que no se junta con lo que se escribió antes o después. */
export function insertarReemplazo({ inicio, fin, texto }: Reemplazo): TransactionSpec {
  return {
    changes: { from: inicio, to: fin, insert: texto },
    selection: { anchor: inicio + texto.length },
    annotations: isolateHistory.of('full'),
    userEvent: 'input.complete',
    scrollIntoView: true,
  };
}
