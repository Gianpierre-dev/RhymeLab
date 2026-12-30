import { esquemaRespuestaDeRimas, type ParametrosDeRimas } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leerDatosIngles } from '../../datos/src/archivos';
import { leerAfijos } from '../../datos/src/lexico-espanol';
import {
  escribirCsv,
  filasDelEspanol,
  filasDelIngles,
  type FilaDeRima,
} from '../../datos/src/palabras-con-rima';
import { calcularClavesDeRima, crearDiccionarioCompacto } from '../../motor/src/index';
import { limiteIntentos, palabraRima } from '../src/bd/esquema';
import { cargarPalabras } from '../src/rimas/carga';
import { buscarSugerencias, consultaDeSugerencias } from '../src/rimas/consulta';
import { crearEntorno, MINUTO, type Entorno, type UsuarioDePrueba } from './ayudas';

const PRESUPUESTO_MS = 50;
const CONSULTAS_MEDIDAS = 200;
const ESPANOL = `0
frágil/S
ágil/S
móvil/S
débil/S
casi
viaje/S
corazón
canción
`;

const DATOS_INGLES = leerDatosIngles();
const diccionarioIngles = crearDiccionarioCompacto(DATOS_INGLES);
/** Todo el inglés (unas 124 000 filas) y unas pocas palabras del español. */
const FILAS: readonly FilaDeRima[] = [
  ...filasDelEspanol(ESPANOL, leerAfijos('SFX S 0 s [aeiou]\nSFX S 0 es [lr]')),
  ...filasDelIngles(DATOS_INGLES),
];

let entorno: Entorno;
let ana: UsuarioDePrueba;

beforeAll(async () => {
  entorno = await crearEntorno();
  await cargarPalabras(entorno.bd, escribirCsv(FILAS).split('\n'));
  ana = await entorno.registrar();
}, 60_000);
afterAll(() => entorno.cerrar());

function clavesDe(palabra: string) {
  const claves = calcularClavesDeRima(palabra, { diccionarioIngles });
  if (claves === null) throw new Error(`«${palabra}» no tiene claves`);
  return claves;
}

function rutaDe(parametros: Record<string, string>): string {
  return `/api/rimas?${new URLSearchParams(parametros).toString()}`;
}

async function pedirRimas(parametros: ParametrosDeRimas) {
  const respuesta = await ana.pedir(rutaDe(parametros));
  expect(respuesta.status).toBe(200);
  return v.parse(esquemaRespuestaDeRimas, await respuesta.json()).sugerencias;
}

function consonantesDe(palabra: string, otros: Partial<ParametrosDeRimas> = {}) {
  return pedirRimas({ clave: clavesDe(palabra).claveConsonante, tipo: 'consonante', ...otros });
}

describe('casos de referencia', () => {
  it('la clave de «frágil» devuelve «ágil»', async () => {
    const sugerencias = await consonantesDe('frágil', { excluir: 'frágil', idioma: 'espanol' });
    expect(sugerencias).toEqual([
      { palabra: 'ágil', idioma: 'espanol', silabas: 2, claveConsonante: 'A-i:ajil' },
    ]);
  });

  it('la clave de «flow» devuelve «show»', async () => {
    const sugerencias = await consonantesDe('flow', { limite: '100', excluir: 'flow' });
    expect(sugerencias).toContainEqual({
      ...{ palabra: 'show', idioma: 'ingles', silabas: 1, claveConsonante: 'O:ou' },
    });
    expect(sugerencias.filter(({ claveConsonante }) => claveConsonante !== 'O:ou')).toEqual([]);
  });
});

