<script lang="ts">
  import type { ResumenDeLetra } from '../../copia-local.svelte';
  import BotonDeIcono from './BotonDeIcono.svelte';

  interface Props {
    letra: ResumenDeLetra;
    /** Es la que está en el editor. */
    abierta: boolean;
    alAbrir: () => void;
    alRenombrar: () => void;
    alBorrar: () => void;
  }

  const { letra, abierta, alAbrir, alRenombrar, alBorrar }: Props = $props();
</script>

<li class={['flex items-center rounded', abierta && 'bg-seleccion']}>
  <button
    type="button"
    class="min-h-9 min-w-0 flex-1 truncate rounded px-2 text-left text-sm hover:bg-realce"
    aria-current={abierta ? 'true' : undefined}
    onclick={alAbrir}
  >
    {letra.titulo}
  </button>
  <BotonDeIcono
    etiqueta={`Renombrar la letra ${letra.titulo}`}
    icono="renombrar"
    alPulsar={alRenombrar}
  />
  <BotonDeIcono
    etiqueta={`Borrar la letra ${letra.titulo}`}
    icono="borrar"
    alPulsar={alBorrar}
  />
</li>
