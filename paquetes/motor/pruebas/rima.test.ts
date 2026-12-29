import { describe, expect, it } from 'vitest';
import { PERFILES, type OpcionesAnalisis } from '../src/index';
import { INGLES, tramosDe } from './ayudas';

const FLEXIBLE: OpcionesAnalisis = { tolerancia: 'flexible' };
const CON_INGLES: OpcionesAnalisis = { diccionarioIngles: INGLES };

type Caso = [regla: string, letra: string, tramos: string[]];

/** Una letra que la regla excluye y otra, casi igual, que sí rima. */
type Contraste = [regla: string, excluida: string, control: string, tramosDelControl: string[]];

describe('casos de referencia', () => {
  it.each<Caso>([
    [
      'mente frágil / siempre ágil',
      'mente frágil\nsiempre ágil',
      [
        '0:1 «mente frágil» e-e-a-i 4 asonante exacta final',
        '1:1 «siempre ágil» e-e-a-i 4 asonante exacta final',
      ],
    ],
    [
      'caminando solo / imaginando todo',
      'caminando solo\nimaginando todo',
      [
        '0:1 «caminando solo» a-i-a-o-o-o 6 asonante exacta final',
        '1:1 «maginando todo» a-i-a-o-o-o 6 asonante exacta final',
      ],
    ],
    [
      'cash / más',
      'quiero cash\ndame más',
      ['0:1 «cash» a 1 asonante exacta final', '1:1 «más» a 1 asonante exacta final'],
    ],
    [
      'flow / show',
      'mi flow\nel show',
      ['0:1 «flow» o 1 consonante exacta final', '1:1 «show» o 1 consonante exacta final'],
    ],
  ])('%s', (_nombre, letra, esperado) => {
    expect(tramosDe(letra, CON_INGLES)).toEqual(esperado);
  });
});

describe('tolerancia estricta', () => {
  it.each<Caso>([
    [
      'una final aguda se extiende hacia la izquierda',
      'una canción\nun corazón',
      [
        '0:1 «canción» a-o 2 consonante exacta final',
        '1:1 «razón» a-o 2 consonante exacta final',
      ],
    ],
    [
      'una final esdrújula incluye las átonas que siguen a la tónica',
      'cántaro\nsábado',
      [
        '0:1 «cántaro» a-a-o 3 asonante exacta final',
        '1:1 «sábado» a-a-o 3 asonante exacta final',
      ],
    ],
    [
      'una rima interna puede estar en un solo verso',
      'la casa de la masa negra',
      [
        '0:1 «la casa» a-a-a 3 consonante exacta',
        '0:1 «la masa» a-a-a 3 consonante exacta',
      ],
    ],
    [
      'dos palabras distintas riman aunque compartan su terminación',
      'sentimiento\npensamiento',
      [
        '0:1 «miento» e-o 2 consonante exacta final',
        '1:1 «miento» e-o 2 consonante exacta final',
      ],
    ],
    [
      'las sílabas de un número comparten su rango',
      'tengo 24\nmi gato',
      [
        '0:1 «24» i-a-o 3 asonante exacta final',
        '1:1 «mi gato» i-a-o 3 asonante exacta final',
      ],
    ],
  ])('%s', (_regla, letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
  });

  it.each<Contraste>([
    [
      'el esqueleto debe ser el mismo',
      'mi casa\nun peso',
      'mi casa\nun mapa',
      ['0:1 «casa» a-a 2 asonante exacta final', '1:1 «mapa» a-a 2 asonante exacta final'],
    ],
    [
      'el patrón de tónicas debe ser el mismo',
      'papa\nmamá',
      'papa\nmama',
      ['0:1 «papa» a-a 2 asonante exacta final', '1:1 «mama» a-a 2 asonante exacta final'],
    ],
    [
      'sin una tónica no hay rima: «de la» / «que la»',
      'de la paz\nque la sed',
      'de la paz\nque la más',
      [
        '0:1 «de la paz» e-a-a 3 consonante exacta final',
        '1:1 «que la más» e-a-a 3 consonante exacta final',
      ],
    ],
    [
      'compartir una sola tónica a mitad del verso no cuenta',
      'el pan duro\nla sal fina',
      'el pan duro\nla sal junto',
      [
        '0:1 «pan duro» a-u-o 3 asonante exacta final',
        '1:1 «sal junto» a-u-o 3 asonante exacta final',
      ],
    ],
    [
      'las mismas palabras no riman, sin importar mayúsculas ni puntuación',
      'Mi casa.\n¡mi CASA!',
      'Mi casa.\n¡mi MASA!',
      [
        '0:1 «Mi casa» i-a-a 3 consonante exacta final',
        '1:1 «mi MASA» i-a-a 3 consonante exacta final',
      ],
    ],
    [
      'las mismas palabras no riman aunque cambie lo que las rodea',
      'vi la casa hoy\nen la casa gris',
      'vi la casa hoy\nen la masa gris',
      ['0:1 «la casa» a-a-a 3 consonante exacta', '1:1 «la masa» a-a-a 3 consonante exacta'],
    ],
    [
      'un tramo no cruza de un verso a otro',
      'gran cu\nna\nmi luna',
      'gran cuna\nmi luna',
      ['0:1 «cuna» u-a 2 consonante exacta final', '1:1 «luna» u-a 2 consonante exacta final'],
    ],
  ])('%s', (_regla, excluida, control, tramosDelControl) => {
    expect(tramosDe(control)).toEqual(tramosDelControl);
    expect(tramosDe(excluida)).toEqual([]);
  });

  it('el perfil decide si la «s» final impide la rima consonante', () => {
    const letra = 'todo más\nmi papá';
    const conTipo = (tipo: string) => [
      `0:1 «más» a 1 ${tipo} exacta final`,
      `1:1 «pá» a 1 ${tipo} exacta final`,
    ];
    expect(tramosDe(letra)).toEqual(conTipo('asonante'));
    expect(tramosDe(letra, { perfil: PERFILES.caribeno })).toEqual(conTipo('consonante'));
  });

  it('un acento forzado cambia lo que rima', () => {
    const letra = 'papa\nmamá';
    expect(tramosDe(letra, { acentosForzados: [{ inicio: 5, fin: 9, tonica: 0 }] })).toEqual([
      '0:1 «papa» a-a 2 asonante exacta final',
      '1:1 «mamá» a-a 2 asonante exacta final',
    ]);
  });

  it('sin tónicas en el verso no hay rima final', () => {
    const letra = 'un pan\nmi plan';
    const sinTonicas = [{ inicio: 7 + 3, fin: 7 + 7, tonica: null }];
    expect(tramosDe(letra)).toHaveLength(2);
    expect(tramosDe(letra, { acentosForzados: sinTonicas })).toEqual([]);
  });
});

