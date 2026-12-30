import type { Cambio, DatosDeAjuste, DatosDeLetra, DatosDeLibreta } from '@rhymelab/contratos';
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
  readonly archivo: Blob;
}

export const MODOS_DE_ENTRENAMIENTO = [
  'palabras',
  'conceptos',
  'terminaciones',
  'situaciones',
] as const;
export type ModoDeEntrenamiento = (typeof MODOS_DE_ENTRENAMIENTO)[number];

export const UNIDADES_DE_CAMBIO = ['compases', 'segundos'] as const;

/** Cada cuánto cambia el estímulo. */
export interface Intervalo {
  readonly unidad: (typeof UNIDADES_DE_CAMBIO)[number];
  readonly cada: number;
}

export interface DatosDeSesion {
  readonly modo: ModoDeEntrenamiento;
  readonly intervalo: Intervalo;
  /** Fechas ISO. */
  readonly iniciadaEn: string;
  readonly finalizadaEn: string;
  readonly duracionSegundos: number;
  /** Los que se mostraron, en orden. */
  readonly estimulos: readonly string[];
}

/** Sobre qué se grabó una toma, para volver a oírla en las mismas condiciones. */
export interface BeatDeToma {
  /** `null` si fue el beat sintetizado. */
  readonly pista: { readonly nombre: string; readonly duracion: number } | null;
  readonly ajustes: AjustesDeRitmo;
}

export interface DatosDeToma {
  readonly letraId: string;
  /** WAV mono. Su primera muestra se capturó en el instante en que empezó el beat. */
  readonly audio: Blob;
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
  readonly tomas: DatosDeToma;
}
/** Los tres primeros ya se sincronizan con la API; los demás esperan su ruta. */
export type RecursoLocal = keyof DatosPorRecurso;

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
   * Lee y escribe en una sola transacción. No hace nada si el registro no existe o se eliminó;
   * si está dañado, falla en lugar de pisarlo.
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
   * se escriba después espera en otro cambio.
   */
  tomar<R extends RecursoLocal>(
    recurso: R,
    limite?: number,
  ): Promise<Cambio<DatosPorRecurso[R]>[]>;
  /** El servidor guardó el cambio y el registro quedó en `version`. */
  confirmar(idCambio: string, version: number): Promise<void>;
}

export interface Almacen {
  readonly libretas: Coleccion<DatosDeLibreta>;
  readonly letras: Coleccion<DatosDeLetra>;
  readonly ajustes: Coleccion<DatosDeAjuste>;
  readonly pistas: Coleccion<DatosDePista>;
  readonly sesiones: Coleccion<DatosDeSesion>;
  readonly tomas: Coleccion<DatosDeToma>;
  readonly cambios: ColaDeCambios;
  /** Nunca se guardó una libreta, ni siquiera una ya eliminada. */
  estaPorEstrenar(): Promise<boolean>;
  leerDispositivo(): Promise<EstadoDelDispositivo>;
  recordar(cambios: Partial<EstadoDelDispositivo>): Promise<void>;
  cerrar(): void;
}
