import type { Intervalo } from '../almacen/tipos';

export interface PosicionEnCompas {
  readonly pulso: number;
  /** Avance dentro del pulso, en `[0, 1)`. */
  readonly fraccion: number;
  readonly pulsosPorCompas: number;
}

export interface CuentaRegresiva {
  readonly numero: number;
  readonly unidad: string;
  /** Lo que queda del intervalo, de 1 a 0. */
  readonly restante: number;
}

/** El último compás se cuenta en pulsos, que es cuando hace falta la precisión. */
export function cuentaRegresiva(
  faltan: number,
  { unidad, cada }: Intervalo,
  { pulso, fraccion, pulsosPorCompas }: PosicionEnCompas,
): CuentaRegresiva {
  if (unidad === 'segundos') {
    const numero = Math.ceil(faltan);
    return { numero, unidad: numero === 1 ? 'segundo' : 'segundos', restante: faltan / cada };
  }
  const restante = (faltan - (pulso + fraccion) / pulsosPorCompas) / cada;
  if (faltan > 1) return { numero: faltan, unidad: 'compases', restante };
  const pulsos = pulsosPorCompas - pulso;
  return { numero: pulsos, unidad: pulsos === 1 ? 'pulso' : 'pulsos', restante };
}
