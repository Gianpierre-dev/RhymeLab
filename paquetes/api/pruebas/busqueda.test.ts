import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { esquemaRespuestaDeBusqueda, LIMITES } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { consultaDeLetras } from '../src/bd/consulta-de-letras';
import { crearFragmento } from '../src/busqueda/fragmento';
import { normalizar } from '../src/busqueda/normalizar';
import { crearEntorno, MINUTO, type Entorno, type UsuarioDePrueba } from './ayudas';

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

const pedir = (parametros: Record<string, string>) =>
  ana.pedir(`/api/busqueda?${new URLSearchParams(parametros).toString()}`);

async function buscar(texto: string, otros: Record<string, string> = {}) {
  const respuesta = await pedir({ texto, ...otros });
  expect(respuesta.status).toBe(200);
  return v.parse(esquemaRespuestaDeBusqueda, await respuesta.json());
}

const idsDe = async (texto: string) => (await buscar(texto)).resultados.map(({ id }) => id);
const crear = (titulo: string, texto: string) => ana.crearLetra({ libretaId, titulo, texto });

describe('qué encuentra', () => {
  it('busca en el título y en el texto', async () => {
    const porTitulo = await crear('Marea alta', 'nada');
    const porTexto = await crear('Otra', 'sube la marea');
    await crear('Ninguna', 'de las dos');
    expect((await idsDe('marea')).sort()).toEqual([porTitulo, porTexto].sort());
  });

  it('no distingue tildes ni mayúsculas, en español y en inglés, pero sí la ñ', async () => {
    const id = await crear('', 'El CORAZÓN frágil, my Flow del ÑANDÚ y otro año');
    for (const texto of ['corazon', 'Corazón', 'FRAGIL', 'flow', 'ñandu', 'Ñandú', 'año']) {
      expect(await idsDe(texto), texto).toEqual([id]);
    }
    expect(await idsDe('corazón'.normalize('NFD'))).toEqual([id]);
    expect(await idsDe('ano')).toEqual([]);
  });

  it('exige todas las palabras', async () => {
    const id = await crear('', 'noche de luna');
    await crear('', 'noche de lluvia');
    expect(await idsDe('luna noche')).toEqual([id]);
  });

  it('no encuentra letras eliminadas ni el texto que ya no tienen', async () => {
    const id = await crear('', 'efímero');
    expect(await idsDe('efimero')).toEqual([id]);
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    expect(await idsDe('efimero')).toEqual([]);
  });

  it('trata los operadores y las comillas como texto', async () => {
    const id = await crear('', 'sol y sombra');
    await crear('', 'solo');
    const consultas = ['sol & sombra', 'sol | nada', "sol'); drop table letra; --", '!sol', 'so:*', '%', '\\'];
    const encontradas = [];
    for (const texto of consultas) encontradas.push(await idsDe(texto));
    expect(encontradas).toEqual([[id], [], [], [id], [], [], []]);
    expect(await idsDe('sol')).toEqual([id]);
    expect(await idsDe('-sol')).toEqual([id]);
    expect(await idsDe('"sombra sol"')).toEqual([id]);
    expect(await idsDe('sol or nada')).toEqual([]);
  });
});

describe('orden y páginas', () => {
  it('primero lo más relevante: el título pesa más que el texto', async () => {
    const enTexto = await crear('', 'fuego una vez entre muchas otras palabras');
    const enTitulo = await crear('Fuego', 'otra cosa');
    expect(await idsDe('fuego')).toEqual([enTitulo, enTexto]);
  });

  it('las páginas no repiten ni saltan, y a igual relevancia va la más reciente', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      ids.unshift(await crear('', 'ritmo'));
      entorno.reloj.avanzar(MINUTO);
    }
    const paginas = [];
    for (const desde of ['0', '2', '4']) paginas.push(await buscar('ritmo', { desde, limite: '2' }));
    expect(paginas.flatMap(({ resultados }) => resultados.map(({ id }) => id))).toEqual(ids);
    expect(paginas.map(({ hayMas }) => hayMas)).toEqual([true, true, false]);
  });

  it.each([
    [{}],
    [{ texto: '' }],
    [{ texto: '   ' }],
    [{ texto: 'a'.repeat(LIMITES.textoDeBusqueda + 1) }],
    [{ texto: 'a\0' }],
    [{ texto: 'a', limite: '0' }],
    [{ texto: 'a', limite: String(LIMITES.resultadosPorPagina + 1) }],
    [{ texto: 'a', desde: String(LIMITES.resultadosSalteados + 1) }],
    [{ texto: 'a', desde: '-1' }],
    [{ texto: 'a', usuario: 'otro' }],
  ])('rechaza %j', async (parametros) => {
    expect((await pedir(parametros)).status).toBe(400);
  });

  async function crearMuchas(): Promise<void> {
    await entorno.bd.execute(sql`
      insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), ${libretaId}, 'letra ' || n, 'palabra' || n || ' comun', 1, -n, now(), now()
      from generate_series(1, 3000) n`);
    await entorno.bd.execute(sql`
      insert into letra_busqueda (usuario_id, letra_id, palabras)
      select usuario_id, id, to_tsvector('simple', texto) from letra where cambio < 0 and usuario_id = ${ana.id}`);
  }

  it('no ofrece una página que después rechazaría', async () => {
    await crearMuchas();
    const tope = LIMITES.resultadosSalteados;
    expect((await buscar('comun', { desde: String(tope - 20) })).hayMas).toBe(true);
    expect((await buscar('comun', { desde: String(tope - 19) })).hayMas).toBe(false);
  });

  it('usa el índice de texto', async () => {
    await crearMuchas();
    // Pasa al índice las filas recién insertadas, como hace solo el servidor cada tanto.
    await entorno.bd.execute(sql`vacuum analyze letra`);
    await entorno.bd.execute(sql`vacuum analyze letra_busqueda`);
    const consulta = consultaDeLetras(entorno.bd, ana.id, { terminos: 'palabra77', desde: 0, limite: 20 });
    const { rows } = await entorno.bd.execute<{ 'QUERY PLAN': string }>(sql`explain ${consulta}`);
    const plan = rows.map((fila) => fila['QUERY PLAN']).join('\n');
    expect(plan, plan).toContain('letra_busqueda_palabras_idx');
    expect(await consulta).toMatchObject([{ titulo: 'letra 77' }]);
  });

  it('tiene un límite de uso por usuario', async () => {
    const beto = await entorno.registrar();
    let estado = 200;
    for (let i = 0; i < 301; i += 1) estado = (await beto.pedir('/api/busqueda?texto=a')).status;
    expect(estado).toBe(429);
    expect((await pedir({ texto: 'a' })).status).toBe(200);
  });
});

