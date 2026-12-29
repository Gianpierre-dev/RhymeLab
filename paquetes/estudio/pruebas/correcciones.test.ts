import { ChangeSet, type ChangeSpec } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  acentoDe,
  forzarAcento,
  hayRimaManual,
  marcarComoRima,
  quitarAcento,
  quitarRima,
  sePuedeMarcar,
  SIN_CORRECCIONES,
  trasladarCorrecciones,
  type Correcciones,
} from '../src/logica/correcciones';
import { trasladarRango } from '../src/logica/rangos';
import { cortar, rangoDe } from './ayudas';

const LETRA = 'casa roja\nfuego lento\nluna gris';

function cambiar(cambios: ChangeSpec): ChangeSet {
  return ChangeSet.of(cambios, LETRA.length);
}

function aplicar(cambios: ChangeSet): string {
  let resultado = '';
  let previo = 0;
  cambios.iterChanges((desde, hasta, _b, _c, insertado) => {
    resultado += LETRA.slice(previo, desde) + insertado.toString();
    previo = hasta;
  });
  return resultado + LETRA.slice(previo);
}

describe('traslado de un rango', () => {
  const rango = rangoDe(LETRA, 'fuego');

  it.each<[caso: string, ChangeSpec, esperado: string]>([
    ['escribir antes', { from: 0, insert: 'mi ' }, 'fuego'],
    ['borrar antes', { from: 0, to: 5 }, 'fuego'],
    ['escribir después', { from: LETRA.length, insert: ' fin' }, 'fuego'],
    ['escribir justo antes', { from: rango.inicio, insert: 'el ' }, 'fuego'],
    ['escribir justo después', { from: rango.fin, insert: 's' }, 'fuego'],
    ['escribir dentro', { from: rango.inicio + 2, insert: 'xx' }, 'fuxxego'],
    ['borrar una parte', { from: rango.inicio + 3, to: rango.fin + 2 }, 'fue'],
  ])('%s: sigue a su texto', (_caso, especificacion, esperado) => {
    const cambios = cambiar(especificacion);
    const movido = trasladarRango(rango, cambios);
    expect(movido).not.toBeNull();
    expect(movido && cortar(aplicar(cambios), movido)).toBe(esperado);
  });

  it.each<[caso: string, ChangeSpec]>([
    ['borrar justo el fragmento', { from: rango.inicio, to: rango.fin }],
    ['reemplazarlo por otro texto', { from: rango.inicio, to: rango.fin, insert: 'agua' }],
    ['borrar más que el fragmento', { from: rango.inicio - 2, to: rango.fin + 2 }],
    [
      'borrarlo en dos partes a la vez',
      [
        { from: rango.inicio, to: rango.inicio + 2 },
        { from: rango.inicio + 2, to: rango.fin },
      ],
    ],
  ])('%s: lo elimina', (_caso, especificacion) => {
    expect(trasladarRango(rango, cambiar(especificacion))).toBeNull();
  });

  it('conserva los demás datos del rango', () => {
    const acento = { ...rango, tonica: 1 };
    expect(trasladarRango(acento, cambiar({ from: 0, insert: 'x' }))).toEqual({
      inicio: rango.inicio + 1,
      fin: rango.fin + 1,
      tonica: 1,
    });
  });
});

describe('traslado de las correcciones', () => {
  const casa = rangoDe(LETRA, 'casa');
  const fuego = rangoDe(LETRA, 'fuego');
  const luna = rangoDe(LETRA, 'luna');

  it('una rima sobrevive mientras le queden dos fragmentos', () => {
    const correcciones: Correcciones = { rimas: [[casa, fuego, luna]], acentos: [] };
    const sinCasa = trasladarCorrecciones(correcciones, cambiar({ from: 0, to: 4 }));
    expect(sinCasa.rimas).toEqual([
      [
        { inicio: fuego.inicio - 4, fin: fuego.fin - 4 },
        { inicio: luna.inicio - 4, fin: luna.fin - 4 },
      ],
    ]);
  });

  it('una rima a la que le queda un solo fragmento se elimina', () => {
    const correcciones: Correcciones = { rimas: [[casa, fuego]], acentos: [] };
    expect(trasladarCorrecciones(correcciones, cambiar({ from: 0, to: 4 })).rimas).toEqual([]);
  });

  it('un acento sigue a su palabra y se elimina con ella', () => {
    const correcciones: Correcciones = { rimas: [], acentos: [{ ...fuego, tonica: 1 }] };
    const antes = trasladarCorrecciones(correcciones, cambiar({ from: 0, insert: 'oh ' }));
    expect(antes.acentos).toEqual([{ inicio: fuego.inicio + 3, fin: fuego.fin + 3, tonica: 1 }]);
    const borrada = cambiar({ from: fuego.inicio, to: fuego.fin });
    expect(trasladarCorrecciones(correcciones, borrada).acentos).toEqual([]);
  });
});

