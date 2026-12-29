import type { Extension } from '@codemirror/state';
import { gutter, GutterMarker } from '@codemirror/view';
import type { FilaDelMargen } from '../logica/margen';
import { campoAnalisis } from './estado';

/** La fila más ancha que se espera; fija el ancho del margen. */
const FILA_ANCHA: FilaDelMargen = { barra: 188, conteo: '18 / 18' };

function crearTexto(clase: string, texto: string): HTMLSpanElement {
  const elemento = document.createElement('span');
  elemento.className = clase;
  elemento.textContent = texto;
  return elemento;
}

class MarcadorDeBarra extends GutterMarker {
  constructor(private readonly fila: FilaDelMargen) {
    super();
  }

  override eq(otro: GutterMarker): boolean {
    return (
      otro instanceof MarcadorDeBarra &&
      otro.fila.barra === this.fila.barra &&
      otro.fila.conteo === this.fila.conteo
    );
  }

  override toDOM(): Node {
    const elemento = document.createElement('div');
    elemento.className = 'margen-fila';
    elemento.append(
      crearTexto('margen-numero', String(this.fila.barra)),
      crearTexto('margen-conteo', this.fila.conteo),
    );
    return elemento;
  }
}

/** Margen con el número de barra y sus sílabas `gramaticales / métricas`. */
export const margenDeBarras: Extension = gutter({
  class: 'margen',
  lineMarker({ state }, { from }) {
    const fila = state.field(campoAnalisis).filas[state.doc.lineAt(from).number - 1];
    return fila ? new MarcadorDeBarra(fila) : null;
  },
  lineMarkerChange: ({ startState, state }) =>
    startState.field(campoAnalisis).filas !== state.field(campoAnalisis).filas,
  initialSpacer: () => new MarcadorDeBarra(FILA_ANCHA),
});
