import { randomUUID } from 'node:crypto';
import {
  CUOTAS,
  ESQUEMAS_DE_RECURSO,
  LIMITES,
  type DatosDeLetra,
  type RespuestaDeEnvio,
} from '@rhymelab/contratos';
import { and, eq, isNull, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ajusteUsuario, letra, letraVersion, libreta } from '../src/bd/esquema';
import {
  AJUSTE_DE_PRUEBA,
  crearEntorno,
  ID_DE_AJUSTES,
  letraDePrueba,
  libretaDePrueba,
  MINUTO,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

const MB = 1024 * 1024;
/** Lo que ocupan los corchetes y el cursor alrededor de los registros. */
const ENVOLTURA = 1024;

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});

const pesoDe = (valor: unknown) => Buffer.byteLength(JSON.stringify(valor));

/** 150 KB en UTF-8: el texto más pesado que admite la cuota. */
const TEXTO_PESADO = '語'.repeat(CUOTAS.caracteresPorLetra);

async function crearLetras(cantidad: number, libretaId: string, texto: string): Promise<string[]> {
  const ids = Array.from({ length: cantidad }, () => randomUUID());
  for (const id of ids) {
    await ana.enviar('letras', { id, versionConocida: 0, datos: letraDePrueba(libretaId, { texto }) });
  }
  return ids;
}

describe('peso de una traída', () => {
  it('corta la página al llegar a 1 MB y el cursor no se salta nada', async () => {
    const ids = await crearLetras(10, await ana.crearLibreta(), TEXTO_PESADO);
    const recibidos: string[] = [];
    let cursor = 0;
    let hayMas = true;
    let paginas = 0;
    while (hayMas && paginas < 20) {
      const pagina = await ana.traer('letras', `?desde=${cursor}`);
      expect(pesoDe(pagina)).toBeLessThanOrEqual(MB + ENVOLTURA);
      expect(pagina.registros.length).toBeGreaterThan(0);
      recibidos.push(...pagina.registros.map(({ id }) => id));
      ({ cursor, hayMas } = pagina);
      paginas += 1;
    }
    expect(recibidos).toEqual(ids);
    expect(paginas).toBe(2);
  });

  it('un registro que pesa más que el presupuesto llega solo, y la traída avanza', async () => {
    // Los caracteres de control ocupan seis bytes en JSON: es el peor caso del contrato.
    const pesado = '\u0001';
    const datos = {
      nombre: 'Enorme',
      pronunciaciones: Array.from({ length: LIMITES.palabrasPorLibreta }, (_, i) => ({
        palabra: String(i).padEnd(60, pesado),
        silabas: Array.from({ length: LIMITES.silabasPorPalabra }, () => ({
          fonemas: `a${pesado.repeat(19)}`,
          nucleo: 'a' as const,
          tonica: false,
          letras: 60,
        })),
      })),
    };
    expect(pesoDe(datos)).toBeGreaterThan(MB);
    const enorme = randomUUID();
    const chica = randomUUID();
    await ana.enviar('libretas', { id: enorme, versionConocida: 0, datos });
    await ana.enviar('libretas', { id: chica, versionConocida: 0, datos: libretaDePrueba() });

    const primera = await ana.traer('libretas');
    expect(primera).toMatchObject({ registros: [{ id: enorme, datos }], hayMas: true });
    expect(primera.registros).toHaveLength(1);
    const segunda = await ana.traer('libretas', `?desde=${primera.cursor}`);
    expect(segunda).toMatchObject({ registros: [{ id: chica }], hayMas: false });
  });

  it('muchos registros pequeños caben en una página completa', async () => {
    const ids = await crearLetras(23, await ana.crearLibreta(), 'verso');
    const pagina = await ana.traer('letras', '?limite=23');
    expect(pagina.registros.map(({ id }) => id)).toEqual(ids);
    expect(pagina.hayMas).toBe(false);
    const recortada = await ana.traer('letras', '?limite=22');
    expect(recortada.registros).toHaveLength(22);
    expect(recortada.hayMas).toBe(true);
  });
});

