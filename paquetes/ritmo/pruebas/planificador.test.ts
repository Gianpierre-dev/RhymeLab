import { describe, expect, it } from 'vitest';
import {
  crearLoop,
  crearRejilla,
  crearReproduccion,
  eventosEntre,
  posicionDeReproduccion,
  tiempoDeCompas,
  type Compas,
  type DefinicionDeReproduccion,
  type EventoDeRitmo,
} from '../src/index';
import { crearAzar } from './azar';

const CUATRO_CUARTOS: Compas = { pulsos: 4, figura: 4 };

const rejillaDe120 = (primerTiempo = 0) =>
  crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo });

/** Resume un evento como `tipo@tiempo` seguido de su posición en la pista. */
function resumir(evento: EventoDeRitmo): string {
  const tiempo = Number(evento.tiempo.toFixed(6));
  if (evento.tipo === 'vuelta') return `vuelta@${tiempo} v${evento.vuelta}`;
  if (evento.tipo === 'compas') return `compas@${tiempo} c${evento.compas}`;
  return `pulso@${tiempo} c${evento.compas}p${evento.pulso}${evento.esPrimero ? '*' : ''}`;
}

function resumenEntre(definicion: DefinicionDeReproduccion, desde: number, hasta: number): string[] {
  return eventosEntre(crearReproduccion(definicion), desde, hasta).map(resumir);
}

const ORIGEN_CERO = { reproduccion: 0, pista: 0 };

describe('eventos de un intervalo', () => {
  it('devuelve pulsos y límites de compás; el final del intervalo queda fuera', () => {
    expect(resumenEntre({ rejilla: rejillaDe120(), origen: ORIGEN_CERO }, 0, 2)).toEqual([
      'compas@0 c0',
      'pulso@0 c0p0*',
      'pulso@0.5 c0p1',
      'pulso@1 c0p2',
      'pulso@1.5 c0p3',
    ]);
    expect(resumenEntre({ rejilla: rejillaDe120(), origen: ORIGEN_CERO }, 2, 2.1)).toEqual([
      'compas@2 c1',
      'pulso@2 c1p0*',
    ]);
  });

  it('un intervalo vacío o entre pulsos no devuelve nada', () => {
    expect(resumenEntre({ rejilla: rejillaDe120(), origen: ORIGEN_CERO }, 1, 1)).toEqual([]);
    expect(resumenEntre({ rejilla: rejillaDe120(), origen: ORIGEN_CERO }, 1.01, 1.49)).toEqual([]);
  });

  it('no hay eventos antes del origen', () => {
    const origen = { reproduccion: 10, pista: 0.5 };
    expect(resumenEntre({ rejilla: rejillaDe120(), origen }, 0, 10)).toEqual([]);
    expect(resumenEntre({ rejilla: rejillaDe120(), origen }, 0, 10.6)).toEqual([
      'pulso@10 c0p1',
      'pulso@10.5 c0p2',
    ]);
  });

  it('antes del primer tiempo los compases son negativos', () => {
    expect(resumenEntre({ rejilla: rejillaDe120(1), origen: ORIGEN_CERO }, 0, 1.1)).toEqual([
      'pulso@0 c-1p2',
      'pulso@0.5 c-1p3',
      'compas@1 c0',
      'pulso@1 c0p0*',
    ]);
  });

  it.each([
    [0.5, 1, 1],
    [2, 0.25, 0.25],
  ])('a velocidad %d los pulsos se separan %d s', (velocidad, separacion, duracion) => {
    const reproduccion = crearReproduccion({
      rejilla: rejillaDe120(),
      velocidad,
      origen: { reproduccion: 3, pista: 0 },
    });
    const pulsos = eventosEntre(reproduccion, 3, 3 + separacion * 4).filter(
      (evento) => evento.tipo === 'pulso',
    );
    expect(pulsos.map(({ tiempo }) => tiempo - 3)).toEqual([0, 1, 2, 3].map((i) => i * separacion));
    expect(pulsos.map(({ tiempoDePista }) => tiempoDePista)).toEqual([0, 0.5, 1, 1.5]);
    expect(pulsos.every((pulso) => pulso.duracion === duracion)).toBe(true);
  });
});

