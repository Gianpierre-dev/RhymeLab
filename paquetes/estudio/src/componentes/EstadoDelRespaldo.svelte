<script lang="ts">
  import { textoDeRespaldo, type EstadoDeRespaldo } from '../respaldo/texto-de-estado';

  interface Props {
    /** Sin cuenta, o si el servidor no guarda archivos, no hay nada que decir. */
    estado: EstadoDeRespaldo | undefined;
  }

  const { estado }: Props = $props();
</script>

{#if estado}
  <span
    class={['block text-xs break-words', estado.fase === 'fallo' ? 'text-aviso' : 'text-tenue']}
  >
    {#if estado.fase === 'fallo'}<span class="sr-only">Sin respaldo.</span>{/if}
    {textoDeRespaldo(estado)}
  </span>
{/if}
