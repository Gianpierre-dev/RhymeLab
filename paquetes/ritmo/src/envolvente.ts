/** Fuerza de ataque por cuadro: alta donde la energía sube de golpe, 0 en el resto. */
export interface EnvolventeDeAtaques {
  readonly valores: Float32Array;
  readonly cuadrosPorSegundo: number;
}

/** Unos 3 ms por cuadro: marca la precisión del primer tiempo. */
const CUADROS_POR_SEGUNDO = 344;
const CORTE_DE_GRAVES_HZ = 150;
/** El bombo y la caja mandan sobre el hi-hat, que suele tocar subdivisiones. */
const PESO_DE_GRAVES = 2;
/** Cuánto se comprime la energía: iguala golpes fuertes y suaves sin levantar el ruido. */
const COMPRESION = 10;
/** Constante de tiempo con la que se compara la energía antes y después de cada cuadro. */
const MEMORIA_EN_SEGUNDOS = 0.012;
const VENTANA_DE_MEDIA_EN_SEGUNDOS = 0.4;

interface EnergiaPorBanda {
  readonly graves: Float32Array;
  readonly agudos: Float32Array;
}

function energiaPorBanda(
  muestras: Float32Array,
  frecuenciaDeMuestreo: number,
  salto: number,
): EnergiaPorBanda {
  const cuadros = Math.floor(muestras.length / salto);
  const graves = new Float32Array(cuadros);
  const agudos = new Float32Array(cuadros);
  const suavizado = 1 - Math.exp((-2 * Math.PI * CORTE_DE_GRAVES_HZ) / frecuenciaDeMuestreo);
  // Dos filtros de un polo en serie.
  let primero = 0;
  let segundo = 0;

  for (let cuadro = 0; cuadro < cuadros; cuadro += 1) {
    let energiaGrave = 0;
    let energiaAguda = 0;
    const desde = cuadro * salto;
    for (let i = desde; i < desde + salto; i += 1) {
      const muestra = muestras[i] ?? 0;
      primero += suavizado * (muestra - primero);
      segundo += suavizado * (primero - segundo);
      const aguda = muestra - segundo;
      energiaGrave += segundo * segundo;
      energiaAguda += aguda * aguda;
    }
    graves[cuadro] = energiaGrave / salto;
    agudos[cuadro] = energiaAguda / salto;
  }
  return { graves, agudos };
}

function mediaDe(valores: Float32Array): number {
  let suma = 0;
  for (const valor of valores) suma += valor;
  return valores.length === 0 ? 0 : suma / valores.length;
}

/**
 * Suma a `ataques` la subida de energía de una banda: media de lo que viene menos media de
 * lo que pasó, ambas con más peso en lo cercano, para que el máximo caiga en el ataque.
 */
function sumarAtaques(
  ataques: Float32Array,
  energia: Float32Array,
  referencia: number,
  peso: number,
  cuadrosPorSegundo: number,
): void {
  const suavizado = 1 - Math.exp(-1 / (MEMORIA_EN_SEGUNDOS * cuadrosPorSegundo));
  const comprimida = energia.map((valor) => Math.log1p((COMPRESION * valor) / referencia));

  const siguiente = new Float32Array(energia.length);
  let acumulado = 0;
  for (let i = energia.length - 1; i >= 0; i -= 1) {
    acumulado += suavizado * ((comprimida[i] ?? 0) - acumulado);
    siguiente[i] = acumulado;
  }
  let anterior = 0;
  for (let i = 0; i < energia.length; i += 1) {
    const subida = (siguiente[i] ?? 0) - anterior;
    if (subida > 0) ataques[i] = (ataques[i] ?? 0) + peso * subida;
    anterior += suavizado * ((comprimida[i] ?? 0) - anterior);
  }
}

/** Resta la media de los alrededores y descarta lo que no sobresale. */
function quitarFondo(ataques: Float32Array, radio: number): Float32Array {
  const acumulados = new Float64Array(ataques.length + 1);
  ataques.forEach((valor, i) => {
    acumulados[i + 1] = (acumulados[i] ?? 0) + valor;
  });
  return ataques.map((valor, i) => {
    const desde = Math.max(0, i - radio);
    const hasta = Math.min(ataques.length, i + radio + 1);
    const media = ((acumulados[hasta] ?? 0) - (acumulados[desde] ?? 0)) / (hasta - desde);
    return Math.max(0, valor - media);
  });
}

/** Devuelve `undefined` si la pista es silencio. */
export function calcularEnvolvente(
  muestras: Float32Array,
  frecuenciaDeMuestreo: number,
): EnvolventeDeAtaques | undefined {
  const salto = Math.max(1, Math.round(frecuenciaDeMuestreo / CUADROS_POR_SEGUNDO));
  const cuadrosPorSegundo = frecuenciaDeMuestreo / salto;
  const { graves, agudos } = energiaPorBanda(muestras, frecuenciaDeMuestreo, salto);
  // La referencia es común: una banda casi vacía no debe amplificar su ruido.
  const referencia = mediaDe(graves) + mediaDe(agudos);
  if (!(referencia > 0)) return undefined;

  const ataques = new Float32Array(graves.length);
  sumarAtaques(ataques, graves, referencia, PESO_DE_GRAVES, cuadrosPorSegundo);
  sumarAtaques(ataques, agudos, referencia, 1, cuadrosPorSegundo);
  const radio = Math.round((VENTANA_DE_MEDIA_EN_SEGUNDOS * cuadrosPorSegundo) / 2);
  return { valores: quitarFondo(ataques, radio), cuadrosPorSegundo };
}
