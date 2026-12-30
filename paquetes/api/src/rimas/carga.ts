import { sql } from 'drizzle-orm';
import type { BaseDeDatos } from '../bd/conexion';
import { palabraRima } from '../bd/esquema';

const FILAS_POR_LOTE = 5_000;
/** La que escribe `escribirCsv`, en `paquetes/datos`. */
const CABECERA = 'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia';
const CAMPOS = CABECERA.split(',').length;

type Lineas = AsyncIterable<string> | Iterable<string>;

/** Los campos de cada línea, en lotes. Ningún campo lleva comas ni comillas. */
async function* leerLotes(lineas: Lineas): AsyncGenerator<string[][]> {
  let numero = 0;
  let lote: string[][] = [];

  for await (const linea of lineas) {
    numero += 1;
    if (numero === 1) {
      if (linea !== CABECERA) throw new Error('El archivo no tiene la cabecera esperada');
      continue;
    }
    if (linea === '') continue;

    const campos = linea.split(',');
    if (campos.length !== CAMPOS) throw new Error(`La línea ${numero} no tiene ${CAMPOS} campos`);
    lote.push(campos);
    if (lote.length < FILAS_POR_LOTE) continue;
    yield lote;
    lote = [];
  }
  if (lote.length > 0) yield lote;
}

/**
 * Envía el lote como un único texto JSON: ocupa un solo parámetro y se comporta
 * igual con cualquier controlador de Postgres.
 */
async function insertar(bd: BaseDeDatos, lote: readonly string[][]): Promise<void> {
  await bd.execute(sql`
    insert into ${palabraRima}
      (palabra, idioma, silabas, clave_consonante, clave_asonante, frecuencia)
    select fila->>0, fila->>1, (fila->>2)::smallint, fila->>3, fila->>4, (fila->>5)::integer
    from json_array_elements(${JSON.stringify(lote)}::text::json) as fila`);
}

/**
 * Reemplaza todas las palabras de la tabla por las del archivo de `generar:rimas` y
 * devuelve cuántas son. Ocurre en una sola transacción: si algo falla, queda lo que
 * había. Mientras dura, las consultas a la tabla esperan.
 */
export async function cargarPalabras(bd: BaseDeDatos, lineas: Lineas): Promise<number> {
  const total = await bd.transaction(async (tx) => {
    await tx.execute(sql`truncate ${palabraRima}`);
    let cargadas = 0;
    for await (const lote of leerLotes(lineas)) {
      await insertar(tx, lote);
      cargadas += lote.length;
    }
    if (cargadas === 0) throw new Error('El archivo no tiene ninguna palabra');
    return cargadas;
  });

  // Sin estadísticas nuevas, la base no sabe qué índice conviene.
  await bd.execute(sql`analyze ${palabraRima}`);
  return total;
}
