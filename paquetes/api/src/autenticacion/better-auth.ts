import { AsyncLocalStorage } from 'node:async_hooks';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { BaseDeDatos } from '../bd/conexion';
import { cuenta, sesion, usuario, verificacion } from '../bd/esquema';
import type { ConfiguracionDeApp } from '../configuracion';

const DIA = 60 * 60 * 24;

const operacion = new AsyncLocalStorage<{ causa?: Error }>();

function anotarCausa(_nivel: string, _mensaje: string, ...detalles: unknown[]): void {
  const enCurso = operacion.getStore();
  const causa = detalles.find((detalle) => detalle instanceof Error);
  if (enCurso !== undefined && causa !== undefined) enCurso.causa = causa;
}

/**
 * Al fallar la creación de un usuario, Better Auth lanza un error genérico y solo
 * entrega la causa a su registro. Esto la recupera, para distinguir un email
 * duplicado de una base de datos caída.
 */
export async function conCausa<T>(tarea: () => Promise<T>): Promise<T> {
  const enCurso: { causa?: Error } = {};
  try {
    return await operacion.run(enCurso, tarea);
  } catch (error) {
    if (error instanceof Error) error.cause ??= enCurso.causa;
    throw error;
  }
}

/**
 * Better Auth guarda usuarios, contraseñas y sesiones. Sus rutas no se publican:
 * la API llama a sus funciones desde las propias, que son las únicas expuestas.
 */
export function crearAutenticacion(
  bd: BaseDeDatos,
  { secretoSesion, origenApp }: ConfiguracionDeApp,
) {
  return betterAuth({
    appName: 'RhymeLab',
    baseURL: origenApp,
    secret: secretoSesion,
    trustedOrigins: [origenApp],
    telemetry: { enabled: false },
    // Sus avisos incluyen emails: no se escriben, solo se guarda la causa de los fallos.
    logger: { level: 'error', log: anotarCausa },
    database: drizzleAdapter(bd, {
      provider: 'pg',
      schema: { usuario, sesion, cuenta, verificacion },
      transaction: true,
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    // El límite de intentos es propio: el de la librería solo cubre sus rutas y no mira el email.
    rateLimit: { enabled: false },
    advanced: {
      cookiePrefix: 'rhymelab',
      useSecureCookies: origenApp.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'strict' },
      ipAddress: { disableIpTracking: true },
      database: { generateId: 'uuid' },
    },
    user: {
      modelName: 'usuario',
      fields: {
        name: 'nombre',
        emailVerified: 'emailVerificado',
        image: 'imagen',
        createdAt: 'creadoEn',
        updatedAt: 'actualizadoEn',
      },
    },
    session: {
      modelName: 'sesion',
      expiresIn: 30 * DIA,
      updateAge: DIA,
      fields: {
        userId: 'usuarioId',
        expiresAt: 'venceEn',
        ipAddress: 'direccionIp',
        userAgent: 'agente',
        createdAt: 'creadoEn',
        updatedAt: 'actualizadoEn',
      },
    },
    account: {
      modelName: 'cuenta',
      fields: {
        userId: 'usuarioId',
        accountId: 'cuentaExternaId',
        providerId: 'proveedorId',
        accessToken: 'tokenAcceso',
        refreshToken: 'tokenRenovacion',
        idToken: 'tokenIdentidad',
        accessTokenExpiresAt: 'tokenAccesoVenceEn',
        refreshTokenExpiresAt: 'tokenRenovacionVenceEn',
        scope: 'alcance',
        password: 'contrasena',
        createdAt: 'creadoEn',
        updatedAt: 'actualizadoEn',
      },
    },
    verification: {
      modelName: 'verificacion',
      fields: {
        identifier: 'identificador',
        value: 'valor',
        expiresAt: 'venceEn',
        createdAt: 'creadoEn',
        updatedAt: 'actualizadoEn',
      },
    },
  });
}

export type Autenticacion = ReturnType<typeof crearAutenticacion>;
