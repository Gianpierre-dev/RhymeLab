import type { RespuestaDeEstadisticas } from '@rhymelab/contratos';
import type { DatosDeSesion } from '../almacen/tipos';

/* Las mismas cuentas que `GET /api/estadisticas`, para quien no tiene cuenta o no tiene red. */

const DIA = 24 * 60 * 60_000;

/**
 * Número de día en el calendario de una zona. Sale de la fecha y no de las horas transcurridas:
 * con los cambios de horario hay días de 23 y de 25 horas.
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

export function calcularEstadisticas(
  sesiones: readonly Pick<DatosDeSesion, 'iniciadaEn' | 'duracionSegundos'>[],
  ahora: Date,
  zona: string,
): RespuestaDeEstadisticas {
  const diaDe = contadorDeDias(zona);
  const hoy = diaDe(ahora);
  const dias = new Set(
    sesiones.map(({ iniciadaEn }) => diaDe(new Date(iniciadaEn))).filter((dia) => dia <= hoy),
  );

  let racha = 0;
  let mejorRacha = 0;
  let anterior = -Infinity;
  for (const dia of [...dias].toSorted((uno, otro) => uno - otro)) {
    racha = dia === anterior + 1 ? racha + 1 : 1;
    mejorRacha = Math.max(mejorRacha, racha);
    anterior = dia;
  }
  const segundos = sesiones.reduce((suma, { duracionSegundos }) => suma + duracionSegundos, 0);
  return {
    sesiones: sesiones.length,
    minutos: Math.floor(segundos / 60),
    // Sigue viva hasta que termina el día.
    rachaActual: anterior >= hoy - 1 ? racha : 0,
    mejorRacha,
  };
}
