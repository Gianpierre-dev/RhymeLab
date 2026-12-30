import type { RespuestaDeEnvio, RespuestaDeTraida } from '@rhymelab/contratos';
import { ErrorDeApi, pedir } from '../red/cliente';
import type { Transporte } from './sincronizador';

const RUTA = '/api/sincronizacion';

const inesperada = () =>
  new ErrorDeApi(502, 'error_interno', 'El servidor respondió algo inesperado.');

/**
 * Solo comprueba el sobre: los datos de cada registro los comprueba el almacén, que aparta el
 * que no entiende sin frenar a los demás.
 */
export const transporteHttp: Transporte = {
  async enviar(recurso, cambios) {
    const respuesta = await pedir(`${RUTA}/${recurso}`, { metodo: 'POST', cuerpo: { cambios } });
    const { resultados } = respuesta as Partial<RespuestaDeEnvio<never>>;
    if (resultados?.length !== cambios.length) throw inesperada();
    return resultados;
  },

  async traer(recurso, desde) {
    const pagina = (await pedir(`${RUTA}/${recurso}?desde=${desde}`)) as RespuestaDeTraida<never>;
    if (!Array.isArray(pagina.registros) || !Number.isInteger(pagina.cursor)) throw inesperada();
    return pagina;
  },

  async leer(recurso, id) {
    return (await pedir(`${RUTA}/${recurso}/${id}`)) as never;
  },
};
