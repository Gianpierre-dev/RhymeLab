import 'fake-indexeddb/auto';
import type { ResultadoDeCambio, DatosDeLetra } from '@rhymelab/contratos';
import { beforeEach, expect, it } from 'vitest';
import { restaurar } from '../../src/historial/restaurar';
import { LETRA, LETRA_ID, LIBRETA, LIBRETA_ID } from '../archivos-de-prueba';
import { ServidorFalso } from '../servidor-falso';
import { abrirNavegador, type Navegador } from './navegador';

let servidor: ServidorFalso;
let uno: Navegador;
/** Se llama con la restauración ya hecha en el servidor, antes de responder. */
let durante: () => Promise<void>;

const escribir = (texto: string) =>
  uno.almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto }));

/** El servidor aplica la versión vieja como un cambio más, con las reglas de siempre. */
async function enviar(versionConocida: number): Promise<ResultadoDeCambio<DatosDeLetra>> {
  const idCambio = crypto.randomUUID();
  const datos = { ...LETRA, texto: 'versión vieja' };
  const [resultado] = await servidor.enviar('letras', [
    { idCambio, id: LETRA_ID, versionConocida, eliminado: false, datos },
  ]);
  await durante();
  if (resultado === undefined) throw new Error('Sin resultado');
  return resultado;
}

const pasos = () => ({
  ponerAlDia: uno.sincronizar,
  leerLetra: () => uno.almacen.letras.leer(LETRA_ID),
  enviar,
});

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrirNavegador(servidor);
  durante = () => Promise.resolve();
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.sincronizar();
});

it('sube antes lo pendiente: queda en el historial del servidor', async () => {
  await escribir('sin subir');
  expect(await restaurar(pasos())).toEqual({ estado: 'restaurada', alDia: true });
  expect(JSON.stringify(servidor.envios)).toContain('sin subir');
  expect((await uno.almacen.letras.leer(LETRA_ID))?.datos.texto).toBe('versión vieja');
});

it('lo escrito mientras se restaura queda en una copia', async () => {
  durante = () => escribir('escrito en medio');
  await restaurar(pasos());
  await uno.sincronizar();
  expect(servidor.textos()).toEqual(['escrito en medio', 'versión vieja']);
});

it('sin red no restaura ni pierde lo pendiente', async () => {
  await escribir('sin subir');
  servidor.falla = 'antes';
  expect(await restaurar(pasos())).toMatchObject({ estado: 'sinSubir' });
  expect((await uno.almacen.letras.leer(LETRA_ID))?.datos.texto).toBe('sin subir');
});

it('si otro dispositivo se adelanta, las dos quedan', async () => {
  const { ponerAlDia, ...resto } = pasos();
  let primera = true;
  const desenlace = await restaurar({
    ...resto,
    ponerAlDia: async () => {
      await ponerAlDia();
      if (primera) servidor.escribir('letras', LETRA_ID, { ...LETRA, texto: 'de otro' });
      primera = false;
    },
  });
  expect(desenlace).toEqual({ estado: 'enCopia', alDia: true });
  expect(servidor.textos()).toEqual(['de otro', 'versión vieja']);
});
