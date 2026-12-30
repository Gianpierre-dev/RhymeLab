import type { Usuario } from '@rhymelab/contratos';
import type { AccesoDeUsuario } from '../bd/acceso-de-usuario';

export interface EntornoDeApp {
  Bindings: {
    /** IP de la conexión, que solo conoce el servidor que aloja la aplicación. */
    ipConexion?: string;
  };
  Variables: {
    /** Definidas en toda ruta que exige sesión. */
    usuario: Usuario;
    acceso: AccesoDeUsuario;
  };
}