describe('filtros', () => {
  it('la rima asonante compara solo las vocales, y la consonante también las consonantes', async () => {
    const { claveAsonante } = clavesDe('frágil');
    const parametros = { clave: claveAsonante, tipo: 'asonante', idioma: 'espanol' } as const;
    const asonantes = (await pedirRimas(parametros)).map(({ palabra }) => palabra);
    expect(asonantes.sort()).toEqual(['casi', 'frágil', 'ágil'].sort());
    const consonantes = (await consonantesDe('frágil', { idioma: 'espanol' })).map(
      ({ palabra }) => palabra,
    );
    expect(consonantes.sort()).toEqual(['frágil', 'ágil'].sort());
  });

  it('por idioma', async () => {
    const { claveAsonante: clave } = clavesDe('corazón');
    for (const idioma of ['espanol', 'ingles'] as const) {
      const sugerencias = await pedirRimas({ clave, tipo: 'asonante', idioma });
      expect(new Set(sugerencias.map((sugerencia) => sugerencia.idioma))).toEqual(
        new Set([idioma]),
      );
    }
  });

  it('por cantidad de sílabas', async () => {
    const sugerencias = await consonantesDe('flow', { silabas: '2' });
    expect(sugerencias.length).toBeGreaterThan(0);
    expect(sugerencias.every(({ silabas }) => silabas === 2)).toBe(true);
  });

  it('excluye la palabra consultada aunque llegue con otra escritura', async () => {
    const excluir = 'FRÁGIL'.normalize('NFD');
    const sugerencias = await consonantesDe('frágil', { excluir, idioma: 'espanol' });
    expect(sugerencias.map(({ palabra }) => palabra)).toEqual(['ágil']);
  });
});

describe('orden y límite', () => {
  it('de la más a la menos usual, y por orden alfabético en los empates', async () => {
    const { claveConsonante } = clavesDe('flow');
    const esperadas = FILAS.filter((fila) => fila.claveConsonante === claveConsonante)
      .sort(
        (a, b) => b.frecuencia - a.frecuencia || (a.palabra < b.palabra ? -1 : 1),
      )
      .slice(0, 60);
    const sugerencias = await consonantesDe('flow', { limite: '60' });
    const frecuencias = new Map(FILAS.map((fila) => [fila.palabra, fila.frecuencia]));
    expect(sugerencias.map(({ palabra }) => frecuencias.get(palabra))).toEqual(
      esperadas.map(({ frecuencia }) => frecuencia),
    );
    expect(await consonantesDe('flow', { limite: '60' })).toEqual(sugerencias);
    // Un límite menor da el comienzo de la misma lista.
    expect(await consonantesDe('flow', { limite: '7' })).toEqual(sugerencias.slice(0, 7));
  });

  it('sin límite indicado devuelve 40', async () => {
    expect(await consonantesDe('flow')).toHaveLength(40);
  });

  it.each([
    ['un límite mayor que el tope', { limite: '101' }],
    ['un límite de cero', { limite: '0' }],
    ['un tipo desconocido', { tipo: 'libre' }],
    ['un idioma desconocido', { idioma: 'frances' }],
    ['sílabas que no son un número', { silabas: 'dos' }],
    ['una clave vacía', { clave: '' }],
    ['una clave demasiado larga', { clave: 'a'.repeat(301) }],
    ['un carácter nulo', { clave: 'A\0' }],
    ['un parámetro desconocido', { desde: '100' }],
  ])('rechaza %s', async (_caso, cambios) => {
    const respuesta = await ana.pedir(rutaDe({ clave: 'O:ou', tipo: 'consonante', ...cambios }));
    expect(respuesta.status).toBe(400);
  });

  it('una clave sin coincidencias, o con código SQL, devuelve una lista vacía', async () => {
    for (const clave of ['Z:zz', "' or 1=1 --"]) {
      expect(await pedirRimas({ clave, tipo: 'consonante' })).toEqual([]);
    }
  });
});

describe('acceso', () => {
  const ruta = rutaDe({ clave: 'O:ou', tipo: 'consonante' });

  it('sin sesión responde 401', async () => {
    expect((await entorno.pedir(ruta)).status).toBe(401);
  });

  it('solo se consulta: escribir desde otro origen responde 403 y desde la app 404', async () => {
    const ajeno = { metodo: 'POST', cabeceras: { origin: 'https://ajeno.test' } };
    expect((await ana.pedir('/api/rimas', ajeno)).status).toBe(403);
    expect((await ana.pedir('/api/rimas', { metodo: 'POST' })).status).toBe(404);
  });

  it('cada usuario tiene un tope de consultas, que se libera al pasar la ventana', async () => {
    const beto = await entorno.registrar('Beto');
    const estados: number[] = [];
    for (let i = 0; i < 201; i += 1) estados.push((await beto.pedir(ruta)).status);
    expect(estados.slice(0, 200)).toEqual(Array(200).fill(200));
    expect(estados[200]).toBe(429);
    expect((await ana.pedir(ruta)).status).toBe(200);

    entorno.reloj.avanzar(6 * MINUTO);
    expect((await beto.pedir(ruta)).status).toBe(200);
    const claves = (await entorno.bd.select().from(limiteIntentos)).map(({ clave }) => clave);
    expect(claves).toContain(`rimas:usuario:${beto.id}`);
  });
});

