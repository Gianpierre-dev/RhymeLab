import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as esquema from '../src/bd/esquema';

const MIGRACIONES = fileURLToPath(new URL('../migraciones', import.meta.url));

/** Copia de las migraciones que termina en la 0003. */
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

it('las pistas y tomas anteriores conservan su archivo, su rejilla y su duración', async () => {
  const cliente = await PGlite.create();
  const bd = drizzle({ client: cliente, schema: esquema });
  await migrate(bd, { migrationsFolder: anteriores });
  const usuario = randomUUID();
  const eliminada = randomUUID();
  const sola = randomUUID();
  await cliente.query(`insert into usuario (id, nombre, email) values ($1, 'Ana', 'a@prueba.test')`, [usuario]);
  await cliente.query(`insert into libreta values ($1, $1, 'Cuaderno', 1, 1, now(), now())`, [usuario]);
  await cliente.query(
    `insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
     values ($1, $1, $1, '', '', 1, 2, now(), now())`,
    [usuario],
  );
  await cliente.query(
    `insert into pista values
      ($1, $1, 'p-1', 'beat', 'audio/mpeg', 1000, 183457, 101.5, 3, 4, 310, 1, 3, now(), now(), null),
      ($1, $2, 'p-2', 'viejo', 'audio/mpeg', 2000, 1000, 90, 4, 4, 0, 2, 4, now(), now(), now())`,
    [usuario, eliminada],
  );
  await cliente.query(
    `insert into toma values
      ($1, $1, $1, $1, 't-1', 'toma', 'audio/wav', 3000, 1500, 1, 5, now(), now()),
      ($1, $2, $1, null, 't-2', 'otra', 'audio/wav', 4000, 2500, 1, 6, now(), now())`,
    [usuario, sola],
  );

  await migrate(bd, { migrationsFolder: MIGRACIONES });
  const archivos = await bd.select().from(esquema.archivo);
  const porClave = new Map(archivos.map((fila) => [fila.clave, fila]));
  expect([...porClave.keys()].sort()).toEqual(['p-1', 'p-2', 't-1', 't-2']);
  expect(porClave.get('p-1')).toMatchObject({
    clase: 'pista',
    nombre: 'beat',
    tamanoBytes: 1000,
    venceEn: null,
    borrarDesde: null,
  });
  expect(porClave.get('p-2')?.borrarDesde).toBeInstanceOf(Date);

  const pistas = await bd.select().from(esquema.pista).orderBy(esquema.pista.cambio);
  expect(pistas).toMatchObject([
    {
      archivoId: porClave.get('p-1')?.id,
      duracionSegundos: 183.457,
      bpm: 101.5,
      primerTiempoSegundos: 0.31,
    },
    { archivoId: null },
  ]);
  const tomas = await bd.select().from(esquema.toma).orderBy(esquema.toma.cambio);
  expect(tomas).toMatchObject([
    {
      archivoId: porClave.get('t-1')?.id,
      duracionSegundos: 1.5,
      beatNombre: 'beat',
      beatDuracion: 183.457,
      bpm: 101.5,
      compasPulsos: 3,
    },
    { archivoId: porClave.get('t-2')?.id, beatNombre: null, bpm: 90, velocidad: 1 },
  ]);
  await cliente.close();
});
