/** Lo que puede pesar una respuesta antes de empezar a recortarla. */
const BYTES_POR_RESPUESTA = 1024 * 1024;

/** Cuenta lo que van pesando los registros de una respuesta. */
export class Presupuesto {
  #restante = BYTES_POR_RESPUESTA;

  get agotado(): boolean {
    return this.#restante <= 0;
  }

  /** Descuenta el peso del valor en JSON e informa si todavía cabía. */
  gastar(valor: unknown): boolean {
    this.#restante -= Buffer.byteLength(JSON.stringify(valor));
    return this.#restante >= 0;
  }
}
