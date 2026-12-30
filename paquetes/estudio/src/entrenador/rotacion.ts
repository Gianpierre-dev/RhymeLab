/** Generador mulberry32: con la misma semilla da siempre la misma secuencia en `[0, 1)`. */
function crearAzar(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let mezcla = Math.imul(estado ^ (estado >>> 15), estado | 1);
    mezcla ^= mezcla + Math.imul(mezcla ^ (mezcla >>> 7), mezcla | 61);
    return ((mezcla ^ (mezcla >>> 14)) >>> 0) / 2 ** 32;
  };
}

function barajar(banco: readonly string[], azar: () => number): string[] {
  const orden = [...banco];
  for (let i = orden.length - 1; i > 0; i -= 1) {
    const j = Math.floor(azar() * (i + 1));
    [orden[i], orden[j]] = [orden[j], orden[i]];
  }
  return orden;
}

/** Orden en que salen los estímulos: ninguno se repite hasta agotar el banco. */
export class Rotacion {
  readonly #banco: readonly string[];
  readonly #azar: () => number;
  /** Nunca queda vacía después de avanzar, así que su final es siempre el último barajado. */
  readonly #cola: string[] = [];

  constructor(banco: readonly string[], semilla: number) {
    if (banco.length === 0) throw new RangeError('El banco de estímulos está vacío.');
    this.#banco = banco;
    this.#azar = crearAzar(semilla);
  }

  /** El que saldrá dentro de `posicion` cambios, sin consumirlo. */
  ver(posicion: number): string {
    while (this.#cola.length <= posicion) this.#barajarOtraVez();
    return this.#cola[posicion];
  }

  /** Da por mostrados los próximos. */
  avanzar(cantidad: number): void {
    this.ver(cantidad);
    this.#cola.splice(0, cantidad);
  }

  #barajarOtraVez(): void {
    const orden = barajar(this.#banco, this.#azar);
    // El que cerró la vuelta anterior no puede abrir la nueva.
    if (orden.length > 1 && orden[0] === this.#cola.at(-1)) {
      const otro = 1 + Math.floor(this.#azar() * (orden.length - 1));
      [orden[0], orden[otro]] = [orden[otro], orden[0]];
    }
    this.#cola.push(...orden);
  }
}

/** Una rotación por clave: la sesión siguiente sigue por lo que no se mostró en la anterior. */
export class Rotaciones<C extends string> {
  readonly #bancos: Readonly<Record<C, readonly string[]>>;
  readonly #sembrar: () => number;
  readonly #creadas = new Map<C, Rotacion>();

  constructor(bancos: Readonly<Record<C, readonly string[]>>, sembrar: () => number) {
    this.#bancos = bancos;
    this.#sembrar = sembrar;
  }

  de(clave: C): Rotacion {
    const rotacion = this.#creadas.get(clave) ?? new Rotacion(this.#bancos[clave], this.#sembrar());
    this.#creadas.set(clave, rotacion);
    return rotacion;
  }
}
