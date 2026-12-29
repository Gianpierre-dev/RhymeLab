import { calcularEnvolvente } from './envolvente';

/** Propuesta para que el usuario la confirme o la corrija. */
export interface DeteccionDeTempo {
  /** Pulsos por minuto que se perciben, sin importar la figura con que se escriban. */
  readonly bpm: number;
  /** Primer pulso que suena, en segundos de la pista. */
  readonly primerTiempo: number;
  /** De 0 a 1: cuánto se repiten los golpes con ese período. */
  readonly confianza: number;
}

const BPM_DETECTABLE_MINIMO = 50;
const BPM_DETECTABLE_MAXIMO = 200;
const DURACION_MINIMA_EN_SEGUNDOS = 6;
/** Un período se evalúa por cómo se repite la pista tras 1, 2, 3 y 4 pulsos. */
const PULSOS_COMPARADOS = 4;
const PASO_DE_PERIODO = 0.25;
/**
 * El período de dos pulsos, o de un compás, se repite tanto o más que el de uno. Si un
 * divisor entero del mejor período es casi tan bueno, se elige el más rápido. Otras
 * proporciones (3/4 de pulso) son síncopas, no el tempo.
 */
const PARECIDO_AL_MEJOR = 0.75;
const HOLGURA_DE_DIVISOR = 0.04;
/** Al afinar, un pico más débil que esta parte del inicial ya no es fiable. */
const PARECIDO_AL_AFINAR = 0.3;
const MARGEN_AL_AFINAR = 4;
/** Un pulso suena si su ataque llega a esta parte del ataque medio. */
const PARTE_DEL_ATAQUE_MEDIO = 0.35;
const RADIO_DE_ATAQUE = 2;

interface Candidato {
  readonly periodo: number;
  readonly puntaje: number;
}

function interpolar(valores: ArrayLike<number>, posicion: number): number {
  const base = Math.floor(posicion);
  const resto = posicion - base;
  return (valores[base] ?? 0) * (1 - resto) + (valores[base + 1] ?? 0) * resto;
}

/** Autocorrelación en un desfase, compensada por las muestras que quedan fuera. */
function correlacionEn(ataques: Float32Array, desfase: number): number {
  const cantidad = ataques.length - desfase;
  let suma = 0;
  for (let i = 0; i < cantidad; i += 1) {
    suma += (ataques[i] ?? 0) * (ataques[i + desfase] ?? 0);
  }
  return suma / cantidad;
}

/** Autocorrelación sin la media: 1 en el desfase 0 y cerca de 0 donde nada se repite. */
function crearCorrelacion(ataques: Float32Array): (desfase: number) => number {
  let suma = 0;
  for (const valor of ataques) suma += valor;
  const base = (suma / ataques.length) ** 2;
  const maxima = correlacionEn(ataques, 0) - base;
  return (desfase) => (correlacionEn(ataques, desfase) - base) / maxima;
}

/** Vértice de la parábola que pasa por un máximo y sus dos vecinos, relativo al máximo. */
function verticeDe(izquierda: number, centro: number, derecha: number): number {
  const curvatura = izquierda - 2 * centro + derecha;
  if (curvatura >= 0) return 0;
  return Math.max(-0.5, Math.min(0.5, (izquierda - derecha) / (2 * curvatura)));
}

function esMaximoLocal(candidatos: readonly Candidato[], i: number): boolean {
  const puntaje = candidatos[i]?.puntaje ?? 0;
  return (
    puntaje >= (candidatos[i - 1]?.puntaje ?? -Infinity) &&
    puntaje > (candidatos[i + 1]?.puntaje ?? -Infinity)
  );
}

function esDivisorDe(periodo: number, mayor: number): boolean {
  const proporcion = mayor / periodo;
  return Math.abs(proporcion - Math.round(proporcion)) <= HOLGURA_DE_DIVISOR;
}

function elegirPeriodo(
  correlacion: (desfase: number) => number,
  cuadros: number,
  cuadrosPorSegundo: number,
): Candidato | undefined {
  const periodoMinimo = (60 * cuadrosPorSegundo) / BPM_DETECTABLE_MAXIMO;
  const periodoMaximo = (60 * cuadrosPorSegundo) / BPM_DETECTABLE_MINIMO;
  const desfaseMaximo = Math.min(cuadros - 1, Math.ceil(periodoMaximo * PULSOS_COMPARADOS) + 1);
  const correlaciones = new Float64Array(desfaseMaximo + 1);
  for (let i = Math.floor(periodoMinimo); i <= desfaseMaximo; i += 1) {
    correlaciones[i] = correlacion(i);
  }

  const candidatos: Candidato[] = [];
  for (let periodo = periodoMinimo; periodo <= periodoMaximo; periodo += PASO_DE_PERIODO) {
    let suma = 0;
    for (let pulsos = 1; pulsos <= PULSOS_COMPARADOS; pulsos += 1) {
      suma += interpolar(correlaciones, periodo * pulsos);
    }
    candidatos.push({ periodo, puntaje: suma / PULSOS_COMPARADOS });
  }

  const mejor = candidatos.reduce((uno, otro) => (otro.puntaje > uno.puntaje ? otro : uno));
  if (!(mejor.puntaje > 0)) return undefined;
  const masRapido = candidatos.find(
    (candidato, i) =>
      candidato.puntaje >= mejor.puntaje * PARECIDO_AL_MEJOR &&
      esMaximoLocal(candidatos, i) &&
      esDivisorDe(candidato.periodo, mejor.periodo),
  );
  return masRapido ?? mejor;
}

