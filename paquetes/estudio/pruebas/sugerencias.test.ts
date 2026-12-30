import { describe, expect, it } from 'vitest';
import { cambioMinimo } from '../src/logica/cambio-minimo';
import {
  agruparSugerencias,
  clavesDelTramo,
  insercionDe,
  parametrosDeRimas,
  tramoPorConsultar,
  type FiltrosDeRima,
} from '../src/logica/sugerencias';
import { cargarDiccionarioIngles, cortar, rangoDe, versosDe } from './ayudas';

const TEXTO = 'mente frágil, pero\nsiempre voy ágil\n\nkeep the flow';
const VERSOS = versosDe(TEXTO);
const cursorEn = (posicion: number) => ({ inicio: posicion, fin: posicion });

describe('tramoPorConsultar', () => {
  const consultar = (inicio: number, fin: number, palabra = null as ReturnType<typeof rangoDe> | null) =>
    tramoPorConsultar(TEXTO, VERSOS, { inicio, fin }, palabra);

  it('sin selección, la palabra bajo el cursor; sin palabra, nada', () => {
    const fragil = rangoDe(TEXTO, 'frágil');
    expect(consultar(fragil.inicio + 2, fragil.inicio + 2, fragil)).toEqual(fragil);
    expect(consultar(0, 0)).toBeNull();
  });

  it('con selección, el tramo elegido sin los espacios de los bordes', () => {
    const { inicio, fin } = rangoDe(TEXTO, ' voy ágil');
    expect(consultar(inicio, fin, rangoDe(TEXTO, 'siempre'))).toEqual(rangoDe(TEXTO, 'voy ágil'));
  });

  it('si abarca varios versos, vale el último con texto: ahí cae la rima', () => {
    const inicio = rangoDe(TEXTO, 'frágil').inicio;
    const fin = rangoDe(TEXTO, 'keep').inicio;
    expect(cortar(TEXTO, consultar(inicio, fin) ?? cursorEn(0))).toBe('siempre voy ágil');
    expect(consultar(12, 13)).toBeNull();
  });
});

describe('clavesDelTramo', () => {
  const clavesDe = (texto: string, fragmento: string, opciones = {}) =>
    clavesDelTramo(texto, versosDe(texto, opciones), rangoDe(texto, fragmento), opciones);

  it('frágil y ágil comparten la clave consonante', () => {
    const fragil = clavesDe(TEXTO, 'frágil');
    expect(fragil).toMatchObject({ palabra: 'frágil', cantidadSilabas: 2 });
    expect(fragil?.claveConsonante).toBe(clavesDe(TEXTO, 'voy ágil')?.claveConsonante);
  });

  it('en un verso que no es el primero, cuenta desde su inicio', () => {
    expect(clavesDe(TEXTO, 'voy ágil')).toMatchObject({ palabra: 'ágil', cantidadSilabas: 3 });
  });

  it('lee el inglés con su diccionario y respeta el acento forzado', () => {
    const diccionarioIngles = cargarDiccionarioIngles();
    const conIngles = { diccionarioIngles };
    expect(clavesDe(TEXTO, 'flow', conIngles)?.claveConsonante).toBe(
      clavesDe('keep the show', 'show', conIngles)?.claveConsonante,
    );
    const texto = 'nada\nla palabra canto';
    const acentosForzados = [{ ...rangoDe(texto, 'canto'), tonica: 1 }];
    expect(clavesDe(texto, 'canto')?.claveAsonante).toBe('A-o');
    expect(clavesDe(texto, 'canto', { acentosForzados })?.claveAsonante).toBe('O');
  });
});

