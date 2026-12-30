import type {
  Cambio,
  DatosDePista as PistaEnLaNube,
  DatosDeToma as TomaEnLaNube,
  DatosDeAjuste,
  DatosDeEstimulo,
  DatosDeLetra,
  DatosDeLibreta,
  DatosDeSesionDeEntrenamiento,
  MotivoDeRechazo,
  RegistroSincronizado,
  RespuestaDeTraida,
  ResultadoDeCambio,
} from '@rhymelab/contratos';
import type { Compas } from '@rhymelab/ritmo';
import type { PreferenciasDeGrabacion } from '../logica/preferencias-de-grabacion';
import type { AjustesDeRitmo } from '../logica/transporte';
import type { Vista } from '../logica/vista';

/** Lo que fija la rejilla de una pista. */
export interface RejillaDePista {
  readonly bpm: number;
  readonly compas: Compas;
  /** Segundos de la pista donde cae el primer golpe. */
  readonly primerTiempo: number;
}

export interface DatosDePista extends RejillaDePista {
  readonly nombre: string;
  /** `null` mientras se descarga: solo puede faltar si está en la nube. */
  readonly archivo: Blob | null;
  /** El archivo ya confirmado en la nube. Falta si todavía no se respaldó. */
  readonly archivoId?: string;
  /** Falta en las que se guardaron antes de que hubiera respaldo. */
  readonly duracionSegundos?: number;
}

export type DatosDeSesion = DatosDeSesionDeEntrenamiento;
/** Cada cuánto cambia el estímulo. */
export type Intervalo = DatosDeSesion['intervalo'];

/** Sobre qué se grabó una toma, para volver a oírla en las mismas condiciones. */
export interface BeatDeToma {
  /** `null` si fue el beat sintetizado. */
  readonly pista: { readonly nombre: string; readonly duracion: number } | null;
  readonly ajustes: AjustesDeRitmo;
}

export interface DatosDeToma {
  readonly letraId: string;
  /**
   * WAV mono. Su primera muestra se capturó en el instante en que empezó el beat. `null`
   * mientras se descarga: solo puede faltar si está en la nube.
   */
  readonly audio: Blob | null;
  /** El archivo ya confirmado en la nube. Falta si todavía no se respaldó. */
  readonly archivoId?: string;
  readonly duracionSegundos: number;
  /** Segundos de la pista donde empezó el beat. */
  readonly inicioDePista: number;
  /** Segundos que llega tarde la voz respecto al beat; se descuentan al escucharla. */
  readonly latencia: number;
  /** Compases que esperó la letra. */
  readonly desfase: number;
  readonly beat: BeatDeToma;
  /** Fecha ISO. */
  readonly grabadaEn: string;
}

export interface DatosPorRecurso {
  readonly libretas: DatosDeLibreta;
  readonly letras: DatosDeLetra;
  readonly ajustes: DatosDeAjuste;
  readonly pistas: DatosDePista;
  readonly sesiones: DatosDeSesion;
  readonly estimulos: DatosDeEstimulo;
  readonly tomas: DatosDeToma;
}
export type RecursoLocal = keyof DatosPorRecurso;

/** Lo que viaja: igual que aquí, salvo que una pista o una toma nombra su archivo sin llevarlo. */
export interface DatosEnLaNube extends Omit<DatosPorRecurso, 'pistas' | 'tomas'> {
  readonly pistas: PistaEnLaNube;
  readonly tomas: TomaEnLaNube;
}

/**
 * Los que se sincronizan con la API, en el orden en que se envían: una letra necesita su libreta
 * y una toma, su letra.
 */
export const RECURSOS_SINCRONIZADOS = [
  'libretas',
  'letras',
  'ajustes',
  'estimulos',
  'sesiones',
  'pistas',
  'tomas',
] as const;
export type RecursoSincronizado = (typeof RECURSOS_SINCRONIZADOS)[number];

/** Los que además tienen un archivo, que se respalda aparte. */
export const RECURSOS_CON_ARCHIVO = ['pistas', 'tomas'] as const;
export type RecursoConArchivo = (typeof RECURSOS_CON_ARCHIVO)[number];

export interface RegistroLocal<TDatos> {
  readonly id: string;
  /** Última versión conocida del servidor; 0 si nunca subió. */
  readonly version: number;
  /** Tiene cambios que el servidor todavía no confirmó. */
  readonly pendiente: boolean;
  /** Fecha ISO. */
  readonly actualizadoEn: string;
  readonly datos: TDatos;
}