describe('loop', () => {
  it('un loop de un compás emite una vuelta en cada repetición y no en la entrada', () => {
    const definicion = {
      rejilla: crearRejilla({ bpm: 120, compas: { pulsos: 2, figura: 4 } }),
      loop: crearLoop({ compasInicial: 1, compases: 1 }),
      origen: { reproduccion: 0, pista: 1 },
    };
    expect(resumenEntre(definicion, 0, 2.5)).toEqual([
      'compas@0 c1',
      'pulso@0 c1p0*',
      'pulso@0.5 c1p1',
      'vuelta@1 v1',
      'compas@1 c1',
      'pulso@1 c1p0*',
      'pulso@1.5 c1p1',
      'vuelta@2 v2',
      'compas@2 c1',
      'pulso@2 c1p0*',
    ]);
  });

  it('un compás de cuenta de entrada antes de la región se recorre una sola vez', () => {
    const rejilla = rejillaDe120();
    const reproduccion = crearReproduccion({
      rejilla,
      loop: crearLoop({ compasInicial: 0, compases: 2 }),
      origen: { reproduccion: 0, pista: tiempoDeCompas(rejilla, -1) },
    });
    const compases = eventosEntre(reproduccion, 0, 12).filter((evento) => evento.tipo === 'compas');
    expect(compases.map(({ compas }) => compas)).toEqual([-1, 0, 1, 0, 1, 0]);
    expect(compases.map(({ compasLineal }) => compasLineal)).toEqual([-1, 0, 1, 2, 3, 4]);
  });

  it('un origen posterior a la región empieza en su equivalente dentro del loop', () => {
    const definicion = {
      rejilla: rejillaDe120(),
      loop: crearLoop({ compasInicial: 0, compases: 1 }),
      origen: { reproduccion: 0, pista: 7.5 },
    };
    expect(resumenEntre(definicion, 0, 0.6)).toEqual([
      'pulso@0 c0p3',
      'vuelta@0.5 v1',
      'compas@0.5 c0',
      'pulso@0.5 c0p0*',
    ]);
  });
});

describe('posición de reproducción', () => {
  it.each([
    [10, 1, 0],
    [12, 2, 0],
    [14, 1, 1],
    [15, 1.5, 1],
    // antes del origen la pista espera en su punto de partida
    [9, 1, 0],
  ])('a los %d s la pista va por %d s tras %d vueltas', (tiempo, tiempoDePista, vueltas) => {
    const reproduccion = crearReproduccion({
      rejilla: rejillaDe120(1),
      velocidad: 0.5,
      loop: crearLoop({ compasInicial: 0, compases: 1 }),
      origen: { reproduccion: 10, pista: 1 },
    });
    expect(posicionDeReproduccion(reproduccion, tiempo)).toEqual({ tiempoDePista, vueltas });
  });
});

interface CasoDePropiedad {
  readonly nombre: string;
  readonly definicion: () => DefinicionDeReproduccion;
  /** Duración de un pulso en tiempo de reproducción. */
  readonly paso: number;
  /** Primer pulso del recorrido y sus límites, para reconstruir lo esperado aparte. */
  readonly primerPulso: number;
  readonly primerInstante: number;
  readonly pulsosPorCompas: number;
  readonly loop?: { readonly inicio: number; readonly largo: number };
}

const CASOS: readonly CasoDePropiedad[] = [
  {
    nombre: '4/4 a 93,7 BPM sin loop, a velocidad 1,1',
    definicion: () => ({
      rejilla: crearRejilla({ bpm: 93.7, compas: CUATRO_CUARTOS, primerTiempo: 0.31 }),
      velocidad: 1.1,
      origen: { reproduccion: 5.123, pista: 0.31 },
    }),
    paso: 60 / 93.7 / 1.1,
    primerPulso: 0,
    primerInstante: 5.123,
    pulsosPorCompas: 4,
  },
  {
    nombre: '7/8 a 141,4 BPM con loop de 3 compases y entrada previa',
    definicion: () => ({
      rejilla: crearRejilla({ bpm: 141.4, compas: { pulsos: 7, figura: 8 } }),
      velocidad: 0.83,
      loop: crearLoop({ compasInicial: 2, compases: 3 }),
      origen: { reproduccion: 1, pista: 0 },
    }),
    paso: 30 / 141.4 / 0.83,
    primerPulso: 0,
    primerInstante: 1,
    pulsosPorCompas: 7,
    loop: { inicio: 14, largo: 21 },
  },
  {
    nombre: '3/4 a 120 BPM con loop de 1 compás, con intervalos que caen en los pulsos',
    definicion: () => ({
      rejilla: crearRejilla({ bpm: 120, compas: { pulsos: 3, figura: 4 } }),
      loop: crearLoop({ compasInicial: 0, compases: 1 }),
      origen: ORIGEN_CERO,
    }),
    paso: 0.5,
    primerPulso: 0,
    primerInstante: 0,
    pulsosPorCompas: 3,
    loop: { inicio: 0, largo: 3 },
  },
];

