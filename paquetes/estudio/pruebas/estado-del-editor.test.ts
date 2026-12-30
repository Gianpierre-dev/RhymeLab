import { history, redo, undo } from '@codemirror/commands';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import type { Rango } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import {
  apartarFragmentos,
  campoAnalisis,
  campoCorrecciones,
  campoFragmentos,
  configurar,
  fijarCorrecciones,
  fragmentosElegidos,
  letraAnalizada,
  type Configuracion,
} from '../src/editor/estado';
import { actualizarLetra, insertarReemplazo } from '../src/editor/transacciones';
import { AJUSTES_INICIALES, opcionesDeAnalisis } from '../src/logica/ajustes';
import { marcarComoRima, SIN_CORRECCIONES } from '../src/logica/correcciones';
import { VISTA_INICIAL } from '../src/logica/vista';
import { cargarDiccionarioIngles, cortar, rangoDe } from './ayudas';

const CONFIGURACION: Configuracion = {
  opciones: opcionesDeAnalisis(AJUSTES_INICIALES),
  vista: VISTA_INICIAL,
};

/** Editor sin DOM: solo su estado. */
class Editor {
  state: EditorState;

  constructor(doc: string) {
    this.state = EditorState.create({
      doc,
      extensions: [
        history(),
        letraAnalizada(CONFIGURACION),
        EditorState.allowMultipleSelections.of(true),
      ],
    });
  }

  readonly dispatch = (cambio: TransactionSpec) => {
    this.state = this.state.update(cambio).state;
  };

  get texto(): string {
    return this.state.doc.toString();
  }

  get resaltados(): string[] {
    const textos: string[] = [];
    this.state.field(campoAnalisis).decoraciones.between(0, this.texto.length, (inicio, fin) => {
      textos.push(cortar(this.texto, { inicio, fin }));
    });
    return textos;
  }

  get rimas(): string[][] {
    const { rimas } = this.state.field(campoCorrecciones);
    return rimas.map((conjunto) => conjunto.map((rango) => cortar(this.texto, rango)));
  }

  marcar(...rangos: Rango[]) {
    this.dispatch({ effects: fijarCorrecciones.of(marcarComoRima(SIN_CORRECCIONES, rangos)) });
  }

  deshacer() {
    undo({ state: this.state, dispatch: (tr) => (this.state = tr.state) });
  }

  rehacer() {
    redo({ state: this.state, dispatch: (tr) => (this.state = tr.state) });
  }
}

describe('análisis en vivo', () => {
  it('resalta en la misma transacción que cambia el texto', () => {
    const editor = new Editor('casa\nluna');
    expect(editor.resaltados).toEqual([]);
    editor.dispatch({ changes: { from: 5, to: 9, insert: 'masa' } });
    expect(editor.resaltados).toEqual(['casa', 'masa']);
  });

  it('mover el cursor no vuelve a analizar', () => {
    const editor = new Editor('casa\nmasa');
    const previo = editor.state.field(campoAnalisis);
    editor.dispatch({ selection: { anchor: 3 } });
    expect(editor.state.field(campoAnalisis)).toBe(previo);
  });

  it('cambiar el filtro cambia el resaltado sin repetir el análisis', () => {
    const editor = new Editor('sol\ngol');
    const { analisis } = editor.state.field(campoAnalisis);
    expect(editor.resaltados).toEqual(['sol', 'gol']);
    editor.dispatch({
      effects: configurar.of({
        ...CONFIGURACION,
        vista: { ...VISTA_INICIAL, filtro: 'multisilabicas' },
      }),
    });
    expect(editor.resaltados).toEqual([]);
    expect(editor.state.field(campoAnalisis).analisis).toBe(analisis);
  });

  it('al llegar el diccionario vuelve a analizar y no toca el texto ni el historial', () => {
    const editor = new Editor('mi flow\ntu show');
    editor.dispatch({ changes: { from: 0, insert: 'es ' } });
    const lecturas = () =>
      editor.state.field(campoAnalisis).analisis.versos[0]?.silabas.map((s) => s.lectura);
    expect(lecturas()).not.toContain('ingles');

    const opciones = { ...CONFIGURACION.opciones, diccionarioIngles: cargarDiccionarioIngles() };
    editor.dispatch({ effects: configurar.of({ ...CONFIGURACION, opciones }) });
    expect(lecturas()).toContain('ingles');
    expect(editor.texto).toBe('es mi flow\ntu show');
    editor.deshacer();
    expect(editor.texto).toBe('mi flow\ntu show');
    expect(lecturas()).toContain('ingles');
  });
});

