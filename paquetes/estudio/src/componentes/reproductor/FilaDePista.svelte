<script lang="ts">
  import { formatear } from '../../logica/entradas-del-reproductor';
  import type { PistaDeBiblioteca } from '../../reproductor-guardado';
  import type { EstadoDeRespaldo } from '../../respaldo/texto-de-estado';
  import BotonDeIcono from '../biblioteca/BotonDeIcono.svelte';
  import EstadoDelRespaldo from '../EstadoDelRespaldo.svelte';

  interface Props {
    pista: PistaDeBiblioteca;
    respaldo: EstadoDeRespaldo | undefined;
    enUso: boolean;
    /** Se está preparando otra. */
    ocupado: boolean;
    alUsar: () => void;
    alBorrar: () => void;
  }

  const { pista, respaldo, enUso, ocupado, alUsar, alBorrar }: Props = $props();
  const { nombre, bpm, compas, archivo } = $derived(pista.datos);
</script>

<li class={['flex items-center gap-2 rounded border border-borde p-2', enUso && 'bg-seleccion']}>
  <p class="mr-auto min-w-0 text-sm">
    <span class="block truncate" title={nombre}>{nombre}</span>
    <span class="block text-xs text-tenue tabular-nums">
      {formatear(bpm, 1)} BPM en {compas.pulsos}/{compas.figura}
    </span>
    <EstadoDelRespaldo estado={respaldo} />
  </p>
  {#if enUso}
    <span class="shrink-0 text-xs text-tenue">En uso</span>
  {:else}
    <button
      type="button"
      class="boton shrink-0"
      aria-label={`Usar ${nombre}`}
      disabled={archivo === null || ocupado}
      onclick={alUsar}
    >
      Usar
    </button>
  {/if}
  <BotonDeIcono etiqueta={`Eliminar ${nombre}`} icono="borrar" alPulsar={alBorrar} />
</li>
