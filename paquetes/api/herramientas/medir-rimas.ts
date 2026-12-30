/**
 * Mide la consulta de sugerencias con la tabla completa, en PGlite y sin abrir puertos.
 * Necesita el archivo de `pnpm generar:rimas`.
 */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { ConsultaDeRimas } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import { crearEntorno } from '../pruebas/ayudas';
import { palabraRima } from '../src/bd/esquema';
import { cargarPalabras } from '../src/rimas/carga';
import { buscarSugerencias, consultaDeSugerencias } from '../src/rimas/consulta';

const ARCHIVO = fileURLToPath(new URL('../../datos/.cache/palabra-rima.csv', import.meta.url));
const CONSULTAS = 400;
/** Menos que el tope de consultas por usuario. */
const PETICIONES = 190;
const LIMITE = 100;

const { bd, registrar, cerrar } = await crearEntorno();

function informar(nombre: string, tiempos: number[]): void {
  const orden = tiempos.sort((a, b) => a - b);
  const en = (parte: number) => (orden[Math.floor((orden.length - 1) * parte)] ?? 0).toFixed(2);
  console.info(`${nombre}: mediana ${en(0.5)} ms, p95 ${en(0.95)} ms, máximo ${en(1)} ms`);
}

async function medir(consultas: readonly ConsultaDeRimas[]): Promise<number[]> {
  const tiempos: number[] = [];
  for (const consulta of consultas) {
    const inicio = performance.now();
    await buscarSugerencias(bd, consulta);
    tiempos.push(performance.now() - inicio);
  }
  return tiempos;
}

async function mostrarPlan(nombre: string, consulta: ConsultaDeRimas): Promise<void> {
  const respuesta = await bd.execute(sql`explain analyze ${consultaDeSugerencias(bd, consulta)}`);
  const { rows } = respuesta as unknown as { rows: Record<string, string>[] };
  console.info(`\nPlan, ${nombre}:\n${rows.map((fila) => fila['QUERY PLAN']).join('\n')}`);
}

const inicioDeCarga = performance.now();
const lineas = createInterface({ input: createReadStream(ARCHIVO, 'utf8'), crlfDelay: Infinity });
const total = await cargarPalabras(bd, lineas);
console.info(`Filas: ${total}, en ${((performance.now() - inicioDeCarga) / 1000).toFixed(1)} s`);
const tamanos = await bd.execute(
  sql`select pg_size_pretty(pg_table_size('palabra_rima')) as tabla,
    pg_size_pretty(pg_indexes_size('palabra_rima')) as indices`,
);
console.info((tamanos as unknown as { rows: unknown[] }).rows[0]);

// Palabras repartidas por toda la tabla: las claves más comunes salen más veces.
const muestra = await bd
  .select()
  .from(palabraRima)
  .orderBy(sql`md5(${palabraRima.palabra})`)
  .limit(CONSULTAS);
const consultas = muestra.map((fila, i): ConsultaDeRimas => {
  const tipo = i % 2 === 0 ? 'consonante' : 'asonante';
  return {
    tipo,
    clave: tipo === 'consonante' ? fila.claveConsonante : fila.claveAsonante,
    idioma: i % 4 < 2 ? undefined : fila.idioma,
    silabas: i % 3 === 0 ? undefined : fila.silabas,
    excluir: fila.palabra,
    limite: LIMITE,
  };
});
informar(`Consulta (${consultas.length})`, await medir(consultas));

// El peor caso: las claves con más palabras y un filtro que casi nada cumple.
const cantidad = sql<number>`count(*)::int`;
const comunes = await bd
  .select({ clave: palabraRima.claveAsonante, cantidad })
  .from(palabraRima)
  .groupBy(palabraRima.claveAsonante)
  .orderBy(sql`${cantidad} desc`)
  .limit(20);
console.info(`Clave más común: ${comunes[0]?.clave}, con ${comunes[0]?.cantidad} palabras`);
const peores = comunes.flatMap(({ clave }) =>
  [1, 8, 20].map(
    (silabas): ConsultaDeRimas => ({
      ...{ clave, tipo: 'asonante', idioma: 'ingles', silabas },
      ...{ excluir: undefined, limite: LIMITE },
    }),
  ),
);
informar(`Claves más comunes con filtros (${peores.length})`, await medir(peores));

const ana = await registrar();
const tiemposDeRuta: number[] = [];
for (const { clave, tipo } of consultas.slice(0, PETICIONES)) {
  const parametros = new URLSearchParams({ clave, tipo, limite: String(LIMITE) });
  const inicio = performance.now();
  const respuesta = await ana.pedir(`/api/rimas?${parametros.toString()}`);
  await respuesta.arrayBuffer();
  tiemposDeRuta.push(performance.now() - inicio);
  if (respuesta.status !== 200) throw new Error(`La ruta respondió ${respuesta.status}`);
}
informar(`Ruta completa, con sesión y límite de uso (${PETICIONES})`, tiemposDeRuta);

for (const clave of ['A-i:ajil', 'O:ou']) {
  const sugerencias = await buscarSugerencias(bd, { clave, tipo: 'consonante', limite: 30 });
  console.info(`\n${clave}: ${sugerencias.map(({ palabra }) => palabra).join(', ')}`);
}
const [primera, segunda] = consultas;
if (primera !== undefined) await mostrarPlan('consonante', primera);
if (segunda !== undefined) await mostrarPlan('asonante', segunda);
const [peor] = peores;
if (peor !== undefined) await mostrarPlan('clave más común con filtros', peor);
await cerrar();
