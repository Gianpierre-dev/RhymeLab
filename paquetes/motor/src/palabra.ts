import { indicesTonicos } from './acento';
import type { SilabaPronunciada } from './diccionarios';
import { segmentar } from './segmentos';
import { silabear, type SilabaCruda } from './silabeo';
import type { PerfilFonetico } from './tipos';

/** Sílabas de una palabra y cuáles son tónicas. */
export interface Pronunciacion {
  silabas: SilabaCruda[];
  tonicas: number[];
}

const EMPIEZA_EN_VOCAL = /^[aeiou]/;
const TERMINA_EN_VOCAL = /[aeiou]$/;
const EMPIEZA_DESLIZADA = /^[iu][aeiou]/;
const TERMINA_EN_I_DESLIZADA = /[aeou]i$/;

/** Con `-ado` como `-ao`, las dos últimas sílabas se pronuncian en una. */
function fusionarAdo(silabas: SilabaCruda[], tonicas: readonly number[]): void {
  const indicePenultima = silabas.length - 2;
  const penultima = silabas[indicePenultima];
  const ultima = silabas[indicePenultima + 1];
  if (penultima === undefined || ultima === undefined) return;
  if (ultima.fonemas !== 'do' && ultima.fonemas !== 'dos') return;
  if (!penultima.fonemas.endsWith('a') || !tonicas.includes(indicePenultima)) return;

  silabas.splice(indicePenultima, 2, {
    ...penultima,
    hasta: ultima.hasta,
    fonemas: penultima.fonemas + ultima.fonemas.slice(1),
    terminaEnVocal: ultima.terminaEnVocal,
    finalConYDeslizada: false,
  });
}

function omitirSFinal(silabas: SilabaCruda[]): void {
  for (const silaba of silabas) {
    const terminaEnS = !silaba.terminaEnVocal && silaba.fonemas.endsWith('s');
    if (terminaEnS && silaba.fonemas.length > 1) silaba.fonemas = silaba.fonemas.slice(0, -1);
  }
}

/** Pronuncia una palabra, ya normalizada, con las reglas del español. */
export function pronunciarEnEspanol(
  letras: readonly string[],
  perfil: PerfilFonetico,
): Pronunciacion {
  const silabas = silabear(segmentar(letras, perfil));
  const tonicas = indicesTonicos(letras, silabas);

  if (perfil.adoComoAo) fusionarAdo(silabas, tonicas);
  if (perfil.sFinal === 'omitida') omitirSFinal(silabas);

  return { silabas, tonicas };
}

/** Pronuncia una palabra con las sílabas que da un diccionario. */
export function pronunciarConSilabas(pronunciadas: readonly SilabaPronunciada[]): Pronunciacion {
  let desde = 0;

  const silabas = pronunciadas.map(({ fonemas, nucleo, letras }): SilabaCruda => {
    const inicio = desde;
    desde += letras;
    return {
      desde: inicio,
      hasta: desde,
      fonemas,
      nucleo,
      conTilde: false,
      empiezaEnVocal: EMPIEZA_EN_VOCAL.test(fonemas),
      terminaEnVocal: TERMINA_EN_VOCAL.test(fonemas),
      inicioDeslizado: EMPIEZA_DESLIZADA.test(fonemas),
      finalConYDeslizada: nucleo !== 'i' && TERMINA_EN_I_DESLIZADA.test(fonemas),
    };
  });

  const tonicas = pronunciadas.flatMap(({ tonica }, indice) => (tonica ? [indice] : []));
  return { silabas, tonicas };
}

/** Pronuncia una entrada del diccionario de inglés, con los ajustes del perfil. */
export function pronunciarEnIngles(
  pronunciadas: readonly SilabaPronunciada[],
  perfil: PerfilFonetico,
): Pronunciacion {
  const pronunciacion = pronunciarConSilabas(pronunciadas);
  if (perfil.sFinal === 'omitida') omitirSFinal(pronunciacion.silabas);
  return pronunciacion;
}
