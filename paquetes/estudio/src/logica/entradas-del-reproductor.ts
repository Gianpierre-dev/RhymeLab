export const BPM_MAS_LENTO = 20;
export const BPM_MAS_RAPIDO = 400;

const NUMERO = /^-?\d+(?:[.,]\d+)?$/;
const ARCHIVO_DE_AUDIO = /.\.(?:mp3|wav|ogg)$/i;

/** Acepta coma o punto decimal. `undefined` si no es un número o está fuera del rango. */
export function leerNumero(texto: string, minimo: number, maximo: number): number | undefined {
  const limpio = texto.trim();
  if (!NUMERO.test(limpio)) return undefined;
  const valor = Number(limpio.replace(',', '.'));
  return valor >= minimo && valor <= maximo ? valor : undefined;
}

export function leerEntero(texto: string, minimo: number, maximo: number): number | undefined {
  const valor = leerNumero(texto, minimo, maximo);
  return Number.isInteger(valor) ? valor : undefined;
}

export function leerBpm(texto: string): number | undefined {
  return leerNumero(texto, BPM_MAS_LENTO, BPM_MAS_RAPIDO);
}

/** Sin separador de miles, para que lo mostrado se pueda volver a leer. */
export function formatear(valor: number, decimales: number): string {
  return valor.toLocaleString('es', { maximumFractionDigits: decimales, useGrouping: false });
}

export function esArchivoDeAudio(nombre: string): boolean {
  return ARCHIVO_DE_AUDIO.test(nombre);
}

/** Una sola señal para dibujar y detectar el tempo. */
export function mezclarAMono(canales: readonly Float32Array[]): Float32Array {
  const [primero = new Float32Array(), ...otros] = canales;
  if (otros.length === 0) return primero;
  return primero.map(
    (muestra, i) => otros.reduce((suma, canal) => suma + (canal[i] ?? 0), muestra) / canales.length,
  );
}
