import { randomUUID } from 'node:crypto';
import type { RespuestaDeEstadisticas, RespuestaDeRimas } from '@rhymelab/contratos';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { calcularRachas } from '../../src/estadisticas/racha';
import { cargarPalabras } from '../../src/rimas/carga';
import { crearEntorno, sesionDePrueba, type Entorno, type UsuarioDePrueba } from '../ayudas';

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});

async function estadisticas(zona: string) {
  const respuesta = await ana.pedir(`/api/estadisticas?${new URLSearchParams({ zona }).toString()}`);
  expect(respuesta.status, zona).toBe(200);
  return (await respuesta.json()) as RespuestaDeEstadisticas;
}

describe('racha', () => {
  const racha = (zona: string, ahora: string, ...fechas: string[]) =>
    calcularRachas(fechas.map((fecha) => new Date(fecha)), new Date(ahora), zona);

  it('zonas con desfase de media hora y de 45 minutos', () => {
    // 18:29Z y 18:31Z quedan a los dos lados de la medianoche de Calcuta (+5:30).
    const [antes, despues] = ['2026-12-09T18:29:00Z', '2026-12-09T18:31:00Z'];
    expect(racha('Asia/Kolkata', despues, antes, despues)).toEqual({ rachaActual: 2, mejorRacha: 2 });
    expect(racha('UTC', despues, antes, despues)).toEqual({ rachaActual: 1, mejorRacha: 1 });
    // Katmandú (+5:45): medianoche a las 18:15Z.
    expect(racha('Asia/Kathmandu', despues, '2026-12-09T18:14:00Z', '2026-12-09T18:16:00Z').mejorRacha).toBe(2);
  });

  it('el día de 25 horas cuenta una sola vez y el de 23 no corta', () => {
    const otono = ['2026-11-01T04:30:00Z', '2026-11-02T04:30:00Z', '2026-11-02T05:30:00Z'];
    // En Nueva York son 1 de noviembre 00:30, 1 de noviembre 23:30 y 2 de noviembre 00:30.
    expect(racha('America/New_York', '2026-11-02T06:00:00Z', ...otono)).toEqual({ rachaActual: 2, mejorRacha: 2 });
    // Lord Howe adelanta media hora.
    const abril = ['2026-10-03T13:00:00Z', '2026-10-04T12:00:00Z', '2026-10-05T12:00:00Z'];
    expect(racha('Australia/Lord_Howe', '2026-10-05T12:30:00Z', ...abril).rachaActual).toBe(3);
  });

  it('una sesión que cruza la medianoche cuenta en el día en que empezó', () => {
    expect(racha('America/Lima', '2026-12-10T05:30:00Z', '2026-12-10T04:55:00Z')).toEqual({ rachaActual: 1, mejorRacha: 1 });
  });
});

describe('estadísticas con datos extremos', () => {
  it('fechas en los bordes, futuras y duraciones máximas no fallan', async () => {
    const casos = [
      { iniciadaEn: '2000-01-01T00:00:00Z', finalizadaEn: '2000-01-08T00:00:00Z', duracionSegundos: 604_800 },
      { iniciadaEn: '2099-12-31T23:59:59.999Z', finalizadaEn: '2099-12-31T23:59:59.999Z', duracionSegundos: 0 },
      { iniciadaEn: '2026-12-01T10:00:00+05:30', finalizadaEn: '2026-12-01T10:00:00-11:00', duracionSegundos: 59_400 },
    ];
    for (const caso of casos) {
      const datos = sesionDePrueba({ ...caso, estimulos: [] });
      expect(await ana.enviar('sesiones', { id: randomUUID(), versionConocida: 0, datos })).toMatchObject({ estado: 'aplicado' });
    }
    for (const zona of ['America/Lima', 'Pacific/Kiritimati', 'Etc/GMT+12', 'america/lima']) {
      expect(await estadisticas(zona)).toMatchObject({ sesiones: 3, minutos: 11_070 });
    }
  });

  it.each(['Etc/GMT-99', 'UTC/', '/UTC', 'UTC\0', 'constructor', '__proto__'])('la zona %j da 400', async (zona) => {
    const respuesta = await ana.pedir(`/api/estadisticas?${new URLSearchParams({ zona }).toString()}`);
    expect(respuesta.status).toBe(400);
  });
});

