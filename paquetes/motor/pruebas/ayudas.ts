import {
  analizarLetra,
  analizarVerso,
  crearDiccionarioEnMemoria,
  nucleoDeFonemas,
  PERFILES,
  type ClaseDePalabra,
  type OpcionesAnalisis,
  type OpcionesVerso,
  type PalabraPronunciada,
  type PerfilFonetico,
} from '../src/index';

/** Fragmentos de texto de cada sílaba, unidos con guion. */
export function silabasDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  return analizarVerso(texto, { perfil })
    .silabas.map((silaba) => texto.slice(silaba.inicio, silaba.fin))
    .join('-');
}

/** Fonemas de cada sílaba, unidos con guion. */
export function fonemasDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  return fonemasCon(texto, { perfil });
}

/** Fonemas de cada sílaba, unidos con guion, con cualquier opción de análisis. */
export function fonemasCon(texto: string, opciones: OpcionesVerso): string {
  return analizarVerso(texto, opciones)
    .silabas.map((silaba) => silaba.fonemas)
    .join('-');
}

/** Fonemas y lectura de cada palabra: `flou/ingles`. */
export function lecturasCon(texto: string, opciones: OpcionesVerso): string[] {
  return analizarVerso(texto, opciones).palabras.map(({ silabas }) => {
    const lecturas = new Set(silabas.map((silaba) => silaba.lectura));
    return `${silabas.map((silaba) => silaba.fonemas).join('-')}/${[...lecturas].join('+')}`;
  });
}

/** Fragmentos de texto de las sílabas tónicas. */
export function tonicasDe(texto: string, opciones: OpcionesVerso = {}): string[] {
  return analizarVerso(texto, opciones)
    .silabas.filter((silaba) => silaba.tonica)
    .map((silaba) => texto.slice(silaba.inicio, silaba.fin));
}

/** Conteo `gramaticales/métricas`. */
export function metricaDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  return metricaCon(texto, { perfil });
}

/** Conteo `gramaticales/métricas`, con cualquier opción de análisis. */
export function metricaCon(texto: string, opciones: OpcionesVerso): string {
  const verso = analizarVerso(texto, opciones);
  return `${verso.silabasGramaticales}/${verso.silabasMetricas}`;
}

/**
 * Todos los datos de cada tramo de rima, en orden:
 * `línea:grupo «fragmento» esqueleto sílabas tipo coincidencia`, más `final` y
 * `manual` cuando corresponde.
 */
export function tramosDe(texto: string, opciones: OpcionesAnalisis = {}): string[] {
  return analizarLetra(texto, opciones).versos.flatMap(({ indice, tramos }) =>
    tramos.map((tramo) =>
      [
        `${indice}:${tramo.idGrupo}`,
        `«${texto.slice(tramo.inicio, tramo.fin)}»`,
        tramo.esqueleto,
        tramo.cantidadSilabas,
        tramo.tipo,
        tramo.coincidencia,
        ...(tramo.esFinal ? ['final'] : []),
        ...(tramo.origen === 'manual' ? ['manual'] : []),
      ].join(' '),
    ),
  );
}

/**
 * Entrada escrita como `letras=fonemas`, con `'` delante de los fonemas de las
 * sílabas tónicas: `free='fri style='stail`.
 */
export function entrada(silabas: string, clase: ClaseDePalabra = 'soloInglesa'): PalabraPronunciada {
  const partes = silabas.split(' ').map((silaba) => {
    const [letras = '', sonido = ''] = silaba.split('=');
    const fonemas = sonido.replace("'", '');
    const nucleo = nucleoDeFonemas(fonemas);
    if (nucleo === null) throw new Error(`Sílaba de prueba sin vocal: «${silaba}»`);
    return { letras, silaba: { fonemas, nucleo, tonica: sonido.startsWith("'"), letras: letras.length } };
  });
  return {
    palabra: partes.map(({ letras }) => letras).join(''),
    clase,
    silabas: partes.map(({ silaba }) => silaba),
  };
}

/** Diccionario de inglés pequeño, con pronunciaciones iguales a las generadas. */
export const INGLES = crearDiccionarioEnMemoria([
  ...["flow='flou", "show='chou", "beat='bit", "cash='kach", "free='fri style='stail"].map((s) =>
    entrada(s),
  ),
  ...["on='an", "the='de", "of='ab", "wait='ueit", "day='dei", "don't='dount", "street='strit"].map(
    (s) => entrada(s),
  ),
  ...["hou='au rs=ers", "all='ol", "beats='bits", "you='yu", "in='in to=tu"].map((s) => entrada(s)),
  ...["one='uan", "two='tu", "three='tri", "four='for", "se='se ven=ben"].map((s) => entrada(s)),
  ...["twen='tuen ty=ti", "hun='jan dred=dred", "thou='tau sand=sand"].map((s) => entrada(s)),
  ...["mill='mil ion=yon", "ze='si ro=rou", "mc='mik", "og='ag"].map((s) => entrada(s)),
  ...["come='kam", "me='mi", "son='san", "real='ril", "once='uans", "sin='sin", "dime='daim"].map(
    (s) => entrada(s, 'ambigua'),
  ),
  ...["la='la", "a='a", "no='nou"].map((s) => entrada(s, 'ambigua')),
]);
