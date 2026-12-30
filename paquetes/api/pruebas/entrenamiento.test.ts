import { randomUUID } from 'node:crypto';
import {
  CUOTAS,
  esquemaRespuestaDeEstadisticas,
  LIMITES,
  type DatosDeSesionDeEntrenamiento,
} from '@rhymelab/contratos';
import { eq, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sesionEstimulo } from '../src/bd/esquema';
import { calcularRachas } from '../src/estadisticas/racha';
import { crearEntorno, sesionDePrueba, type Entorno, type UsuarioDePrueba } from './ayudas';

const CUOTA_EXCEDIDA = { estado: 'rechazado', motivo: 'cuota_excedida' };

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});

function guardarSesion(cambios: Partial<DatosDeSesionDeEntrenamiento> = {}, id = randomUUID()) {
  return ana.enviar('sesiones', { id, versionConocida: 0, datos: sesionDePrueba(cambios) });
}

async function enviarDatos(recurso: 'sesiones' | 'estimulos', datos: unknown): Promise<number> {
  const cambio = { idCambio: randomUUID(), id: randomUUID(), versionConocida: 0, eliminado: false, datos };
  return (await ana.enviarCrudo(recurso, { cambios: [cambio] })).status;
}

describe('sesiones de entrenamiento', () => {
  it('se sincronizan con la misma forma que tienen en el dispositivo', async () => {
    const id = randomUUID();
    const datos = sesionDePrueba();
    expect(await guardarSesion({}, id)).toMatchObject({ estado: 'aplicado', version: 1 });
    expect((await ana.traer('sesiones')).registros).toMatchObject([{ id, version: 1, datos }]);

    // Mientras dura, el dispositivo la vuelve a guardar con más estímulos.
    const alargada = sesionDePrueba({ duracionSegundos: 600, estimulos: ['uno'] });
    await ana.enviar('sesiones', { id, versionConocida: 1, datos: alargada });
    expect((await ana.traer('sesiones')).registros).toMatchObject([{ id, version: 2, datos: alargada }]);
  });

  it('un cambio en conflicto no se guarda ni crea una copia', async () => {
    const id = randomUUID();
    await guardarSesion({}, id);
    const datos = sesionDePrueba({ duracionSegundos: 1 });
    const resultado = await ana.enviar('sesiones', { id, versionConocida: 0, datos });
    expect(resultado).toMatchObject({ estado: 'conflicto', actual: { datos: sesionDePrueba() } });
    expect((await ana.traer('sesiones')).registros).toHaveLength(1);
  });

  it('eliminar una sesión borra sus estímulos', async () => {
    const id = randomUUID();
    await guardarSesion({}, id);
    const suyos = () => entorno.bd.$count(sesionEstimulo, eq(sesionEstimulo.sesionId, id));
    expect(await suyos()).toBe(3);
    await ana.enviar('sesiones', { id, versionConocida: 1, eliminado: true });
    expect(await suyos()).toBe(0);
    expect((await ana.traer('sesiones')).registros).toMatchObject([{ id, eliminado: true }]);
  });

  it('valida sus límites', async () => {
    const malas: Record<string, unknown>[] = [
      { modo: 'otro' },
      { intervalo: { unidad: 'compases', cada: 0 } },
      { intervalo: { unidad: 'horas', cada: 1 } },
      { duracionSegundos: -1 },
      { ...sesionDePrueba({ duracionSegundos: LIMITES.duracionDeSesion + 1 }) },
      { iniciadaEn: 'ayer' },
      { iniciadaEn: '0000-01-01T00:00:00Z', finalizadaEn: '0000-01-01T00:00:00Z', duracionSegundos: 0 },
      { iniciadaEn: '2027-02-30T00:00:00Z', finalizadaEn: '2027-03-02T00:00:00Z', duracionSegundos: 0 },
      { estimulos: Array(LIMITES.estimulosPorSesion + 1).fill('a') },
      { estimulos: ['a'.repeat(LIMITES.textoDeEstimulo + 1)] },
      { estimulos: Array(1_700).fill('a'.repeat(LIMITES.textoDeEstimulo)) },
      { usuarioId: randomUUID() },
    ];
    for (const mala of malas) {
      const estado = await enviarDatos('sesiones', { ...sesionDePrueba(), ...mala });
      expect(estado, JSON.stringify(mala).slice(0, 80)).toBe(400);
    }
  });

  it('no termina antes de empezar, y dura lo que va de una fecha a la otra', async () => {
    const conFin = (finalizadaEn: string, duracionSegundos: number) =>
      enviarDatos('sesiones', { ...sesionDePrueba(), finalizadaEn, duracionSegundos });
    // Empieza a las 15:00:00.
    expect(await conFin('2026-12-01T14:59:59.000Z', 0)).toBe(400);
    expect(await conFin('2026-12-01T15:00:00.000Z', 0)).toBe(200);
    const fin = '2026-12-01T15:10:00.000Z';
    const { desfaseDeDuracion } = LIMITES;
    expect(await conFin(fin, 600 + desfaseDeDuracion)).toBe(200);
    expect(await conFin(fin, 600 - desfaseDeDuracion)).toBe(200);
    expect(await conFin(fin, 601 + desfaseDeDuracion)).toBe(400);
    expect(await conFin(fin, 599 - desfaseDeDuracion)).toBe(400);
  });

  it('una sesión con todo al máximo cabe en la petición', async () => {
    const estimulos = Array.from({ length: LIMITES.estimulosPorSesion }, () =>
      '\u0001'.repeat(LIMITES.caracteresPorSesion / LIMITES.estimulosPorSesion),
    );
    expect(await guardarSesion({ estimulos })).toMatchObject({ estado: 'aplicado' });
  });

  it('cuota: no pasa del máximo', async () => {
    await entorno.bd.execute(sql`
      insert into sesion_entrenamiento (usuario_id, id, modo, intervalo_unidad, intervalo_cada,
        iniciada_en, finalizada_en, duracion_segundos, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), 'palabras', 'segundos', 5, now(), now(), 1, 1, -n, now(), now()
      from generate_series(1, ${CUOTAS.sesiones - 1}::int) n`);
    expect(await guardarSesion()).toMatchObject({ estado: 'aplicado' });
    expect(await guardarSesion()).toMatchObject(CUOTA_EXCEDIDA);
  });
});

