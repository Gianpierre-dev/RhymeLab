import type { MotivoDeRechazo } from '@rhymelab/contratos';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import type {
  ajusteUsuario,
  estimulo,
  letra,
  libreta,
  pista,
  sesionEntrenamiento,
  toma,
} from '../bd/esquema';

export type TablaSincronizada =
  | typeof ajusteUsuario
  | typeof estimulo
  | typeof letra
  | typeof libreta
  | typeof pista
  | typeof sesionEntrenamiento
  | typeof toma;

/** Lo que rodea a unos datos que se quieren guardar. */
export interface SituacionDeGuardado<T extends TablaSincronizada> {
  /** Fila que se va a reemplazar; sin ella, el registro es nuevo. */
  readonly previa: Fila<T> | undefined;
  readonly ahora: Date;
}

/** Marcas que pone el servidor en cada guardado. */
export interface MarcasDeGuardado {
  readonly version: number;
  readonly cambio: number;
  readonly ahora: Date;
  /** Registro original, si este se crea como copia en conflicto. */
  readonly copiaDe?: string;
  /** Versión del historial que se está restaurando, si es el caso. */
  readonly restaura?: number | undefined;
}

/** Cómo se guardan y se leen los datos propios de un recurso. */
export interface Almacen<T extends TablaSincronizada, TDatos> {
  readonly tabla: T;
  /** Datos de cada fila, en el mismo orden. */
  leerDatos(acceso: AccesoDeUsuario, filas: readonly Fila<T>[]): Promise<TDatos[]>;
  /** Crea el registro si `previa` no existe; si existe, reemplaza todos sus datos. */
  guardar(
    acceso: AccesoDeUsuario,
    id: string,
    datos: TDatos,
    marcas: MarcasDeGuardado,
    previa: Fila<T> | undefined,
  ): Promise<void>;
  /** Motivo por el que estos datos no se pueden guardar, si lo hay. */
  revisar?(
    acceso: AccesoDeUsuario,
    datos: TDatos,
    situacion: SituacionDeGuardado<T>,
  ): Promise<MotivoDeRechazo | null>;
  /**
   * Si un cambio en conflicto se guarda como registro nuevo. Si no, no se guarda:
   * el cliente recibe lo que hay en el servidor y lo combina.
   */
  readonly copiaLosConflictos: boolean;
  /** Cuántos registros puede tener cada usuario; sin ella, el recurso no los cuenta. */
  readonly cuota?: CuotaDeRegistros;
  /** Lo que arrastra eliminar un registro, en la misma transacción. */
  alEliminar?(acceso: AccesoDeUsuario, id: string, ahora: Date): Promise<void>;
}

interface CuotaDeRegistros {
  readonly vigentes: number;
  readonly conEliminados: number;
}

export function marcasDeFila({ version, cambio, ahora }: MarcasDeGuardado) {
  return { version, cambio, actualizadoEn: ahora, eliminadoEn: null };
}

export function agruparPor<T>(filas: readonly T[], clave: (fila: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const fila of filas) {
    const grupo = grupos.get(clave(fila));
    if (grupo === undefined) grupos.set(clave(fila), [fila]);
    else grupo.push(fila);
  }
  return grupos;
}