/** Registros de un tipo. Toda escritura queda pendiente y anotada en la cola de cambios. */
export interface Coleccion<TDatos> {
  /** Sin los eliminados ni los dañados. */
  listar(): Promise<RegistroLocal<TDatos>[]>;
  /** `undefined` si no existe, se eliminó o está dañado. */
  leer(id: string): Promise<RegistroLocal<TDatos> | undefined>;
  /** Crea el registro o reemplaza sus datos. */
  guardar(id: string, datos: TDatos): Promise<void>;
  /**
   * Lee y escribe en una sola transacción. Falla con `RegistroAusente` si no existe o se eliminó,
   * y también si está dañado, en lugar de pisarlo.
   */
  modificar(id: string, cambiar: (datos: TDatos) => TDatos): Promise<void>;
  /** Borrado lógico: queda la marca, sin los datos. */
  borrar(id: string): Promise<void>;
}

/** Lo propio de este dispositivo, que no se sincroniza. */
export interface EstadoDelDispositivo {
  readonly letraAbierta?: string;
  readonly pistaAbierta?: string;
  readonly vista?: Vista;
  readonly grabacion?: PreferenciasDeGrabacion;
}

/**
 * Cola para el cliente de sincronización. Hay a lo sumo un cambio sin tomar por registro: las
 * escrituras seguidas se juntan en él.
 */
export interface ColaDeCambios {
  /**
   * Cambios listos para enviar, uno por registro y en orden. Al tomarlo, un cambio queda
   * congelado: hasta confirmarlo se entrega siempre igual y con el mismo `idCambio`, y lo que
   * se escriba después espera en otro cambio. Una pista o una toma sale cuando su archivo ya
   * está en la nube.
   */
  tomar<R extends RecursoLocal>(
    recurso: R,
    limite?: number,
  ): Promise<Cambio<DatosEnLaNube[R]>[]>;
  /** El servidor guardó el cambio y el registro quedó en `version`. */
  confirmar(idCambio: string, version: number): Promise<void>;
}

/** Por qué un cambio espera sin enviarse. */
export type MotivoDeEspera = MotivoDeRechazo | 'datos_rechazados';

/** Un resultado con sus registros enteros, sin `datosOmitidos`. */
export type ResultadoCompleto<TDatos> =
  | Extract<
      ResultadoDeCambio<TDatos>,
      { readonly estado: 'aplicado' | 'inexistente' | 'rechazado' }
    >
  | {
      readonly idCambio: string;
      readonly id: string;
      readonly estado: 'conflicto';
      readonly actual: RegistroSincronizado<TDatos>;
    }
  | {
      readonly idCambio: string;
      readonly id: string;
      readonly estado: 'copia_en_conflicto';
      readonly copia: RegistroSincronizado<TDatos>;
      readonly actual: RegistroSincronizado<TDatos>;
    };

interface NovedadDe<R extends RecursoSincronizado> {
  readonly recurso: R;
  readonly id: string;
  /** Lo que había aquí, o `null` si no había nada. */
  readonly previos: DatosPorRecurso[R] | null;
  /** Lo que quedó, o `null` si se eliminó. */
  readonly datos: DatosPorRecurso[R] | null;
  /** Lo escrito aquí pasó a esta copia en conflicto. */
  readonly copiaId?: string;
  /** Se había borrado aquí, pero cambió en otro dispositivo y se conserva. */
  readonly recuperado?: true;
  /** Se borró en otro dispositivo, pero tenía tomas que solo están aquí y se conserva. */
  readonly conservada?: true;
  /** Deja el registro como si no hubiera llegado nada: el próximo envío dará conflicto. */
  readonly deshacer: () => Promise<void>;
}

/** Un registro que escribió la sincronización, no el usuario. */
export type Novedad = { [R in RecursoSincronizado]: NovedadDe<R> }[RecursoSincronizado];

export interface ResumenDePendientes {
  /**
   * Registros con cambios sin subir, incluidos los detenidos. No cuenta las pistas y tomas que
   * esperan su respaldo: eso se dice en cada una.
   */
  readonly pendientes: number;
  readonly detenidos: number;
}

