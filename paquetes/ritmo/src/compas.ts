/** Denominador de la figura: 4 es la negra, 8 la corchea. */
export type Figura = 1 | 2 | 4 | 8 | 16 | 32;

/** 6/8 es `{ pulsos: 6, figura: 8 }`: seis pulsos de corchea. */
export interface Compas {
  readonly pulsos: number;
  readonly figura: Figura;
}

const FIGURAS: ReadonlySet<number> = new Set<Figura>([1, 2, 4, 8, 16, 32]);
const PULSOS_MAXIMOS = 64;

export function esFigura(valor: number): valor is Figura {
  return FIGURAS.has(valor);
}

export function exigirCompas({ pulsos, figura }: Compas): void {
  const pulsosValidos = Number.isInteger(pulsos) && pulsos >= 1 && pulsos <= PULSOS_MAXIMOS;
  if (pulsosValidos && esFigura(figura)) return;
  throw new RangeError(
    `El compás ${pulsos}/${figura} no es válido. Los pulsos van de 1 a ${PULSOS_MAXIMOS} ` +
      `y la figura es ${[...FIGURAS].join(', ')}.`,
  );
}