describe('marcar como rima', () => {
  const casa = rangoDe(LETRA, 'casa');
  const roja = rangoDe(LETRA, 'roja');
  const fuego = rangoDe(LETRA, 'fuego');
  const luna = rangoDe(LETRA, 'luna');
  const gris = rangoDe(LETRA, 'gris');

  it('necesita dos fragmentos con letras', () => {
    expect(sePuedeMarcar(LETRA, [casa, fuego])).toBe(true);
    expect(sePuedeMarcar(LETRA, [casa])).toBe(false);
    expect(sePuedeMarcar(LETRA, [casa, casa])).toBe(false);
    expect(sePuedeMarcar(LETRA, [casa, { inicio: 4, fin: 5 }])).toBe(false);
    expect(sePuedeMarcar(LETRA, [casa, { inicio: 12, fin: 12 }])).toBe(false);
  });

  it('crea un conjunto en orden y conserva los demás y los acentos', () => {
    const previas: Correcciones = {
      rimas: [[roja, gris]],
      acentos: [{ ...casa, tonica: 1 }],
    };
    expect(marcarComoRima(previas, [luna, fuego])).toEqual({
      rimas: [
        [roja, gris],
        [fuego, luna],
      ],
      acentos: previas.acentos,
    });
  });

  it('un fragmento ya marcado une los dos conjuntos en vez de duplicarse', () => {
    const previas = marcarComoRima(SIN_CORRECCIONES, [casa, fuego]);
    expect(marcarComoRima(previas, [fuego, luna]).rimas).toEqual([[casa, fuego, luna]]);
  });

  it('si el fragmento nuevo pisa a uno viejo, vale el nuevo', () => {
    const previas = marcarComoRima(SIN_CORRECCIONES, [casa, fuego]);
    const casaRoja = rangoDe(LETRA, 'casa roja');
    expect(marcarComoRima(previas, [casaRoja, luna]).rimas).toEqual([[casaRoja, fuego, luna]]);
  });
});

describe('quitar una rima manual', () => {
  const casa = rangoDe(LETRA, 'casa');
  const fuego = rangoDe(LETRA, 'fuego');
  const luna = rangoDe(LETRA, 'luna');
  const previas = marcarComoRima(SIN_CORRECCIONES, [casa, fuego, luna]);

  it('es posible si la selección o el cursor tocan un fragmento marcado', () => {
    expect(hayRimaManual(previas, [casa])).toBe(true);
    expect(hayRimaManual(previas, [{ inicio: casa.fin, fin: casa.fin }])).toBe(true);
    expect(hayRimaManual(previas, [rangoDe(LETRA, 'roja')])).toBe(false);
    expect(hayRimaManual(SIN_CORRECCIONES, [casa])).toBe(false);
  });

  it('quita solo los fragmentos tocados', () => {
    expect(quitarRima(previas, [luna]).rimas).toEqual([[casa, fuego]]);
  });

  it('elimina el conjunto si no le quedan dos', () => {
    expect(quitarRima(previas, [casa, luna]).rimas).toEqual([]);
  });

  it('es la inversa de marcar', () => {
    const marcada = marcarComoRima(SIN_CORRECCIONES, [casa, fuego]);
    expect(quitarRima(marcada, [casa, fuego])).toEqual(SIN_CORRECCIONES);
  });
});

describe('acentos forzados', () => {
  const casa = rangoDe(LETRA, 'casa');
  const fuego = rangoDe(LETRA, 'fuego');

  it('una palabra tiene un solo acento: el último', () => {
    const una = forzarAcento(SIN_CORRECCIONES, { ...casa, tonica: 1 });
    const dos = forzarAcento(una, { ...fuego, tonica: 0 });
    expect(forzarAcento(dos, { ...casa, tonica: null }).acentos).toEqual([
      { ...fuego, tonica: 0 },
      { ...casa, tonica: null },
    ]);
  });

  it('se consulta y se quita por el rango exacto de la palabra', () => {
    const una = forzarAcento(SIN_CORRECCIONES, { ...casa, tonica: 1 });
    expect(acentoDe(una, casa)?.tonica).toBe(1);
    expect(acentoDe(una, { inicio: 0, fin: 3 })).toBeUndefined();
    expect(quitarAcento(una, casa).acentos).toEqual([]);
    expect(quitarAcento(una, fuego).acentos).toHaveLength(1);
  });
});
