/**
 * Cuánto sirve una URL, en milisegundos. Alcanza para empezar la transferencia; una ya
 * empezada puede terminar después.
 */
export const VIGENCIA_DE_URL = 15 * 60_000;

export interface SubidaAFirmar {
  readonly clave: string;
  readonly tipo: string;
  readonly bytes: number;
}

export interface DescargaAFirmar {
  readonly clave: string;
  /** Valor de `Content-Disposition` con que responderá el almacenamiento. */
  readonly disposicion: string;
}

export interface UrlFirmada {
  readonly url: string;
  readonly venceEn: Date;
}

export interface ObjetoGuardado {
  readonly bytes: number;
}

/** Lo que la API necesita de un almacenamiento de objetos. */
export interface Almacenamiento {
  /** URL para un `PUT` que solo sirve con ese tipo y ese tamaño exacto. */
  firmarSubida(subida: SubidaAFirmar): Promise<UrlFirmada>;
  firmarDescarga(descarga: DescargaAFirmar): Promise<UrlFirmada>;
  /** `null` si no existe. */
  consultar(clave: string): Promise<ObjetoGuardado | null>;
  /** Borrar lo que no existe no es un error. */
  borrar(clave: string): Promise<void>;
}

/** El almacenamiento no respondió o respondió otra cosa. Nunca lleva la URL ni la clave. */
export class ErrorDeAlmacenamiento extends Error {
  constructor(operacion: string, motivo: string) {
    super(`el almacenamiento no pudo ${operacion}: ${motivo}`);
  }
}
