import { describe, expect, it } from 'vitest';
import { analizarVerso, crearDiccionarioEnMemoria, PERFILES } from '../src/index';
import { entrada, fonemasCon, INGLES, lecturasCon, metricaCon, tonicasDe } from './ayudas';

const CON_INGLES = { diccionarioIngles: INGLES };

describe('orden de lectura', () => {
  it.each([
    // solo inglesa
    ['flow', ['flou/ingles']],
    ['beat', ['bit/ingles']],
    ['cash', ['kach/ingles']],
    ['Freestyle', ['fri-stail/ingles']],
    // ambigua: español por defecto
    ['come pan', ['ko-me/espanol', 'pan/espanol']],
    ['come', ['ko-me/espanol']],
    ['son real', ['son/espanol', 'rre-al/espanol']],
    // ambigua: inglés solo si todas sus vecinas inmediatas son solo inglesas
    ['come on', ['kam/ingles', 'an/ingles']],
    ['the son', ['de/ingles', 'san/ingles']],
    ['the once of', ['de/ingles', 'uans/ingles', 'ab/ingles']],
    ['flow come pan', ['flou/ingles', 'ko-me/espanol', 'pan/espanol']],
    ['come me on', ['ko-me/espanol', 'me/espanol', 'an/ingles']],
    // partícula del español: no cambia de idioma por su vecina
    ['la street', ['la/espanol', 'strit/ingles']],
    // reglas del español
    ['mi casa', ['mi/espanol', 'ka-sa/espanol']],
  ])('%s → %j', (verso, esperado) => {
    expect(lecturasCon(verso, CON_INGLES)).toEqual(esperado);
  });

  it('flow y show riman en consonante: mismos sonidos desde la vocal tónica', () => {
    const [flow, show] = analizarVerso('flow show', CON_INGLES).silabas;
    expect(flow?.nucleo).toBe('o');
    expect(show?.nucleo).toBe('o');
    expect([flow?.fonemas.slice(-2), show?.fonemas.slice(-2)]).toEqual(['ou', 'ou']);
  });

  it('cash comparte vocal tónica con más', () => {
    const nucleos = analizarVerso('más cash', CON_INGLES).silabas.map(({ nucleo }) => nucleo);
    expect(nucleos).toEqual(['a', 'a']);
  });

  it('consulta igual una palabra con tilde escrita como una letra o como dos', () => {
    const diccionarioUsuario = crearDiccionarioEnMemoria([entrada("jo=yo sé='sei")]);
    for (const forma of ['NFC', 'NFD']) {
      const texto = 'José'.normalize(forma);
      expect(lecturasCon(texto, { diccionarioUsuario })).toEqual(['yo-sei/usuario']);
      expect(analizarVerso(texto, { diccionarioUsuario }).silabas.at(-1)?.fin).toBe(texto.length);
    }
  });

  it('con la s final omitida, tampoco se pronuncia en las palabras inglesas', () => {
    expect(fonemasCon('beats', { ...CON_INGLES, perfil: PERFILES.caribeno })).toBe('bit');
  });
});

describe('apóstrofo interno', () => {
  it.each([["don't"], ['don’t'], ["DON'T"]])('%s es una sola palabra', (texto) => {
    const { palabras } = analizarVerso(texto, CON_INGLES);
    expect(palabras).toHaveLength(1);
    expect(palabras[0]?.silabas).toMatchObject([{ inicio: 0, fin: 5, fonemas: 'dount' }]);
  });

  it('se parte si la forma completa no está en el diccionario de inglés', () => {
    expect(lecturasCon("pa'lante", CON_INGLES)).toEqual(['pa/espanol', 'lan-te/espanol']);
  });

  it('se parte si no hay diccionario de inglés', () => {
    expect(analizarVerso("don't").palabras).toHaveLength(1);
    expect(analizarVerso("don't").palabras[0]).toMatchObject({ inicio: 0, fin: 3 });
  });
});

describe('palabras átonas del inglés', () => {
  it.each([
    ['the flow of the street', ['flow', 'street']],
    ['the beat you flow', ['beat', 'flow']],
    ['into the flow', ['flow']],
    // la última del verso siempre es tónica
    ['flow on', ['flow', 'on']],
    ['into', ['in']],
  ])('%s → %j', (verso, esperado) => {
    expect(tonicasDe(verso, CON_INGLES)).toEqual(esperado);
  });

  it('una palabra ambigua leída en español usa las átonas del español', () => {
    expect(tonicasDe('sin pan', CON_INGLES)).toEqual(['pan']);
  });
});

