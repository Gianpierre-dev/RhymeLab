import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import type { Correcciones } from '../logica/correcciones';
import { limpiarPegado, textoDeHtml } from '../logica/pegado';
import { letraAnalizada, type Configuracion } from './estado';
import { margenDeBarras } from './margen-de-barras';
import { temaDelEditor } from './tema-del-editor';

export interface AvisosDelEditor {
  readonly alCambiar: (estado: EditorState) => void;
  /** Índice de la línea bajo el puntero, o `null` si salió del texto. */
  readonly alSenalarLinea: (indice: number | null) => void;
}

function seguirPuntero(alSenalarLinea: AvisosDelEditor['alSenalarLinea']): Extension {
  return EditorView.domEventHandlers({
    mousemove({ clientX, clientY }, vista) {
      const posicion = vista.posAtCoords({ x: clientX, y: clientY }, false);
      alSenalarLinea(vista.state.doc.lineAt(posicion).number - 1);
    },
    mouseleave: () => alSenalarLinea(null),
  });
}

function contenidoDeHtml(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent;
}

/**
 * CodeMirror solo lee la versión de texto plano del portapapeles. Si no la hay,
 * borraría la selección sin pegar nada.
 */
const pegarSinTextoPlano: Extension = EditorView.domEventHandlers({
  paste({ clipboardData }, vista) {
    if (clipboardData === null || clipboardData.getData('text/plain') !== '') return false;
    const texto = limpiarPegado(textoDeHtml(clipboardData.getData('text/html'), contenidoDeHtml));
    if (texto !== '') {
      vista.dispatch(vista.state.replaceSelection(texto), {
        userEvent: 'input.paste',
        scrollIntoView: true,
      });
    }
    return true;
  },
});

export function crearEstadoDelEditor(
  letra: string,
  configuracion: Configuracion,
  { alCambiar, alSenalarLinea }: AvisosDelEditor,
  correcciones?: Correcciones,
): EditorState {
  return EditorState.create({
    doc: letra,
    extensions: [
      letraAnalizada(configuracion, correcciones),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorState.allowMultipleSelections.of(true),
      drawSelection(),
      EditorView.lineWrapping,
      EditorView.clipboardInputFilter.of(limpiarPegado),
      pegarSinTextoPlano,
      EditorView.contentAttributes.of({
        'aria-label': 'Letra',
        autocapitalize: 'sentences',
        spellcheck: 'false',
      }),
      placeholder('Escribe tu primera barra'),
      margenDeBarras,
      temaDelEditor,
      seguirPuntero(alSenalarLinea),
      EditorView.updateListener.of(({ state }) => alCambiar(state)),
    ],
  });
}
