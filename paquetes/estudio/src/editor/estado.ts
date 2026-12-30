import { invertedEffects } from '@codemirror/commands';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import {
  crearAnalizador,
  type AnalisisLetra,
  type AnalizadorDeLetras,
  type OpcionesAnalisis,
  type Rango,
} from '@rhymelab/motor';
import { SIN_CORRECCIONES, trasladarCorrecciones, type Correcciones } from '../logica/correcciones';
import {
  construirMarcas,
  construirMarcasDeCalco,
  construirMarcasDeEco,
} from '../logica/marcas';
import { filasDelMargen, type FilaDelMargen } from '../logica/margen';
import { trasladarRangos, unirRangos } from '../logica/rangos';
import type { Vista } from '../logica/vista';

export interface Configuracion {
  /** Sin las correcciones por posición, que viven en el estado del editor. */
  readonly opciones: OpcionesAnalisis;
  readonly vista: Vista;
}

export interface LetraAnalizada {
  readonly analizar: AnalizadorDeLetras;
  readonly analisis: AnalisisLetra;
  readonly filas: readonly (FilaDelMargen | null)[];
  readonly decoraciones: DecorationSet;
  /** Lo que tardó el último análisis. */
  readonly milisegundos: number;
}

export const configurar = StateEffect.define<Configuracion>();
export const fijarCorrecciones = StateEffect.define<Correcciones>({
  map: trasladarCorrecciones,
});
/** Reemplaza los fragmentos apartados para marcar una rima. */
export const apartarFragmentos = StateEffect.define<readonly Rango[]>({
  map: trasladarRangos,
});

const campoConfiguracion = StateField.define<Configuracion | null>({
  create: () => null,
  update: (previa, { effects }) =>
    effects.findLast((efecto) => efecto.is(configurar))?.value ?? previa,
});

export const campoCorrecciones = StateField.define<Correcciones>({
  create: () => SIN_CORRECCIONES,
  update: (previas, { changes, effects }) =>
    effects.findLast((efecto) => efecto.is(fijarCorrecciones))?.value ??
    trasladarCorrecciones(previas, changes),
});

/**
 * Deshacer devuelve también las correcciones: sin esto, borrar un verso y
 * recuperarlo perdería sus rimas manuales y sus acentos.
 */
const correccionesEnElHistorial = invertedEffects.of(({ startState, effects }) => {
  const previas = startState.field(campoCorrecciones);
  const seFijan = effects.some((efecto) => efecto.is(fijarCorrecciones));
  if (!seFijan && previas.rimas.length === 0 && previas.acentos.length === 0) return [];
  return [fijarCorrecciones.of(previas)];
});

const MARCA_DE_FRAGMENTO = Decoration.mark({ class: 'fragmento-apartado' });

export const campoFragmentos = StateField.define<readonly Rango[]>({
  create: () => [],
  update(previos, { changes, docChanged, effects }) {
    if (effects.some((efecto) => efecto.is(fijarCorrecciones))) return [];
    const nuevos = effects.findLast((efecto) => efecto.is(apartarFragmentos))?.value;
    if (nuevos !== undefined) return unirRangos(nuevos);
    return docChanged ? trasladarRangos(previos, changes) : previos;
  },
  provide: (campo) =>
    EditorView.decorations.from(campo, (rangos) =>
      Decoration.set(rangos.map(({ inicio, fin }) => MARCA_DE_FRAGMENTO.range(inicio, fin))),
    ),
});

/** Opciones con las que se analiza la letra, incluidas las correcciones. */
export function opcionesVigentes(estado: EditorState): OpcionesAnalisis {
  const { rimas, acentos } = estado.field(campoCorrecciones);
  const opciones = estado.field(campoConfiguracion)?.opciones;
  return { ...opciones, rimasManuales: rimas, acentosForzados: acentos };
}

function decorar(analisis: AnalisisLetra, estado: EditorState): DecorationSet {
  const vista = estado.field(campoConfiguracion)?.vista;
  if (vista === undefined) return Decoration.none;
  const rimas = construirMarcas(analisis, vista).map(({ inicio, fin, clase, estilo }) =>
    Decoration.mark({ class: clase, attributes: { style: estilo } }).range(inicio, fin),
  );
  const ecos = construirMarcasDeEco(analisis, vista).map(({ inicio, fin, clase, titulo }) =>
    Decoration.mark({ class: clase, attributes: { title: titulo } }).range(inicio, fin),
  );
  const calcos = construirMarcasDeCalco(analisis, vista).map(({ inicio, fin, clase, titulo }) =>
    Decoration.mark({ class: clase, attributes: { title: titulo } }).range(inicio, fin),
  );
  // Las tres clases de marca pueden solaparse entre sí: juntas hay que ordenarlas.
  return Decoration.set([...rimas, ...ecos, ...calcos], true);
}

function analizarEstado(estado: EditorState, analizar: AnalizadorDeLetras): LetraAnalizada {
  const inicio = performance.now();
  const analisis = analizar(estado.doc.toString(), opcionesVigentes(estado));
  const milisegundos = performance.now() - inicio;
  return {
    analizar,
    analisis,
    filas: filasDelMargen(analisis.versos),
    decoraciones: decorar(analisis, estado),
    milisegundos,
  };
}

/** Análisis de la letra, al día en la misma transacción que la cambia. */
export const campoAnalisis = StateField.define<LetraAnalizada>({
  create: (estado) => analizarEstado(estado, crearAnalizador()),
  update(previo, { state, startState, docChanged }) {
    const antes = startState.field(campoConfiguracion);
    const ahora = state.field(campoConfiguracion);
    const cambiaElAnalisis =
      docChanged ||
      antes?.opciones !== ahora?.opciones ||
      startState.field(campoCorrecciones) !== state.field(campoCorrecciones);

    if (cambiaElAnalisis) return analizarEstado(state, previo.analizar);
    if (antes?.vista === ahora?.vista) return previo;
    return { ...previo, decoraciones: decorar(previo.analisis, state) };
  },
  provide: (campo) => EditorView.decorations.from(campo, ({ decoraciones }) => decoraciones),
});

/** Selección con contenido más los fragmentos apartados, en orden. */
export function fragmentosElegidos(estado: EditorState): Rango[] {
  const seleccionados = estado.selection.ranges.map(({ from, to }) => ({ inicio: from, fin: to }));
  return unirRangos([...estado.field(campoFragmentos), ...seleccionados]);
}

/** Estado propio del editor de letras: configuración, correcciones y análisis. */
export function letraAnalizada(
  configuracion: Configuracion,
  correcciones: Correcciones = SIN_CORRECCIONES,
): Extension {
  return [
    campoConfiguracion.init(() => configuracion),
    campoCorrecciones.init(() => correcciones),
    correccionesEnElHistorial,
    campoFragmentos,
    campoAnalisis,
  ];
}