/**
 * Mide el período sobre tramos cada vez más largos: el error de leer un desfase se reparte
 * entre los pulsos que abarca. Así la rejilla no se corre al final de la pista.
 */
function afinarPeriodo(
  correlacion: (desfase: number) => number,
  cuadros: number,
  { periodo: inicial, puntaje }: Candidato,
): number {
  let periodo = inicial;
  for (let pulsos = PULSOS_COMPARADOS; pulsos * periodo < cuadros / 2; pulsos *= 2) {
    const centro = Math.round(pulsos * periodo);
    const valores = Array.from({ length: 2 * MARGEN_AL_AFINAR + 1 }, (_, i) =>
      correlacion(centro - MARGEN_AL_AFINAR + i),
    );
    const maximo = Math.max(...valores);
    const indice = valores.indexOf(maximo);
    const estaEnElBorde = indice === 0 || indice === valores.length - 1;
    if (estaEnElBorde || maximo < puntaje * PARECIDO_AL_AFINAR) break;

    const vertice = verticeDe(valores[indice - 1] ?? 0, maximo, valores[indice + 1] ?? 0);
    periodo = (centro - MARGEN_AL_AFINAR + indice + vertice) / pulsos;
  }
  return periodo;
}

/** Desfase, en cuadros, del tren de pulsos que mejor coincide con los ataques. */
function buscarFase(ataques: Float32Array, periodo: number): number {
  let mejorFase = 0;
  let mejorSuma = -Infinity;
  for (let fase = 0; fase < periodo; fase += PASO_DE_PERIODO) {
    let suma = 0;
    for (let posicion = fase; posicion < ataques.length; posicion += periodo) {
      suma += interpolar(ataques, posicion);
    }
    if (suma > mejorSuma) {
      mejorSuma = suma;
      mejorFase = fase;
    }
  }
  return mejorFase;
}

function ataqueCercano(ataques: Float32Array, posicion: number): number {
  const centro = Math.round(posicion);
  let maximo = 0;
  for (let i = centro - RADIO_DE_ATAQUE; i <= centro + RADIO_DE_ATAQUE; i += 1) {
    maximo = Math.max(maximo, ataques[i] ?? 0);
  }
  return maximo;
}

/** Primera posición de la rejilla donde ya suena un golpe, para saltar el silencio inicial. */
function primerPulsoQueSuena(ataques: Float32Array, periodo: number, fase: number): number {
  // Un golpe en el instante 0 puede quedar medio cuadro antes del inicio.
  const primera = fase > periodo - RADIO_DE_ATAQUE ? fase - periodo : fase;
  const cantidad = Math.floor((ataques.length - 1 - primera) / periodo) + 1;
  const posiciones = Array.from({ length: cantidad }, (_, i) => primera + i * periodo);
  const fuerzas = posiciones.map((posicion) => ataqueCercano(ataques, posicion));
  const media = fuerzas.reduce((suma, fuerza) => suma + fuerza, 0) / cantidad;
  const indice = fuerzas.findIndex((fuerza) => fuerza >= media * PARTE_DEL_ATAQUE_MEDIO);
  return Math.max(0, posiciones[indice] ?? fase);
}

/**
 * Propone tempo y primer tiempo de una pista mono de tempo constante. Devuelve `undefined`
 * si dura menos de 6 segundos, si es silencio o si nada se repite.
 */
export function detectarTempo(
  muestras: Float32Array,
  frecuenciaDeMuestreo: number,
): DeteccionDeTempo | undefined {
  if (!(frecuenciaDeMuestreo > 0 && Number.isFinite(frecuenciaDeMuestreo))) {
    throw new RangeError(`La frecuencia de muestreo ${frecuenciaDeMuestreo} no es válida.`);
  }
  if (muestras.length < DURACION_MINIMA_EN_SEGUNDOS * frecuenciaDeMuestreo) return undefined;
  const envolvente = calcularEnvolvente(muestras, frecuenciaDeMuestreo);
  if (envolvente === undefined) return undefined;

  const { valores: ataques, cuadrosPorSegundo } = envolvente;
  const correlacion = crearCorrelacion(ataques);
  const candidato = elegirPeriodo(correlacion, ataques.length, cuadrosPorSegundo);
  if (candidato === undefined) return undefined;

  const periodo = afinarPeriodo(correlacion, ataques.length, candidato);
  const fase = buscarFase(ataques, periodo);
  return {
    bpm: (60 * cuadrosPorSegundo) / periodo,
    primerTiempo: primerPulsoQueSuena(ataques, periodo, fase) / cuadrosPorSegundo,
    confianza: Math.min(1, candidato.puntaje),
  };
}
