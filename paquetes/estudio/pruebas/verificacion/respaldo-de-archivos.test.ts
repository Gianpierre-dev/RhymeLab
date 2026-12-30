import 'fake-indexeddb/auto';
import type { CodigoDeError } from '@rhymelab/contratos';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen } from '../../src/almacen/almacen-indexeddb';
import type { Almacen } from '../../src/almacen/tipos';
import { ErrorDeApi, FallaDeConexion } from '../../src/red/cliente';
import { bajar } from '../../src/respaldo/bajada';
import { ErrorDeAlmacenamiento, type RedDeArchivos } from '../../src/respaldo/red-de-archivos';
import { Subidor } from '../../src/respaldo/subida';
import { bytesDe, LETRA, LETRA_ID, PISTA, PISTA_ID, TOMA, TOMA_ID } from '../archivos-de-prueba';
import { leerCrudas } from './navegador';

const FIRMA = 'X-Amz-Signature=secreta';
const TIENDAS = ['pistas', 'tomas', 'cambios', 'subidas', 'dispositivo'];

type Paso = 'pedirSubida' | 'enviar' | 'confirmar';

let nombre: string;
let almacen: Almacen;
let fallas: Map<Paso, Error>;
let antesDe: Partial<Record<Paso, () => Promise<void>>>;
let pedidas: number;
let red: RedDeArchivos;

async function correr(paso: Paso): Promise<void> {
  await antesDe[paso]?.();
  const falla = fallas.get(paso);
  fallas.delete(paso);
  if (falla !== undefined) throw falla;
}

const subir = async (subidor: Subidor) => {
  const [archivo] = await almacen.respaldo.listar();
  if (archivo === undefined) throw new Error('No hay archivos');
  await subidor.subir(archivo);
};
const nuevoSubidor = () =>
  new Subidor({ respaldo: almacen.respaldo, red, ahora: Date.now, medirDuracion: () => Promise.resolve(3) });

beforeEach(async () => {
  nombre = crypto.randomUUID();
  almacen = await abrirAlmacen({ nombre });
  fallas = new Map();
  antesDe = {};
  pedidas = 0;
  red = {
    pedirSubida: async () => {
      await correr('pedirSubida');
      pedidas += 1;
      const enUnaHora = new Date(Date.now() + 3_600_000).toISOString();
      return {
        archivoId: `archivo-${pedidas}`,
        url: `https://s3.prueba/a?${FIRMA}`,
        cabeceras: {},
        venceEn: enUnaHora,
        confirmarAntesDe: enUnaHora,
      };
    },
    enviar: () => correr('enviar'),
    confirmar: async (archivoId) => {
      await correr('confirmar');
      return { archivoId, usarAntesDe: null };
    },
    pedirDescarga: () => Promise.reject(new Error('sin usar')),
    traer: () => Promise.reject(new Error('sin usar')),
  };
});

const api = (estado: number, codigo: CodigoDeError) => new ErrorDeApi(estado, codigo, 'No.');
const FALLAS: [Paso, Error][] = [
  ['pedirSubida', api(409, 'espacio_insuficiente')],
  ['pedirSubida', api(409, 'demasiadas_subidas')],
  ['pedirSubida', api(429, 'demasiados_intentos')],
  ['pedirSubida', api(400, 'datos_invalidos')],
  ['pedirSubida', api(401, 'sin_sesion')],
  ['pedirSubida', api(503, 'almacenamiento_no_configurado')],
  ['enviar', new FallaDeConexion('corte')],
  ['enviar', new ErrorDeAlmacenamiento(403)],
  ['enviar', new ErrorDeAlmacenamiento(500)],
  ['confirmar', api(409, 'subida_incompleta')],
  ['confirmar', api(404, 'no_encontrado')],
  ['confirmar', api(502, 'almacenamiento_no_disponible')],
  ['confirmar', new FallaDeConexion('corte')],
];

describe.each(FALLAS)('%s falla con %s', (paso, falla) => {
  it.each([false, true])('el archivo sigue aquí, nada firmado se guarda y se retoma (recargando: %s)', async (recarga) => {
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    let subidor = nuevoSubidor();
    fallas.set(paso, falla);
    await expect(subir(subidor)).rejects.toBe(falla);
    for (const tienda of TIENDAS) {
      expect(JSON.stringify(await leerCrudas(nombre, tienda))).not.toContain('Signature');
    }
    expect(await almacen.cambios.tomar('pistas')).toEqual([]);
    if (recarga) subidor = nuevoSubidor();
    await subir(subidor);
    const [archivo] = await almacen.respaldo.listar();
    expect(archivo?.archivoId).toMatch(/^archivo-/);
    expect(await bytesDe(archivo?.archivo)).toEqual([1, 2, 3, 250]);
  });
});

describe('algo cambia mientras el archivo viaja', () => {
  it.each(['pedirSubida', 'enviar', 'confirmar'] as const)('la letra y su toma se borran antes de %s', async (paso) => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.tomas.guardar(TOMA_ID, TOMA);
    antesDe[paso] = () => almacen.letras.borrar(LETRA_ID);
    await subir(nuevoSubidor());
    await almacen.respaldo.limpiar();
    expect(await almacen.respaldo.listar()).toEqual([]);
    expect(await leerCrudas(nombre, 'subidas')).toEqual([]);
  });

  it('lo que se ajusta de la pista mientras sube no se pierde', async () => {
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    antesDe.enviar = () => almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, bpm: 120 }));
    await subir(nuevoSubidor());
    expect((await almacen.pistas.leer(PISTA_ID))?.datos).toMatchObject({ bpm: 120, archivoId: 'archivo-1' });
  });

  it('una descarga de otro tamaño, otro tipo o tipo no admitido deja la toma sin audio', async () => {
    const archivoId = crypto.randomUUID();
    await almacen.tomas.guardar(TOMA_ID, { ...TOMA, audio: null, archivoId });
    const [archivo] = await almacen.respaldo.listar();
    const casos = [
      { declarado: 'audio/wav', bytes: 3, tipo: 'audio/wav', recibido: 'xx' },
      { declarado: 'audio/wav', bytes: 3, tipo: 'text/html', recibido: 'xxx' },
      { declarado: 'text/html', bytes: 3, tipo: 'text/html', recibido: 'xxx' },
      { declarado: 'audio/mpeg', bytes: 3, tipo: 'audio/mpeg', recibido: 'xxx' },
    ];
    for (const { declarado, bytes, tipo, recibido } of casos) {
      const falsa = {
        ...red,
        pedirDescarga: () =>
          Promise.resolve({ url: 'https://s3.prueba', venceEn: '', nombre: 'a', tipo: declarado, bytes }),
        traer: () => Promise.resolve({ bytes: new Blob([recibido]), tipo }),
      } as unknown as RedDeArchivos;
      await expect(
        bajar(archivo,{ respaldo: almacen.respaldo, red: falsa }),
      ).rejects.toThrow();
    }
    expect((await almacen.tomas.leer(TOMA_ID))?.datos.audio).toBeNull();
  });
});