describe('estímulos propios', () => {
  it('se guardan, se editan y se eliminan', async () => {
    const id = randomUUID();
    const datos = { modo: 'conceptos', texto: 'la abuela' } as const;
    await ana.enviar('estimulos', { id, versionConocida: 0, datos });
    expect((await ana.traer('estimulos')).registros).toMatchObject([{ id, version: 1, datos }]);
    const editado = { modo: 'situaciones', texto: 'en el micro' } as const;
    await ana.enviar('estimulos', { id, versionConocida: 1, datos: editado });
    expect((await ana.traer('estimulos')).registros).toMatchObject([{ id, version: 2, datos: editado }]);
    await ana.enviar('estimulos', { id, versionConocida: 2, eliminado: true });
    expect((await ana.traer('estimulos')).registros).toMatchObject([{ id, eliminado: true }]);
  });

  it('valida el modo y el largo del texto', async () => {
    const texto = 'a'.repeat(LIMITES.textoDeEstimulo);
    expect(await enviarDatos('estimulos', { modo: 'palabras', texto })).toBe(200);
    for (const datos of [
      { modo: 'palabras', texto: `${texto}a` },
      { modo: 'palabras', texto: '  ' },
      { modo: 'otro', texto },
    ]) {
      expect(await enviarDatos('estimulos', datos)).toBe(400);
    }
  });

  it('cuota: no pasa del máximo', async () => {
    await entorno.bd.execute(sql`
      insert into estimulo (usuario_id, id, modo, texto, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), 'palabras', 'a', 1, -n, now(), now()
      from generate_series(1, ${CUOTAS.estimulos - 1}::int) n`);
    const enviar = () =>
      ana.enviar('estimulos', {
        id: randomUUID(),
        versionConocida: 0,
        datos: { modo: 'palabras', texto: 'uno más' },
      });
    expect(await enviar()).toMatchObject({ estado: 'aplicado' });
    expect(await enviar()).toMatchObject(CUOTA_EXCEDIDA);
  });
});

