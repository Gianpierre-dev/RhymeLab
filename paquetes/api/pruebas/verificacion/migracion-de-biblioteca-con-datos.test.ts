import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AccesoDeUsuario } from '../../src/bd/acceso-de-usuario';
import * as esquema from '../../src/bd/esquema';
import { limpiarArchivos } from '../../src/biblioteca/limpieza';
import { almacenDePistas } from '../../src/sincronizacion/pistas';
import { Sincronizador } from '../../src/sincronizacion/sincronizador';
import { almacenDeTomas } from '../../src/sincronizacion/tomas';
import { AlmacenamientoFalso } from '../almacenamiento-falso';

const MIGRACIONES = fileURLToPath(new URL('../../migraciones', import.meta.url));

let anteriores: string;
beforeAll(() => {
  anteriores = mkdtempSync(join(tmpdir(), 'rhymelab-migraciones-'));
  cpSync(MIGRACIONES, anteriores, { recursive: true });
  const ruta = join(anteriores, 'meta', '_journal.json');
  const diario = JSON.parse(readFileSync(ruta, 'utf8')) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx <= 3);
  writeFileSync(ruta, JSON.stringify({ ...diario, entries }));
});
afterAll(() => rmSync(anteriores, { recursive: true, force: true }));

it('tras migrar, dos usuarios siguen separados, lo eliminado se limpia y lo demás se lee', async () => {
  const cliente = await PGlite.create();
  const bd = drizzle({ client: cliente, schema: esquema });
  await migrate(bd, { migrationsFolder: anteriores });
  const usuarios = [randomUUID(), randomUUID()];
  const mismoId = randomUUID();
  const eliminada = randomUUID();
  for (const [i, id] of usuarios.entries()) {
    await cliente.query(`insert into usuario (id, nombre, email) values ($1, 'U', $2)`, [id, `u${i}@prueba.test`]);
    await cliente.query(`insert into libreta values ($1, $2, 'C', 1, 1, now(), now())`, [id, mismoId]);
    await cliente.query(
      `insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
       values ($1, $2, $2, 'T', 'x', 1, 2, now(), now())`,
      [id, mismoId],
    );
    await cliente.query(
      `insert into cambio_aplicado (usuario_id, id, recurso, registro_id, version, creado_en)
       values ($1, $2, 'letras', $2, 1, now())`,
      [id, mismoId],
    );
    await cliente.query(
      `insert into pista values
        ($1, $2, $3, 'beat', 'audio/mpeg', 1000, 2000, $4, 4, 4, 500, 1, 3, now(), now(), null)`,
      [id, mismoId, `p-${i}`, 100 + i],
    );
    await cliente.query(
      `insert into toma values
        ($1, $2, $2, $2, $4, 'viva', 'audio/wav', 10, 1500, 1, 4, now(), now(), null),
        ($1, $3, $2, null, $5, 'vieja', 'audio/wav', 20, 1500, 2, 5, now(), now(), now())`,
      [id, mismoId, eliminada, `t-${i}`, `e-${i}`],
    );
  }
  await migrate(bd, { migrationsFolder: MIGRACIONES });

  expect(await bd.$count(esquema.letra)).toBe(2);
  expect(await bd.$count(esquema.cambioAplicado)).toBe(2);
  expect(await bd.$count(esquema.archivo)).toBe(6);
  const reloj = () => new Date(Date.now() + 2 * 60 * 60_000);
  for (const [i, id] of usuarios.entries()) {
    const acceso = new AccesoDeUsuario(bd, id);
    const almacenamiento = new AlmacenamientoFalso(reloj);
    await limpiarArchivos({ acceso, almacenamiento, reloj });
    expect(almacenamiento.borrados).toEqual([`e-${i}`]);
    const pistas = await new Sincronizador('pistas', almacenDePistas, reloj).traer(acceso, 0, 10);
    expect(pistas.registros).toMatchObject([{ datos: { bpm: 100 + i, duracionSegundos: 2 } }]);
    const tomas = await new Sincronizador('tomas', almacenDeTomas, reloj).traer(acceso, 0, 10);
    expect(tomas.registros).toMatchObject([
      { eliminado: false, datos: { beat: { ajustes: { bpm: 100 + i } } } },
      { eliminado: true },
    ]);
  }
  const claves = (await bd.select().from(esquema.archivo)).map(({ clave }) => clave);
  expect(claves.sort()).toEqual(['p-0', 'p-1', 't-0', 't-1']);
  await cliente.close();
});
