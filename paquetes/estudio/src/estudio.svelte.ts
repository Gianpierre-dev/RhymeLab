import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import {
  crearDiccionarioEnMemoria,
  type DiccionarioPronunciacion,
  type OpcionesAnalisis,
  type PalabraPronunciada,
} from '@rhymelab/motor';
import urlDelIndice from '@rhymelab/datos/generado/ingles.idx?url';
import urlDelTexto from '@rhymelab/datos/generado/ingles.txt?url';
import { flushSync } from 'svelte';
import { crearEstadoDelEditor } from './editor/crear-estado';
import {
  apartarFragmentos,
  campoAnalisis,
  campoCorrecciones,
  campoFragmentos,
  configurar,
  fijarCorrecciones,
  fragmentosElegidos,
  opcionesVigentes,
  type Configuracion,
} from './editor/estado';
import { AJUSTES_INICIALES, opcionesDeAnalisis, type Ajustes } from './logica/ajustes';
import {
  acentoDe,
  forzarAcento,
  hayRimaManual,
  marcarComoRima,
  quitarAcento,
  quitarRima,
  sePuedeMarcar,
  type Correcciones,
} from './logica/correcciones';
import { cargarDiccionario } from './logica/diccionario';
import { LETRA_DE_EJEMPLO } from './logica/letra-de-ejemplo';
import { detallarPalabra, type DetalleDePalabra } from './logica/palabra';
import { agregarPronunciacion, quitarPronunciacion } from './logica/pronunciacion';
import { VISTA_INICIAL, type Vista } from './logica/vista';

export type EstadoDelIngles =
  | { readonly fase: 'cargando' }
  | { readonly fase: 'fallido' }
  /** Con lo que bloqueó el hilo principal al llegar, incluido el nuevo análisis. */
  | { readonly fase: 'listo'; readonly milisegundos: number };

/** Estado de la aplicación y acciones sobre la letra. */
export class Estudio {
  ajustes = $state.raw<Ajustes>(AJUSTES_INICIALES);
  vista = $state.raw<Vista>(VISTA_INICIAL);
  ingles = $state.raw<EstadoDelIngles>({ fase: 'cargando' });
  /** Resultado de la última acción, para lectores de pantalla. */
  aviso = $state('');

  #diccionarioIngles = $state.raw<DiccionarioPronunciacion>();
  #pronunciaciones = $state.raw<readonly PalabraPronunciada[]>([]);
  #lineaSenalada = $state.raw<number | null>(null);
  #editor: EditorView | null = null;

