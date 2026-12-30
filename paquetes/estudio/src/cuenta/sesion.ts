import { esquemaRespuestaDeSesion, type Usuario } from '@rhymelab/contratos';
import { validarCon } from '../almacen/validacion';
import { ErrorDeApi, pedir, type Peticion } from '../red/cliente';

const comoSesion = validarCon(esquemaRespuestaDeSesion);

/** Registro, ingreso y sesión actual responden igual: con el usuario. */
export async function pedirUsuario(ruta: string, peticion?: Peticion): Promise<Usuario> {
  const leida = comoSesion(await pedir(ruta, peticion));
  if (!leida.valido) throw new ErrorDeApi(502, 'error_interno', 'El servidor respondió algo inesperado.');
  return leida.datos.usuario;
}
