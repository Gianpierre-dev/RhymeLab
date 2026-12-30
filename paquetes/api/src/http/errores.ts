import type { CodigoDeError, DetalleDeError, RespuestaDeError } from '@rhymelab/contratos';

interface DescripcionDeError {
  readonly estado: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 502 | 503;
  readonly mensaje: string;
}

const ERRORES: Record<CodigoDeError, DescripcionDeError> = {
  almacenamiento_no_configurado: {
    estado: 503,
    mensaje: 'La biblioteca en la nube no está disponible en este servidor.',
  },
  almacenamiento_no_disponible: {
    estado: 502,
    mensaje: 'No se pudo comprobar el archivo. Vuelve a intentarlo en unos minutos.',
  },
  credenciales_invalidas: { estado: 401, mensaje: 'El email o la contraseña no son correctos.' },
  cuerpo_demasiado_grande: { estado: 413, mensaje: 'La petición es demasiado grande.' },
  cuota_excedida: {
    estado: 409,
    mensaje: 'Llegaste al máximo permitido. Elimina o revoca alguno para continuar.',
  },
  datos_invalidos: { estado: 400, mensaje: 'Revisa los datos enviados.' },
  demasiadas_subidas: {
    estado: 409,
    mensaje: 'Hay demasiadas subidas recientes sin terminar. Vuelve a intentarlo en unos minutos.',
  },
  demasiados_intentos: {
    estado: 429,
    mensaje: 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
  },
  email_registrado: { estado: 409, mensaje: 'Ya existe una cuenta con ese email.' },
  error_interno: { estado: 500, mensaje: 'Algo falló en el servidor. Vuelve a intentarlo.' },
  espacio_insuficiente: {
    estado: 409,
    mensaje: 'No queda espacio para este archivo. Elimina pistas o tomas para continuar.',
  },
  json_invalido: { estado: 400, mensaje: 'El cuerpo de la petición no es un JSON válido.' },
  no_encontrado: { estado: 404, mensaje: 'No se encontró lo que buscas.' },
  origen_no_permitido: { estado: 403, mensaje: 'La petición viene de un origen no permitido.' },
  sin_sesion: { estado: 401, mensaje: 'Inicia sesión para continuar.' },
  subida_incompleta: {
    estado: 409,
    mensaje: 'El archivo no se subió completo. Vuelve a subirlo.',
  },
  tipo_de_contenido_invalido: { estado: 415, mensaje: 'La petición debe enviarse como JSON.' },
};

interface OpcionesDeError {
  readonly detalles?: DetalleDeError[];
  readonly cabeceras?: Record<string, string>;
}

/** Error que se responde al cliente tal cual, sin registrarlo como fallo. */
export class ErrorDeApi extends Error {
  constructor(
    readonly codigo: CodigoDeError,
    readonly opciones: OpcionesDeError = {},
  ) {
    super(codigo);
  }

  responder(): Response {
    const { estado, mensaje } = ERRORES[this.codigo];
    const { detalles, cabeceras } = this.opciones;
    const cuerpo: RespuestaDeError = {
      error: { codigo: this.codigo, mensaje, ...(detalles && { detalles }) },
    };
    return Response.json(cuerpo, { status: estado, headers: cabeceras });
  }
}