describe('peso de la respuesta a un envío', () => {
  it('pasado 1 MB informa los conflictos con su versión y sin sus datos', async () => {
    const libretaId = await ana.crearLibreta();
    const ids = await crearLetras(10, libretaId, TEXTO_PESADO);
    const cambios = ids.map((id) => ({
      idCambio: randomUUID(),
      id,
      versionConocida: 0,
      eliminado: false,
      datos: letraDePrueba(libretaId, { texto: `copia de ${id}` }),
    }));
    const respuesta = await ana.enviarCrudo('letras', { cambios });
    expect(respuesta.status).toBe(200);
    const cuerpo: unknown = await respuesta.json();
    expect(pesoDe(cuerpo)).toBeLessThan(1.25 * MB);
    expect(v.is(ESQUEMAS_DE_RECURSO.letras.respuestaDeEnvio, cuerpo)).toBe(true);

    const { resultados } = cuerpo as RespuestaDeEnvio<DatosDeLetra>;
    expect(resultados.map(({ estado }) => estado)).toEqual(Array(10).fill('copia_en_conflicto'));
    expect(resultados[0]).toMatchObject({ actual: { version: 1, datos: { texto: TEXTO_PESADO } } });
    const ultimo = resultados.at(-1);
    if (ultimo?.estado !== 'copia_en_conflicto') throw new Error('Se esperaba una copia');
    expect(ultimo.actual).toEqual({
      id: ids[9],
      version: 1,
      actualizadoEn: expect.any(String) as string,
      eliminado: false,
      datosOmitidos: true,
    });

    // Nada se perdió: la copia se guardó y el cliente puede pedirla.
    const copia = await ana.pedir(`/api/sincronizacion/letras/${ultimo.copia.id}`);
    expect(await copia.json()).toMatchObject({
      version: ultimo.copia.version,
      datos: { texto: `copia de ${ids[9]}`, copiaDe: ids[9] },
    });
  });
});

