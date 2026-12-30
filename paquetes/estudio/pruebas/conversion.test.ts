import type { PalabraPronunciada } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { VALIDADORES } from '../src/almacen/validacion';
import type { Ajustes } from '../src/logica/ajustes';
import {
  ajustesDeDatos,
  contenidoDeLetra,
  correccionesDe,
  datosDeAjustes,
  datosDePronunciaciones,
  leerVista,
} from '../src/logica/conversion';
import type { Correcciones } from '../src/logica/correcciones';
import { VISTA_INICIAL } from '../src/logica/vista';

describe('ajustes', () => {
  it.each(['2', '4', '8', '16', 'todo'] as const)('el alcance %s va y vuelve igual', (alcance) => {
    const ajustes: Ajustes = { perfil: 'caribeno', tolerancia: 'flexible', alcance };
    const datos = datosDeAjustes(ajustes);
    expect(datos.alcanceVersos).toBe(alcance === 'todo' ? 'todo' : Number(alcance));
    expect(VALIDADORES.ajustes(datos).valido).toBe(true);
    expect(ajustesDeDatos(datos)).toEqual(ajustes);
  });

  it.each([
    [5, '8'],
    [1, '2'],
    [16, '16'],
    [500, 'todo'],
  ] as const)('un alcance %s que no se ofrece pasa al siguiente mayor, %s', (alcanceVersos, alcance) => {
    const datos = { perfil: 'latino', tolerancia: 'estricta', alcanceVersos } as const;
    expect(ajustesDeDatos(datos).alcance).toBe(alcance);
  });
});

describe('letra', () => {
  const correcciones: Correcciones = {
    rimas: [
      [
        { inicio: 0, fin: 3 },
        { inicio: 4, fin: 7 },
      ],
    ],
    acentos: [{ inicio: 0, fin: 3, tonica: null }],
  };

  it('el texto y las correcciones van y vuelven iguales', () => {
    const contenido = contenidoDeLetra('sol gol', correcciones);
    expect(contenido).toEqual({
      texto: 'sol gol',
      rimasManuales: correcciones.rimas,
      acentosForzados: correcciones.acentos,
    });
    expect(correccionesDe(contenido)).toEqual(correcciones);
  });

  it('descarta campos ajenos al contrato', () => {
    const rango = { inicio: 0, fin: 3, extra: true };
    const { rimasManuales } = contenidoDeLetra('sol', { rimas: [[rango, rango]], acentos: [] });
    expect(rimasManuales[0]?.[0]).toEqual({ inicio: 0, fin: 3 });
  });
});

describe('pronunciaciones', () => {
  it('quedan con la forma del contrato, sin la clase que usa el diccionario de inglés', () => {
    const silabas = [{ fonemas: 'du', nucleo: 'u', tonica: true, letras: 2 }] as const;
    const entrada: PalabraPronunciada = { palabra: 'du', silabas, clase: 'ambigua' };
    const pronunciaciones = datosDePronunciaciones([entrada]);
    expect(pronunciaciones).toEqual([{ palabra: 'du', silabas }]);
    expect(VALIDADORES.libretas({ nombre: 'x', pronunciaciones }).valido).toBe(true);
  });
});

describe('vista', () => {
  it('conserva una vista válida', () => {
    const vista = { filtro: 'multisilabicas', minimoInternas: 3, ecos: false, calcos: false };
    expect(leerVista(vista)).toEqual(vista);
  });

  it.each([[undefined], [null], ['x'], [{ filtro: 'otro', minimoInternas: 2 }], [{ filtro: 'todas', minimoInternas: 9 }]])(
    'ante %j usa la inicial',
    (guardada) => {
      expect(leerVista(guardada)).toEqual(VISTA_INICIAL);
    },
  );
});
