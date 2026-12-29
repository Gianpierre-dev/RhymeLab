/** Tope de sensatez: evita rejillas con miles de pulsos por segundo. */
export const BPM_MAXIMO = 1000;

export function exigirFinito(valor: number, nombre: string): void {
  if (!Number.isFinite(valor)) {
    throw new RangeError(`Valor inválido para ${nombre}: ${valor}. Debe ser un número finito.`);
  }
}

export function exigirEntero(valor: number, nombre: string): void {
  if (!Number.isSafeInteger(valor)) {
    throw new RangeError(`Valor inválido para ${nombre}: ${valor}. Debe ser un número entero.`);
  }
}

export function exigirEnteroPositivo(valor: number, nombre: string): void {
  if (!Number.isSafeInteger(valor) || valor < 1) {
    throw new RangeError(`Valor inválido para ${nombre}: ${valor}. Debe ser un entero mayor que 0.`);
  }
}

export function exigirBpm(bpm: number): void {
  if (!(bpm > 0 && bpm <= BPM_MAXIMO)) {
    throw new RangeError(`BPM inválido: ${bpm}. Debe ser mayor que 0 y no pasar de ${BPM_MAXIMO}.`);
  }
}
