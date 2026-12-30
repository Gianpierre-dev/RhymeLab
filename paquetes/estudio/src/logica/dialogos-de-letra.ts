import type { CopiaLocal } from '../copia-local.svelte';
import type { Cuenta } from '../cuenta/cuenta.svelte';

export type TipoDeDialogo = 'historial' | 'compartir';

export interface PedidoDeLetra {
  readonly tipo: TipoDeDialogo;
  readonly id: string;
  readonly titulo: string;
  /** Al abrirlo: si la sesión termina después, el diálogo no debe cambiar por otro. */
  readonly conSesion: boolean;
}

export interface PropsDeDialogoDeLetra {
  copia: CopiaLocal;
  cuenta: Cuenta;
  letra: PedidoDeLetra;
  alCerrar: () => void;
}