describe('tolerancia flexible', () => {
  /** Lo que la regla acepta, y lo que da la misma letra con tolerancia estricta. */
  it.each<[regla: string, letra: string, flexible: string[], estricta: string[]]>([
    [
      'e equivale a i en átonas',
      'madre\nágil',
      [
        '0:1 «madre» a-e 2 asonante aproximada final',
        '1:1 «ágil» a-i 2 asonante aproximada final',
      ],
      [],
    ],
    [
      'o equivale a u en átonas',
      'campo\ncactus',
      [
        '0:1 «campo» a-o 2 asonante aproximada final',
        '1:1 «cactus» a-u 2 asonante aproximada final',
      ],
      [],
    ],
    [
      'una átona interior distinta en un tramo de 4',
      'casa negra\nmaso prieta',
      [
        '0:1 «casa negra» a-a-e-a 4 asonante aproximada final',
        '1:1 «maso prieta» a-o-e-a 4 asonante aproximada final',
      ],
      ['0:1 «negra» e-a 2 asonante exacta final', '1:1 «prieta» e-a 2 asonante exacta final'],
    ],
    [
      'dos átonas distintas no: el tramo se queda con una',
      'casa negra fina\nmaso prieto china',
      [
        '0:1 «negra fina» e-a-i-a 4 asonante aproximada final',
        '1:1 «prieto china» e-o-i-a 4 asonante aproximada final',
      ],
      ['0:1 «fina» i-a 2 consonante exacta final', '1:1 «china» i-a 2 consonante exacta final'],
    ],
    [
      'dos átonas distintas no, tampoco a los lados de una tónica',
      'casa de pena fina\nmasa la seco china',
      [
        '0:1 «casa» a-a 2 consonante exacta',
        '0:2 «pena fina» e-a-i-a 4 asonante aproximada final',
        '1:1 «masa» a-a 2 consonante exacta',
        '1:2 «seco china» e-o-i-a 4 asonante aproximada final',
      ],
      [
        '0:1 «casa» a-a 2 consonante exacta',
        '0:2 «fina» i-a 2 consonante exacta final',
        '1:1 «masa» a-a 2 consonante exacta',
        '1:2 «china» i-a 2 consonante exacta final',
      ],
    ],
    [
      'una átona distinta no se acepta en una aguda de 3 sílabas',
      'calamar\nmaquinar',
      ['0:1 «mar» a 1 consonante exacta final', '1:1 «nar» a 1 consonante exacta final'],
      ['0:1 «mar» a 1 consonante exacta final', '1:1 «nar» a 1 consonante exacta final'],
    ],
    [
      'la átona distinta no puede ser la primera',
      'mi casa negra\nla masa prieta',
      [
        '0:1 «casa negra» a-a-e-a 4 asonante exacta final',
        '1:1 «masa prieta» a-a-e-a 4 asonante exacta final',
      ],
      [
        '0:1 «casa negra» a-a-e-a 4 asonante exacta final',
        '1:1 «masa prieta» a-a-e-a 4 asonante exacta final',
      ],
    ],
    [
      'la átona distinta no puede ser la última',
      'la casa negra\nla masa crespo',
      ['0:1 «la casa» a-a-a 3 consonante exacta', '1:1 «la masa» a-a-a 3 consonante exacta'],
      ['0:1 «la casa» a-a-a 3 consonante exacta', '1:1 «la masa» a-a-a 3 consonante exacta'],
    ],
    [
      'otro patrón de tónicas, si coincide la última',
      'dos gatos\nlos patos',
      [
        '0:1 «dos gatos» o-a-o 3 asonante aproximada final',
        '1:1 «los patos» o-a-o 3 asonante aproximada final',
      ],
      ['0:1 «gatos» a-o 2 consonante exacta final', '1:1 «patos» a-o 2 consonante exacta final'],
    ],
    [
      'otro patrón de tónicas en una rima aguda',
      'yo sé más\nlote más',
      [
        '0:1 «yo sé más» o-e-a 3 asonante aproximada final',
        '1:1 «lote más» o-e-a 3 asonante aproximada final',
      ],
      [],
    ],
    [
      'la s y la n finales no impiden la rima consonante',
      'gatos\nplato',
      [
        '0:1 «gatos» a-o 2 consonante exacta final',
        '1:1 «plato» a-o 2 consonante exacta final',
      ],
      ['0:1 «gatos» a-o 2 asonante exacta final', '1:1 «plato» a-o 2 asonante exacta final'],
    ],
  ])('%s', (_regla, letra, flexible, estricta) => {
    expect(tramosDe(letra, FLEXIBLE)).toEqual(flexible);
    expect(tramosDe(letra)).toEqual(estricta);
  });

  it.each<Contraste>([
    [
      'las tónicas deben ser iguales',
      'peso\npiso',
      'peso\nqueso',
      ['0:1 «peso» e-o 2 consonante exacta final', '1:1 «queso» e-o 2 consonante exacta final'],
    ],
    [
      'una átona distinta no se acepta en tramos de menos de 4',
      'cántaro\ncántico',
      'cántaro\nsábado',
      [
        '0:1 «cántaro» a-a-o 3 asonante exacta final',
        '1:1 «sábado» a-a-o 3 asonante exacta final',
      ],
    ],
    [
      'la átona distinta no puede estar en la única palabra acentuada, tras su tónica',
      'el cántaro\nen sábelo',
      'el cántaro\nen sábado',
      [
        '0:1 «el cántaro» e-a-a-o 4 asonante exacta final',
        '1:1 «en sábado» e-a-a-o 4 asonante exacta final',
      ],
    ],
    [
      'la última tónica debe coincidir',
      'pan seco\nmi padre',
      'pan seco\nmi cuero',
      ['0:1 «seco» e-o 2 asonante exacta final', '1:1 «cuero» e-o 2 asonante exacta final'],
    ],
    [
      'las mismas palabras tampoco riman',
      'mi casa\nla casa',
      'mi casa\nla masa',
      ['0:1 «casa» a-a 2 consonante exacta final', '1:1 «masa» a-a 2 consonante exacta final'],
    ],
  ])('%s', (_regla, excluida, control, tramosDelControl) => {
    expect(tramosDe(control, FLEXIBLE)).toEqual(tramosDelControl);
    expect(tramosDe(excluida, FLEXIBLE)).toEqual([]);
  });
});

