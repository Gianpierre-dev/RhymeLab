import { crearDiccionarioEnMemoria, type OpcionesAnalisis } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { detallarPalabra, type DetalleDePalabra } from '../src/logica/palabra';
import {
  agregarPronunciacion,
  borradorDe,
  leerPronunciacion,
  quitarPronunciacion,
  type Borrador,
} from '../src/logica/pronunciacion';
import { cargarDiccionarioIngles, rangoDe, versosDe } from './ayudas';

const INGLES = cargarDiccionarioIngles();

function detallar(texto: string, posicion: number, opciones: OpcionesAnalisis = {}) {
  return detallarPalabra(texto, versosDe(texto, opciones), posicion, opciones);
}

function detalleDe(texto: string, palabra: string, opciones?: OpcionesAnalisis): DetalleDePalabra {
  const detalle = detallar(texto, rangoDe(texto, palabra).inicio, opciones);
  if (detalle === null) throw new Error(`No hay detalle de «${palabra}»`);
  return detalle;
}

describe('detalle de una palabra', () => {
  const texto = 'la luna\nmi canción, freestyle';

  it('da su posición en la letra, su lectura y sus sílabas', () => {
    const detalle = detalleDe(texto, 'canción');
    expect(detalle).toMatchObject({ ...rangoDe(texto, 'canción'), texto: 'canción' });
    expect(detalle.lectura).toBe('espanol');
    expect(detalle.silabas).toEqual([
      { texto: 'can', fonemas: 'kan', tonica: false },
      { texto: 'ción', fonemas: 'sion', tonica: true },
    ]);
  });

  it('lee en inglés solo si está el diccionario', () => {
    const ingles = detalleDe(texto, 'freestyle', { diccionarioIngles: INGLES });
    expect(ingles.lectura).toBe('ingles');
    expect(ingles.silabas.map(({ fonemas }) => fonemas)).toEqual(['fri', 'stail']);
    expect(detalleDe(texto, 'freestyle').lectura).toBe('espanol');
  });

  it('aplica el acento forzado de una palabra que no está en el primer verso', () => {
    const acentosForzados = [{ ...rangoDe(texto, 'canción'), tonica: 0 }];
    const { silabas } = detalleDe(texto, 'canción', { acentosForzados });
    expect(silabas.map(({ tonica }) => tonica)).toEqual([true, false]);
  });

  it('el cursor al final de la palabra también la elige', () => {
    const { fin } = rangoDe(texto, 'luna');
    expect(detallar(texto, fin)?.texto).toBe('luna');
  });

  it('entre dos palabras pegadas elige la que empieza ahí', () => {
    expect(detallar('x24', 1)?.texto).toBe('24');
  });

  it.each([
    ['en un signo', 'casa ... luna', 6],
    ['en una línea vacía', 'casa\n\nluna', 5],
    ['fuera del texto', 'casa', 9],
  ])('no hay palabra %s', (_caso, letra, posicion) => {
    expect(detallar(letra, posicion)).toBeNull();
  });

  it('incluye los tramos de rima que la tocan, y ninguno más', () => {
    const letra = 'casa sin luz\nmasa con cruz';
    expect(detalleDe(letra, 'casa').tramos).toHaveLength(1);
    expect(detalleDe(letra, 'casa').tramos[0]?.inicio).toBe(0);
    expect(detalleDe('casa luna', 'luna').tramos).toEqual([]);
  });
});

