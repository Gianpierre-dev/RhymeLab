import {
  buscarParMasLargo,
  coincideConElFinal,
  haySemillaAnterior,
  sonAmbasTonicas,
  sonidoDeRima,
  type ParDeTramos,
  type VersoDeRima,
} from './comparacion-de-tramos';
import type { Tolerancia } from './tipos';

/** Sílabas `[inicio, fin)` de un verso. */
export interface RangoDeSilabas {
  readonly verso: VersoDeRima;
  readonly inicio: number;
  readonly fin: number;
}

/** Grupo de rima. Al unirse dos, uno pasa a apuntar al otro. */
interface Grupo {
  unidoA: Grupo | null;
}

export interface TramoAsignado extends RangoDeSilabas {
  readonly origen: 'detectada' | 'manual';
  grupo: Grupo;
  /** Es consonante con otro del grupo en todo su largo. */
  consonante: boolean;
  /** Coincide exactamente con otro del grupo en todo su largo. */
  exacta: boolean;
}

function raizDe(grupo: Grupo): Grupo {
  let raiz = grupo;
  while (raiz.unidoA !== null) raiz = raiz.unidoA;
  return raiz;
}

function unirGrupos(uno: TramoAsignado, otro: TramoAsignado): void {
  const raiz = raizDe(uno.grupo);
  const absorbida = raizDe(otro.grupo);
  if (raiz !== absorbida) absorbida.unidoA = raiz;
  // Acorta el camino para las consultas siguientes.
  uno.grupo = raiz;
  otro.grupo = raiz;
}

function esMismoRango(uno: RangoDeSilabas, otro: RangoDeSilabas): boolean {
  return uno.verso === otro.verso && uno.inicio === otro.inicio && uno.fin === otro.fin;
}

function ladosDe({ a, b, desfase, inicio, fin }: ParDeTramos): [RangoDeSilabas, RangoDeSilabas] {
  return [
    { verso: a, inicio, fin },
    { verso: b, inicio: inicio + desfase, fin: fin + desfase },
  ];
}

function distanciaAlFinal(par: ParDeTramos): number {
  return ladosDe(par).reduce((suma, { verso, fin }) => suma + verso.silabas.length - fin, 0);
}

/** Qué tramo ocupa cada sílaba: ninguna pertenece a más de uno. */
class Ocupacion {
  readonly #duenos: (TramoAsignado | undefined)[][];

  constructor(versos: readonly VersoDeRima[]) {
    this.#duenos = versos.map(() => []);
  }

  duenoDe(verso: VersoDeRima, silaba: number): TramoAsignado | undefined {
    return this.#duenos[verso.orden]?.[silaba];
  }

  ocupar(rango: RangoDeSilabas, tramo: TramoAsignado | undefined): void {
    const duenos = this.#duenos[rango.verso.orden];
    if (duenos === undefined) return;
    for (let i = rango.inicio; i < rango.fin; i += 1) duenos[i] = tramo;
  }

  estaLibre({ verso, inicio, fin }: RangoDeSilabas): boolean {
    for (let i = inicio; i < fin; i += 1) {
      if (this.duenoDe(verso, i) !== undefined) return false;
    }
    return true;
  }

  /** Tramos en el orden del texto. */
  tramos(): TramoAsignado[] {
    return this.#duenos.flatMap((duenos) => [
      ...new Set(duenos.filter((dueno) => dueno !== undefined)),
    ]);
  }
}

/** Pares de un mismo largo que aún compiten, contados por el final de cada tramo. */
class Rivales {
  readonly #porFinal = new Map<number, number[]>();
  readonly #largo: number;

  constructor(pares: readonly ParDeTramos[], largo: number) {
    this.#largo = largo;
    for (const par of pares) this.#sumar(par, 1);
  }

  quitar(par: ParDeTramos): void {
    this.#sumar(par, -1);
  }

  /** Indica si otro tramo que se solapa con este termina más cerca del final. */
  superan({ verso, fin }: RangoDeSilabas): boolean {
    const finales = this.#porFinal.get(verso.orden);
    if (finales === undefined) return false;
    for (let otro = fin + 1; otro < fin + this.#largo; otro += 1) {
      if ((finales[otro] ?? 0) > 0) return true;
    }
    return false;
  }