describe('carga', () => {
  const CABECERA = 'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia';

  it('guarda todas las filas del archivo', async () => {
    expect(await entorno.bd.$count(palabraRima)).toBe(FILAS.length);
  });

  it.each([
    ['sin la cabecera', ['sol,espanol,1,O:ol,O,1']],
    ['sin palabras', [CABECERA, '']],
    ['con una línea cortada', [CABECERA, 'sol,espanol,1,O:ol,O,1', 'gol,espanol']],
    ['con un idioma desconocido', [CABECERA, 'sol,frances,1,O:ol,O,1']],
  ])('un archivo %s se rechaza y conserva lo que había', async (_caso, lineas) => {
    await expect(cargarPalabras(entorno.bd, lineas)).rejects.toThrow();
    expect(await entorno.bd.$count(palabraRima)).toBe(FILAS.length);
  });

  it('volver a cargar reemplaza las palabras, sin duplicarlas', async () => {
    const otro = await crearEntorno();
    await cargarPalabras(otro.bd, [CABECERA, 'sol,espanol,1,O:ol,O,1', 'gol,espanol,1,O:ol,O,1']);
    expect(await cargarPalabras(otro.bd, [CABECERA, 'sol,espanol,1,O:ol,O,2'])).toBe(1);
    expect(await otro.bd.select({ palabra: palabraRima.palabra }).from(palabraRima)).toEqual([
      { palabra: 'sol' },
    ]);
    await otro.cerrar();
  });
});

describe('rendimiento', () => {
  it.each([
    ['consonante', 'O:ou', 'palabra_rima_consonante_idx'],
    ['asonante', 'A-i', 'palabra_rima_asonante_idx'],
  ] as const)('la consulta %s usa su índice, sin ordenar', async (tipo, clave, indice) => {
    const consulta = consultaDeSugerencias(entorno.bd, {
      clave,
      tipo,
      idioma: 'ingles',
      silabas: 2,
      excluir: 'flow',
      limite: 40,
    });
    const { rows } = (await entorno.bd.execute(sql`explain ${consulta}`)) as unknown as {
      rows: Record<string, string>[];
    };
    const plan = rows.flatMap((fila) => Object.values(fila)).join('\n');
    expect(plan).toContain(indice);
    expect(plan).not.toMatch(/Sort|Seq Scan/);
  });

  it(`la mediana de ${CONSULTAS_MEDIDAS} consultas está por debajo de ${PRESUPUESTO_MS} ms`, async () => {
    const paso = Math.floor(FILAS.length / CONSULTAS_MEDIDAS);
    const tiempos: number[] = [];
    for (let i = 0; i < CONSULTAS_MEDIDAS; i += 1) {
      const fila = FILAS[i * paso];
      if (fila === undefined) throw new Error('Faltan filas para medir');
      const tipo = i % 2 === 0 ? 'consonante' : 'asonante';
      const clave = tipo === 'consonante' ? fila.claveConsonante : fila.claveAsonante;
      const silabas = i % 3 === 0 ? undefined : fila.silabas;
      const inicio = performance.now();
      await buscarSugerencias(entorno.bd, {
        ...{ clave, tipo, silabas, idioma: undefined },
        ...{ excluir: fila.palabra, limite: 100 },
      });
      tiempos.push(performance.now() - inicio);
    }
    tiempos.sort((a, b) => a - b);
    expect(tiempos[Math.floor(tiempos.length / 2)]).toBeLessThan(PRESUPUESTO_MS);
  });
});
