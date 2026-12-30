const DIA = 24 * 60 * 60_000;

export interface Rachas {
  readonly rachaActual: number;
  readonly mejorRacha: number;
}

/**
 * Número de día en el calendario de una zona. Se calcula sobre la fecha y no sobre
 * las horas transcurridas: con los cambios de horario hay días de 23 y de 25 horas.
 */
function contadorDeDias(zona: string): (fecha: Date) => number {
  const formato = new Intl.DateTimeFormat('en', {
    timeZone: zona,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  return (fecha) => {
    const partes = new Map(formato.formatToParts(fecha).map(({ type, value }) => [type, value]));
    const numero = (parte: 'year' | 'month' | 'day') => Number(partes.get(parte));
    return Date.UTC(numero('year'), numero('month') - 1, numero('day')) / DIA;
  };
}

/** Días seguidos con al menos una sesión. La actual sigue viva hasta que termina el día. */
export function calcularRachas(fechas: readonly Date[], ahora: Date, zona: string): Rachas {
  const diaDe = contadorDeDias(zona);
  const hoy = diaDe(ahora);
  const dias = new Set(fechas.map(diaDe).filter((dia) => dia <= hoy));

  let racha = 0;
  let mejorRacha = 0;
  let anterior = -Infinity;
  for (const dia of [...dias].sort((a, b) => a - b)) {
    racha = dia === anterior + 1 ? racha + 1 : 1;
    mejorRacha = Math.max(mejorRacha, racha);
    anterior = dia;
  }
  return { rachaActual: anterior >= hoy - 1 ? racha : 0, mejorRacha };
}
