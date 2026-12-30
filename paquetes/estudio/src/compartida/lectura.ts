import { CABECERA_DE_ENLACE, esquemaLetraCompartida, type LetraCompartida } from '@rhymelab/contratos';
import { ErrorDeApi, pedirDatos } from '../red/cliente';
import { duracion, mensajeDeError } from '../red/mensajes';

export interface FalloDeLectura {
  readonly titulo: string;
  readonly detalle: string;
  readonly sePuedeReintentar: boolean;
}

export const ENLACE_INCOMPLETO: FalloDeLectura = {
  titulo: 'Este enlace está incompleto',
  detalle: 'Cópialo otra vez desde donde lo recibiste, sin cortar el final.',
  sePuedeReintentar: false,
};

/** Sin la sesión de quien mira, aunque la tenga: aquí solo cuenta el enlace. */
export function leerLetraCompartida(token: string): Promise<LetraCompartida> {
  return pedirDatos(esquemaLetraCompartida, '/api/letra-compartida', {
    cabeceras: { [CABECERA_DE_ENLACE]: token },
    sinSesion: true,
  });
}

export function falloDeLectura(error: unknown): FalloDeLectura {
  if (error instanceof ErrorDeApi && error.estado === 404) {
    return {
      titulo: 'Este enlace no está disponible',
      detalle: 'Puede que haya vencido o que ya no se comparta. Pide uno nuevo a quien te lo envió.',
      sePuedeReintentar: false,
    };
  }
  if (error instanceof ErrorDeApi && error.estado === 429) {
    const espera = error.esperaSegundos;
    return {
      titulo: 'Demasiados intentos',
      detalle: `Vuelve a probar ${espera === null ? 'más tarde' : `en ${duracion(espera)}`}.`,
      sePuedeReintentar: true,
    };
  }
  return {
    titulo: 'No se pudo abrir la letra',
    detalle: mensajeDeError(error),
    sePuedeReintentar: true,
  };
}
