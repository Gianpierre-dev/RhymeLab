import { posicionEn, tiempoDePulso, type Rejilla } from '@rhymelab/ritmo';

/** Parte de la pista a la vista: segundos en horizontal, sobre `ancho` píxeles. */
export interface Ventana {
  readonly inicio: number;
  readonly duracion: number;
  readonly ancho: number;
}

export interface LineaDeRejilla {
  readonly x: number;
  readonly tipo: 'compas' | 'pulso';
  readonly compas: number;
}

const DURACION_MINIMA = 1;
const SEPARACION_DE_PULSOS = 12;
const SEPARACION_DE_COMPASES = 16;
/** Al pasar de página, el cabezal queda a esta parte del borde izquierdo. */
const MARGEN_AL_SEGUIR = 0.1;

const limitar = (valor: number, minimo: number, maximo: number) =>
  Math.max(minimo, Math.min(maximo, valor));

export function aPixel({ inicio, duracion, ancho }: Ventana, tiempo: number): number {
  return ((tiempo - inicio) / duracion) * ancho;
}

export function aTiempo({ inicio, duracion, ancho }: Ventana, x: number): number {
  return inicio + (limitar(x, 0, ancho) / ancho) * duracion;
}

export function ventanaCompleta(duracionDePista: number, ancho: number): Ventana {
  return { inicio: 0, duracion: duracionDePista, ancho };
}

/** Lleva la ventana dentro de la pista. */
export function encuadrar(ventana: Ventana, duracionDePista: number): Ventana {
  if (ventana.duracion >= duracionDePista) return ventanaCompleta(duracionDePista, ventana.ancho);
  const inicio = limitar(ventana.inicio, 0, duracionDePista - ventana.duracion);
  return inicio === ventana.inicio ? ventana : { ...ventana, inicio };
}

/** Con un factor mayor que 1 acerca; con uno menor, aleja. `centro` no se mueve en pantalla. */
export function acercar(
  ventana: Ventana,
  factor: number,
  centro: number,
  duracionDePista: number,
): Ventana {
  const minima = Math.min(DURACION_MINIMA, duracionDePista);
  const duracion = limitar(ventana.duracion / factor, minima, duracionDePista);
  const inicio = centro - (centro - ventana.inicio) * (duracion / ventana.duracion);
  return encuadrar({ ...ventana, inicio, duracion }, duracionDePista);
}

/** La misma ventana mientras el punto se vea; si no, la página donde está. */
export function seguir(ventana: Ventana, tiempo: number, duracionDePista: number): Ventana {
  const { inicio, duracion } = ventana;
  if (tiempo >= inicio && tiempo <= inicio + duracion) return ventana;
  return encuadrar({ ...ventana, inicio: tiempo - duracion * MARGEN_AL_SEGUIR }, duracionDePista);
}

export function muestrasVisibles(
  muestras: Float32Array,
  { inicio, duracion }: Ventana,
  duracionDePista: number,
): Float32Array {
  const porSegundo = muestras.length / duracionDePista;
  return muestras.subarray(
    Math.round(inicio * porSegundo),
    Math.round((inicio + duracion) * porSegundo),
  );
}

/** Potencia de dos: al alejar desaparecen líneas, pero las que quedan no cambian de lugar. */
function pasoDeCompases(anchoDeCompas: number): number {
  let paso = 1;
  while (anchoDeCompas * paso < SEPARACION_DE_COMPASES) paso *= 2;
  return paso;
}

/** Líneas de la rejilla dentro de la ventana, desde el primer tiempo y sin amontonarse. */
export function lineasVisibles(rejilla: Rejilla, ventana: Ventana): LineaDeRejilla[] {
  const { pulsos } = rejilla.compas;
  const pixelesPorSegundo = ventana.ancho / ventana.duracion;
  const conPulsos = rejilla.duracionDePulso * pixelesPorSegundo >= SEPARACION_DE_PULSOS;
  const paso = conPulsos
    ? 1
    : pulsos * pasoDeCompases(rejilla.duracionDeCompas * pixelesPorSegundo);

  const enElBorde = posicionEn(rejilla, ventana.inicio).indiceDePulso;
  const lineas: LineaDeRejilla[] = [];
  for (let indice = Math.max(0, Math.floor(enElBorde / paso) * paso); ; indice += paso) {
    const x = aPixel(ventana, tiempoDePulso(rejilla, indice));
    if (x >= ventana.ancho) return lineas;
    if (x < 0) continue;
    const tipo = indice % pulsos === 0 ? 'compas' : 'pulso';
    lineas.push({ x, tipo, compas: Math.floor(indice / pulsos) });
  }
}
