import { describe, expect, it } from 'vitest';
import {
  analizarLetra,
  calcularClavesDeRima,
  crearDiccionarioEnMemoria,
  type OpcionesDeClaves,
} from '../src/index';
import { entrada, INGLES } from './ayudas';

const CON_INGLES: OpcionesDeClaves = { diccionarioIngles: INGLES };

function rangoDe(texto: string, fragmento: string) {
  const inicio = texto.indexOf(fragmento);
  return { inicio, fin: inicio + fragmento.length };
}

describe('claves de una palabra', () => {
  it.each([
    ['frágil', 'A-i:ajil', 'A-i', 2],
    ['ágil', 'A-i:ajil', 'A-i', 2],
    ['corazón', 'O:on', 'O', 3],
    ['música', 'U-i-a:usika', 'U-i-a', 3],
    ['viuda', 'U-a:uda', 'U-a', 2],
  ])('%s → %s', (palabra, claveConsonante, claveAsonante, cantidadSilabas) => {
    expect(calcularClavesDeRima(palabra)).toEqual({
      palabra,
      cantidadSilabas,
      claveConsonante,
      claveAsonante,
    });
  });

  it('usa la pronunciación del diccionario de inglés', () => {
    const flow = calcularClavesDeRima('flow', CON_INGLES);
    expect(flow?.claveConsonante).toBe('O:ou');
    expect(calcularClavesDeRima('show', CON_INGLES)?.claveConsonante).toBe(flow?.claveConsonante);
  });

  it('parte de la última tónica cuando la palabra tiene dos', () => {
    expect(calcularClavesDeRima('freestyle', CON_INGLES)?.claveConsonante).toBe('A:ail');
    expect(calcularClavesDeRima('fácilmente')?.claveConsonante).toBe('E-e:ente');
  });

  it('una palabra átona sola se toma como tónica', () => {
    expect(calcularClavesDeRima('para')?.claveConsonante).toBe('A-a:ara');
  });

  it('normaliza la palabra que devuelve', () => {
    expect(calcularClavesDeRima('FRÁGIL,')?.palabra).toBe('frágil');
  });

  it('sin sílabas no hay claves', () => {
    expect(calcularClavesDeRima(' ¡! ')).toBeNull();
  });
});

describe('claves de un tramo', () => {
  it('salen de su última palabra, y cuenta las sílabas de todo el tramo', () => {
    expect(calcularClavesDeRima('mente frágil')).toEqual({
      palabra: 'frágil',
      cantidadSilabas: 4,
      claveConsonante: 'A-i:ajil',
      claveAsonante: 'A-i',
    });
  });

  it('con un rango, la palabra se lee según las vecinas de su verso', () => {
    const verso = 'show come on';
    const rango = rangoDe(verso, 'come');
    expect(calcularClavesDeRima(verso, { ...CON_INGLES, rango })?.claveConsonante).toBe('A:am');
    expect(calcularClavesDeRima('come', CON_INGLES)?.claveConsonante).toBe('O-e:ome');
  });

  it('un rango que corta una palabra se amplía hasta cubrirla', () => {
    const verso = 'siempre frágil vuelo';
    const claves = calcularClavesDeRima(verso, { rango: rangoDe(verso, 'gil') });
    expect(claves).toEqual(calcularClavesDeRima('frágil'));
  });

  it('un rango con solo palabras átonas toma como tónica la última', () => {
    const verso = 'voy para la casa';
    const claves = calcularClavesDeRima(verso, { rango: rangoDe(verso, 'para') });
    expect(claves).toEqual(calcularClavesDeRima('para'));
  });

  it('respeta el acento forzado', () => {
    const acentosForzados = [{ inicio: 0, fin: 4, tonica: 1 }];
    expect(calcularClavesDeRima('casa', { acentosForzados })?.claveConsonante).toBe('A:a');
  });

  it('un rango que no toca ninguna sílaba no tiene claves', () => {
    expect(calcularClavesDeRima('casa  ', { rango: { inicio: 5, fin: 6 } })).toBeNull();
  });
});

describe('coherencia con la detección de rimas', () => {
  const PALABRAS = [
    ...['frágil', 'ágil', 'casa', 'pasa', 'caza', 'mapa', 'amor', 'dolor', 'sol', 'no', 'yo'],
    ...['ciudad', 'verdad', 'música', 'rústica', 'cuida', 'vida', 'viuda', 'muda', 'día', 'seria'],
    ...['materia', 'lluvia', 'rubia', 'flow', 'show', 'cash', 'más', 'beat', 'aquí', 'rey', 'ley'],
    'area',
  ];
  const diccionarioIngles = crearDiccionarioEnMemoria([
    ...["flow='flou", "show='chou", "beat='bit", "cash='kach", "a='e re=ri a=a"].map((s) =>
      entrada(s),
    ),
  ]);

  it('dos palabras comparten clave si y solo si el motor dice que riman', () => {
    const diferencias: string[] = [];
    for (const una of PALABRAS) {
      for (const otra of PALABRAS) {
        if (una === otra) continue;
        const [tramo] = analizarLetra(`${una}\n${otra}`, { diccionarioIngles }).versos[0]?.tramos ?? [];
        const a = calcularClavesDeRima(una, { diccionarioIngles });
        const b = calcularClavesDeRima(otra, { diccionarioIngles });
        const segunClaves =
          a?.claveConsonante === b?.claveConsonante
            ? 'consonante'
            : a?.claveAsonante === b?.claveAsonante
              ? 'asonante'
              : undefined;
        if (segunClaves !== tramo?.tipo) diferencias.push(`${una}/${otra}: ${tramo?.tipo}`);
      }
    }
    expect(diferencias).toEqual([]);
  });
});