describe('sesiones y estímulos sincronizados', () => {
  it('reenviar no duplica, reutilizar se rechaza, y un borrado repetido no falla', async () => {
    const [id, idCambio] = [randomUUID(), randomUUID()];
    const datos = { modo: 'palabras', texto: 'barrio' } as const;
    const primero = await ana.enviar('estimulos', { id, idCambio, versionConocida: 0, datos });
    expect(await ana.enviar('estimulos', { id, idCambio, versionConocida: 0, datos })).toEqual(primero);
    const otro = { ...datos, texto: 'otro' };
    expect(await ana.enviar('estimulos', { id, idCambio, versionConocida: 0, datos: otro })).toMatchObject({ motivo: 'cambio_reutilizado' });
    expect(await ana.enviar('estimulos', { id, versionConocida: 0, datos: otro })).toMatchObject({
      estado: 'conflicto',
      actual: { version: 1, datos },
    });
    await ana.enviar('estimulos', { id, versionConocida: 1, eliminado: true });
    expect(await ana.enviar('estimulos', { id, versionConocida: 1, eliminado: true })).toMatchObject({ estado: 'aplicado', version: 2 });
    expect((await ana.traer('estimulos')).registros).toMatchObject([{ id, eliminado: true }]);
  });

  it('el mismo idCambio en dos cuentas no interfiere', async () => {
    const beto = await entorno.registrar('Beto');
    const cambio = { id: randomUUID(), idCambio: randomUUID(), versionConocida: 0 };
    await ana.enviar('sesiones', { ...cambio, datos: sesionDePrueba({ estimulos: ['de Ana'] }) });
    expect(await beto.enviar('sesiones', { ...cambio, datos: sesionDePrueba({ estimulos: ['de Beto'] }) })).toMatchObject({ estado: 'aplicado' });
    await beto.enviar('sesiones', { id: cambio.id, versionConocida: 1, eliminado: true });
    expect((await ana.traer('sesiones')).registros).toMatchObject([{ datos: { estimulos: ['de Ana'] } }]);
  });
});

describe('rimas', () => {
  beforeAll(async () => {
    const filas = Array.from({ length: 300 }, (_, i) => `palabra${i},espanol,${(i % 20) + 1},A:a,A,${i}`);
    await cargarPalabras(entorno.bd, [
      'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia',
      ...filas,
    ]);
  });

  const pedir = (parametros: Record<string, string>) =>
    ana.pedir(`/api/rimas?${new URLSearchParams(parametros).toString()}`);

  it('la clave es un dato: ni patrones ni código', async () => {
    for (const clave of ['%', 'A%', '_:a', 'A:_', '*', "A:a' or '1'='1", 'a:a', 'A:a ', '\\', ' ']) {
      const respuesta = await pedir({ clave, tipo: 'consonante' });
      expect(respuesta.status, clave).toBe(200);
      expect(((await respuesta.json()) as RespuestaDeRimas).sugerencias, clave).toEqual([]);
    }
  });

  it('una consulta nunca da más de 100, y no hay forma de pedir la página siguiente', async () => {
    const respuesta = await pedir({ clave: 'A:a', tipo: 'consonante', limite: '100' });
    expect(((await respuesta.json()) as RespuestaDeRimas).sugerencias).toHaveLength(100);
    for (const parametro of ['desde', 'pagina', 'offset', 'cursor', '__proto__']) {
      expect((await pedir({ clave: 'A:a', tipo: 'consonante', [parametro]: '1' })).status, parametro).toBe(400);
    }
    const repetido = await ana.pedir('/api/rimas?clave=A:a&tipo=consonante&limite=100&limite=9999');
    expect(((await repetido.json()) as RespuestaDeRimas).sugerencias.length).toBeLessThanOrEqual(100);
  });

  it.each<Record<string, string>>([{ silabas: '0' }, { silabas: '21' }, { limite: '-1' }, { excluir: 'a'.repeat(301) }, { excluir: '\0' }])(
    'rechaza %j',
    async (cambios) => {
      expect((await pedir({ clave: 'A:a', tipo: 'consonante', ...cambios })).status).toBe(400);
    },
  );
});
