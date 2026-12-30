<script lang="ts">
  import { tick } from 'svelte';

  interface Props {
    texto: string;
    /** Nombre accesible completo: el texto se repite en cada fila. */
    etiqueta: string;
    confirmacion: string;
    desactivado?: boolean;
    alConfirmar: () => void;
  }

  const { texto, etiqueta, confirmacion, desactivado = false, alConfirmar }: Props = $props();

  let preguntando = $state(false);
  let boton = $state<HTMLButtonElement>();
  let botonDeConfirmar = $state<HTMLButtonElement>();

  async function preguntar() {
    preguntando = true;
    await tick();
    botonDeConfirmar?.focus();
  }

  async function cancelar() {
    preguntando = false;
    await tick();
    boton?.focus();
  }
</script>

{#if preguntando}
  <button
    bind:this={botonDeConfirmar}
    type="button"
    class="boton boton-principal"
    aria-label={`${confirmacion}: ${etiqueta}`}
    disabled={desactivado}
    onclick={alConfirmar}
  >
    {confirmacion}
  </button>
  <button type="button" class="boton" disabled={desactivado} onclick={() => void cancelar()}>
    Cancelar
  </button>
{:else}
  <button
    bind:this={boton}
    type="button"
    class="boton"
    aria-label={etiqueta}
    disabled={desactivado}
    onclick={() => void preguntar()}
  >
    {texto}
  </button>
{/if}