/** Lo que solo usa el cliente de sincronización. Nada de esto marca registros como pendientes. */
export interface Sincronia {
  /** Desde dónde seguir leyendo; 0 si nunca se leyó. */
  leerCursor(recurso: RecursoSincronizado): Promise<number>;
  /**
   * Escribe una página leída del servidor y su cursor, todo junto. Un registro con cambios
   * locales no se toca: al enviarlos, el servidor informará el conflicto.
   */
  aplicar<R extends RecursoSincronizado>(
    recurso: R,
    pagina: Pick<RespuestaDeTraida<DatosEnLaNube[R]>, 'registros' | 'cursor'>,
  ): Promise<Novedad[]>;
  /** Actúa según lo que el servidor respondió a un cambio enviado. */
  resolver<R extends RecursoSincronizado>(
    recurso: R,
    resultado: ResultadoCompleto<DatosEnLaNube[R]>,
  ): Promise<Novedad[]>;
  /** El cambio no se vuelve a entregar hasta que su registro cambie o se llame a `liberar`. */
  detener(idCambio: string, motivo: MotivoDeEspera): Promise<void>;
  liberar(): Promise<void>;
  resumir(): Promise<ResumenDePendientes>;
}

/** Una pista o una toma, con lo que hace falta para mover su archivo. */
export interface ArchivoGuardado {
  readonly recurso: RecursoConArchivo;
  readonly id: string;
  /** Con el que se descargará de la nube. */
  readonly nombre: string;
  /** `null` si falta descargarlo. */
  readonly archivo: Blob | null;
  /** `null` si falta respaldarlo. */
  readonly archivoId: string | null;
  readonly duracionSegundos: number | null;
  /** El servidor ya tiene el registro, no solo su archivo. */
  readonly registrado: boolean;
  /** Por qué el servidor no admitió el registro. */
  readonly detenido: MotivoDeEspera | null;
  /** Lo que se subía cuando se cerró la página; falta confirmarlo. */
  readonly subidaEmpezada: string | null;
  /** Veces seguidas que el servidor no reconoció el archivo ya confirmado. */
  readonly rechazos: number;
}

/** Dónde está el archivo de cada pista y de cada toma. */
export interface RespaldoLocal {
  /** Los de todas las pistas y tomas, de la más antigua a la más nueva. */
  listar(): Promise<ArchivoGuardado[]>;
  /** Recuerda una subida para retomarla tras recargar. Su dirección no se guarda: es un permiso. */
  empezarSubida(recurso: RecursoConArchivo, id: string, archivoId: string): Promise<void>;
  olvidarSubida(recurso: RecursoConArchivo, id: string): Promise<void>;
  /** El archivo está en la nube: ya se puede enviar su registro. */
  confirmarSubida(
    recurso: RecursoConArchivo,
    id: string,
    subido: { readonly archivoId: string; readonly duracionSegundos: number },
  ): Promise<void>;
  /** Guarda lo descargado, salvo que el registro ya use otro archivo. Devuelve si lo guardó. */
  guardarDescarga(
    recurso: RecursoConArchivo,
    id: string,
    descargado: { readonly archivoId: string; readonly archivo: Blob },
  ): Promise<boolean>;
  /** Quita lo recordado de registros que ya no están y da otra oportunidad a los rechazados. */
  limpiar(): Promise<void>;
}

export interface Almacen {
  readonly libretas: Coleccion<DatosDeLibreta>;
  readonly letras: Coleccion<DatosDeLetra>;
  readonly ajustes: Coleccion<DatosDeAjuste>;
  readonly pistas: Coleccion<DatosDePista>;
  readonly sesiones: Coleccion<DatosDeSesion>;
  /** Los que escribió el usuario, que se suman al banco del entrenador. */
  readonly estimulos: Coleccion<DatosDeEstimulo>;
  readonly tomas: Coleccion<DatosDeToma>;
  readonly cambios: ColaDeCambios;
  readonly sincronia: Sincronia;
  readonly respaldo: RespaldoLocal;
  /** Nunca se guardó una libreta, ni siquiera una ya eliminada. */
  estaPorEstrenar(): Promise<boolean>;
  leerDispositivo(): Promise<EstadoDelDispositivo>;
  recordar(cambios: Partial<EstadoDelDispositivo>): Promise<void>;
  /** Una operación sobre las filas, tal como están. Solo para pasarlas de una base a otra. */
  operar<T>(
    modo: 'readonly' | 'readwrite',
    tarea: (transaccion: IDBTransaction) => Promise<T>,
  ): Promise<T>;
  /** Aquí se copió lo de otra base y no se sabe si el traslado terminó. */
  hayTrasladoSinTerminar(): Promise<boolean>;
  cerrar(): void;
}