  #sumar(par: ParDeTramos, cantidad: number): void {
    for (const { verso, fin } of ladosDe(par)) {
      const finales = this.#porFinal.get(verso.orden) ?? [];
      finales[fin] = (finales[fin] ?? 0) + cantidad;
      this.#porFinal.set(verso.orden, finales);
    }
  }
}

/** Pares por asignar, por largo y, dentro de cada largo, por coincidencia. */
class ColaDePares {
  readonly #porLargo: { exactas: ParDeTramos[]; aproximadas: ParDeTramos[] }[] = [];

  agregar(par: ParDeTramos): void {
    const lote = (this.#porLargo[par.fin - par.inicio] ??= { exactas: [], aproximadas: [] });
    (par.exacta ? lote.exactas : lote.aproximadas).push(par);
  }

  /** Lotes de mayor a menor prioridad. Al recorrerlos se pueden agregar pares más cortos. */
  *lotes(): Generator<{ largo: number; pares: ParDeTramos[] }> {
    for (let largo = this.#porLargo.length - 1; largo > 0; largo -= 1) {
      const lote = this.#porLargo[largo];
      if (lote === undefined) continue;
      yield { largo, pares: lote.exactas };
      yield { largo, pares: lote.aproximadas };
    }
  }
}

/** Reparte las sílabas de la letra entre tramos y reúne en grupos los que riman. */
export class AsignadorDeTramos {
  readonly #ocupacion: Ocupacion;
  readonly #tolerancia: Tolerancia;
  readonly #cola = new ColaDePares();

  constructor(versos: readonly VersoDeRima[], tolerancia: Tolerancia) {
    this.#ocupacion = new Ocupacion(versos);
    this.#tolerancia = tolerancia;
  }

  /** Asigna rangos marcados como rima entre sí. Con menos de dos tramos, no hace nada. */
  asignarManual(rangos: readonly RangoDeSilabas[]): void {
    const creados: TramoAsignado[] = [];
    const conjunto = new Set<TramoAsignado>();

    for (const rango of rangos) {
      const dueno = this.#ocupacion.duenoDe(rango.verso, rango.inicio);
      if (dueno !== undefined && esMismoRango(dueno, rango)) {
        conjunto.add(dueno);
      } else if (this.#ocupacion.estaLibre(rango)) {
        const creado = this.#crear(rango, 'manual');
        creados.push(creado);
        conjunto.add(creado);
      }
    }

    if (conjunto.size < 2) {
      for (const creado of creados) this.#ocupacion.ocupar(creado, undefined);
      return;
    }
    this.#compararEntreSi([...conjunto]);
  }

  /**
   * Asigna los pares detectados: primero los más largos, luego los exactos y luego
   * los que terminan más cerca del final del verso.
   */
  asignarDetectados(pares: readonly ParDeTramos[]): void {
    for (const par of pares) this.#cola.agregar(par);
    for (const { largo, pares: lote } of this.#cola.lotes()) this.#resolverLote(lote, largo);
  }

  /** Tramos en el orden del texto, con el número de su grupo por orden de aparición. */
  resultado(): { tramo: TramoAsignado; idGrupo: number }[] {
    const numeros = new Map<Grupo, number>();
    return this.#ocupacion.tramos().map((tramo) => {
      const raiz = raizDe(tramo.grupo);
      const idGrupo = numeros.get(raiz) ?? numeros.size + 1;
      numeros.set(raiz, idGrupo);
      return { tramo, idGrupo };
    });
  }