describe('parametrosDeRimas', () => {
  const claves = {
    palabra: 'frágil',
    cantidadSilabas: 2,
    claveConsonante: 'A-i:ajil',
    claveAsonante: 'A-i',
  };
  const filtros: FiltrosDeRima = { tipo: 'consonante', idioma: 'espanol', silabas: null };

  it('envía la clave del tipo elegido y excluye la palabra consultada', () => {
    expect(parametrosDeRimas(claves, filtros)).toEqual({
      clave: 'A-i:ajil',
      tipo: 'consonante',
      idioma: 'espanol',
      excluir: 'frágil',
      limite: '60',
    });
    expect(parametrosDeRimas(claves, { ...filtros, tipo: 'asonante' }).clave).toBe('A-i');
  });

  it('solo envía los filtros puestos', () => {
    const parametros = parametrosDeRimas(claves, { ...filtros, idioma: 'todos', silabas: 3 });
    expect(parametros).not.toHaveProperty('idioma');
    expect(parametros.silabas).toBe('3');
  });

  it('separa las consonantes de las asonantes', () => {
    const sugerencia = (palabra: string, claveConsonante: string) =>
      ({ palabra, claveConsonante, idioma: 'espanol', silabas: 2 }) as const;
    const agil = sugerencia('ágil', 'A-i:ajil');
    const facil = sugerencia('fácil', 'A-i:asil');
    expect(agruparSugerencias([facil, agil], 'A-i:ajil')).toEqual({
      consonantes: [agil],
      asonantes: [facil],
    });
  });
});

describe('insercionDe', () => {
  const insertar = (
    texto: string,
    [inicio, fin]: readonly [number, number],
    palabra: string | null,
    sugerencia = 'ágil',
    consultada = 'frágil',
  ) => {
    const lugar = {
      texto,
      seleccion: { inicio, fin },
      palabra: palabra === null ? null : rangoDe(texto, palabra),
      consultada,
    };
    const cambio = insercionDe(lugar, sugerencia);
    return texto.slice(0, cambio.inicio) + cambio.texto + texto.slice(cambio.fin);
  };

  it('reemplaza la selección, sin comerse los espacios de los bordes', () => {
    expect(insertar('soy frágil hoy', [4, 10], 'frágil')).toBe('soy ágil hoy');
    expect(insertar('soy frágil hoy', [3, 11], null)).toBe('soy ágil hoy');
  });

  it('con el cursor en la palabra consultada, la reemplaza', () => {
    expect(insertar('soy frágil hoy', [6, 6], 'frágil')).toBe('soy ágil hoy');
    expect(insertar('Frágil', [6, 6], 'Frágil')).toBe('Ágil');
  });

  it('con el cursor en un lugar vacío, la inserta con los espacios que faltan', () => {
    expect(insertar('', [0, 0], null)).toBe('ágil');
    expect(insertar('voy ', [4, 4], null)).toBe('voy ágil');
    expect(insertar('uno, dos', [4, 4], null)).toBe('uno, ágil dos');
    expect(insertar('voy\nya', [4, 4], 'ya')).toBe('voy\nya ágil');
  });

  it('con el cursor en otra palabra, no la parte: va después', () => {
    expect(insertar('siempre voy', [3, 3], 'siempre')).toBe('siempre ágil voy');
    expect(insertar('siempre', [7, 7], 'siempre')).toBe('siempre ágil');
  });
});

describe('cambioMinimo', () => {
  const aplicar = (antes: string, despues: string) => {
    const cambio = cambioMinimo(antes, despues);
    if (cambio === null) return antes;
    return antes.slice(0, cambio.from) + cambio.insert + antes.slice(cambio.to);
  };

  it('toca solo lo distinto', () => {
    expect(cambioMinimo('uno dos tres', 'uno 2 tres')).toEqual({ from: 4, to: 7, insert: '2' });
    expect(cambioMinimo('igual', 'igual')).toBeNull();
  });

  it.each([
    ['', 'nuevo'],
    ['viejo', ''],
    ['aaa', 'aa'],
    ['aa', 'aaaa'],
    ['abcabc', 'abc'],
    ['🎤 uno', '🎧 uno'],
    ['uno 🎤', 'uno 🎧'],
  ])('de «%s» a «%s» llega al texto exacto', (antes, despues) => {
    expect(aplicar(antes, despues)).toBe(despues);
  });

  it('no parte un carácter de dos unidades', () => {
    expect(cambioMinimo('a🎤b', 'a🎧b')).toEqual({ from: 1, to: 3, insert: '🎧' });
  });
});
