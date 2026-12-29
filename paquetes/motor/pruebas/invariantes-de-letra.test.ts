import { describe, expect, it } from 'vitest';
import { analizarLetra, crearAnalizador, type OpcionesAnalisis } from '../src/index';
import { cargarDiccionarioIngles, leerLetra } from './archivos';

const INGLES = cargarDiccionarioIngles();

const LETRAS: [nombre: string, letra: string][] = [
  ['estrofa en español', leerLetra('estrofa-16.txt')],
  ['letra de 96 versos', leerLetra('letra-96.txt')],
  ['estribillo repetido', leerLetra('estribillo-96.txt')],
  [
    'inglés mezclado, siglas y números',
    'Tengo el flow, tengo el show\ncome on, baby, let it go\nvivo en LA con 24 y el DNI\nel MC del VIP dice "yo soy así"\ndon’t stop the beat 24/7\nfreestyle en la street, brother, fresh',
  ],
  [
    'emojis, \\r\\n y líneas vacías',
    '🔥 fuego en la calle 🔥\r\n\r\n👨‍👩‍👧 juego en el valle\r\n   \r\n¿ñandú o bambú?\r\n🎤\r\n¡pingüino y Perú!',
  ],
  ['tildes descompuestas', 'canción de corazón\nrazón de la pasión\ntambién el camión'.normalize('NFD')],
  ['siglas deletreadas al final', 'un BMW\nmi noble\nel ADN\nla FMW\ndoble\nroble'],
  ['sílabas repetidas', 'la la la la la\nna na na na na\ncasa masa taza rasa pasa'],
];

const OPCIONES: OpcionesAnalisis[] = (['estricta', 'flexible'] as const).flatMap((tolerancia) =>
  ([1, 4, 'todo'] as const).map((alcanceVersos) => ({
    tolerancia,
    alcanceVersos,
    diccionarioIngles: INGLES,
  })),
);

describe.each(LETRAS)('invariantes: %s', (_nombre, letra) => {
  it.each(OPCIONES)('$tolerancia, alcance $alcanceVersos', (opciones) => {
    const { versos } = analizarLetra(letra, opciones);
    const lineas = letra.split(/\r?\n/);
    expect(versos.map(({ inicio, fin }) => letra.slice(inicio, fin))).toEqual(lineas);

    const integrantes = new Map<number, number>();
    for (const verso of versos) {
      const usadas = new Set<number>();
      let anterior = -1;

      for (const tramo of verso.tramos) {
        integrantes.set(tramo.idGrupo, (integrantes.get(tramo.idGrupo) ?? 0) + 1);

        // El tramo son `cantidadSilabas` sílabas libres del verso, con sus mismos límites.
        const primera = verso.silabas.findIndex(
          (silaba, indice) =>
            indice > anterior &&
            silaba.inicio === tramo.inicio &&
            verso.silabas[indice + tramo.cantidadSilabas - 1]?.fin === tramo.fin &&
            verso.silabas
              .slice(indice, indice + tramo.cantidadSilabas)
              .map(({ nucleo }) => nucleo)
              .join('-') === tramo.esqueleto,
        );
        expect(primera).toBeGreaterThanOrEqual(0);
        const propias = verso.silabas.slice(primera, primera + tramo.cantidadSilabas);
        propias.forEach((_, posicion) => {
          expect(usadas.has(primera + posicion)).toBe(false);
          usadas.add(primera + posicion);
        });
        anterior = primera + tramo.cantidadSilabas - 1;

        const fragmento = letra.slice(tramo.inicio, tramo.fin);
        expect(fragmento).not.toBe('');
        expect(fragmento).toBe(fragmento.trim());
        expect(fragmento).not.toMatch(/[\r\n]/);
        // Termina al final de una palabra que tiene una tónica dentro del tramo.
        expect(letra.slice(tramo.fin)).not.toMatch(/^[\p{L}\p{M}\p{N}]/u);
        const ultimaPalabra = /[\p{L}\p{M}\p{N}'’]+$/u.exec(fragmento)?.[0] ?? '';
        const inicioDePalabra = tramo.fin - ultimaPalabra.length;
        expect(propias.some(({ tonica, inicio }) => tonica && inicio >= inicioDePalabra)).toBe(true);
        // Desde su primera tónica mide 2 sílabas o más, salvo las excepciones de una.
        const nucleo = propias.slice(propias.findIndex(({ tonica }) => tonica));
        const cierraEnConsonante = /[aeiou][^aeiou]+$/.test(nucleo[0]?.fonemas ?? '');
        expect(nucleo.length > 1 || tramo.esFinal || cierraEnConsonante).toBe(true);
        expect(tramo.origen).toBe('detectada');
        if (opciones.tolerancia === 'estricta') expect(tramo.coincidencia).toBe('exacta');
      }
    }

    expect(integrantes.size).toBeGreaterThan(0);
    expect(Math.min(...integrantes.values())).toBeGreaterThanOrEqual(2);
    // Los grupos aparecen por primera vez en orden: 1, 2, 3…
    expect([...integrantes.keys()]).toEqual([...integrantes.keys()].map((_, i) => i + 1));
  });

  it('el mismo texto da el mismo resultado, con y sin caché', () => {
    const analizar = crearAnalizador();
    for (const opciones of OPCIONES) {
      const esperado = analizarLetra(letra, opciones);
      expect(analizarLetra(letra, opciones)).toEqual(esperado);
      expect(analizar(letra, opciones)).toEqual(esperado);
      expect(analizar(letra, opciones)).toEqual(esperado);
    }
  });
});
