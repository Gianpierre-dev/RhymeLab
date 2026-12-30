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

function claveDeCuentaEIp(email: string, ip: string): string {
  return `ingreso:cuenta-ip:${ip}:${email}`;
}

/**
 * El límite por cuenta es más alto que el de cuenta e IP: frena un ataque
 * repartido entre muchas IP sin que un tercero bloquee al dueño con pocos intentos.
 */
export function limitesDeIngreso(email: string, ip: string): Limite[] {
  const ventana = 15 * MINUTO;
  return [
    { clave: claveDeCuentaEIp(email, ip), maximo: 10, ventana },
    { clave: `ingreso:ip:${ip}`, maximo: 30, ventana },
    { clave: `ingreso:cuenta:${email}`, maximo: 50, ventana },
  ];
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

  async olvidarFallos(email: string, ip: string): Promise<void> {
    await this.bd
      .delete(limiteIntentos)
      .where(eq(limiteIntentos.clave, claveDeCuentaEIp(email, ip)));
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
