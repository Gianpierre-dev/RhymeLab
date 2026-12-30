/** Una regla de afijo de Hunspell: quita `quitar`, agrega `agregar`. */
interface ReglaAfijo {
  readonly quitar: string;
  readonly agregar: string;
  /** Banderas que se aplican al resultado (por ejemplo, el plural). */
  readonly continuacion: readonly string[];
  readonly condicion: RegExp;
}

export interface ReglasDeAfijos {
  readonly prefijos: ReadonlyMap<string, readonly ReglaAfijo[]>;
  readonly sufijos: ReadonlyMap<string, readonly ReglaAfijo[]>;
}

const FIN_DE_LINEA = /\r?\n/;
/** Selector de variante de los emojis que el diccionario usa como banderas. */
const SELECTOR_DE_VARIANTE = /\uFE0F/g;
const TILDE = /\u0301/g;

/**
 * Grafías ajenas al español: extranjerismos crudos que el diccionario admite
 * (show, rock, jazz, test). Quien los canta los pronuncia en inglés, así que no
 * cuentan como formas del español.
 */
const GRAFIA_EXTRANJERA = new RegExp(
  [
    'w',
    'sh|ck|th|ph|zz',
    // consonante doble que el español no usa
    'bb|dd|ff|gg|mm|pp|ss|tt',
    // final en dos consonantes, sin contar la «s» del plural (test, pero no robots)
    '[bcdfghjklmnpqrstvxz][bcdfghjklmnpqrtvxz]s?$',
    // y final tras consonante (sexy)
    '[bcdfghjklmnpqrstvxz]y$',
  ].join('|'),
);

function leerBanderas(texto: string): string[] {
  return Array.from(texto.replace(SELECTOR_DE_VARIANTE, ''));
}

/** Lee las reglas de prefijos y sufijos de un archivo `.aff` de Hunspell. */
export function leerAfijos(contenido: string): ReglasDeAfijos {
  const prefijos = new Map<string, ReglaAfijo[]>();
  const sufijos = new Map<string, ReglaAfijo[]>();

  for (const linea of contenido.split(FIN_DE_LINEA)) {
    const [tipo, banderaCruda, quitar, afijo, condicion] = linea.trim().split(/\s+/);
    if (tipo !== 'PFX' && tipo !== 'SFX') continue;
    // La cabecera de cada grupo tiene solo cuatro campos.
    if (banderaCruda === undefined || quitar === undefined) continue;
    if (afijo === undefined || condicion === undefined) continue;

    const [agregar = '', continuacion = ''] = afijo.split('/');
    const destino = tipo === 'PFX' ? prefijos : sufijos;
    const bandera = leerBanderas(banderaCruda).join('');
    const reglas = destino.get(bandera) ?? [];
    reglas.push({
      quitar: quitar === '0' ? '' : quitar,
      agregar: agregar === '0' ? '' : agregar,
      continuacion: leerBanderas(continuacion),
      condicion: new RegExp(tipo === 'PFX' ? `^(?:${condicion})` : `(?:${condicion})$`),
    });
    destino.set(bandera, reglas);
  }

  return { prefijos, sufijos };
}

/** Una forma y las banderas de los afijos que la produjeron, en orden. */
export interface FormaExpandida {
  readonly forma: string;
  readonly banderas: readonly string[];
}

function* conSufijos(
  { forma: raiz, banderas: aplicadas }: FormaExpandida,
  disponibles: readonly string[],
  reglas: ReglasDeAfijos,
): Generator<FormaExpandida> {
  yield { forma: raiz, banderas: aplicadas };
  for (const bandera of disponibles) {
    for (const regla of reglas.sufijos.get(bandera) ?? []) {
      if (!raiz.endsWith(regla.quitar) || !regla.condicion.test(raiz)) continue;
      const forma = raiz.slice(0, raiz.length - regla.quitar.length) + regla.agregar;
      yield* conSufijos({ forma, banderas: [...aplicadas, bandera] }, regla.continuacion, reglas);
    }
  }
}

/** Como `expandirEntrada`, con los afijos que produjeron cada forma. */
export function* expandirConAfijos(
  entrada: string,
  reglas: ReglasDeAfijos,
): Generator<FormaExpandida> {
  const [raiz = '', textoBanderas = ''] = entrada.split('/');
  const banderas = leerBanderas(textoBanderas);

  for (const conSufijo of conSufijos({ forma: raiz, banderas: [] }, banderas, reglas)) {
    yield conSufijo;
    const { forma, banderas: aplicadas } = conSufijo;
    for (const bandera of banderas) {
      for (const regla of reglas.prefijos.get(bandera) ?? []) {
        if (!forma.startsWith(regla.quitar) || !regla.condicion.test(forma)) continue;
        yield {
          forma: regla.agregar + forma.slice(regla.quitar.length),
          banderas: [...aplicadas, bandera],
        };
      }
    }
  }
}

/** Todas las formas de una entrada: conjugaciones, plurales, femeninos y derivados. */
export function* expandirEntrada(entrada: string, reglas: ReglasDeAfijos): Generator<string> {
  for (const { forma } of expandirConAfijos(entrada, reglas)) yield forma;
}

export function tieneGrafiaExtranjera(forma: string): boolean {
  return GRAFIA_EXTRANJERA.test(forma);
}

/** Quita las tildes; conserva la «ñ» y la diéresis, que cambian el sonido. */
function quitarTildes(forma: string): string {
  return forma.normalize('NFD').replace(TILDE, '').normalize('NFC');
}

/**
 * De las `candidatas`, las que son formas del español según un diccionario de
 * Hunspell (`.dic` más sus afijos), escritas con o sin sus tildes.
 */
export function filtrarFormasDelEspanol(
  candidatas: ReadonlySet<string>,
  contenidoDic: string,
  reglas: ReglasDeAfijos,
): Set<string> {
  const encontradas = new Set<string>();

  // La primera línea del `.dic` es la cantidad de entradas.
  for (const linea of contenidoDic.split(FIN_DE_LINEA).slice(1)) {
    const entrada = linea.trim();
    if (entrada === '') continue;
    for (const forma of expandirEntrada(entrada, reglas)) {
      const minuscula = forma.toLowerCase();
      for (const escrita of [minuscula, quitarTildes(minuscula)]) {
        if (candidatas.has(escrita) && !tieneGrafiaExtranjera(escrita)) encontradas.add(escrita);
      }
    }
  }

  return encontradas;
}
