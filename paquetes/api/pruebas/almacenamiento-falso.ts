import { randomUUID } from 'node:crypto';
import {
  ErrorDeAlmacenamiento,
  type Almacenamiento,
  type DescargaAFirmar,
  type ObjetoGuardado,
  type SubidaAFirmar,
  type UrlFirmada,
} from '../src/almacenamiento/almacenamiento';

const VIGENCIA = 15 * 60_000;

interface ObjetoFalso extends ObjetoGuardado {
  readonly tipo: string;
}

/** Almacenamiento en memoria que exige lo mismo que una URL firmada de verdad. */
export class AlmacenamientoFalso implements Almacenamiento {
  readonly objetos = new Map<string, ObjetoFalso>();
  /** Claves que se pidió borrar, en orden, existieran o no. */
  readonly borrados: string[] = [];
  /** Hace fallar toda consulta y todo borrado. */
  caido = false;
  /** Algo que ocurre mientras se consulta un objeto. */
  alConsultar: () => Promise<void> = () => Promise.resolve();
  /** Algo que ocurre antes de borrar un objeto. */
  alBorrar: () => Promise<void> = () => Promise.resolve();
  readonly #subidas = new Map<string, SubidaAFirmar & UrlFirmada>();
  readonly #descargas = new Map<string, DescargaAFirmar & UrlFirmada>();

  constructor(private readonly reloj: () => Date) {}

  firmarSubida(subida: SubidaAFirmar): Promise<UrlFirmada> {
    const firmada = this.#firmar(subida.clave);
    this.#subidas.set(firmada.url, { ...subida, ...firmada });
    return Promise.resolve(firmada);
  }

  firmarDescarga(descarga: DescargaAFirmar): Promise<UrlFirmada> {
    const firmada = this.#firmar(descarga.clave);
    this.#descargas.set(firmada.url, { ...descarga, ...firmada });
    return Promise.resolve(firmada);
  }

  async consultar(clave: string): Promise<ObjetoGuardado | null> {
    await this.alConsultar();
    if (this.caido) throw new ErrorDeAlmacenamiento('consultar un objeto', 'está caído');
    return this.objetos.get(clave) ?? null;
  }

  async borrar(clave: string): Promise<void> {
    this.borrados.push(clave);
    await this.alBorrar();
    if (this.caido) throw new ErrorDeAlmacenamiento('borrar un objeto', 'está caído');
    this.objetos.delete(clave);
  }

  /** El `PUT` del navegador. Devuelve si el almacenamiento lo aceptó. */
  poner(url: string, tipo: string, bytes: number): boolean {
    const subida = this.#subidas.get(url);
    if (subida === undefined || this.reloj() > subida.venceEn) return false;
    if (subida.tipo !== tipo || subida.bytes !== bytes) return false;
    this.objetos.set(subida.clave, { tipo, bytes });
    return true;
  }

  /** El `GET` del navegador. */
  bajar(url: string): (ObjetoFalso & { readonly disposicion: string }) | undefined {
    const descarga = this.#descargas.get(url);
    if (descarga === undefined || this.reloj() > descarga.venceEn) return undefined;
    const objeto = this.objetos.get(descarga.clave);
    return objeto && { ...objeto, disposicion: descarga.disposicion };
  }

  #firmar(clave: string): UrlFirmada {
    const url = `https://almacen.test/${clave}?firma=${randomUUID()}`;
    return { url, venceEn: new Date(this.reloj().getTime() + VIGENCIA) };
  }
}
