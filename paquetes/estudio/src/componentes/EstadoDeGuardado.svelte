<script lang="ts">
  import type { CopiaLocal } from '../copia-local.svelte';

  interface Props {
    copia: CopiaLocal;
  }

  const { copia }: Props = $props();

  const TEXTOS = { guardado: 'Guardado', guardando: 'Guardando', error: 'Sin guardar' } as const;
  const falla = $derived(copia.fase === 'sinCopia' || copia.guardado.fase === 'error');
</script>

<!-- Sin región viva: anunciaría cada pausa al escribir. Los errores sí se anuncian aparte. -->
{#if copia.fase !== 'abriendo'}
  <span class={['shrink-0 text-xs', falla ? 'text-aviso' : 'text-tenue']}>
    {copia.fase === 'sinCopia' ? 'Sin copia' : TEXTOS[copia.guardado.fase]}
  </span>
{/if}
