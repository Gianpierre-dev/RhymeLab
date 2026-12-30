import * as v from 'valibot';
import { esquemaEntero, esquemaIdentificador, LIMITES, textoGuardable } from './comun';

interface Tramo {
  readonly inicio: number;
  readonly fin: number;
}

const noEstaVacio = ({ inicio, fin }: Tramo) => inicio < fin;
const MENSAJE_RANGO_VACIO = 'El inicio del rango debe ser menor que su fin.';

const esquemaRango = v.pipe(
  v.strictObject({ inicio: esquemaEntero, fin: esquemaEntero }),
  v.check(noEstaVacio, MENSAJE_RANGO_VACIO),
);

const esquemaAcento = v.pipe(
  v.strictObject({
    inicio: esquemaEntero,
    fin: esquemaEntero,
    /** Índice de la sílaba tónica, o `null` si la palabra no tiene. */
    tonica: v.nullable(v.pipe(esquemaEntero, v.maxValue(LIMITES.silabasPorPalabra))),
  }),
  v.check((acento) => noEstaVacio(acento), MENSAJE_RANGO_VACIO),
);

function sinSolapes(rangos: readonly Tramo[]): boolean {
  const enOrden = [...rangos].sort((a, b) => a.inicio - b.inicio);
  return enOrden.every((rango, i) => i === 0 || (enOrden[i - 1]?.fin ?? 0) <= rango.inicio);
}

function dentroDelTexto(rangos: readonly Tramo[], texto: string): boolean {
  return rangos.every(({ fin }) => fin <= texto.length);
}

/** Los rangos son offsets UTF-16 `[inicio, fin)` sobre `texto`, como en el motor. */
export const esquemaDatosDeLetra = v.pipe(
  v.strictObject({
    libretaId: esquemaIdentificador,
    titulo: textoGuardable(LIMITES.titulo),
    texto: textoGuardable(LIMITES.textoDeLetra),
    rimasManuales: v.pipe(
      v.array(v.pipe(v.array(esquemaRango), v.minLength(2, 'Una rima necesita dos fragmentos.'))),
      v.maxLength(LIMITES.rimasPorLetra, 'La letra tiene demasiadas rimas manuales.'),
      v.check(
        (rimas) => rimas.flat().length <= LIMITES.rangosPorLetra,
        'La letra tiene demasiados fragmentos marcados.',
      ),
    ),
    acentosForzados: v.pipe(
      v.array(esquemaAcento),
      v.maxLength(LIMITES.acentosPorLetra, 'La letra tiene demasiados acentos forzados.'),
      v.check((acentos) => sinSolapes(acentos),'Dos acentos forzados no pueden caer en la misma palabra.'),
    ),
    /**
     * Letra original si esta es una copia en conflicto. La marca la pone el
     * servidor; el cliente solo puede quitarla enviando `null`.
     */
    copiaDe: v.nullable(esquemaIdentificador),
  }),
  v.check(
    ({ texto, rimasManuales, acentosForzados }) =>
      dentroDelTexto(rimasManuales.flat(), texto) && dentroDelTexto(acentosForzados, texto),
    'Un rango se sale del texto de la letra.',
  ),
);

export type DatosDeLetra = v.InferOutput<typeof esquemaDatosDeLetra>;