  #crear(rango: RangoDeSilabas, origen: TramoAsignado['origen']): TramoAsignado {
    const { verso, inicio, fin } = rango;
    const grupo = { unidoA: null };
    const tramo = { verso, inicio, fin, origen, grupo, consonante: false, exacta: false };
    this.#ocupacion.ocupar(rango, tramo);
    return tramo;
  }

  #sonido({ verso, inicio, fin }: RangoDeSilabas): string {
    return sonidoDeRima(verso, inicio, fin, this.#tolerancia);
  }

  #compararEntreSi(tramos: readonly TramoAsignado[]): void {
    for (const uno of tramos) {
      for (const otro of tramos) {
        if (uno === otro) continue;
        unirGrupos(uno, otro);
        uno.consonante ||= this.#sonido(uno) === this.#sonido(otro);
        uno.exacta ||= coincideConElFinal(uno, otro);
      }
    }
  }

  /** Asigna pares del mismo largo y coincidencia. */
  #resolverLote(pares: readonly ParDeTramos[], largo: number): void {
    const rivales = new Rivales(pares, largo);
    let pendientes = pares
      .map((par) => ({ par, distancia: distanciaAlFinal(par) }))
      .sort((uno, otro) => uno.distancia - otro.distancia)
      .map(({ par }) => par);

    while (pendientes.length > 0) {
      const aplazados = pendientes.filter((par) => {
        const resuelto = this.#intentar(par, rivales);
        if (resuelto) rivales.quitar(par);
        return !resuelto;
      });

      // Si todos se aplazan entre sí, decide la distancia conjunta al final.
      const [primero] = aplazados;
      if (primero !== undefined && aplazados.length === pendientes.length) {
        this.#aceptar(primero);
        rivales.quitar(primero);
        aplazados.shift();
      }
      pendientes = aplazados;
    }
  }

  /** Acepta, recorta o descarta un par. Devuelve `false` si debe esperar a un rival. */
  #intentar(par: ParDeTramos, rivales: Rivales): boolean {
    if (this.#finDeZona(par, par.inicio, par.fin) < par.fin) {
      this.#recortar(par);
      return true;
    }

    const lados = ladosDe(par).map((lado) => ({
      lado,
      dueno: this.#ocupacion.duenoDe(lado.verso, lado.inicio),
    }));
    // Dentro de un tramo ya asignado, solo vale la parte que termina igual que él.
    if (lados.some(({ lado, dueno }) => dueno !== undefined && dueno.fin !== lado.fin)) return true;
    if (lados.some(({ lado, dueno }) => dueno === undefined && rivales.superan(lado))) return false;

    this.#aceptar(par);
    return true;
  }

  /** Hasta dónde siguen iguales, desde `inicio`, los dueños de los dos lados. */
  #finDeZona({ a, b, desfase }: ParDeTramos, inicio: number, limite: number): number {
    const duenoA = this.#ocupacion.duenoDe(a, inicio);
    const duenoB = this.#ocupacion.duenoDe(b, inicio + desfase);
    let fin = inicio + 1;
    while (
      fin < limite &&
      this.#ocupacion.duenoDe(a, fin) === duenoA &&
      this.#ocupacion.duenoDe(b, fin + desfase) === duenoB
    ) {
      fin += 1;
    }
    return fin;
  }

  /** Devuelve a la cola las partes del par que aún riman en cada zona con un mismo dueño. */
  #recortar(par: ParDeTramos): void {
    let desde = par.inicio;
    while (desde < par.fin) {
      const hasta = this.#finDeZona(par, desde, par.fin);
      this.#agregarPartes(par, desde, hasta);
      desde = hasta;
    }
  }

  #agregarPartes({ a, b, desfase }: ParDeTramos, desde: number, hasta: number): void {
    const alineacion = { a, b, desfase };
    for (let semilla = desde; semilla < hasta; semilla += 1) {
      if (!sonAmbasTonicas(alineacion, semilla)) continue;
      if (haySemillaAnterior(alineacion, semilla, desde, this.#tolerancia)) continue;
      const parte = buscarParMasLargo(alineacion, semilla, desde, hasta, this.#tolerancia);
      if (parte !== null) this.#cola.agregar(parte);
    }
  }

  #aceptar(par: ParDeTramos): void {
    const [ladoA, ladoB] = ladosDe(par);
    const tramoA = this.#duenoOCrear(ladoA);
    const tramoB = this.#duenoOCrear(ladoB);
    unirGrupos(tramoA, tramoB);

    const completos = [tramoA, tramoB].filter(
      (tramo) => tramo.fin - tramo.inicio === par.fin - par.inicio,
    );
    if (completos.every(({ consonante, exacta }) => consonante && exacta)) return;
    const consonante = this.#sonido(ladoA) === this.#sonido(ladoB);
    for (const tramo of completos) {
      tramo.consonante ||= consonante;
      tramo.exacta ||= par.exacta;
    }
  }

  #duenoOCrear(lado: RangoDeSilabas): TramoAsignado {
    return this.#ocupacion.duenoDe(lado.verso, lado.inicio) ?? this.#crear(lado, 'detectada');
  }
}
