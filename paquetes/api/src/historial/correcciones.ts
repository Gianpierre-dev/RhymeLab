import type { DatosDeLetra } from '@rhymelab/contratos';

type Correcciones = Pick<DatosDeLetra, 'rimasManuales' | 'acentosForzados'>;

interface Tramo {
  readonly inicio: number;
  readonly fin: number;
}

const FRAGMENTOS_MINIMOS = 2;

function largoComun(a: string, b: string, desdeElFinal: boolean, maximo: number): number {
  const en = (texto: string, i: number) => texto.charAt(desdeElFinal ? texto.length - 1 - i : i);
  let largo = 0;
  while (largo < maximo && en(a, largo) === en(b, largo)) largo += 1;
  return largo;
}

/**
 * Lleva a `nuevo` las rimas y los acentos marcados sobre `anterior`. El historial
 * guarda solo el título y el texto, así que se conservan los que caen fuera de la
 * parte que cambia; los demás señalarían otras palabras y se descartan.
 */
export function trasladarCorrecciones(
  anterior: string,
  nuevo: string,
  { rimasManuales, acentosForzados }: Correcciones,
): Correcciones {
  // Con un borde a cada lado, el principio y el final del texto también cierran palabra.
  const [a, b] = [`\n${anterior}\n`, `\n${nuevo}\n`];
  const menor = Math.min(a.length, b.length);
  const antes = largoComun(a, b, false, menor);
  const despues = a.length - largoComun(a, b, true, menor - antes);
  const corrimiento = nuevo.length - anterior.length;

  // Se exige que también coincida el carácter vecino: «sol» no es el «sol» de «solitario».
  const trasladar = <T extends Tramo>(tramo: T): T[] => {
    if (tramo.fin + 1 < antes) return [tramo];
    if (tramo.inicio + 1 <= despues) return [];
    return [{ ...tramo, inicio: tramo.inicio + corrimiento, fin: tramo.fin + corrimiento }];
  };
  return {
    rimasManuales: rimasManuales
      .map((rangos) => rangos.flatMap(trasladar))
      .filter((rangos) => rangos.length >= FRAGMENTOS_MINIMOS),
    acentosForzados: acentosForzados.flatMap(trasladar),
  };
}
