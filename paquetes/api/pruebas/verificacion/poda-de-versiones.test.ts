import { randomUUID } from 'node:crypto';
import { CUOTAS } from '@rhymelab/contratos';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { letra, letraVersion } from '../../src/bd/esquema';
import {
  crearEntorno,
  letraDePrueba,
  MINUTO,
  type Entorno,
  type UsuarioDePrueba,
} from '../ayudas';

const TOPE = CUOTAS.versionesPorLetra;

let entorno: Entorno;
let ana: UsuarioDePrueba;
let libretaId: string;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
  libretaId = await ana.crearLibreta();
});

const rango = (desde: number, hasta: number) =>
  Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);

async function versionesDe(usuarioId: string, id: string, donde = entorno) {
  const filas = await donde.bd
    .select()
    .from(letraVersion)
    .where(and(eq(letraVersion.usuarioId, usuarioId), eq(letraVersion.letraId, id)))
    .orderBy(letraVersion.version);
  return filas.map(({ version }) => version);
}

/** Crea la letra y completa su historial hasta `hasta`, todo con la misma fecha. */
async function conHistorial(
  usuario: UsuarioDePrueba,
  libreta: string,
  id: string,
  hasta: number,
  donde = entorno,
) {
  await usuario.enviar('letras', { id, versionConocida: 0, datos: letraDePrueba(libreta) });
  await donde.bd.execute(sql`
    insert into letra_version (usuario_id, letra_id, version, titulo, texto, creado_en)
    select ${usuario.id}, ${id}, n, '', '', ${donde.reloj.leer().toISOString()}::timestamptz
    from generate_series(2, ${hasta}::int) n`);
  await donde.bd
    .update(letra)
    .set({ version: hasta })
    .where(and(eq(letra.usuarioId, usuario.id), eq(letra.id, id)));
}

const guardar = (usuario: UsuarioDePrueba, libreta: string, id: string, versionConocida: number) =>
  usuario.enviar('letras', {
    id,
    versionConocida,
    datos: letraDePrueba(libreta, { texto: `desde ${versionConocida}` }),
  });

describe('poda del historial', () => {
  it('en el borde: 100 no borra ninguna y 101 borra solo la más antigua', async () => {
    const id = randomUUID();
    await conHistorial(ana, libretaId, id, TOPE - 1);
    entorno.reloj.avanzar(6 * MINUTO);
    await guardar(ana, libretaId, id, TOPE - 1);
    expect(await versionesDe(ana.id, id)).toEqual(rango(1, TOPE));
    entorno.reloj.avanzar(6 * MINUTO);
    await guardar(ana, libretaId, id, TOPE);
    expect(await versionesDe(ana.id, id)).toEqual(rango(2, TOPE + 1));
  });

  it('no toca la letra de otro usuario con el mismo identificador', async () => {
    const beto = await entorno.registrar();
    const libretaDeBeto = await beto.crearLibreta();
    const id = randomUUID();
    await conHistorial(ana, libretaId, id, 150);
    await conHistorial(beto, libretaDeBeto, id, 150);
    entorno.reloj.avanzar(6 * MINUTO);
    await guardar(ana, libretaId, id, 150);
    expect(await versionesDe(ana.id, id)).toEqual(rango(52, 151));
    expect(await versionesDe(beto.id, id)).toEqual(rango(1, 150));
  });

  it('antes de los 5 minutos no crea ni borra, y a los 5 justos sí', async () => {
    const id = randomUUID();
    await conHistorial(ana, libretaId, id, 120);
    entorno.reloj.avanzar(5 * MINUTO - 1);
    await guardar(ana, libretaId, id, 120);
    expect(await versionesDe(ana.id, id)).toEqual(rango(1, 120));
    entorno.reloj.avanzar(1);
    await guardar(ana, libretaId, id, 121);
    expect(await versionesDe(ana.id, id)).toEqual([...rango(22, 120), 122]);
  });

  it('una copia en conflicto y un cambio rechazado no podan la original', async () => {
    const id = randomUUID();
    await conHistorial(ana, libretaId, id, 130);
    entorno.reloj.avanzar(6 * MINUTO);
    const copia = await guardar(ana, libretaId, id, 3);
    if (copia.estado !== 'copia_en_conflicto') throw new Error('Se esperaba una copia');
    expect(await guardar(ana, randomUUID(), id, 130)).toMatchObject({ estado: 'rechazado' });
    expect(await versionesDe(ana.id, id)).toEqual(rango(1, 130));
    expect(await versionesDe(ana.id, copia.copia.id)).toEqual([1]);
  });

  it('si la poda falla, no queda guardado ni el texto ni la versión nueva', async () => {
    const roto = await crearEntorno();
    const eva = await roto.registrar();
    const libreta = await eva.crearLibreta();
    const id = randomUUID();
    await conHistorial(eva, libreta, id, 110, roto);
    await roto.bd.execute(sql`
      create function impedir() returns trigger language plpgsql as $$
      begin raise exception 'poda impedida'; end $$`);
    await roto.bd.execute(
      sql`create trigger impedir before delete on letra_version for each row execute function impedir()`,
    );
    roto.reloj.avanzar(6 * MINUTO);
    const antes = await eva.traer('letras');
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(guardar(eva, libreta, id, 110)).rejects.toThrow('500');
    espia.mockRestore();
    expect(await eva.traer('letras')).toEqual(antes);
    expect(await versionesDe(eva.id, id, roto)).toEqual(rango(1, 110));

    await roto.bd.execute(sql`drop trigger impedir on letra_version`);
    expect(await guardar(eva, libreta, id, 110)).toMatchObject({ estado: 'aplicado', version: 111 });
    expect(await versionesDe(eva.id, id, roto)).toEqual(rango(12, 111));
    await roto.cerrar();
  });
});
