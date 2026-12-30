import { beforeEach, describe, expect, it } from 'vitest';
import { ColaDeArchivos, type Falla } from '../src/respaldo/cola-de-archivos';
import { PRIMER_REINTENTO, REINTENTO_MAXIMO } from '../src/sincronizacion/programador';
import { asentar } from './archivos-de-prueba';

class FallaDePrueba extends Error {
  constructor(readonly falla: Falla) {
    super('falla');
  }
}

/** Un reloj que solo avanza cuando la prueba lo dice. */
class RelojDePrueba {
  programado: { espera: number; tarea: () => void } | null = null;

  programar(espera: number, tarea: () => void): () => void {
    this.programado = { espera, tarea };
    return () => (this.programado = null);
  }

  async cumplir(): Promise<number> {
    const { programado } = this;
    if (programado === null) throw new Error('No hay nada programado');
    this.programado = null;
    programado.tarea();
    await asentar();
    return programado.espera;
  }
}

let faltan: string[];
let movidos: string[];
let fallas: Map<string, Falla[]>;
let reloj: RelojDePrueba;
let conexion: boolean;
let simultaneos: number;
let maximoSimultaneo: number;
let cola: ColaDeArchivos<string>;

beforeEach(() => {
  faltan = [];
  movidos = [];
  fallas = new Map();
  reloj = new RelojDePrueba();
  conexion = true;
  simultaneos = 0;
  maximoSimultaneo = 0;
  cola = new ColaDeArchivos<string>({
    pendientes: () => Promise.resolve([...faltan]),
    claveDe: (tarea) => tarea,
    mover: async (tarea) => {
      simultaneos += 1;
      maximoSimultaneo = Math.max(maximoSimultaneo, simultaneos);
      await Promise.resolve();
      simultaneos -= 1;
      const falla = fallas.get(tarea)?.shift();
      if (falla !== undefined) throw new FallaDePrueba(falla);
      movidos.push(tarea);
      faltan = faltan.filter((otra) => otra !== tarea);
    },
    clasificar: (error) => (error as FallaDePrueba).falla,
    alCambiar: () => undefined,
    hayConexion: () => conexion,
    reloj,
    azar: () => 0.5,
  });
});

async function revisar(...nuevas: string[]) {
  faltan.push(...nuevas);
  cola.revisar();
  await asentar();
}

describe('ColaDeArchivos', () => {
  it('mueve todo de a uno y en orden, aunque se la llame varias veces', async () => {
    faltan.push('a', 'b', 'c');
    cola.revisar();
    cola.revisar();
    await asentar();
    expect(movidos).toEqual(['a', 'b', 'c']);
    expect(maximoSimultaneo).toBe(1);
    expect(cola.enCurso).toBeNull();
  });

  it('lo que aparece mientras mueve otro también sale', async () => {
    faltan.push('a');
    cola.revisar();
    faltan.push('b');
    cola.revisar();
    await asentar();
    expect(movidos).toEqual(['a', 'b']);
  });

  it('tras un fallo espera cada vez más, con un tope, y no se adelanta por algo nuevo', async () => {
    fallas.set('a', Array.from({ length: 9 }, () => ({ accion: 'reintentar' as const })));
    await revisar('a');
    const esperas: number[] = [];
    for (let i = 0; i < 9; i += 1) esperas.push(await reloj.cumplir());
    expect(esperas.slice(0, 3)).toEqual([PRIMER_REINTENTO, 2 * PRIMER_REINTENTO, 4 * PRIMER_REINTENTO]);
    expect(esperas.at(-1)).toBe(REINTENTO_MAXIMO);
    expect(movidos).toEqual(['a']);

    fallas.set('b', [{ accion: 'reintentar' }]);
    await revisar('b');
    // Lo logrado vuelve la espera a su comienzo.
    expect(reloj.programado?.espera).toBe(PRIMER_REINTENTO);
    await revisar('c');
    expect(movidos).toEqual(['a']);
    await reloj.cumplir();
    expect(movidos.toSorted()).toEqual(['a', 'b', 'c']);
  });

  it('el que falla cede el turno a los demás', async () => {
    fallas.set('a', [{ accion: 'reintentar' }, { accion: 'reintentar' }]);
    await revisar('a', 'b');
    await reloj.cumplir();
    expect(movidos).toEqual(['b']);
  });

  it('respeta la espera que pide el servidor, también al volver la conexión', async () => {
    fallas.set('a', [{ accion: 'reintentar', esperaMs: 70_000 }]);
    await revisar('a');
    cola.reanudar();
    await asentar();
    expect(movidos).toEqual([]);
    expect(await reloj.cumplir()).toBe(70_000);
    expect(movidos).toEqual(['a']);
  });

  it('al volver la conexión no espera su reintento', async () => {
    fallas.set('a', [{ accion: 'reintentar' }]);
    await revisar('a');
    cola.reanudar();
    await asentar();
    expect(movidos).toEqual(['a']);
    expect(reloj.programado).toBeNull();
  });

  it('descarta uno con su motivo y sigue con los demás; reanudar le da otra oportunidad', async () => {
    fallas.set('a', [{ accion: 'descartar', motivo: 'No se puede leer.' }]);
    await revisar('a', 'b');
    expect(movidos).toEqual(['b']);
    expect(cola.descartados.get('a')).toBe('No se puede leer.');
    cola.reanudar();
    await asentar();
    expect(movidos).toEqual(['b', 'a']);
    expect(cola.descartados.size).toBe(0);
  });

  it('sin espacio se detiene entera hasta reanudarla', async () => {
    fallas.set('a', [{ accion: 'parar', causa: 'sinEspacio' }]);
    await revisar('a', 'b');
    expect(cola.parada).toBe('sinEspacio');
    await revisar('c');
    expect(movidos).toEqual([]);
    expect(reloj.programado).toBeNull();
    cola.reanudar();
    await asentar();
    expect(movidos.toSorted()).toEqual(['a', 'b', 'c']);
    expect(cola.parada).toBeNull();
  });

  it('sin servicio no se vuelve a intentar en toda la sesión', async () => {
    fallas.set('a', [{ accion: 'parar', causa: 'sinServicio' }]);
    await revisar('a');
    cola.reanudar();
    await revisar('b');
    expect(movidos).toEqual([]);
    expect(cola.parada).toBe('sinServicio');
  });

  it('sin conexión no intenta nada, y sigue al volver', async () => {
    conexion = false;
    await revisar('a');
    expect(movidos).toEqual([]);
    conexion = true;
    cola.reanudar();
    await asentar();
    expect(movidos).toEqual(['a']);
  });

  it('detenida no hace nada más', async () => {
    fallas.set('a', [{ accion: 'reintentar' }]);
    await revisar('a');
    cola.detener();
    expect(reloj.programado).toBeNull();
    cola.reanudar();
    await revisar('b');
    expect(movidos).toEqual([]);
  });
});
