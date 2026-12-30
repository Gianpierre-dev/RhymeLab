import { ESQUEMAS_DE_RECURSO } from '@rhymelab/contratos';
import { describe, expect, it } from 'vitest';
import { aLaNube, desdeLaNube, sinArchivoEnLaNube } from '../src/almacen/forma-en-la-nube';
import { ARCHIVO_ID, OTRO_ARCHIVO_ID, PISTA, TOMA } from './archivos-de-prueba';

const RESPALDADA = { ...PISTA, archivoId: ARCHIVO_ID };
const TOMA_RESPALDADA = { ...TOMA, archivoId: ARCHIVO_ID };

describe('de aquí a la nube', () => {
  it('una pista nombra su archivo sin llevarlo, y cumple el contrato', () => {
    const datos = aLaNube('pistas', RESPALDADA);
    expect(datos).toEqual({
      nombre: PISTA.nombre,
      archivoId: ARCHIVO_ID,
      duracionSegundos: PISTA.duracionSegundos,
      bpm: PISTA.bpm,
      compas: PISTA.compas,
      primerTiempo: PISTA.primerTiempo,
    });
    const cambio = {
      idCambio: crypto.randomUUID(),
      id: crypto.randomUUID(),
      versionConocida: 0,
      eliminado: false,
      datos,
    };
    const esquema = ESQUEMAS_DE_RECURSO.pistas.envio['~standard'];
    expect(esquema.validate({ cambios: [cambio] })).not.toHaveProperty('issues');
  });

  it('una toma conserva todo menos el audio, y cumple el contrato', () => {
    const datos = aLaNube('tomas', TOMA_RESPALDADA);
    expect(datos).toEqual({ ...TOMA_RESPALDADA, audio: undefined });
    expect(datos).not.toHaveProperty('audio');
    const cambio = {
      idCambio: crypto.randomUUID(),
      id: crypto.randomUUID(),
      versionConocida: 0,
      eliminado: false,
      datos,
    };
    const esquema = ESQUEMAS_DE_RECURSO.tomas.envio['~standard'];
    expect(esquema.validate({ cambios: [cambio] })).not.toHaveProperty('issues');
  });

  it('sin archivo confirmado, o sin saber cuánto dura, no hay nada que enviar', () => {
    expect(aLaNube('pistas', PISTA)).toBeNull();
    expect(aLaNube('tomas', TOMA)).toBeNull();
    expect(aLaNube('pistas', { ...RESPALDADA, duracionSegundos: undefined })).toBeNull();
  });

  it('un nombre que el servidor no admite sale corregido', () => {
    const nombre = `a\u0000b\ud800${'c'.repeat(300)}`;
    const enviado = aLaNube('pistas', { ...RESPALDADA, nombre })?.nombre ?? '';
    expect(enviado.startsWith('abccc')).toBe(true);
    expect(enviado.length).toBeLessThanOrEqual(255);
    const beat = { ...TOMA.beat, pista: { nombre, duracion: 1 } };
    expect(aLaNube('tomas', { ...TOMA_RESPALDADA, beat })?.beat.pista?.nombre).toBe(enviado);
  });

  it('los demás recursos viajan como están', () => {
    const estimulo = { modo: 'palabras', texto: 'calle' } as const;
    expect(aLaNube('estimulos', estimulo)).toBe(estimulo);
  });
});

describe('de la nube a aquí', () => {
  it('una pista nueva llega con su rejilla y sin archivo', () => {
    const datos = aLaNube('pistas', RESPALDADA);
    expect(datos).not.toBeNull();
    if (datos === null) return;
    expect(desdeLaNube('pistas', datos, undefined)).toEqual({ ...RESPALDADA, archivo: null });
  });

  it('si el archivo es el mismo, se queda el que ya está aquí', () => {
    const datos = aLaNube('pistas', RESPALDADA);
    if (datos === null) throw new Error('Falta la forma de la nube');
    const recibida = desdeLaNube('pistas', { ...datos, bpm: 120 }, RESPALDADA);
    expect(recibida).toMatchObject({ bpm: 120, archivoId: ARCHIVO_ID });
    expect(recibida.archivo).toBe(PISTA.archivo);
  });

  it('si el archivo es otro, hay que descargarlo', () => {
    const datos = aLaNube('tomas', TOMA_RESPALDADA);
    if (datos === null) throw new Error('Falta la forma de la nube');
    const recibida = desdeLaNube('tomas', { ...datos, archivoId: OTRO_ARCHIVO_ID }, TOMA_RESPALDADA);
    expect(recibida.audio).toBeNull();
    expect(desdeLaNube('tomas', datos, TOMA_RESPALDADA).audio).toBe(TOMA.audio);
  });
});

it('olvidar el archivo de la nube deja el de aquí', () => {
  expect(sinArchivoEnLaNube(RESPALDADA)).toEqual(PISTA);
  expect(sinArchivoEnLaNube(RESPALDADA).archivoId).toBeUndefined();
});
