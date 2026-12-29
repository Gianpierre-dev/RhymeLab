import { exigirEnteroPositivo } from './validacion';

/** Mínimo y máximo de cada columna, listos para dibujar la forma de onda. */
export interface PicosDeOnda {
  readonly minimos: Float32Array;
  readonly maximos: Float32Array;
}

/** Si hay más columnas que muestras, cada columna repite la muestra que le toca. */
export function calcularPicos(muestras: Float32Array, ancho: number): PicosDeOnda {
  exigirEnteroPositivo(ancho, 'el ancho en columnas');
  const minimos = new Float32Array(ancho);
  const maximos = new Float32Array(ancho);
  const total = muestras.length;
  if (total === 0) return { minimos, maximos };

  for (let columna = 0; columna < ancho; columna += 1) {
    const desde = Math.floor((columna * total) / ancho);
    const hasta = Math.max(desde + 1, Math.floor(((columna + 1) * total) / ancho));
    let minimo = Infinity;
    let maximo = -Infinity;
    for (let i = desde; i < hasta; i += 1) {
      const muestra = muestras[i] ?? 0;
      if (muestra < minimo) minimo = muestra;
      if (muestra > maximo) maximo = muestra;
    }
    minimos[columna] = minimo;
    maximos[columna] = maximo;
  }
  return { minimos, maximos };
}
