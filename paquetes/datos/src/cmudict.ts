export interface PalabraCmu {
  readonly palabra: string;
  readonly fonemas: readonly string[];
}

/** Letras con apóstrofos internos: lo único que el motor puede consultar. */
const PALABRA_CONSULTABLE = /^[a-z]+(?:'[a-z]+)*$/;
/** Las demás letras sueltas son nombres de letras, no palabras. */
const PALABRAS_DE_UNA_LETRA = new Set(['a', 'i']);

function esConsultable(palabra: string): boolean {
  if (palabra.length === 1) return PALABRAS_DE_UNA_LETRA.has(palabra);
  return PALABRA_CONSULTABLE.test(palabra);
}

export interface LecturaCmu {
  readonly palabras: readonly PalabraCmu[];
  /** Entradas con signos que el motor no consulta (a.m., x-ray, 'cause) y letras sueltas. */
  readonly omitidas: number;
}

/** Lee `cmudict.dict` con la primera pronunciación de cada palabra. */
export function leerCmudict(contenido: string): LecturaCmu {
  const palabras: PalabraCmu[] = [];
  let omitidas = 0;

  for (const linea of contenido.split('\n')) {
    const [sinComentario = ''] = linea.split('#');
    const [palabra = '', ...fonemas] = sinComentario.trim().split(/\s+/);
    // Las variantes llevan número: word(2).
    if (palabra === '' || palabra.endsWith(')')) continue;
    if (esConsultable(palabra)) palabras.push({ palabra, fonemas });
    else omitidas += 1;
  }

  return { palabras, omitidas };
}