describe('fragmento', () => {
  const unir = (trozos: { texto: string }[]) => trozos.map(({ texto }) => texto).join('');
  const resaltados = (trozos: { texto: string; resaltado: boolean }[]) =>
    trozos.filter(({ resaltado }) => resaltado).map(({ texto }) => texto);

  it('la búsqueda devuelve el fragmento con el texto original', async () => {
    await crear('', `${'relleno '.repeat(100)}<b>mi CORAZÓN</b> late${' relleno'.repeat(100)}`);
    const [resultado] = (await buscar('corazon')).resultados;
    const fragmento = resultado?.fragmento ?? [];
    expect(resaltados(fragmento)).toEqual(['CORAZÓN']);
    expect(unir(fragmento)).toContain('<b>mi CORAZÓN</b> late');
    expect(unir(fragmento).length).toBeLessThan(250);
  });

  it('resalta todas las palabras buscadas, y solo completas', () => {
    const trozos = crearFragmento('sol y luna, solo luna', 'luna sol');
    expect(resaltados(trozos)).toEqual(['sol', 'luna', 'luna']);
    expect(unir(trozos)).toBe('sol y luna, solo luna');
  });

  it('sin coincidencias en el texto muestra su comienzo', () => {
    const texto = `inicio ${'a'.repeat(1_000)}`;
    const trozos = crearFragmento(texto, 'título');
    expect(resaltados(trozos)).toEqual([]);
    expect(texto.startsWith(unir(trozos))).toBe(true);
    expect(unir(trozos).length).toBeLessThan(250);
    expect(crearFragmento('', 'título')).toEqual([]);
  });

  it('no parte un emoji por la mitad', () => {
    for (let i = 0; i < 4; i += 1) {
      const [emojis, guiones] = ['🎤'.repeat(200), '-'.repeat(i)];
      const trozos = crearFragmento(`${emojis}${guiones}sol${guiones}${emojis}`, 'sol');
      expect(unir(trozos)).not.toMatch(/\p{Surrogate}/u);
    }
  });
});

it('la migración indexa las letras que ya existían, con las mismas equivalencias', async () => {
  const cliente = await PGlite.create();
  const migrar = (nombre: string) =>
    cliente.exec(readFileSync(new URL(`../migraciones/${nombre}.sql`, import.meta.url), 'utf8'));
  for (const previa of ['0000_modelo_inicial', '0001_huella_del_cambio', '0002_palabra_rima']) {
    await migrar(previa);
  }
  const texto = 'ÁÀÂÄÃáàâäã ÉÈÊËéèêë ÍÌÎÏíìîï ÓÒÔÖÕóòôöõ ÚÙÛÜúùûü ÇçÑñ';
  // Cada signo, pegado a dos palabras propias que solo se encuentran si las separa.
  const signos = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i))
    .filter((signo) => /[^\w ]|_/.test(signo))
    .map((signo, i) => `izq${i}a${signo}der${i}a`);
  expect(signos).toHaveLength(32);
  const id = randomUUID();
  await cliente.exec(`
    insert into usuario (id, nombre, email) values ('${id}', '', '');
    insert into libreta values ('${id}', '${id}', '', 1, 1, now(), now());
    insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
      values ('${id}', '${id}', '${id}', 'Título', '', 1, 2, now(), now());`);
  await cliente.query('update letra set texto = $1', [`${texto} ${signos.join(' ')}`]);
  await migrar('0003_historial_y_enlaces');
  const { rows } = await cliente.query(
    `select palabras @@ plainto_tsquery('simple', $1) as encontrada from letra_busqueda`,
    [`${normalizar(`${texto} titulo`)} ${signos.map((_, i) => `izq${i}a der${i}a`).join(' ')}`],
  );
  await cliente.close();
  expect(rows).toEqual([{ encontrada: true }]);
});

it('guarda sin fallar una letra con una palabra larguísima', async () => {
  const id = randomUUID();
  const datos = {
    ...{ libretaId, titulo: '', texto: 'ñ'.repeat(50_000), copiaDe: null },
    ...{ rimasManuales: [], acentosForzados: [] },
  };
  expect(await ana.enviar('letras', { id, versionConocida: 0, datos })).toMatchObject({
    estado: 'aplicado',
  });
});