describe('editar una pronunciación', () => {
  const borrador: Borrador = { escritas: 'free-style', sonidos: 'fri-stail', tonicas: [0, 1] };

  function errorDe(palabra: string, cambios: Partial<Borrador>): string {
    const resultado = leerPronunciacion(palabra, { ...borrador, ...cambios });
    return resultado.valida ? 'sin error' : resultado.error;
  }

  it('parte de la lectura actual', () => {
    const detalle = detalleDe('freestyle', 'freestyle', { diccionarioIngles: INGLES });
    expect(borradorDe(detalle)).toEqual(borrador);
  });

  it('el borrador de cualquier palabra, sin cambios, conserva sus sonidos', () => {
    const letra = 'guitarra perro ñandú choque DNI street people';
    const opciones = { diccionarioIngles: INGLES };
    for (const palabra of letra.split(' ')) {
      const detalle = detalleDe(letra, palabra, opciones);
      const resultado = leerPronunciacion(palabra, borradorDe(detalle));
      expect(resultado.valida, palabra).toBe(true);
      if (!resultado.valida) continue;
      expect(resultado.entrada.silabas.map(({ fonemas }) => fonemas)).toEqual(
        detalle.silabas.map(({ fonemas }) => fonemas),
      );
    }
  });

  it('produce una entrada que el motor acepta y usa', () => {
    const resultado = leerPronunciacion('Freestyle', { ...borrador, sonidos: 'fri-stel' });
    if (!resultado.valida) throw new Error(resultado.error);
    expect(resultado.entrada).toEqual({
      palabra: 'Freestyle',
      silabas: [
        { fonemas: 'fri', nucleo: 'i', tonica: true, letras: 4 },
        { fonemas: 'stel', nucleo: 'e', tonica: true, letras: 5 },
      ],
    });
  });

  it('se lee como del usuario al pasarla al motor', () => {
    const resultado = leerPronunciacion('luna', {
      escritas: 'lu-na',
      sonidos: 'lu-ne',
      tonicas: [1],
    });
    if (!resultado.valida) throw new Error(resultado.error);
    const diccionarioUsuario = crearDiccionarioEnMemoria([resultado.entrada]);
    const detalle = detalleDe('mi luna', 'luna', { diccionarioUsuario });
    expect(detalle.lectura).toBe('usuario');
    expect(detalle.silabas.map(({ tonica }) => tonica)).toEqual([false, true]);
  });

  it('tolera mayúsculas y espacios', () => {
    expect(errorDe('freestyle', { escritas: ' Free - style ', sonidos: 'FRI - stail' })).toBe(
      'sin error',
    );
  });

  it('ignora una tónica que ya no existe', () => {
    const resultado = leerPronunciacion('sol', { escritas: 'sol', sonidos: 'sol', tonicas: [0, 3] });
    expect(resultado.valida && resultado.entrada.silabas.map(({ tonica }) => tonica)).toEqual([
      true,
    ]);
  });

  it.each<[motivo: string, Partial<Borrador>, RegExp]>([
    ['distinta cantidad de sílabas', { sonidos: 'fristail' }, /misma cantidad/],
    ['letras que no forman la palabra', { escritas: 'fre-style' }, /«freestyle»/],
    ['un sonido que no existe', { sonidos: 'fri-stáil' }, /«stáil»/],
    ['una sílaba sin vocal', { sonidos: 'fri-st' }, /«st».*vocal/],
    ['dos sílabas sin separar', { sonidos: 'frita-stail' }, /«frita».*guion/],
    ['un sonido vacío', { sonidos: 'fri-' }, /sonido/],
  ])('rechaza %s', (_motivo, cambios, esperado) => {
    expect(errorDe('freestyle', cambios)).toMatch(esperado);
  });
});

describe('pronunciaciones del usuario', () => {
  const entrada = (palabra: string, fonemas: string) => ({
    palabra,
    silabas: [{ fonemas, nucleo: 'o' as const, tonica: true, letras: palabra.length }],
  });

  it('una palabra tiene una sola, sin importar las mayúsculas', () => {
    const una = agregarPronunciacion([entrada('flow', 'flo')], entrada('Flow', 'flou'));
    expect(una).toEqual([entrada('Flow', 'flou')]);
    expect(agregarPronunciacion(una, entrada('show', 'chou'))).toHaveLength(2);
  });

  it('se quita por palabra', () => {
    const dos = [entrada('flow', 'flo'), entrada('show', 'chou')];
    expect(quitarPronunciacion(dos, 'FLOW')).toEqual([entrada('show', 'chou')]);
    expect(quitarPronunciacion(dos, 'gol')).toEqual(dos);
  });
});
