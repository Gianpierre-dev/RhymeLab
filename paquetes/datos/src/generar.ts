import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { crearDiccionarioCompacto } from '@rhymelab/motor';
import {
  ARCHIVO_INDICE,
  ARCHIVO_LICENCIA,
  ARCHIVO_TEXTO,
  guardarDatosIngles,
  leerDatosIngles,
} from './archivos';
import { codificarDiccionario } from './codificacion';
import { construirDiccionario } from './diccionario-ingles';
import {
  AFIJOS_DEL_ESPANOL,
  LICENCIA_CMUDICT,
  obtenerFuente,
  PALABRAS_DEL_ESPANOL,
  PRONUNCIACIONES,
} from './fuentes';

const MUESTRAS_DE_CARGA = 11;

function informarTamano(archivo: URL): void {
  const contenido = readFileSync(archivo);
  const nombre = archivo.pathname.split('/').at(-1) ?? '';
  const tamanos = [contenido, gzipSync(contenido), brotliCompressSync(contenido)].map(
    ({ length }) => `${(length / 1024).toFixed(1)} KB`,
  );
  console.log(`${nombre}: ${tamanos[0]} sin comprimir, ${tamanos[1]} gzip, ${tamanos[2]} brotli`);
}

/** Milisegundos desde leer los archivos hasta responder la primera consulta. */
function medirCarga(): number {
  const inicio = performance.now();
  crearDiccionarioCompacto(leerDatosIngles()).buscar('freestyle');
  return performance.now() - inicio;
}

async function generar(): Promise<void> {
  const [cmudict, licencia, palabrasDelEspanol, afijosDelEspanol] = await Promise.all([
    obtenerFuente(PRONUNCIACIONES),
    obtenerFuente(LICENCIA_CMUDICT),
    obtenerFuente(PALABRAS_DEL_ESPANOL),
    obtenerFuente(AFIJOS_DEL_ESPANOL),
  ]);

  const { entradas, descartadas, omitidas } = construirDiccionario({
    cmudict,
    palabrasDelEspanol,
    afijosDelEspanol,
  });
  mkdirSync(new URL('.', ARCHIVO_TEXTO), { recursive: true });
  guardarDatosIngles(codificarDiccionario(entradas));
  writeFileSync(ARCHIVO_LICENCIA, licencia);

  const ambiguas = entradas.filter(({ clase }) => clase === 'ambigua').length;
  console.log(`Entradas: ${entradas.length} (${ambiguas} ambiguas)`);
  console.log(`Descartadas por alineación: ${descartadas.length}`);
  console.log(`Omitidas por no ser consultables: ${omitidas}`);
  informarTamano(ARCHIVO_TEXTO);
  informarTamano(ARCHIVO_INDICE);

  const [primera = 0, ...resto] = Array.from({ length: MUESTRAS_DE_CARGA }, medirCarga);
  const mediana = resto.sort((a, b) => a - b)[Math.floor(resto.length / 2)] ?? 0;
  console.log(`Carga: ${primera.toFixed(1)} ms la primera, ${mediana.toFixed(1)} ms la mediana`);
}

await generar();