  // El motor reconoce un diccionario por identidad: solo cambia si cambian sus palabras.
  readonly #diccionarioUsuario = $derived(
    this.#pronunciaciones.length > 0
      ? crearDiccionarioEnMemoria(this.#pronunciaciones)
      : undefined,
  );
  readonly #opciones = $derived<OpcionesAnalisis>({
    ...opcionesDeAnalisis(this.ajustes),
    diccionarioIngles: this.#diccionarioIngles,
    diccionarioUsuario: this.#diccionarioUsuario,
  });
  readonly configuracion = $derived<Configuracion>({ opciones: this.#opciones, vista: this.vista });

  #estado: EditorState = $state.raw<EditorState>(
    crearEstadoDelEditor(LETRA_DE_EJEMPLO, this.configuracion, {
      alCambiar: (estado) => (this.#estado = estado),
      alSenalarLinea: (indice) => (this.#lineaSenalada = indice),
    }),
  );

  readonly analizada = $derived(this.#estado.field(campoAnalisis));
  readonly correcciones = $derived(this.#estado.field(campoCorrecciones));
  readonly fragmentos = $derived(fragmentosElegidos(this.#estado));
  readonly cantidadApartados = $derived(this.#estado.field(campoFragmentos).length);
  readonly haySeleccion = $derived(this.#estado.selection.ranges.some(({ empty }) => !empty));
  readonly puedeDeshacer = $derived(undoDepth(this.#estado) > 0);
  readonly puedeRehacer = $derived(redoDepth(this.#estado) > 0);

  /** Palabra bajo el cursor; con texto seleccionado, la primera de la selección. */
  readonly palabra = $derived(
    detallarPalabra(
      this.#estado.doc.toString(),
      this.analizada.analisis.versos,
      this.#estado.selection.main.from,
      opcionesVigentes(this.#estado),
    ),
  );
  readonly tieneAcentoForzado = $derived(
    this.palabra !== null && acentoDe(this.correcciones, this.palabra) !== undefined,
  );

  /** Línea bajo el puntero o, si no hay, la del cursor. */
  readonly #lineaActiva = $derived(
    this.#lineaSenalada ?? this.#estado.doc.lineAt(this.#estado.selection.main.head).number - 1,
  );
  readonly versoActivo = $derived(this.analizada.analisis.versos[this.#lineaActiva]);
  readonly filaActiva = $derived(this.analizada.filas[this.#lineaActiva] ?? null);

  readonly puedeMarcar = $derived(sePuedeMarcar(this.#estado.doc.toString(), this.fragmentos));
  readonly #alcanceDeQuitar = $derived(
    this.fragmentos.length > 0
      ? this.fragmentos
      : [{ inicio: this.#estado.selection.main.head, fin: this.#estado.selection.main.head }],
  );
  readonly puedeQuitar = $derived(hayRimaManual(this.correcciones, this.#alcanceDeQuitar));

  montar(elemento: HTMLElement): () => void {
    const editor = new EditorView({ state: this.#estado, parent: elemento });
    this.#editor = editor;
    return () => {
      editor.destroy();
      this.#editor = null;
    };
  }

  aplicar(configuracion: Configuracion): void {
    this.#editor?.dispatch({ effects: configurar.of(configuracion) });
  }

  enfocar(): void {
    this.#editor?.focus();
  }

  deshacer(): void {
    if (this.#editor !== null) undo(this.#editor);
    this.enfocar();
  }

  rehacer(): void {
    if (this.#editor !== null) redo(this.#editor);
    this.enfocar();
  }

  async cargarIngles(): Promise<void> {
    this.ingles = { fase: 'cargando' };
    try {
      const rutas = { texto: urlDelTexto, indice: urlDelIndice };
      const { diccionario, milisegundos } = await cargarDiccionario(
        rutas,
        (ruta) => fetch(ruta),
        () => performance.now(),
      );
      const inicio = performance.now();
      // De inmediato, para medir también el nuevo análisis y su dibujo.
      flushSync(() => (this.#diccionarioIngles = diccionario));
      const total = milisegundos + performance.now() - inicio;
      this.ingles = { fase: 'listo', milisegundos: total };
      console.info(
        `Diccionario de inglés: ${total.toFixed(1)} ms en el hilo principal ` +
          `(${milisegundos.toFixed(1)} ms al prepararlo, el resto al volver a analizar).`,
      );
    } catch (error) {
      this.ingles = { fase: 'fallido' };
      console.error('No se pudo cargar el diccionario de inglés.', error);
    }
  }

  #corregir(correcciones: Correcciones, aviso: string): void {
    this.#editor?.dispatch({ effects: fijarCorrecciones.of(correcciones) });
    this.aviso = aviso;
  }

  /** Aparta la selección para sumarle otra, sin necesidad de teclado ni ratón a la vez. */
  apartarSeleccion(): void {
    this.#editor?.dispatch({
      effects: apartarFragmentos.of(this.fragmentos),
      selection: { anchor: this.#estado.selection.main.to },
    });
    this.aviso = `Fragmentos apartados: ${this.cantidadApartados}`;
    this.enfocar();
  }

  descartarFragmentos(): void {
    this.#editor?.dispatch({ effects: apartarFragmentos.of([]) });
    this.aviso = 'Fragmentos descartados';
    this.enfocar();
  }

  marcarRima(): void {
    if (!this.puedeMarcar) return;
    this.#corregir(marcarComoRima(this.correcciones, this.fragmentos), 'Rima marcada');
    this.enfocar();
  }

  quitarRima(): void {
    this.#corregir(quitarRima(this.correcciones, this.#alcanceDeQuitar), 'Rima quitada');
    this.enfocar();
  }

  /** `tonica` es el índice de la sílaba, o `null` para dejar la palabra sin acento. */
  acentuar({ inicio, fin }: DetalleDePalabra, tonica: number | null): void {
    this.#corregir(forzarAcento(this.correcciones, { inicio, fin, tonica }), 'Acento cambiado');
  }

  quitarAcento(palabra: DetalleDePalabra): void {
    this.#corregir(quitarAcento(this.correcciones, palabra), 'Acento automático');
  }

  guardarPronunciacion(entrada: PalabraPronunciada): void {
    this.#pronunciaciones = agregarPronunciacion(this.#pronunciaciones, entrada);
    this.aviso = 'Pronunciación guardada';
  }

  quitarPronunciacion(palabra: string): void {
    this.#pronunciaciones = quitarPronunciacion(this.#pronunciaciones, palabra);
    this.aviso = 'Pronunciación original';
  }
}
