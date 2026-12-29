<script lang="ts">
  import { untrack } from 'svelte';
  import type { Estudio } from '../estudio.svelte';

  interface Props {
    estudio: Estudio;
  }

  const { estudio }: Props = $props();

  function montar(elemento: HTMLElement) {
    return untrack(() => estudio.montar(elemento));
  }

  $effect(() => {
    const { configuracion } = estudio;
    untrack(() => estudio.aplicar(configuracion));
  });
</script>

<div class="min-h-0 flex-1" {@attach montar}></div>