describe('estadísticas', () => {
  const pedir = (zona: string) => ana.pedir(`/api/estadisticas?${new URLSearchParams({ zona }).toString()}`);
  async function leer(zona = 'America/Lima') {
    const respuesta = await pedir(zona);
    expect(respuesta.status).toBe(200);
    return v.parse(esquemaRespuestaDeEstadisticas, await respuesta.json());
  }

  it('suman sesiones y minutos completos, sin las eliminadas', async () => {
    expect(await leer()).toEqual({ sesiones: 0, minutos: 0, rachaActual: 0, mejorRacha: 0 });
    const iniciadaEn = entorno.reloj.leer().toISOString();
    await guardarSesion({ iniciadaEn, duracionSegundos: 90 });
    await guardarSesion({ iniciadaEn, duracionSegundos: 100 });
    const id = randomUUID();
    await guardarSesion({ iniciadaEn, duracionSegundos: 6_000 }, id);
    await ana.enviar('sesiones', { id, versionConocida: 1, eliminado: true });
    expect(await leer()).toEqual({ sesiones: 2, minutos: 3, rachaActual: 1, mejorRacha: 1 });
  });

  it.each(['America/Lima', 'UTC', 'America/Argentina/Buenos_Aires', 'America/Buenos_Aires'])(
    'acepta la zona %s',
    async (zona) => {
      expect((await pedir(zona)).status).toBe(200);
    },
  );

  it.each(['', 'Marte/Olimpo', '+05:00', '-05', "UTC'; drop table letra; --", 'a'.repeat(500)])(
    'rechaza la zona «%s»',
    async (zona) => {
      expect((await pedir(zona)).status).toBe(400);
    },
  );

  it('exige la zona', async () => {
    expect((await ana.pedir('/api/estadisticas')).status).toBe(400);
  });
});

describe('racha de días', () => {
  const AHORA = new Date('2026-12-10T15:00:00Z');
  const rachas = (fechas: string[], zona = 'UTC', ahora = AHORA) =>
    calcularRachas(fechas.map((fecha) => new Date(fecha)), ahora, zona);

  it('cuenta días seguidos hasta hoy, una vez por día', () => {
    const fechas = ['2026-12-10T01:00Z', '2026-12-09T01:00Z', '2026-12-09T20:00Z', '2026-12-08T10:00Z'];
    expect(rachas(fechas)).toEqual({ rachaActual: 3, mejorRacha: 3 });
  });

  it('sigue viva si la última sesión fue ayer, y se corta si fue antes', () => {
    expect(rachas(['2026-12-09T01:00Z', '2026-12-08T01:00Z']).rachaActual).toBe(2);
    expect(rachas(['2026-12-08T01:00Z', '2026-12-07T01:00Z']).rachaActual).toBe(0);
  });

  it('la mejor racha puede ser una anterior y cruzar de mes', () => {
    const fechas = ['2026-11-29T10:00Z', '2026-11-30T10:00Z', '2026-12-01T10:00Z', '2026-12-10T10:00Z'];
    expect(rachas(fechas)).toEqual({ rachaActual: 1, mejorRacha: 3 });
  });

  it('el día depende de la zona horaria', () => {
    // 03:00 UTC del 10 todavía es el 9 en Lima.
    const fechas = ['2026-12-10T03:00Z', '2026-12-09T14:00Z'];
    expect(rachas(fechas, 'UTC').mejorRacha).toBe(2);
    expect(rachas(fechas, 'America/Lima')).toEqual({ rachaActual: 1, mejorRacha: 1 });
  });

  it('el cambio de hora no corta la racha', () => {
    // En Nueva York, el 8 de marzo de 2026 tuvo 23 horas.
    const fechas = ['2026-03-08T04:30Z', '2026-03-09T03:30Z', '2026-03-10T03:30Z'];
    const ahora = new Date('2026-03-10T03:40Z');
    expect(rachas(fechas, 'America/New_York', ahora)).toEqual({ rachaActual: 3, mejorRacha: 3 });
  });

  it('ignora los días que todavía no llegan', () => {
    expect(rachas(['2026-12-11T10:00Z', '2026-12-10T10:00Z'])).toEqual({ rachaActual: 1, mejorRacha: 1 });
  });
});
