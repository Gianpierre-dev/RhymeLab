import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import type { EditorState, TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import {
  crearDiccionarioEnMemoria,
  type DiccionarioPronunciacion,
  type OpcionesAnalisis,
  type PalabraPronunciada,
  type Rango,
  type ClavesDeRima,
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
import { actualizarLetra, insertarReemplazo } from './editor/transacciones';
import { AJUSTES_INICIALES, opcionesDeAnalisis, type Ajustes } from './logica/ajustes';
import {
  acentoDe,
  forzarAcento,
  hayRimaManual,
  marcarComoRima,
  quitarAcento,
  quitarRima,
  sePuedeMarcar,
  SIN_CORRECCIONES,
  type Correcciones,
} from './logica/correcciones';
import { cargarDiccionario } from './logica/diccionario';
import { detallarPalabra, type DetalleDePalabra } from './logica/palabra';
import { agregarPronunciacion, quitarPronunciacion } from './logica/pronunciacion';
import { clavesDelTramo, insercionDe, tramoPorConsultar } from './logica/sugerencias';
import { VISTA_INICIAL, type Vista } from './logica/vista';

export type EstadoDelIngles =
  | { readonly fase: 'cargando' }
  | { readonly fase: 'fallido' }
  /** Con lo que bloqueó el hilo principal al llegar, incluido el nuevo análisis. */
  | { readonly fase: 'listo'; readonly milisegundos: number };

/** Se entera de lo que hay que guardar. */
export interface OyenteDeEstudio {
  /** Cambió el texto o alguna corrección por posición. */
  alEditar(estado: EditorState): void;
  alPronunciar(pronunciaciones: readonly PalabraPronunciada[]): void;
}

export interface LetraParaAbrir {
  readonly texto: string;
  readonly correcciones: Correcciones;
  /** Diccionario del usuario de su libreta. */
  readonly pronunciaciones: readonly PalabraPronunciada[];
}

/** Estado de la aplicación y acciones sobre la letra. */
export class Estudio {
  ajustes = $state.raw<Ajustes>(AJUSTES_INICIALES);
  vista = $state.raw<Vista>(VISTA_INICIAL);
  ingles = $state.raw<EstadoDelIngles>({ fase: 'cargando' });
  /** Resultado de la última acción, para lectores de pantalla. */
  aviso = $state('');
  oyente: OyenteDeEstudio | null = null;

  #diccionarioIngles = $state.raw<DiccionarioPronunciacion>();
  #pronunciaciones = $state.raw<readonly PalabraPronunciada[]>([]);
  #lineaSenalada = $state.raw<number | null>(null);
  #editor: EditorView | null = null;
  /** Lo que se está cambiando no lo escribió el usuario: no hay que guardarlo. */
  #recibiendo = false;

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

  #estado: EditorState = $state.raw<EditorState>(this.#crearEstado('', SIN_CORRECCIONES));

  readonly texto = $derived(this.#estado.doc.toString());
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

  readonly #seleccion = $derived.by(() => {
    const { from, to } = this.#estado.selection.main;
    return { inicio: from, fin: to };
  });
  /** De qué se buscarían rimas ahora: lo seleccionado o la palabra bajo el cursor. */
  readonly tramoDeRima = $derived(
    tramoPorConsultar(this.texto, this.analizada.analisis.versos, this.#seleccion, this.palabra),
  );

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

  /** Reemplaza la letra. El historial de deshacer empieza de nuevo. */
  abrir({ texto, correcciones, pronunciaciones }: LetraParaAbrir): void {
    this.#pronunciaciones = pronunciaciones;
    this.#lineaSenalada = null;
    this.#estado = this.#crearEstado(texto, correcciones);
    this.#editor?.setState(this.#estado);
  }

  get estado(): EditorState {
    return this.#estado;
  }

  get pronunciaciones(): readonly PalabraPronunciada[] {
    return this.#pronunciaciones;
  }

  /** Muestra lo que llegó de otro dispositivo sin mover el cursor ni volver a guardarlo. */
  recibirLetra(texto: string, correcciones: Correcciones): void {
    const cambio = actualizarLetra(this.#estado, texto, correcciones);
    if (cambio === null) return;
    this.#recibiendo = true;
    try {
      this.#cambiar(cambio);
    } finally {
      this.#recibiendo = false;
    }
  }

  recibirPronunciaciones(pronunciaciones: readonly PalabraPronunciada[]): void {
    this.#pronunciaciones = pronunciaciones;
  }

  #cambiar(cambio: TransactionSpec): void {
    if (this.#editor !== null) this.#editor.dispatch(cambio);
    else this.#estado = this.#estado.update(cambio).state;
  }

  clavesDe(tramo: Rango): ClavesDeRima | null {
    const { versos } = this.analizada.analisis;
    return clavesDelTramo(this.texto, versos, tramo, opcionesVigentes(this.#estado));
  }

  /** `consultada` es la palabra de la que se buscaron rimas: si el cursor sigue en ella, la reemplaza. */
  insertarSugerencia(sugerencia: string, consultada: string): void {
    const { texto, palabra } = this;
    const lugar = { texto, seleccion: this.#seleccion, palabra, consultada };
    this.#cambiar(insertarReemplazo(insercionDe(lugar, sugerencia)));
    this.aviso = `Insertada: ${sugerencia}`;
    this.enfocar();
  }

  #crearEstado(texto: string, correcciones: Correcciones): EditorState {
    const avisos = {
      alCambiar: (estado: EditorState) => this.#recibir(estado),
      alSenalarLinea: (indice: number | null) => (this.#lineaSenalada = indice),
    };
    return crearEstadoDelEditor(texto, this.configuracion, avisos, correcciones);
  }

  #recibir(estado: EditorState): void {
    const previo = this.#estado;
    this.#estado = estado;
    const seCorrigio = previo.field(campoCorrecciones) !== estado.field(campoCorrecciones);
    if (this.#recibiendo) return;
    if (previo.doc !== estado.doc || seCorrigio) this.oyente?.alEditar(estado);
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
    this.oyente?.alPronunciar(this.#pronunciaciones);
    this.aviso = 'Pronunciación guardada';
  }

  quitarPronunciacion(palabra: string): void {
    this.#pronunciaciones = quitarPronunciacion(this.#pronunciaciones, palabra);
    this.oyente?.alPronunciar(this.#pronunciaciones);
    this.aviso = 'Pronunciación original';
  }
}