describe('alcance', () => {
  // «pan», «sed», «vid» y «luz» no riman con nada de estas letras.
  const DOS_FINALES = [
    '«casa» a-a 2 consonante exacta final',
    '«masa» a-a 2 consonante exacta final',
  ] as const;
  const alAnalizar = (primera: number, segunda: number) => [
    `${primera}:1 ${DOS_FINALES[0]}`,
    `${segunda}:1 ${DOS_FINALES[1]}`,
  ];

  it('por defecto alcanza 4 versos', () => {
    expect(tramosDe('casa\npan\nsed\nvid\nmasa')).toEqual(alAnalizar(0, 4));
    expect(tramosDe('casa\npan\nsed\nvid\nluz\nmasa')).toEqual([]);
  });

  it('admite un número o todo', () => {
    const letra = 'casa\npan\nsed\nvid\nluz\nmasa';
    expect(tramosDe(letra, { alcanceVersos: 5 })).toEqual(alAnalizar(0, 5));
    expect(tramosDe(letra, { alcanceVersos: 'todo' })).toEqual(alAnalizar(0, 5));
    expect(tramosDe('casa\npan\nmasa', { alcanceVersos: 1 })).toEqual([]);
  });

  it('con alcance 0 solo busca dentro de cada verso', () => {
    expect(tramosDe('casa masa\ntaza', { alcanceVersos: 0 })).toEqual([
      '0:1 «casa» a-a 2 consonante exacta',
      '0:1 «masa» a-a 2 consonante exacta final',
    ]);
  });

  it('no cuenta las líneas sin sílabas, y las estrofas no lo cortan', () => {
    expect(tramosDe('casa\n\npan\nsed\n\n  \n🔥\nvid\nmasa')).toEqual(alAnalizar(0, 8));
  });

  describe('a más de 4 versos', () => {
    const conDistancia5 = (primera: string, segunda: string) =>
      `${primera}\npan\nsed\nvid\npan\n${segunda}`;
    const TODO: OpcionesAnalisis = { alcanceVersos: 'todo' };

    it('un tramo de 2 sílabas que no es final no rima', () => {
      expect(tramosDe(conDistancia5('casa sol', 'masa luz'), TODO)).toEqual([]);
      expect(tramosDe('casa sol\npan\nsed\nvid\nmasa luz', TODO)).toEqual([
        '0:1 «casa» a-a 2 consonante exacta',
        '4:1 «masa» a-a 2 consonante exacta',
      ]);
    });

    it('no basta con que uno de los dos sea final', () => {
      expect(tramosDe(conDistancia5('sol casa', 'masa luz'), TODO)).toEqual([]);
    });

    it('un tramo de 3 sílabas desde su primera tónica sí rima', () => {
      expect(tramosDe(conDistancia5('música sol', 'lúdica luz'), TODO)).toEqual([
        '0:1 «música» u-i-a 3 asonante exacta',
        '5:1 «lúdica» u-i-a 3 asonante exacta',
      ]);
    });

    it('las átonas anteriores a la primera tónica no cuentan', () => {
      expect(tramosDe(conDistancia5('la casa sol', 'la masa luz'), TODO)).toEqual([]);
      expect(tramosDe('la casa sol\nla masa luz', TODO)).toHaveLength(2);
    });

    it('dos tramos finales riman aunque midan menos de 3 sílabas', () => {
      expect(tramosDe(conDistancia5('sol casa', 'luz masa'), TODO)).toEqual(alAnalizar(0, 5));
      expect(tramosDe(conDistancia5('sol', 'flor'), TODO)).toEqual([
        '0:1 «sol» o 1 asonante exacta final',
        '5:1 «flor» o 1 asonante exacta final',
      ]);
    });
  });
});

