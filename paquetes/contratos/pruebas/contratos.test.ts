import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  esquemaDatosDeLetra,
  esquemaDatosDePista,
  esquemaIngreso,
  esquemaNuevoEnlace,
  esquemaRegistro,
  ESQUEMAS_DE_RECURSO,
  ID_DE_AJUSTES,
} from '../src';

const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('credenciales', () => {
  it('normaliza el email y respeta la contraseña tal como se escribió', () => {
    const entrada = { nombre: ' Ana ', email: ' ANA@Prueba.Test ', contrasena: ' Clave Larga ' };
    expect(v.parse(esquemaRegistro, entrada)).toEqual({
      nombre: 'Ana',
      email: 'ana@prueba.test',
      contrasena: ' Clave Larga ',
    });
  });

  it('el ingreso no revela los requisitos de la contraseña', () => {
    expect(v.is(esquemaIngreso, { email: 'ana@prueba.test', contrasena: 'x' })).toBe(true);
    expect(v.is(esquemaIngreso, { email: 'ana@prueba.test', contrasena: '' })).toBe(false);
  });
});

describe('datos de una letra', () => {
  const letra = {
    libretaId: ID,
    titulo: '',
    texto: 'ñandú 🎤',
    rimasManuales: [],
    acentosForzados: [],
    copiaDe: null,
  };

  it('mide los rangos en unidades UTF-16', () => {
    const conFin = (fin: number) => ({ ...letra, acentosForzados: [{ inicio: 0, fin, tonica: 1 }] });
    expect(v.is(esquemaDatosDeLetra, conFin(8))).toBe(true);
    expect(v.is(esquemaDatosDeLetra, conFin(9))).toBe(false);
  });

  it('acepta acentos contiguos y rechaza un sustituto suelto', () => {
    const acentosForzados = [
      { inicio: 2, fin: 4, tonica: null },
      { inicio: 0, fin: 2, tonica: 0 },
    ];
    expect(v.is(esquemaDatosDeLetra, { ...letra, acentosForzados })).toBe(true);
    expect(v.is(esquemaDatosDeLetra, { ...letra, texto: 'a\uD83C' })).toBe(false);
  });
});

describe('fechas que envía el cliente', () => {
  const leer = (venceEn: string) => v.safeParse(esquemaNuevoEnlace, { venceEn });

  it('salen en UTC y con milisegundos, como las devuelve el servidor', () => {
    expect(leer('2027-01-02T03:04:05-05:00').output).toEqual({ venceEn: '2027-01-02T08:04:05.000Z' });
  });

  it('fuera de rango o imposibles no fallan al convertirlas: se rechazan', () => {
    for (const fecha of ['1999-12-31T23:59:59Z', '2100-01-01T00:00:00Z', '0000-01-01T00:00:00Z']) {
      expect(leer(fecha).success, fecha).toBe(false);
    }
  });

  it('un día que no existe en el calendario se rechaza', () => {
    for (const fecha of ['2027-02-29', '2027-02-30', '2027-04-31', '2027-02-31']) {
      expect(leer(`${fecha}T00:00:00Z`).success, fecha).toBe(false);
    }
    for (const fecha of ['2028-02-29T00:00:00Z', '2027-12-31T23:30:00-05:00', '2027-03-01T00:30:00+05:30']) {
      expect(leer(fecha).success, fecha).toBe(true);
    }
  });
});

describe('datos de una pista', () => {
  const pista = {
    nombre: 'beat.mp3',
    archivoId: ID,
    duracionSegundos: 180,
    bpm: 90,
    compas: { pulsos: 7, figura: 8 },
    primerTiempo: 0.31,
  };

  it('acepta las rejillas de `ritmo` y rechaza las imposibles', () => {
    expect(v.is(esquemaDatosDePista, pista)).toBe(true);
    for (const cambio of [
      { bpm: 0 },
      { bpm: 1_001 },
      { compas: { pulsos: 0, figura: 4 } },
      { compas: { pulsos: 4.5, figura: 4 } },
      { compas: { pulsos: 4, figura: 3 } },
      { primerTiempo: null },
      { duracionSegundos: 0 },
      { archivoId: 'x' },
    ]) {
      expect(v.is(esquemaDatosDePista, { ...pista, ...cambio }), JSON.stringify(cambio)).toBe(false);
    }
  });
});

describe('cambios', () => {
  const identidad = { idCambio: ID.toUpperCase(), id: ID, versionConocida: 1 };

  it('unifica los identificadores en minúsculas', () => {
    const borrado = { ...identidad, eliminado: true };
    expect(v.parse(ESQUEMAS_DE_RECURSO.letras.cambio, borrado).idCambio).toBe(ID);
  });

  it('un borrado no lleva datos y un guardado los exige', () => {
    const { cambio } = ESQUEMAS_DE_RECURSO.libretas;
    const datos = { nombre: 'x', pronunciaciones: [] };
    expect(v.is(cambio, { ...identidad, eliminado: false, datos })).toBe(true);
    expect(v.is(cambio, { ...identidad, eliminado: false })).toBe(false);
    expect(v.is(cambio, { ...identidad, eliminado: true, datos })).toBe(false);
  });

  it('los ajustes solo existen con su identificador fijo', () => {
    const { cambio } = ESQUEMAS_DE_RECURSO.ajustes;
    const borrado = { ...identidad, eliminado: true };
    expect(v.is(cambio, borrado)).toBe(false);
    expect(v.is(cambio, { ...borrado, id: ID_DE_AJUSTES })).toBe(true);
  });
});