/** Recorre pulso a pulso, con un contador, lo que el planificador resuelve por índices. */
function esperadosDe(caso: CasoDePropiedad, cantidad: number): string[] {
  const { loop, pulsosPorCompas } = caso;
  const esperados: string[] = [];
  let pulsoReal = caso.primerPulso;
  let vuelta = 0;
  for (let i = 0; i < cantidad; i += 1) {
    if (loop !== undefined && pulsoReal === loop.inicio + loop.largo) {
      pulsoReal = loop.inicio;
      vuelta += 1;
      esperados.push(`vuelta ${i} v${vuelta}`);
    }
    const compas = Math.floor(pulsoReal / pulsosPorCompas);
    const pulso = pulsoReal % pulsosPorCompas;
    if (pulso === 0) esperados.push(`compas ${i} c${compas}`);
    esperados.push(`pulso ${i} c${compas}p${pulso}`);
    pulsoReal += 1;
  }
  return esperados;
}

function describirPorPaso(evento: EventoDeRitmo, caso: CasoDePropiedad): string {
  const paso = (evento.tiempo - caso.primerInstante) / caso.paso;
  const i = Math.round(paso);
  if (Math.abs(paso - i) > 1e-6) return `fuera de la rejilla: ${evento.tiempo}`;
  if (evento.tipo === 'vuelta') return `vuelta ${i} v${evento.vuelta}`;
  if (evento.tipo === 'compas') return `compas ${i} c${evento.compas}`;
  return `pulso ${i} c${evento.compas}p${evento.pulso}`;
}

describe('intervalos contiguos', () => {
  it.each(CASOS)('la unión es exactamente la esperada: $nombre', (caso) => {
    const reproduccion = crearReproduccion(caso.definicion());
    const cantidad = 2000;
    const final = caso.primerInstante + (cantidad - 0.5) * caso.paso;
    const azar = crearAzar(7);
    const obtenidos: string[] = [];

    let desde = 0;
    while (desde < final) {
      // Mezcla intervalos mínimos, medianos y largos, y algunos múltiplos exactos del pulso.
      const sorteo = azar();
      const salto =
        sorteo < 0.3 ? caso.paso : sorteo < 0.6 ? azar() * 0.003 : azar() * 5 * caso.paso;
      const hasta = Math.min(final, desde + salto);
      for (const evento of eventosEntre(reproduccion, desde, hasta)) {
        obtenidos.push(describirPorPaso(evento, caso));
      }
      desde = hasta;
    }

    expect(obtenidos).toEqual(esperadosDe(caso, cantidad));
  });

  it.each(CASOS)('cortar en el tiempo de cada evento no lo duplica ni lo pierde: $nombre', (caso) => {
    const reproduccion = crearReproduccion(caso.definicion());
    const todos = eventosEntre(reproduccion, 0, 300);
    const cortes = [0, ...new Set(todos.map(({ tiempo }) => tiempo)), 300];
    const porPartes = cortes
      .slice(1)
      .flatMap((hasta, i) => eventosEntre(reproduccion, cortes[i] ?? 0, hasta));
    expect(porPartes).toEqual(todos);
  });

  it('tras 10 horas no hay deriva ni faltan eventos', () => {
    const diezHoras = 36_000;
    const bpm = 93.7;
    const reproduccion = crearReproduccion({
      rejilla: crearRejilla({ bpm, compas: CUATRO_CUARTOS, primerTiempo: 0.2 }),
      loop: crearLoop({ compasInicial: 0, compases: 4 }),
      origen: { reproduccion: 0, pista: 0.2 },
    });

    let pulsos = 0;
    let vueltas = 0;
    let mayorError = 0;
    const llamadas = diezHoras * 10;
    for (let i = 0; i < llamadas; i += 1) {
      for (const evento of eventosEntre(reproduccion, i / 10, (i + 1) / 10)) {
        if (evento.tipo === 'vuelta') vueltas += 1;
        if (evento.tipo !== 'pulso') continue;
        mayorError = Math.max(mayorError, Math.abs(evento.tiempo - (pulsos * 60) / bpm));
        pulsos += 1;
      }
    }

    expect(pulsos).toBe(Math.ceil((diezHoras * bpm) / 60));
    expect(vueltas).toBe(Math.floor((pulsos - 1) / 16));
    expect(mayorError).toBeLessThan(1e-9);
  });
});

describe('entradas inválidas', () => {
  it('rechaza una velocidad fuera de rango y un origen no finito', () => {
    const rejilla = rejillaDe120();
    expect(() => crearReproduccion({ rejilla, velocidad: 0, origen: ORIGEN_CERO })).toThrow(/velocidad/);
    expect(() =>
      crearReproduccion({ rejilla, origen: { reproduccion: NaN, pista: 0 } }),
    ).toThrow(/origen/);
  });

  it('rechaza un intervalo invertido o no finito', () => {
    const reproduccion = crearReproduccion({ rejilla: rejillaDe120(), origen: ORIGEN_CERO });
    expect(() => eventosEntre(reproduccion, 2, 1)).toThrow(/intervalo/);
    expect(() => eventosEntre(reproduccion, 0, Infinity)).toThrow(/intervalo/);
  });
});
