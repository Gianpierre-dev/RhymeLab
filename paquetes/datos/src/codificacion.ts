import {
  FORMATO_COMPACTO,
  type ClaseDePalabra,
  type DatosDiccionarioCompacto,
  type SilabaPronunciada,
} from '@rhymelab/motor';

export interface EntradaGenerada {
  readonly palabra: string;
  readonly clase: ClaseDePalabra;
  readonly silabas: readonly SilabaPronunciada[];
}

function codificarSilaba(silaba: SilabaPronunciada): string {
  const letras = silaba.letras.toString(FORMATO_COMPACTO.baseDeLetras).toUpperCase();
  if (letras.length !== 1) throw new Error(`Sílaba con demasiadas letras: ${silaba.letras}`);
  return letras + (silaba.tonica ? FORMATO_COMPACTO.marcaTonica : '') + silaba.fonemas;
}

function codificarLinea({ palabra, clase, silabas }: EntradaGenerada): string {
  const marca =
    clase === 'ambigua' ? FORMATO_COMPACTO.marcaAmbigua : FORMATO_COMPACTO.marcaSoloInglesa;
  return `${palabra}${marca}${silabas.map(codificarSilaba).join('')}\n`;
}

/** Escribe las entradas en el formato compacto que lee el motor. */
export function codificarDiccionario(
  entradas: readonly EntradaGenerada[],
): DatosDiccionarioCompacto {
  const ordenadas = [...entradas].sort((a, b) =>
    a.palabra < b.palabra ? -1 : a.palabra > b.palabra ? 1 : 0,
  );
  const lineas = ordenadas.map(codificarLinea);
  const posiciones: number[] = [];
  let posicion = 0;

  lineas.forEach((linea, numero) => {
    if (numero % FORMATO_COMPACTO.lineasPorBloque === 0) posiciones.push(posicion);
    posicion += linea.length;
  });

  return { texto: lineas.join(''), indice: Uint32Array.from(posiciones) };
}
