import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { consultaDeLetras } from '../../src/bd/consulta-de-letras';
import * as esquema from '../../src/bd/esquema';
import { normalizar } from '../../src/busqueda/normalizar';
import { leerLetraCompartida } from '../../src/compartir/lectura-publica';
import { resumirToken } from '../../src/compartir/token';

const MIGRACIONES = fileURLToPath(new URL('../../migraciones', import.meta.url));
const TOKEN_ANTIGUO = 'token-antiguo-en-claro';

/** Copia de las migraciones que termina en la 0002, como antes de este cambio. */
let anteriores: string;
beforeAll(() => {
  anteriores = mkdtempSync(join(tmpdir(), 'rhymelab-migraciones-'));
  cpSync(MIGRACIONES, anteriores, { recursive: true });
  const ruta = join(anteriores, 'meta', '_journal.json');
  const diario = JSON.parse(readFileSync(ruta, 'utf8')) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx <= 2);
  writeFileSync(ruta, JSON.stringify({ ...diario, entries }));
});
afterAll(() => rmSync(anteriores, { recursive: true, force: true }));

let cliente: PGlite;
let bd: ReturnType<typeof abrir>;
const id = randomUUID();
const abrir = (base: PGlite) => drizzle({ client: base, schema: esquema });
const contar = async (tabla: string) =>
  (await cliente.query<{ n: number }>(`select count(*)::int as n from ${tabla}`)).rows[0]?.n;

beforeEach(async () => {
  cliente = await PGlite.create();
  bd = abrir(cliente);
  await migrate(bd, { migrationsFolder: anteriores });
  await cliente.query(`insert into usuario (id, nombre, email) values ($1, 'Ana', 'ana@prueba.test')`, [id]);
  await cliente.query(`insert into libreta values ($1, $1, 'Cuaderno', 1, 1, now(), now())`, [id]);
  const texto = `corazón compuesta, ${'camión'.normalize('NFD')} descompuesta`;
  await cliente.query(
    `insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
     values ($1, $1, $1, 'Tema', $2, 2, 2, now(), now())`,
    [id, texto],
  );
  await cliente.query(
    `insert into letra_version values ($1, $1, 1, 'Tema', 'uno', now()), ($1, $1, 2, 'Tema', 'dos', now())`,
    [id],
  );
  await cliente.query(
    `insert into enlace_compartido (usuario_id, id, letra_id, token, creado_en) values ($1, $1, $1, $2, now())`,
    [id, TOKEN_ANTIGUO],
  );
});
afterEach(() => cliente.close());

const insertarSesion = () =>
  cliente.query(
    `insert into sesion_entrenamiento (usuario_id, id, modo, iniciada_en, duracion_segundos, version, cambio, creado_en, actualizado_en)
     values ($1, $1, 'palabras', now(), 60, 1, 3, now(), now())`,
    [id],
  );

describe('migrar una base con datos anteriores', () => {
  it('sin sesiones de entrenamiento: conserva letras, versiones y enlaces, e indexa la letra', async () => {
    await migrate(bd, { migrationsFolder: MIGRACIONES });
    expect([await contar('letra'), await contar('letra_version'), await contar('enlace_compartido')]).toEqual([1, 2, 1]);
    const buscar = (texto: string) =>
      consultaDeLetras(bd, id, { terminos: normalizar(texto), desde: 0, limite: 5 });
    expect(await buscar('corazon')).toHaveLength(1);
  });

  it('también indexa el texto con tildes descompuestas', async () => {
    await migrate(bd, { migrationsFolder: MIGRACIONES });
    expect(await consultaDeLetras(bd, id, { terminos: normalizar('camión'), desde: 0, limite: 5 })).toHaveLength(1);
  });

  it('los enlaces anteriores siguen abriendo, y de su token solo queda el resumen', async () => {
    // Con varios, los resúmenes incluyen los signos que cambian de base64 a base64url.
    const otros = Array.from({ length: 50 }, (_, i) => `otro-token-ñ-${i}`);
    for (const token of otros) {
      await cliente.query(
        `insert into enlace_compartido (usuario_id, id, letra_id, token, creado_en) values ($1, $2, $1, $3, now())`,
        [id, randomUUID(), token],
      );
    }
    await migrate(bd, { migrationsFolder: MIGRACIONES });
    const tokens = [TOKEN_ANTIGUO, ...otros];
    const filas = await bd.select().from(esquema.enlaceCompartido);
    expect(filas.map(({ resumenToken }) => resumenToken).sort()).toEqual(tokens.map(resumirToken).sort());
    expect(filas.map(({ resumenToken }) => resumenToken).join('')).toMatch(/-.*_|_.*-/);
    for (const token of tokens) {
      expect(await leerLetraCompartida(bd, token, new Date()), token).toMatchObject({ titulo: 'Tema' });
    }
  });

  it('las sesiones anteriores se conservan, con un intervalo inicial y su fin calculado', async () => {
    await insertarSesion();
    await migrate(bd, { migrationsFolder: MIGRACIONES });
    const [sesion, ...otras] = await bd.select().from(esquema.sesionEntrenamiento);
    expect(otras).toEqual([]);
    expect(sesion).toMatchObject({ duracionSegundos: 60, intervaloUnidad: 'compases', intervaloCada: 4 });
    expect(Number(sesion?.finalizadaEn) - Number(sesion?.iniciadaEn)).toBe(60_000);
  });
});
