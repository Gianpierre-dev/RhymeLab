import {
  crearLoop,
  crearRejilla,
  crearReproduccion,
  eventosEntre,
  type EventoDeRitmo,
  type Reproduccion,
} from '@rhymelab/ritmo';
import { describe, expect, it } from 'vitest';
import { Planificador, type OyenteDeRitmo, type Tramo } from '../src/logica/planificador';

const ANTICIPACION = 2;
const CUATRO_CUARTOS = { pulsos: 4, figura: 4 } as const;

/** Lo que terminaría sonando: descarta lo cancelado, como hacen las voces. */
class Grabadora implements OyenteDeRitmo {
  eventos: EventoDeRitmo[] = [];
  tramos: Tramo[] = [];

  empezar(tramo: Tramo): void {
    this.tramos.push(tramo);
  }

  programar(eventos: readonly EventoDeRitmo[]): void {
    this.eventos.push(...eventos);
  }

  cancelarDesde(instante: number): void {
    this.eventos = this.eventos.filter(({ tiempo }) => tiempo < instante);
  }
}

function preparar() {
  const reloj = { ahora: 10 };
  const planificador = new Planificador(reloj, ANTICIPACION);
  const grabadora = new Grabadora();
  planificador.suscribir(grabadora);
  return { reloj, planificador, grabadora };
}

function tramoDe(
  inicio: number,
  pista = 0,
  { bpm = 120, velocidad = 1, compases = 0, fin = null as number | null } = {},
): Tramo {
  const reproduccion = crearReproduccion({
    rejilla: crearRejilla({ bpm, compas: CUATRO_CUARTOS }),
    origen: { reproduccion: inicio, pista },
    velocidad,
    ...(compases > 0 && { loop: crearLoop({ compasInicial: 0, compases }) }),
  });
  return { reproduccion, fin, tono: 0 };
}

function avanzar(
  { reloj, planificador }: ReturnType<typeof preparar>,
  hasta: number,
  paso: () => number,
): void {
  while (reloj.ahora < hasta) {
    reloj.ahora += paso();
    planificador.despertar();
  }
}

const ideales = (reproduccion: Reproduccion, desde: number, hasta: number) =>
  eventosEntre(reproduccion, desde, hasta);

describe('Planificador', () => {
  it('programa por adelantado solo lo que cae en la anticipación', () => {
    const { planificador, grabadora } = preparar();
    planificador.reproducir(tramoDe(10));
    expect(grabadora.eventos.at(-1)?.tiempo).toBe(11.5);
  });

  it.each([
    ['regulares', () => 0.25],
    ['más largos que la anticipación', () => 5.3],
    ['más cortos que un pulso', () => 0.013],
  ])('no pierde ni repite eventos con despertares %s', (_, paso) => {
    const caso = preparar();
    const tramo = tramoDe(10.05, 0, { compases: 3 });
    caso.planificador.reproducir(tramo);
    avanzar(caso, 60, paso);
    expect(caso.grabadora.eventos).toEqual(
      ideales(tramo.reproduccion, 10.05, caso.reloj.ahora + ANTICIPACION),
    );
  });

  it.each([
    ['el BPM', { bpm: 97 }],
    ['la velocidad', { velocidad: 0.8 }],
    ['el loop', { compases: 2 }],
  ])('al cambiar %s en marcha, el tramo nuevo sigue justo donde acaba el anterior', (_, cambio) => {
    const caso = preparar();
    const antes = tramoDe(10);
    caso.planificador.reproducir(antes);
    avanzar(caso, 13.1, () => 0.25);

    const instante = caso.reloj.ahora + 0.05;
    const despues = tramoDe(instante, 3.3, cambio);
    caso.planificador.reproducir(despues);
    avanzar(caso, 20, () => 0.25);

    expect(caso.grabadora.eventos).toEqual([
      ...ideales(antes.reproduccion, 10, instante),
      ...ideales(despues.reproduccion, instante, caso.reloj.ahora + ANTICIPACION),
    ]);
  });

  it('completa el tramo anterior si el cambio cae más allá de lo programado', () => {
    const { planificador, grabadora } = preparar();
    const antes = tramoDe(10);
    planificador.reproducir(antes);
    planificador.reproducir(tramoDe(15.2, 0));
    expect(grabadora.eventos.filter(({ tiempo }) => tiempo < 15.2)).toEqual(
      ideales(antes.reproduccion, 10, 15.2),
    );
  });

  it('da la posición del tramo que suena en cada instante, también con cambios encimados', () => {
    const { planificador } = preparar();
    planificador.reproducir(tramoDe(10));
    planificador.reproducir(tramoDe(12, 100, { velocidad: 2 }));
    planificador.reproducir(tramoDe(12.5, 200));
    expect(planificador.posicion(11)?.tiempoDePista).toBeCloseTo(1, 9);
    expect(planificador.posicion(12.25)?.tiempoDePista).toBeCloseTo(100.5, 9);
    expect(planificador.posicion(13)?.tiempoDePista).toBeCloseTo(200.5, 9);
  });

  it('da compás, pulso y vueltas dentro del loop', () => {
    const { planificador } = preparar();
    planificador.reproducir(tramoDe(10, 0, { compases: 2 }));
    expect(planificador.posicion(10 + 4 + 2 + 0.75)).toMatchObject({
      compas: 1,
      pulso: 1,
      vueltas: 1,
    });
  });

  it('al detener cancela lo pendiente y deja de programar', () => {
    const caso = preparar();
    caso.planificador.reproducir(tramoDe(10));
    caso.reloj.ahora = 10.6;
    caso.planificador.detener();
    avanzar(caso, 15, () => 0.25);
    expect(caso.grabadora.eventos.every(({ tiempo }) => tiempo < 10.6)).toBe(true);
    expect(caso.planificador.posicion()).toBeNull();
  });

  it('no programa más allá del final de la pista y avisa que terminó', () => {
    const caso = preparar();
    caso.planificador.reproducir(tramoDe(10, 0, { fin: 13.25 }));
    expect(caso.planificador.termino).toBe(false);
    avanzar(caso, 14, () => 0.25);
    expect(caso.grabadora.eventos.at(-1)?.tiempo).toBe(13);
    expect(caso.planificador.termino).toBe(true);
    expect(caso.planificador.posicion()?.tiempoDePista).toBeCloseTo(3.25, 9);
  });

  it('quien se suscribe en marcha recibe lo ya programado que aún no suena', () => {
    const caso = preparar();
    const tramo = tramoDe(10);
    caso.planificador.reproducir(tramo);
    avanzar(caso, 13.1, () => 0.25);

    const tardia = new Grabadora();
    const desde = caso.reloj.ahora;
    const retirar = caso.planificador.suscribir(tardia);
    avanzar(caso, 16, () => 0.25);
    expect(tardia.tramos).toEqual([tramo]);
    expect(tardia.eventos).toEqual(
      ideales(tramo.reproduccion, desde, caso.reloj.ahora + ANTICIPACION),
    );

    retirar();
    const cantidad = tardia.eventos.length;
    avanzar(caso, 20, () => 0.25);
    expect(tardia.eventos).toHaveLength(cantidad);
  });
});
