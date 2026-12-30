import { createHmac, hkdfSync, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { ConfiguracionDeApp } from '../configuracion';

const VIGENCIA = 90 * 24 * 60 * 60;
const FORMATO = /^([\da-f-]{36})\.(\d{1,12})\.([\w-]{43})$/;

/**
 * Recuerda qué navegadores ya ingresaron a una cuenta. No abre ninguna sesión:
 * solo da al navegador su propio contador de intentos, para que un tercero no
 * pueda dejar fuera al dueño. La cookie lleva un identificador al azar, su
 * vencimiento y una firma que los ata al email, que no se escribe en ella.
 */
export class DispositivosReconocidos {
  readonly #clave: Buffer;
  readonly #seguro: boolean;
  readonly #nombre: string;
  readonly #reloj: () => Date;

  constructor({ secretoSesion, origenApp }: ConfiguracionDeApp, reloj: () => Date) {
    // Clave propia: una firma de sesión nunca sirve como firma de dispositivo.
    this.#clave = Buffer.from(hkdfSync('sha256', secretoSesion, '', 'rhymelab/dispositivo', 32));
    this.#seguro = origenApp.startsWith('https://');
    this.#nombre = `${this.#seguro ? '__Secure-' : ''}rhymelab.dispositivo`;
    this.#reloj = reloj;
  }

  /** Identificador del navegador si ya ingresó a esa cuenta; si no, `null`. */
  reconocer(c: Context, email: string): string | null {
    const [, id, vence, firma] = FORMATO.exec(getCookie(c, this.#nombre) ?? '') ?? [];
    if (id === undefined || vence === undefined || firma === undefined) return null;
    if (Number(vence) <= this.#ahora()) return null;
    const esperada = this.#firmar(id, vence, email);
    return timingSafeEqual(Buffer.from(firma), Buffer.from(esperada)) ? id : null;
  }

  /** Se llama solo tras un ingreso o registro correcto. Conserva el identificador ya reconocido. */
  recordar(c: Context, email: string, reconocido: string | null): void {
    const id = reconocido ?? randomUUID();
    const vence = String(this.#ahora() + VIGENCIA);
    setCookie(c, this.#nombre, `${id}.${vence}.${this.#firmar(id, vence, email)}`, {
      httpOnly: true,
      sameSite: 'Strict',
      secure: this.#seguro,
      path: '/',
      maxAge: VIGENCIA,
    });
  }

  #ahora(): number {
    return Math.floor(this.#reloj().getTime() / 1000);
  }

  #firmar(id: string, vence: string, email: string): string {
    return createHmac('sha256', this.#clave).update(`${id}.${vence}.${email}`).digest('base64url');
  }
}
