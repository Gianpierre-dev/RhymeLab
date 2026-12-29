<script lang="ts">
  import type { Estudio } from '../estudio.svelte';

  interface Props {
    estudio: Estudio;
  }

  const { estudio }: Props = $props();

  const TEXTOS = {
    cargando: 'Cargando inglés',
    listo: 'Inglés listo',
    fallido: 'Sin inglés',
  } as const;
</script>

<div class="flex items-center gap-2 text-xs text-tenue">
  <span role="status" class={[estudio.ingles.fase === 'fallido' && 'text-aviso']}>
    {TEXTOS[estudio.ingles.fase]}
  </span>
  {#if estudio.ingles.fase === 'fallido'}
    <button type="button" class="underline" onclick={() => void estudio.cargarIngles()}>
      Reintentar
    </button>
  {/if}
</div>