describe('solapamientos', () => {
  it.each<Caso>([
    [
      'dentro de un verso los tramos no se pisan',
      'casa masa taza rasa',
      [
        '0:1 «casa masa» a-a-a-a 4 asonante exacta',
        '0:1 «taza rasa» a-a-a-a 4 asonante exacta final',
      ],
    ],
    [
      'gana el más largo, y el otro conserva lo que queda libre',
      'casa negra fina\nla china\nmasa prieta',
      [
        '0:1 «casa negra» a-a-e-a 4 asonante exacta',
        '0:2 «fina» i-a 2 consonante exacta final',
        '1:2 «china» i-a 2 consonante exacta final',
        '2:1 «masa prieta» a-a-e-a 4 asonante exacta final',
      ],
    ],
    [
      'en empate gana el que termina más cerca del final',
      'casa negra fina\nmasa prieta\nseca china',
      [
        '0:1 «casa» a-a 2 consonante exacta',
        '0:2 «negra fina» e-a-i-a 4 asonante exacta final',
        '1:1 «masa» a-a 2 consonante exacta',
        '2:2 «seca china» e-a-i-a 4 asonante exacta final',
      ],
    ],
    [
      'la cercanía al final se mide en el verso en disputa, no en el de su pareja',
      'casa negra fina sol\nmasa prieta\nseca china pan de luz gris',
      [
        '0:1 «casa» a-a 2 consonante exacta',
        '0:2 «negra fina» e-a-i-a 4 asonante exacta',
        '1:1 «masa» a-a 2 consonante exacta',
        '2:2 «seca china» e-a-i-a 4 asonante exacta',
      ],
    ],
  ])('%s', (_regla, letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
  });

  it('lo que queda al recortar un par debe rimar por sí solo', () => {
    // «casa el cántaro» / «masa en sábelo» pierde «casa»; el resto solo no rima.
    const letra = 'tu prima linda casa el cántaro\nmasa en sábelo\nsu rima fina pasa hoy';
    expect(tramosDe(letra, FLEXIBLE)).toEqual([
      '0:1 «tu prima linda casa» u-i-a-i-a-a-a 7 asonante exacta',
      '1:1 «masa» a-a 2 consonante exacta',
      '2:1 «su rima fina pasa» u-i-a-i-a-a-a 7 asonante exacta',
    ]);
  });

  it('en empate, una coincidencia exacta gana a una aproximada más cercana al final', () => {
    expect(tramosDe('casa negra fina\nseco china\nmasa prieta', FLEXIBLE)).toEqual([
      '0:1 «casa negra» a-a-e-a 4 asonante exacta',
      '0:2 «fina» i-a 2 consonante exacta final',
      '1:2 «china» i-a 2 consonante exacta final',
      '2:1 «masa prieta» a-a-e-a 4 asonante exacta final',
    ]);
  });
});

