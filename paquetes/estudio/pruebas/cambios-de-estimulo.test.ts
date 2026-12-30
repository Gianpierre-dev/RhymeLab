import { crearRejilla, crearReproduccion, type EventoDeRitmo } from '@rhymelab/ritmo';
import { describe, expect, it } from 'vitest';
import { CambiosPorCompases, CambiosPorSegundos } from '../src/entrenador/cambios';
import { Planificador, type OyenteDeRitmo, type Tramo } from '../src/logica/planificador';
import { AJUSTES_DE_RITMO_INICIALES, crearTramo, rejillaDe, reubicar } from '../src/logica/transporte';

const CUATRO_CUARTOS = { pulsos: 4, figura: 4 } as const;

/** Límites de compás que de verdad quedaron programados. */
class Limites implements OyenteDeRitmo {
  tiempos: number[] = [];

  programar(eventos: readonly EventoDeRitmo[]): void {
    this.tiempos.push(
      ...eventos.filter(({ tipo }) => tipo === 'compas').map(({ tiempo }) => tiempo),
    );
  }

  cancelarDesde(instante: number): void {
    this.tiempos = this.tiempos.filter((tiempo) => tiempo < instante);
  }
}

function preparar(cada: number) {
  const reloj = { ahora: 10 };
  const planificador = new Planificador(reloj, 2);
  const cambios = new CambiosPorCompases(cada);
  const limites = new Limites();
  planificador.suscribir(cambios);
  planificador.suscribir(limites);
  const avanzar = (hasta: number) => {
    while (reloj.ahora < hasta) {
      reloj.ahora = Math.min(hasta, reloj.ahora + 0.25);
      planificador.despertar();
    }
  };
  return { reloj, planificador, cambios, limites, avanzar };
}

/** A 120 BPM en 4/4 un compás dura 2 segundos; a 60, 4. */
function tramoDe(inicio: number, bpm = 120, pista = 0): Tramo {
  const rejilla = crearRejilla({ bpm, compas: CUATRO_CUARTOS });
  const origen = { reproduccion: inicio, pista };
  return { reproduccion: crearReproduccion({ rejilla, origen }), fin: null, tono: 0 };
}

describe('CambiosPorSegundos', () => {
  it('empieza en el acto y cambia exactamente cada N segundos', () => {
    const cambios = new CambiosPorSegundos(5, 10);
    expect(cambios.vigente(5)).toEqual({ indice: 0, tiempo: 5 });
    expect(cambios.vigente(14.999)).toEqual({ indice: 0, tiempo: 5 });
    expect(cambios.vigente(15)).toEqual({ indice: 1, tiempo: 15 });
    expect(cambios.vigente(36)).toEqual({ indice: 3, tiempo: 35 });
  });

  it('antes de empezar no hay estímulo', () => {
    const cambios = new CambiosPorSegundos(5, 10);
    expect(cambios.vigente(4.9)).toBeNull();
    expect(cambios.faltan(4.9)).toBeNull();
  });

  it('cuenta los segundos que faltan', () => {
    const cambios = new CambiosPorSegundos(5, 10);
    expect(cambios.faltan(5)).toBe(10);
    expect(cambios.faltan(12.5)).toBe(2.5);
    expect(cambios.faltan(15)).toBe(10);
  });

  it('no acumula error: en el instante de cada cambio ya rige ese cambio', () => {
    const inicio = 3.7;
    const cambios = new CambiosPorSegundos(inicio, 7);
    for (let i = 0; i < 2000; i += 1) {
      const tiempo = inicio + i * 7;
      expect(cambios.vigente(tiempo)).toEqual({ indice: i, tiempo });
    }
  });
});

