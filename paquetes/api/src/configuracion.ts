import * as v from 'valibot';

/** Marca los secretos de desarrollo, que están en el repositorio y no sirven en producción. */
const MARCA_DE_DESARROLLO = 'solo-desarrollo';

const puerto = v.pipe(
  v.string(),
  v.regex(/^\d+$/, 'debe ser un número'),
  v.transform(Number),
  v.minValue(1),
  v.maxValue(65_535),
);

const origen = v.pipe(
  v.string('falta el origen de la app'),
  v.url('debe ser una URL'),
  v.check((url) => new URL(url).origin === url, 'debe ser solo el origen, sin barra final'),
);

const esquemaDeEntorno = v.pipe(
  v.object({
    ENTORNO: v.picklist(['desarrollo', 'produccion'], 'debe ser «desarrollo» o «produccion»'),
    PORT: puerto,
    ANFITRION: v.optional(v.string(), '127.0.0.1'),
    DATABASE_URL: v.pipe(
      v.string('falta la conexión a la base de datos'),
      v.regex(/^postgres(?:ql)?:\/\//, 'debe ser una conexión de Postgres'),
    ),
    CONEXIONES_BD: v.optional(
      v.pipe(v.string(), v.regex(/^[1-9]\d?$/, 'debe ir de 1 a 99'), v.transform(Number)),
      '10',
    ),
    SECRETO_SESION: v.pipe(
      v.string('falta el secreto de sesión'),
      v.minLength(32, 'debe tener al menos 32 caracteres'),
    ),
    ORIGEN_APP: origen,
    CABECERA_IP: v.optional(
      v.pipe(v.string(), v.regex(/^[\w-]*$/, 'debe ser el nombre de una cabecera')),
      '',
    ),
    SIN_PROXY: v.optional(v.picklist(['si', 'no'], 'debe ser «si» o «no»'), 'no'),
    DIRECTORIO_APP: v.optional(v.string(), ''),
  }),
  v.forward(
    v.check(
      (e) => e.ENTORNO !== 'produccion' || !e.SECRETO_SESION.includes(MARCA_DE_DESARROLLO),
      'es el secreto de desarrollo; genera uno propio',
    ),
    ['SECRETO_SESION'],
  ),
  v.forward(
    v.check(
      (e) => e.ENTORNO !== 'produccion' || e.ORIGEN_APP.startsWith('https://'),
      'debe usar https en producción',
    ),
    ['ORIGEN_APP'],
  ),
  // Detrás de un proxy sin esta cabecera, todos los usuarios compartirían el límite de intentos.
  v.forward(
    v.check(
      (e) => e.ENTORNO !== 'produccion' || e.CABECERA_IP !== '' || e.SIN_PROXY === 'si',
      'indica la cabecera donde tu proxy escribe la IP del cliente, o SIN_PROXY=si si no hay proxy',
    ),
    ['CABECERA_IP'],
  ),
);

/** Lo que necesita la aplicación, sin los datos del proceso que la aloja. */
export interface ConfiguracionDeApp {
  readonly secretoSesion: string;
  /** Único origen desde el que se aceptan peticiones con cookie. */
  readonly origenApp: string;
  /**
   * Cabecera donde el proxy de confianza escribe la IP del cliente. Vacía si no
   * hay proxy: entonces se usa la IP de la conexión. Si trae una lista, vale la
   * última, que es la que agrega el proxy; las anteriores las puede inventar el cliente.
   */
  readonly cabeceraIp: string;
  /** Carpeta con la app compilada; vacía si no se sirve desde aquí. */
  readonly directorioApp: string;
}

export interface Configuracion extends ConfiguracionDeApp {
  readonly puerto: number;
  readonly anfitrion: string;
  readonly urlBaseDeDatos: string;
  readonly conexionesBd: number;
}

/** Valida las variables al arrancar. El error nombra las que fallan, nunca su valor. */
export function leerConfiguracion(entorno: Record<string, string | undefined>): Configuracion {
  const lectura = v.safeParse(esquemaDeEntorno, entorno);
  if (!lectura.success) {
    const problemas = lectura.issues.map(
      (problema) => `- ${v.getDotPath(problema) ?? 'entorno'}: ${describir(problema)}`,
    );
    throw new Error(`Configuración no válida:\n${problemas.join('\n')}`);
  }

  const valores = lectura.output;
  return {
    puerto: valores.PORT,
    anfitrion: valores.ANFITRION,
    urlBaseDeDatos: valores.DATABASE_URL,
    conexionesBd: valores.CONEXIONES_BD,
    secretoSesion: valores.SECRETO_SESION,
    origenApp: valores.ORIGEN_APP,
    cabeceraIp: valores.CABECERA_IP,
    directorioApp: valores.DIRECTORIO_APP,
  };
}

/** Los mensajes por defecto de Valibot incluyen el valor recibido: solo se usan los propios. */
function describir(problema: v.BaseIssue<unknown>): string {
  const esPropio = !problema.message.startsWith('Invalid');
  return esPropio ? problema.message : 'falta o no es válida';
}