describe('grupos', () => {
  it.each<Caso>([
    [
      'se numeran por orden de aparición, no por longitud',
      'luna\ncasa negra\nmasa prieta\ncuna',
      [
        '0:1 «luna» u-a 2 consonante exacta final',
        '1:2 «casa negra» a-a-e-a 4 asonante exacta final',
        '2:2 «masa prieta» a-a-e-a 4 asonante exacta final',
        '3:1 «cuna» u-a 2 consonante exacta final',
      ],
    ],
    [
      'la relación es transitiva más allá del alcance',
      'casa\npan\nsed\nvid\nmasa\npan\nsed\nvid\ntaza',
      [
        '0:1 «casa» a-a 2 consonante exacta final',
        '4:1 «masa» a-a 2 consonante exacta final',
        '8:1 «taza» a-a 2 consonante exacta final',
      ],
    ],
    [
      'una palabra repetida entra al grupo por la rima que comparten',
      'casa\nmasa\ncasa',
      [
        '0:1 «casa» a-a 2 consonante exacta final',
        '1:1 «masa» a-a 2 consonante exacta final',
        '2:1 «casa» a-a 2 consonante exacta final',
      ],
    ],
    [
      'un tramo corto entra al grupo del largo que termina igual',
      'caminando solo\nimaginando todo\npoco',
      [
        '0:1 «caminando solo» a-i-a-o-o-o 6 asonante exacta final',
        '1:1 «maginando todo» a-i-a-o-o-o 6 asonante exacta final',
        '2:1 «poco» o-o 2 asonante exacta final',
      ],
    ],
    [
      'el tipo de cada tramo se mide sobre todo su largo',
      'caminando solo\nimaginando todo\npolo',
      [
        '0:1 «caminando solo» a-i-a-o-o-o 6 asonante exacta final',
        '1:1 «maginando todo» a-i-a-o-o-o 6 asonante exacta final',
        '2:1 «polo» o-o 2 consonante exacta final',
      ],
    ],
    [
      'un tramo corto no entra por el comienzo de uno largo',
      'casa negra\nmasa prieta\ntaza',
      [
        '0:1 «casa negra» a-a-e-a 4 asonante exacta final',
        '1:1 «masa prieta» a-a-e-a 4 asonante exacta final',
      ],
    ],
    [
      'dos grupos se unen si un par posterior los relaciona',
      'casa negra\nmasa prieta\nluna fea\ncuna crea',
      [
        '0:1 «casa negra» a-a-e-a 4 asonante exacta final',
        '1:1 «masa prieta» a-a-e-a 4 asonante exacta final',
        '2:1 «luna fea» u-a-e-a 4 asonante exacta final',
        '3:1 «cuna crea» u-a-e-a 4 asonante exacta final',
      ],
    ],
    [
      'un tramo es consonante si lo es con alguno de su grupo',
      'sol\nflor\ncol',
      [
        '0:1 «sol» o 1 consonante exacta final',
        '1:1 «flor» o 1 asonante exacta final',
        '2:1 «col» o 1 consonante exacta final',
      ],
    ],
  ])('%s', (_regla, letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
  });
});