describe('correcciones en el editor', () => {
  const letra = 'primer verso\ncasa\nfuego';

  function conRima(): Editor {
    const editor = new Editor(letra);
    editor.marcar(rangoDe(letra, 'casa'), rangoDe(letra, 'fuego'));
    return editor;
  }

  it('una rima manual se resalta y sobrevive a editar los versos anteriores', () => {
    const editor = conRima();
    expect(editor.resaltados).toEqual(expect.arrayContaining(['casa', 'fuego']));
    editor.dispatch({ changes: { from: 0, to: 6, insert: 'un nuevo\ny largo' } });
    expect(editor.rimas).toEqual([['casa', 'fuego']]);
    expect(editor.resaltados).toEqual(expect.arrayContaining(['casa', 'fuego']));
  });

  it('se elimina al borrar su contenido, y deshacer recupera el texto y la rima', () => {
    const editor = conRima();
    const { inicio, fin } = rangoDe(letra, 'casa');
    editor.dispatch({ changes: { from: inicio, to: fin } });
    expect(editor.rimas).toEqual([]);
    editor.deshacer();
    expect(editor.texto).toBe(letra);
    expect(editor.rimas).toEqual([['casa', 'fuego']]);
    editor.rehacer();
    expect(editor.rimas).toEqual([]);
  });

  it('marcar una rima se puede deshacer y rehacer', () => {
    const editor = conRima();
    editor.deshacer();
    expect(editor.rimas).toEqual([]);
    expect(editor.texto).toBe(letra);
    editor.rehacer();
    expect(editor.rimas).toEqual([['casa', 'fuego']]);
  });
});

describe('fragmentos apartados', () => {
  const letra = 'casa roja\nfuego';
  const casa = rangoDe(letra, 'casa');
  const fuego = rangoDe(letra, 'fuego');

  it('se suman a la selección actual, sin contar cursores vacíos', () => {
    const editor = new Editor(letra);
    editor.dispatch({ effects: apartarFragmentos.of([casa]) });
    expect(fragmentosElegidos(editor.state)).toEqual([casa]);
    editor.dispatch({ selection: { anchor: fuego.inicio, head: fuego.fin } });
    expect(fragmentosElegidos(editor.state)).toEqual([casa, fuego]);
  });

  it('siguen al texto y desaparecen con él', () => {
    const editor = new Editor(letra);
    editor.dispatch({ effects: apartarFragmentos.of([fuego]) });
    editor.dispatch({ changes: { from: 0, insert: 'x' } });
    expect(editor.state.field(campoFragmentos)).toEqual([
      { inicio: fuego.inicio + 1, fin: fuego.fin + 1 },
    ]);
    editor.dispatch({ changes: { from: 0, to: editor.texto.length } });
    expect(editor.state.field(campoFragmentos)).toEqual([]);
  });

  it('se vacían al fijar una corrección', () => {
    const editor = new Editor(letra);
    editor.dispatch({ effects: apartarFragmentos.of([casa]) });
    editor.marcar(casa, fuego);
    expect(editor.state.field(campoFragmentos)).toEqual([]);
  });
});

describe('cambios que llegan de otro dispositivo', () => {
  const recibir = (editor: Editor, texto: string, correcciones = SIN_CORRECCIONES) => {
    const cambio = actualizarLetra(editor.state, texto, correcciones);
    if (cambio !== null) editor.dispatch(cambio);
  };

  it('conserva el cursor donde estaba, aunque cambie el texto de antes', () => {
    const editor = new Editor('casa blanca\nluna llena');
    editor.dispatch({ selection: { anchor: 16 } });
    recibir(editor, 'mi casa blanca\nluna llena');
    expect(editor.texto).toBe('mi casa blanca\nluna llena');
    expect(editor.state.selection.main.head).toBe(19);
  });

  it('trae las correcciones del otro lado', () => {
    const editor = new Editor('mesa sol');
    const texto = 'una mesa sol';
    const rimas = marcarComoRima(SIN_CORRECCIONES, [rangoDe(texto, 'mesa'), rangoDe(texto, 'sol')]);
    recibir(editor, texto, rimas);
    expect(editor.rimas).toEqual([['mesa', 'sol']]);
  });

  it('deshacer quita lo propio y deja lo recibido', () => {
    const editor = new Editor('uno');
    editor.dispatch({ changes: { from: 3, insert: ' dos' }, userEvent: 'input.type' });
    recibir(editor, 'cero uno dos');
    editor.deshacer();
    expect(editor.texto).toBe('cero uno');
  });

  it('si no hay nada distinto, no hay cambio', () => {
    const editor = new Editor('uno');
    expect(actualizarLetra(editor.state, 'uno', { rimas: [], acentos: [] })).toBeNull();
  });
});

describe('insertar una sugerencia', () => {
  it('reemplaza la palabra, deja el cursor al final y se deshace en un solo paso', () => {
    const editor = new Editor('soy');
    editor.dispatch({ changes: { from: 3, insert: ' frágil' }, userEvent: 'input.type' });
    editor.dispatch(insertarReemplazo({ inicio: 4, fin: 10, texto: 'ágil' }));
    expect(editor.texto).toBe('soy ágil');
    expect(editor.state.selection.main.head).toBe(8);
    editor.dispatch({ changes: { from: 8, insert: 'x' }, userEvent: 'input.type' });
    editor.deshacer();
    expect(editor.texto).toBe('soy ágil');
    editor.deshacer();
    expect(editor.texto).toBe('soy frágil');
  });
});
