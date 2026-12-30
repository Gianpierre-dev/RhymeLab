import * as v from 'valibot';
import { esquemaIdentificador, textoGuardable } from './comun';

const CONTRASENA_MINIMA = 8;
const CONTRASENA_MAXIMA = 128;
const EMAIL_MAXIMO = 254;

/** Sin espacios alrededor y en minúsculas: dos formas del mismo email son la misma cuenta. */
export const esquemaEmail = v.pipe(
  v.string('Escribe tu email.'),
  v.trim(),
  v.toLowerCase(),
  v.maxLength(EMAIL_MAXIMO, 'El email es demasiado largo.'),
  v.email('El email no es válido.'),
);

export const esquemaRegistro = v.strictObject({
  nombre: v.pipe(textoGuardable(80), v.trim(), v.nonEmpty('Escribe tu nombre.')),
  email: esquemaEmail,
  contrasena: v.pipe(
    v.string('Escribe una contraseña.'),
    v.minLength(
      CONTRASENA_MINIMA,
      `La contraseña debe tener al menos ${CONTRASENA_MINIMA} caracteres.`,
    ),
    v.maxLength(
      CONTRASENA_MAXIMA,
      `La contraseña no puede superar los ${CONTRASENA_MAXIMA} caracteres.`,
    ),
  ),
});

export const esquemaIngreso = v.strictObject({
  email: esquemaEmail,
  contrasena: v.pipe(
    v.string('Escribe tu contraseña.'),
    v.nonEmpty('Escribe tu contraseña.'),
    v.maxLength(
      CONTRASENA_MAXIMA,
      `La contraseña no puede superar los ${CONTRASENA_MAXIMA} caracteres.`,
    ),
  ),
});

export const esquemaUsuario = v.object({
  id: esquemaIdentificador,
  nombre: v.string(),
  email: v.string(),
});

/** Respuesta de registro, ingreso y sesión actual. */
export const esquemaRespuestaDeSesion = v.object({ usuario: esquemaUsuario });

export type Registro = v.InferOutput<typeof esquemaRegistro>;
export type Ingreso = v.InferOutput<typeof esquemaIngreso>;
export type Usuario = v.InferOutput<typeof esquemaUsuario>;
export type RespuestaDeSesion = v.InferOutput<typeof esquemaRespuestaDeSesion>;
