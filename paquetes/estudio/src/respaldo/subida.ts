import {
  LIMITES,
  type NuevaSubida,
  type RespuestaDeSubida,
  type TIPOS_DE_ARCHIVO,
} from '@rhymelab/contratos';
import { nombreGuardable } from '../almacen/forma-en-la-nube';
import type { ArchivoGuardado, RespaldoLocal } from '../almacen/tipos';
import { ErrorDeApi } from '../red/cliente';
import { ArchivoImposible } from './fallas';
import { ErrorDeAlmacenamiento, type RedDeArchivos } from './red-de-archivos';

/** Veces que se vuelve a subir uno que el servidor dice no tener, antes de avisar. */
export const RECHAZOS_MAXIMOS = 3;

export type Admision =
  | { readonly admitido: true; readonly nueva: NuevaSubida }
  /** `motivo` es para el usuario. */
  | { readonly admitido: false; readonly motivo: string };

type TipoDePista = (typeof TIPOS_DE_ARCHIVO)['pista'][number];

/** El tipo que informa el navegador varía (`audio/x-wav`, `video/ogg`): vale la extensión. */
const TIPOS_POR_EXTENSION: Readonly<Record<string, TipoDePista>> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

const extensionDe = (nombre: string) => nombre.split('.').at(-1)?.toLowerCase() ?? '';

/** Si el servidor lo admitiría, para no intentar lo que se sabe que no. */
export function admitir({ recurso, nombre, archivo }: ArchivoGuardado): Admision {
  const bytes = archivo?.size ?? 0;
  if (bytes === 0) return { admitido: false, motivo: 'El archivo está vacío.' };
  if (bytes > LIMITES.bytesPorArchivo) return { admitido: false, motivo: 'Pesa más de 50 MB.' };
  const declarado = { nombre: nombreGuardable(nombre), bytes };
  if (recurso === 'tomas') {
    return { admitido: true, nueva: { clase: 'toma', tipo: 'audio/wav', ...declarado } };
  }
  const tipo = TIPOS_POR_EXTENSION[extensionDe(nombre)];
  if (tipo === undefined) {
    return { admitido: false, motivo: 'Solo se respaldan archivos MP3, WAV u OGG.' };
  }
  return { admitido: true, nueva: { clase: 'pista', tipo, ...declarado } };
}

export const porSubir = (archivos: readonly ArchivoGuardado[]): ArchivoGuardado[] =>
  archivos.filter(
    (archivo) =>
      archivo.archivoId === null &&
      archivo.rechazos < RECHAZOS_MAXIMOS &&
      admitir(archivo).admitido,
  );

export interface PartesDelSubidor {
  readonly respaldo: RespaldoLocal;
  readonly red: RedDeArchivos;
  /** Milisegundos desde 1970. */
  readonly ahora: () => number;
  readonly medirDuracion: (archivo: Blob) => Promise<number>;
}

/** Una subida pedida en esta sesión. Su dirección solo vive aquí, nunca en la base. */
interface SubidaEnMemoria {
  readonly permiso: RespuestaDeSubida;
  /** El archivo llegó: solo falta confirmarlo. */
  readonly enviado: boolean;
}

/** El servidor ya no espera ese archivo: confirmarlo otra vez no sirve. */
const hayQuePedirOtra = (error: unknown) =>
  error instanceof ErrorDeApi &&
  (error.codigo === 'subida_incompleta' || error.codigo === 'no_encontrado');

/** Sube un archivo. Si falla, el próximo intento sigue desde el último paso logrado. */
export class Subidor {
  readonly #partes: PartesDelSubidor;
  readonly #enMemoria = new Map<string, SubidaEnMemoria>();

  constructor(partes: PartesDelSubidor) {
    this.#partes = partes;
  }

  async subir(archivo: ArchivoGuardado): Promise<void> {
    const admision = admitir(archivo);
    if (!admision.admitido) throw new ArchivoImposible(admision.motivo);
    const duracionSegundos = archivo.duracionSegundos ?? (await this.#medir(archivo));
    const archivoId =
      (await this.#retomar(archivo)) ?? (await this.#completar(archivo, admision.nueva));
    const subido = { archivoId, duracionSegundos };
    await this.#partes.respaldo.confirmarSubida(archivo.recurso, archivo.id, subido);
    this.#enMemoria.delete(archivo.id);
  }

  async #medir({ archivo }: ArchivoGuardado): Promise<number> {
    try {
      if (archivo === null) throw new Error('No está en este dispositivo.');
      return await this.#partes.medirDuracion(archivo);
    } catch {
      throw new ArchivoImposible('El archivo no se puede leer.');
    }
  }

  /**
   * De una subida empezada antes de recargar no queda la dirección, pero puede que el archivo
   * haya llegado. `null` si hay que subirlo.
   */
  async #retomar({ recurso, id, subidaEmpezada }: ArchivoGuardado): Promise<string | null> {
    if (subidaEmpezada === null || this.#enMemoria.has(id)) return null;
    try {
      await this.#partes.red.confirmar(subidaEmpezada);
      return subidaEmpezada;
    } catch (error) {
      if (!hayQuePedirOtra(error)) throw error;
      await this.#partes.respaldo.olvidarSubida(recurso, id);
      return null;
    }
  }

  async #completar(archivo: ArchivoGuardado, nueva: NuevaSubida): Promise<string> {
    const { red } = this.#partes;
    const { permiso, enviado } = await this.#permisoPara(archivo, nueva);
    if (!enviado) {
      await this.#enviar(archivo, permiso);
      this.#enMemoria.set(archivo.id, { permiso, enviado: true });
    }
    try {
      await red.confirmar(permiso.archivoId);
    } catch (error) {
      if (hayQuePedirOtra(error)) await this.#olvidar(archivo);
      throw error;
    }
    return permiso.archivoId;
  }

  /** El que ya se tenía, si todavía sirve. */
  async #permisoPara(archivo: ArchivoGuardado, nueva: NuevaSubida): Promise<SubidaEnMemoria> {
    const { recurso, id } = archivo;
    const { red, respaldo, ahora } = this.#partes;
    const previa = this.#enMemoria.get(id);
    if (previa !== undefined) {
      const { venceEn, confirmarAntesDe } = previa.permiso;
      if (ahora() < Date.parse(previa.enviado ? confirmarAntesDe : venceEn)) return previa;
    }
    const pedida = { permiso: await red.pedirSubida(nueva), enviado: false };
    this.#enMemoria.set(id, pedida);
    await respaldo.empezarSubida(recurso, id, pedida.permiso.archivoId);
    return pedida;
  }

  async #enviar(archivo: ArchivoGuardado, permiso: RespuestaDeSubida): Promise<void> {
    if (archivo.archivo === null) throw new ArchivoImposible('El archivo no está aquí.');
    try {
      await this.#partes.red.enviar(permiso, archivo.archivo);
    } catch (error) {
      // Un error del almacenamiento por debajo de 500 es del permiso, no del momento.
      const permisoInservible = error instanceof ErrorDeAlmacenamiento && error.estado < 500;
      if (permisoInservible) await this.#olvidar(archivo);
      throw error;
    }
  }

  async #olvidar({ recurso, id }: ArchivoGuardado): Promise<void> {
    this.#enMemoria.delete(id);
    await this.#partes.respaldo.olvidarSubida(recurso, id);
  }
}
