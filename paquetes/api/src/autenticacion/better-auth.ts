import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { BaseDeDatos } from '../bd/conexion';
import { cuenta, sesion, usuario, verificacion } from '../bd/esquema';
import type { ConfiguracionDeApp } from '../configuracion';

const DIA = 60 * 60 * 24;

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
    // Sus avisos incluyen emails; los fallos reales llegan como excepción.
    logger: { disabled: true },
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
