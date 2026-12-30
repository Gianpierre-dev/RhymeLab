import { cadenaDeCausas, codigoDe } from '../causas';
import type { ConfiguracionDeAlmacenamiento } from '../configuracion';
import { ErrorDeAlmacenamiento, VIGENCIA_DE_URL, type Almacenamiento } from './almacenamiento';
import { firmarUrl, type PeticionAFirmar } from './firma';

const VIGENCIA_PARA_EL_NAVEGADOR = VIGENCIA_DE_URL / 1_000;
const VIGENCIA_PROPIA = 60;
const ESPERA_MAXIMA = 5_000;

interface EntornoDeAlmacenamiento {
  readonly reloj: () => Date;
  readonly pedir?: typeof fetch;
}

type PeticionDeObjeto = Omit<PeticionAFirmar, 'origen' | 'ruta'> & { readonly clave: string };

/** Qué falló en la red, sin el mensaje: puede repetir la URL firmada. */
function motivoDe(error: unknown): string {
  const codigo = cadenaDeCausas(error).map(codigoDe).find((valor) => valor !== '');
  if (codigo !== undefined) return codigo;
  return error instanceof Error ? error.name : 'fallo desconocido';
}

function leerTamano(respuesta: Response): number | undefined {
  const tamano = respuesta.headers.get('content-length') ?? '';
  return /^\d+$/.test(tamano) ? Number(tamano) : undefined;
}

/** Almacenamiento compatible con S3, con el bucket en la ruta. */
export function crearAlmacenamientoS3(
  configuracion: ConfiguracionDeAlmacenamiento,
  { reloj, pedir = fetch }: EntornoDeAlmacenamiento,
): Almacenamiento {
  const { puntoDeAcceso, bucket } = configuracion;

  async function firmar({ clave, ...peticion }: PeticionDeObjeto) {
    const ahora = reloj();
    const objeto = { ...peticion, origen: puntoDeAcceso, ruta: `/${bucket}/${clave}` };
    const url = await firmarUrl(configuracion, objeto, ahora);
    return { url, venceEn: new Date(ahora.getTime() + peticion.segundos * 1_000) };
  }

  async function ejecutar(
    metodo: 'HEAD' | 'DELETE',
    clave: string,
    operacion: string,
  ): Promise<Response> {
    const { url } = await firmar({ metodo, clave, segundos: VIGENCIA_PROPIA });
    const signal = AbortSignal.timeout(ESPERA_MAXIMA);
    try {
      // Sin comprimir: una respuesta comprimida puede llegar sin el tamaño del objeto.
      const headers = { 'accept-encoding': 'identity' };
      const respuesta = await pedir(url, { method: metodo, headers, redirect: 'manual', signal });
      // Solo interesan el estado y las cabeceras: un cuerpo de error sin leer retiene su conexión.
      await respuesta.body?.cancel();
      return respuesta;
    } catch (error) {
      throw new ErrorDeAlmacenamiento(operacion, motivoDe(error));
    }
  }

  return {
    firmarSubida: ({ clave, tipo, bytes }) =>
      firmar({
        metodo: 'PUT',
        clave,
        cabeceras: { 'content-type': tipo, 'content-length': String(bytes) },
        segundos: VIGENCIA_PARA_EL_NAVEGADOR,
      }),

    firmarDescarga: ({ clave, disposicion }) =>
      firmar({
        metodo: 'GET',
        clave,
        consulta: { 'response-content-disposition': disposicion },
        segundos: VIGENCIA_PARA_EL_NAVEGADOR,
      }),

    async consultar(clave) {
      const operacion = 'consultar un objeto';
      const respuesta = await ejecutar('HEAD', clave, operacion);
      if (respuesta.status === 404) return null;
      if (!respuesta.ok) {
        throw new ErrorDeAlmacenamiento(operacion, `respondió ${respuesta.status}`);
      }
      const bytes = leerTamano(respuesta);
      if (bytes === undefined) throw new ErrorDeAlmacenamiento(operacion, 'no dijo su tamaño');
      return { bytes };
    },

    async borrar(clave) {
      const operacion = 'borrar un objeto';
      const { ok, status } = await ejecutar('DELETE', clave, operacion);
      if (!ok && status !== 404) throw new ErrorDeAlmacenamiento(operacion, `respondió ${status}`);
    },
  };
}