describe('sinalefa según los sonidos reales', () => {
  it.each([
    // termina y empieza en sonido vocálico, sea cual sea la lectura
    ['flow alto', '3/2'],
    ['la all', '2/1'],
    ['mi hours', '3/2'],
    // «beat» se escribe con vocales pero suena con consonantes en los bordes
    ['mi beat alto', '4/4'],
    // «one» empieza con u semivocal, como «la huella»
    ['la one', '2/2'],
    ['mi wait', '2/2'],
    // «day» termina como «rey»
    ['day alto', '3/3'],
  ])('"%s" → %s', (verso, esperado) => {
    expect(metricaCon(verso, CON_INGLES)).toBe(esperado);
  });
});

describe('diccionario del usuario', () => {
  const diccionarioUsuario = crearDiccionarioEnMemoria([
    entrada("flow='flo"),
    entrada("gian='yan"),
    entrada("come='kom"),
    entrada("dni='dni"),
    entrada("de='de"),
  ]);

  it.each([
    ['flow', 'flo/usuario'],
    ['Gian', 'yan/usuario'],
    ['come', 'kom/usuario'],
    ['DNI', 'dni/usuario'],
  ])('%s → %s, por encima de cualquier otra lectura', (texto, esperado) => {
    expect(lecturasCon(texto, { ...CON_INGLES, diccionarioUsuario })).toEqual([esperado]);
  });

  it('funciona sin diccionario de inglés', () => {
    expect(lecturasCon('Gian canta', { diccionarioUsuario })).toEqual([
      'yan/usuario',
      'kan-ta/espanol',
    ]);
  });

  it('respeta el acento de la entrada aunque la palabra sea átona', () => {
    expect(tonicasDe('de casa', { diccionarioUsuario })).toEqual(['de', 'ca']);
  });

  it('una palabra corregida deja de contar como vecina solo inglesa', () => {
    expect(lecturasCon('son flow', { ...CON_INGLES, diccionarioUsuario })).toEqual([
      'son/espanol',
      'flo/usuario',
    ]);
  });

  it('rechaza entradas cuyas sílabas no cubren la palabra', () => {
    const silabas = [{ fonemas: 'flou', nucleo: 'o', tonica: true, letras: 3 }] as const;
    expect(() => crearDiccionarioEnMemoria([{ palabra: 'flow', silabas }])).toThrow('flow');
  });

  it('rechaza sílabas sin su vocal núcleo', () => {
    const silabas = [{ fonemas: 'flou', nucleo: 'a', tonica: true, letras: 4 }] as const;
    expect(() => crearDiccionarioEnMemoria([{ palabra: 'flow', silabas }])).toThrow('núcleo');
  });
});

describe('sin diccionario de inglés', () => {
  it.each([
    // las palabras se leen con reglas del español
    ['flow', ['flou/espanol']],
    ['come on', ['ko-me/espanol', 'on/espanol']],
    // los números, siempre en español
    ['24', ['bein-ti-kua-tro/numero']],
    ['24 hours', ['bein-ti-kua-tro/numero', 'ours/espanol']],
    ['24/7', ['bein-ti-kua-tro/numero', 'sie-te/numero']],
    // las siglas
    ['DNI', ['de-e-ne-i/sigla']],
    ['ONU', ['o-nu/sigla']],
    ['MC DJ', ['em-si/sigla', 'di-yei/sigla']],
    ['OG VIP', ['ou-yi/sigla', 'bi-ai-pi/sigla']],
    ['vivo en LA', ['bi-bo/espanol', 'en/espanol', 'el-ei/sigla']],
    ['vivo en NY', ['bi-bo/espanol', 'en/espanol', 'en-uai/sigla']],
  ])('%s → %j', (texto, esperado) => {
    expect(lecturasCon(texto, {})).toEqual(esperado);
  });

  it('LA es el artículo en un verso escrito en mayúsculas', () => {
    expect(fonemasCon('LA CALLE', {})).toBe('la-ka-ye');
    expect(tonicasDe('LA CALLE')).toEqual(['CA']);
  });

  it('una palabra común en mayúsculas conserva sus sílabas y su acento', () => {
    expect(fonemasCon('ÁRBOL', {})).toBe('ar-bol');
    expect(tonicasDe('ÁRBOL')).toEqual(['ÁR']);
  });

  it('un número es una palabra más para la sinalefa', () => {
    expect(metricaCon('la 1 isla', {})).toBe('5/3');
  });
});

describe('offsets con lecturas mezcladas', () => {
  it.each([
    'Freestyle 🔥 come on, DNI y ONU',
    'don’t wait: el DJ pone el BEAT',
    'canción en el VIP'.normalize('NFD'),
  ])('las sílabas de cada palabra la reconstruyen: %s', (texto) => {
    for (const palabra of analizarVerso(texto, CON_INGLES).palabras) {
      const unidas = palabra.silabas.map(({ inicio, fin }) => texto.slice(inicio, fin)).join('');
      expect(unidas).toBe(texto.slice(palabra.inicio, palabra.fin));
    }
  });
});
