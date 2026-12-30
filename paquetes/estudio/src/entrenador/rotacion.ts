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

const comoSeCompara = (estimulo: string) => estimulo.trim().normalize('NFC').toLowerCase();

/** El banco con los estímulos propios al final, sin los que ya estaban. */
export function unirBanco(base: readonly string[], propios: readonly string[]): string[] {
  const unidos = new Map<string, string>();
  for (const estimulo of [...base, ...propios]) {
    const clave = comoSeCompara(estimulo);
    if (!unidos.has(clave)) unidos.set(clave, estimulo.trim());
  }
  return [...unidos.values()];
}

/** Orden en que salen los estímulos: ninguno se repite hasta agotar el banco. */
export class Rotacion {
  #banco: readonly string[];
  readonly #azar: () => number;
  readonly #cola: string[] = [];
  /** Los que ya salieron en esta vuelta del banco. */
  readonly #mostrados = new Set<string>();
  #ultimo: string | undefined;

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
    for (const estimulo of this.#cola.splice(0, cantidad)) {
      // Uno que ya había salido abre una vuelta nueva.
      if (this.#mostrados.has(estimulo)) this.#mostrados.clear();
      this.#mostrados.add(estimulo);
      this.#ultimo = estimulo;
    }
  }

  /** Lo que falta de esta vuelta pasa a ser lo del banco nuevo que todavía no salió. */
  cambiarBanco(banco: readonly string[]): void {
    if (banco.length === 0) throw new RangeError('El banco de estímulos está vacío.');
    const actuales = new Set(this.#banco);
    const esElMismo = banco.length === actuales.size && banco.every((uno) => actuales.has(uno));
    if (esElMismo) return;
    this.#banco = banco;
    this.#cola.length = 0;
    this.#cola.push(...barajar(banco.filter((uno) => !this.#mostrados.has(uno)), this.#azar));
  }

  #barajarOtraVez(): void {
    const orden = barajar(this.#banco, this.#azar);
    // El que cerró la vuelta anterior no puede abrir la nueva.
    if (orden.length > 1 && orden[0] === (this.#cola.at(-1) ?? this.#ultimo)) {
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

  /** `propios` se suman al banco de la clave. No se debe llamar mientras una sesión la usa. */
  de(clave: C, propios: readonly string[] = []): Rotacion {
    const banco = unirBanco(this.#bancos[clave], propios);
    const creada = this.#creadas.get(clave);
    if (creada !== undefined) {
      creada.cambiarBanco(banco);
      return creada;
    }
    const rotacion = new Rotacion(banco, this.#sembrar());
    this.#creadas.set(clave, rotacion);
    return rotacion;
  }
}