describe('CambiosPorCompases', () => {
  it('el primero cae al empezar el compás y los demás, justo cada N límites', () => {
    const { planificador, cambios, limites, avanzar } = preparar(4);
    planificador.reproducir(tramoDe(10.05));
    avanzar(40);
    expect(cambios.vigente(10.04)).toBeNull();
    for (const indice of [0, 1, 2]) {
      const tiempo = limites.tiempos[indice * 4] ?? NaN;
      expect(tiempo).toBeCloseTo(10.05 + indice * 8, 9);
      expect(cambios.vigente(tiempo)).toEqual({ indice, tiempo });
      if (indice > 0) expect(cambios.vigente(tiempo - 1e-6)?.indice).toBe(indice - 1);
    }
  });

  it('conoce el cambio antes de que ocurra: lo programa con el tiempo del evento', () => {
    const { planificador, cambios } = preparar(1);
    planificador.reproducir(tramoDe(10));
    planificador.despertar();
    // El reloj sigue en 10 y el límite de 12 todavía no está a la vista; el de 10, sí.
    expect(cambios.vigente(10)).toEqual({ indice: 0, tiempo: 10 });
    planificador.reproducir(tramoDe(10, 240));
    // A 240 BPM el compás dura 1 segundo: el de 11 ya está programado.
    expect(cambios.vigente(11)).toEqual({ indice: 1, tiempo: 11 });
  });

  it('cuenta los compases que faltan', () => {
    const { planificador, cambios, avanzar } = preparar(4);
    planificador.reproducir(tramoDe(10));
    expect(cambios.faltan(9.9)).toBeNull();
    avanzar(20);
    expect([10, 11.9, 12, 14, 16, 17.9, 18].map((t) => cambios.faltan(t))).toEqual([
      4, 4, 3, 2, 1, 1, 4,
    ]);
  });

  it('si la reproducción arranca a mitad de compás, espera al siguiente límite', () => {
    const { planificador, cambios, avanzar } = preparar(2);
    planificador.reproducir(tramoDe(10, 120, 0.5));
    avanzar(20);
    expect(cambios.vigente(11.4)).toBeNull();
    expect(cambios.vigente(11.5)).toEqual({ indice: 0, tiempo: 11.5 });
    expect(cambios.vigente(15.5)).toEqual({ indice: 1, tiempo: 15.5 });
  });

  it('al cambiar el BPM en marcha, el cambio pasa al límite nuevo y no queda el anterior', () => {
    const { planificador, cambios, limites, avanzar } = preparar(2);
    planificador.reproducir(tramoDe(10));
    avanzar(12.9);
    // El cambio estaba programado para 14. A los 13, medio compás, el tempo baja a la mitad.
    expect(cambios.vigente(14)).toEqual({ indice: 1, tiempo: 14 });
    planificador.reproducir(tramoDe(13, 60, 6));
    avanzar(30);
    expect(cambios.vigente(14)).toEqual({ indice: 0, tiempo: 10 });
    expect(cambios.vigente(15)).toEqual({ indice: 1, tiempo: 15 });
    expect(cambios.vigente(23)).toEqual({ indice: 2, tiempo: 23 });
    expect(limites.tiempos).toEqual(expect.arrayContaining([15, 23]));
  });

  it('con muchos cambios de tempo, también en pleno límite, no cuenta un compás dos veces', () => {
    const { reloj, planificador, cambios, limites, avanzar } = preparar(3);
    let ajustes = AJUSTES_DE_RITMO_INICIALES;
    planificador.reproducir(crearTramo(ajustes, null, { reproduccion: 10, pista: 0 }));
    for (let i = 0; i < 300; i += 1) {
      avanzar(reloj.ahora + 0.7);
      const proximo = limites.tiempos.find((tiempo) => tiempo > reloj.ahora) ?? reloj.ahora;
      const instante = i % 3 === 0 ? proximo : reloj.ahora + 0.06;
      const posicion = planificador.posicion(instante);
      const antes = rejillaDe(ajustes, false);
      ajustes = { ...ajustes, bpm: 60 + ((i * 37) % 130) };
      const pista = reubicar(antes, rejillaDe(ajustes, false), false, posicion?.tiempoDePista ?? 0);
      planificador.reproducir(crearTramo(ajustes, null, { reproduccion: instante, pista }));
    }
    const separaciones = limites.tiempos.map((tiempo, i) => tiempo - (limites.tiempos[i - 1] ?? 0));
    expect(Math.min(...separaciones)).toBeGreaterThan(1);
    const ultimo = limites.tiempos.length - 1;
    expect(cambios.vigente(limites.tiempos[ultimo] ?? 0)).toEqual({
      indice: Math.floor(ultimo / 3),
      tiempo: limites.tiempos[Math.floor(ultimo / 3) * 3],
    });
  });

  it('al detener cancela lo que venía y conserva el estímulo; al reanudar sigue la cuenta', () => {
    const { reloj, planificador, cambios, avanzar } = preparar(2);
    planificador.reproducir(tramoDe(10));
    avanzar(13);
    planificador.detener();
    reloj.ahora = 50;
    expect(cambios.vigente(50)).toEqual({ indice: 0, tiempo: 10 });
    planificador.reproducir(tramoDe(50));
    avanzar(55);
    expect(cambios.vigente(50)).toEqual({ indice: 1, tiempo: 50 });
    expect(cambios.vigente(54)).toEqual({ indice: 2, tiempo: 54 });
  });

  it('solo cuentan los límites de compás, no los pulsos ni las vueltas del loop', () => {
    const cambios = new CambiosPorCompases(1);
    const base = { tiempo: 1, tiempoDePista: 0, compas: 0, compasLineal: 0 };
    cambios.programar([
      { ...base, tipo: 'vuelta', vuelta: 1 },
      { ...base, tipo: 'pulso', pulso: 0, esPrimero: true, duracion: 0.5 },
    ]);
    expect(cambios.vigente(2)).toBeNull();
    cambios.programar([{ ...base, tipo: 'compas' }]);
    expect(cambios.vigente(2)).toEqual({ indice: 0, tiempo: 1 });
  });
});
