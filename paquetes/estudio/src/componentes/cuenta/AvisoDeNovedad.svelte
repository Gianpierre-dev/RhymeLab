<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';

  interface Props {
    copia: CopiaLocal;
  }

  const { copia }: Props = $props();
  const verLetra = $derived(copia.novedad?.verLetra);

  async function ver(id: string) {
    if (await copia.abrir(id)) copia.novedad = null;
  }
</script>

<!-- La región viva existe siempre: así se anuncia lo que aparece en ella. No mueve el foco. -->
<div role="status">
  {#if copia.novedad}
    <div
      class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-borde bg-realce px-4 py-2 text-sm"
    >
      <p class="min-w-0 break-words">{copia.novedad.texto}</p>
      {#if verLetra}
        <button type="button" class="underline" onclick={() => void ver(verLetra.id)}>
          {verLetra.etiqueta}
        </button>
      {/if}
      <button type="button" class="underline" onclick={() => (copia.novedad = null)}>
        Entendido
      </button>
    </div>
  {/if}
</div>
