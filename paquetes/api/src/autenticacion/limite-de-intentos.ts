import { eq, lte, sql } from 'drizzle-orm';
import type { BaseDeDatos } from '../bd/conexion';
import { limiteIntentos } from '../bd/esquema';
import { ErrorDeApi } from '../http/errores';

const MINUTO = 60_000;

interface Limite {
  readonly clave: string;
  readonly maximo: number;
  readonly ventana: number;
}

export function limitesDeRegistro(ip: string): Limite[] {
  return [{ clave: `registro:ip:${ip}`, maximo: 10, ventana: 60 * MINUTO }];
}

/** Alcanza para escribir con el panel abierto, y no para copiar la tabla en poco tiempo. */
export function limitesDeRimas(usuarioId: string): Limite[] {
  return [{ clave: `rimas:usuario:${usuarioId}`, maximo: 200, ventana: 5 * MINUTO }];
}

/** Alcanza para buscar mientras se escribe. */
export function limitesDeBusqueda(usuarioId: string): Limite[] {
  return [{ clave: `busqueda:usuario:${usuarioId}`, maximo: 300, ventana: 5 * MINUTO }];
}

/** URL para subir archivos. Alcanza para respaldar de a poco una biblioteca entera. */
export function limitesDeSubidas(usuarioId: string): Limite[] {
  return [{ clave: `subidas:usuario:${usuarioId}`, maximo: 120, ventana: 60 * MINUTO }];
}

/** Confirmaciones de subida: cada una consulta el almacenamiento, así que también se acotan. */
export function limitesDeConfirmaciones(usuarioId: string): Limite[] {
  return [{ clave: `confirmaciones:usuario:${usuarioId}`, maximo: 300, ventana: 15 * MINUTO }];
}

/** URL para descargar archivos: un dispositivo nuevo pide muchas seguidas. */
export function limitesDeDescargas(usuarioId: string): Limite[] {
  return [{ clave: `descargas:usuario:${usuarioId}`, maximo: 300, ventana: 15 * MINUTO }];
}

/** Aperturas de enlaces compartidos, existan o no. */
export function limitesDeLetraCompartida(ip: string): Limite[] {
  return [{ clave: `letra-compartida:ip:${ip}`, maximo: 120, ventana: 5 * MINUTO }];
}

/** Quién intenta ingresar.El email llega normalizado por su esquema. */
export interface OrigenDeIngreso {
  readonly email: string;
  readonly ip: string;
  /** Navegador que ya ingresó a esta cuenta, o `null` si no se lo reconoce. */
  readonly dispositivo: string | null;
}

const VENTANA_DE_INGRESO = 15 * MINUTO;

/** El contador que un ingreso correcto reinicia. */
function limitePropio({ email, ip, dispositivo }: OrigenDeIngreso): Limite {
  const clave =
    dispositivo === null
      ? `ingreso:cuenta-ip:${ip}:${email}`
      : `ingreso:cuenta-dispositivo:${dispositivo}:${email}`;
  return { clave, maximo: 10, ventana: VENTANA_DE_INGRESO };
}

/**
 * El límite por cuenta es más alto que el de cuenta e IP: frena un ataque
 * repartido entre muchas IP. Como un tercero puede agotarlo, no se aplica a un
 * dispositivo reconocido, que tiene su propio contador.
 */
export function limitesDeIngreso(origen: OrigenDeIngreso): Limite[] {
  const ventana = VENTANA_DE_INGRESO;
  const limites = [
    limitePropio(origen),
    { clave: `ingreso:ip:${origen.ip}`, maximo: 30, ventana },
  ];
  if (origen.dispositivo !== null) return limites;
  return [...limites, { clave: `ingreso:cuenta:${origen.email}`, maximo: 50, ventana }];
}

export class ControlDeIntentos {
  constructor(
    private readonly bd: BaseDeDatos,
    private readonly reloj: () => Date,
  ) {}

  /** Cuenta el intento antes de atenderlo, para que los simultáneos no se cuelen. */
  async exigir(limites: readonly Limite[]): Promise<void> {
    await this.bd.delete(limiteIntentos).where(lte(limiteIntentos.venceEn, this.reloj()));
    for (const limite of limites) await this.contar(limite);
  }

  async olvidarFallos(origen: OrigenDeIngreso): Promise<void> {
    await this.bd
      .delete(limiteIntentos)
      .where(eq(limiteIntentos.clave, limitePropio(origen).clave));
  }

  private async contar({ clave, maximo, ventana }: Limite): Promise<void> {
    const ahora = this.reloj();
    const [fila] = await this.bd
      .insert(limiteIntentos)
      .values({ clave, cantidad: 1, venceEn: new Date(ahora.getTime() + ventana) })
      .onConflictDoUpdate({
        target: limiteIntentos.clave,
        set: { cantidad: sql`${limiteIntentos.cantidad} + 1` },
      })
      .returning();
    if (fila === undefined || fila.cantidad <= maximo) return;

    const segundos = Math.max(1, Math.ceil((fila.venceEn.getTime() - ahora.getTime()) / 1000));
    throw new ErrorDeApi('demasiados_intentos', { cabeceras: { 'retry-after': String(segundos) } });
  }
}