describe('cuota por usuario', () => {
  const nueva = (datos: DatosDeLetra) => ({ id: randomUUID(), versionConocida: 0, datos });
  const CUOTA_EXCEDIDA = { estado: 'rechazado', motivo: 'cuota_excedida' };

  /** Llena la base directamente: hacerlo por la API tardaría minutos. */
  async function llenarDeLetras(libretaId: string, cantidad: number, eliminadas = false) {
    await entorno.bd.execute(sql`
      insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en, eliminado_en)
      select ${ana.id}, gen_random_uuid(), ${libretaId}, '', '', 1, -n, now(), now(),
        ${eliminadas ? sql`now()` : sql`null`}
      from generate_series((select count(*) from letra) + 1, (select count(*) from letra) + ${cantidad}::int) n`);
  }

  it('letras: no pasa del máximo, tampoco con copias ni recuperando eliminadas', async () => {
    const libretaId = await ana.crearLibreta();
    const datos = letraDePrueba(libretaId);
    const eliminada = nueva(datos);
    await ana.enviar('letras', eliminada);
    await ana.enviar('letras', { id: eliminada.id, versionConocida: 1, eliminado: true });
    await llenarDeLetras(libretaId, CUOTAS.letras - 1);
    const ultima = nueva(datos);
    expect(await ana.enviar('letras', ultima)).toMatchObject({ estado: 'aplicado' });

    expect(await ana.enviar('letras', nueva(datos))).toMatchObject(CUOTA_EXCEDIDA);
    expect(await ana.enviar('letras', ultima)).toMatchObject(CUOTA_EXCEDIDA);
    const recuperada = { ...eliminada, versionConocida: 2 };
    expect(await ana.enviar('letras', recuperada)).toMatchObject(CUOTA_EXCEDIDA);
    const vigentes = and(eq(letra.usuarioId, ana.id), isNull(letra.eliminadoEn));
    expect(await entorno.bd.$count(letra, vigentes)).toBe(CUOTAS.letras);

    // Editar y eliminar siguen permitidos, y eliminar libera un lugar.
    expect(await ana.enviar('letras', { ...ultima, versionConocida: 1 })).toMatchObject({
      version: 2,
    });
    await ana.enviar('letras', { id: ultima.id, versionConocida: 2, eliminado: true });
    expect(await ana.enviar('letras', nueva(datos))).toMatchObject({ estado: 'aplicado' });

    // La cuota es de cada usuario.
    const beto = await entorno.registrar();
    const deBeto = nueva(letraDePrueba(await beto.crearLibreta()));
    expect(await beto.enviar('letras', deBeto)).toMatchObject({ estado: 'aplicado' });
  });

  it('crear y eliminar sin parar tampoco llena la base', async () => {
    const libretaId = await ana.crearLibreta();
    await llenarDeLetras(libretaId, CUOTAS.letrasConEliminadas, true);
    expect(await ana.enviar('letras', nueva(letraDePrueba(libretaId)))).toMatchObject(CUOTA_EXCEDIDA);
  });

  it('libretas: no pasa del máximo', async () => {
    await entorno.bd.execute(sql`
      insert into libreta (usuario_id, id, nombre, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), '', 1, -n, now(), now()
      from generate_series(1, ${CUOTAS.libretas - 1}::int) n`);
    await ana.crearLibreta();
    const datos = libretaDePrueba();
    const sobra = { id: randomUUID(), versionConocida: 0, datos };
    expect(await ana.enviar('libretas', sobra)).toMatchObject(CUOTA_EXCEDIDA);
    expect(await entorno.bd.$count(libreta, eq(libreta.usuarioId, ana.id))).toBe(CUOTAS.libretas);
  });

  it('versiones por letra: conserva las más recientes, también tras eliminar y recuperar', async () => {
    const libretaId = await ana.crearLibreta();
    const guardar = (id: string, versionConocida: number) =>
      ana.enviar('letras', { id, versionConocida, datos: letraDePrueba(libretaId) });
    const versionesDe = async (id: string) => {
      const filas = await entorno.bd
        .select({ version: letraVersion.version })
        .from(letraVersion)
        .where(eq(letraVersion.letraId, id))
        .orderBy(letraVersion.version);
      return filas.map(({ version }) => version);
    };
    const id = randomUUID();
    const vecina = randomUUID();
    await guardar(id, 0);
    await guardar(vecina, 0);
    // Un historial que ya pasaba del tope antes de que existiera.
    await entorno.bd.execute(sql`
      insert into letra_version (usuario_id, letra_id, version, titulo, texto, creado_en)
      select ${ana.id}, ${id}, n, '', '', now() from generate_series(2, 250) n`);
    await entorno.bd.update(letra).set({ version: 250 }).where(eq(letra.id, id));

    entorno.reloj.avanzar(10 * MINUTO);
    expect(await guardar(id, 250)).toMatchObject({ estado: 'aplicado', version: 251 });
    const { versionesPorLetra } = CUOTAS;
    const ultimas = Array.from({ length: versionesPorLetra }, (_, i) => 252 - versionesPorLetra + i);
    expect(await versionesDe(id)).toEqual(ultimas);

    await ana.enviar('letras', { id, versionConocida: 251, eliminado: true });
    expect(await versionesDe(id)).toEqual(ultimas);
    entorno.reloj.avanzar(10 * MINUTO);
    await guardar(id, 252);
    expect(await versionesDe(id)).toEqual([...ultimas.slice(1), 253]);
    expect(await versionesDe(vecina)).toEqual([1]);
  });

  it('ajustes: una sola fila por usuario, en la petición y en la base', async () => {
    const datos = AJUSTE_DE_PRUEBA;
    await ana.enviar('ajustes', { id: ID_DE_AJUSTES, versionConocida: 0, datos });
    const otro = { idCambio: randomUUID(), id: randomUUID(), versionConocida: 0, eliminado: false };
    const respuesta = await ana.enviarCrudo('ajustes', { cambios: [{ ...otro, datos }] });
    expect(respuesta.status).toBe(400);

    // Aunque la validación faltara, la base no admite la segunda fila.
    const ahora = new Date();
    const insercion = entorno.bd.insert(ajusteUsuario).values({
      usuarioId: ana.id,
      id: otro.id,
      perfil: 'latino',
      tolerancia: 'estricta',
      version: 1,
      cambio: 999,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    await expect(insercion).rejects.toMatchObject({
      cause: { code: '23505', constraint: 'ajuste_usuario_unico' },
    });
    const filas = await entorno.bd
      .select()
      .from(ajusteUsuario)
      .where(eq(ajusteUsuario.usuarioId, ana.id));
    expect(filas).toMatchObject([{ id: ID_DE_AJUSTES, version: 1 }]);
  });

  it('caracteres por letra: ni al crear, ni al editar, ni en una copia', async () => {
    const libretaId = await ana.crearLibreta();
    const conTexto = (largo: number) => letraDePrueba(libretaId, { texto: 'a'.repeat(largo) });
    const { caracteresPorLetra } = CUOTAS;
    const justa = nueva(conTexto(caracteresPorLetra));
    expect(await ana.enviar('letras', justa)).toMatchObject({ estado: 'aplicado' });
    const antes = await ana.traer('letras');
    const datos = conTexto(caracteresPorLetra + 1);
    for (const intento of [nueva(datos), { ...justa, versionConocida: 1, datos }, { ...justa, datos }]) {
      expect(await ana.enviar('letras', intento)).toMatchObject(CUOTA_EXCEDIDA);
    }
    expect(await ana.traer('letras')).toEqual(antes);
  });
});
