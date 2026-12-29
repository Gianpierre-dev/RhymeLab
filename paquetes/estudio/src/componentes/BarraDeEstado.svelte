<script lang="ts">
  import type { Estudio } from '../estudio.svelte';
  import { esqueletoDe } from '../logica/esqueleto';

  interface Props {
    estudio: Estudio;
  }

  const { estudio }: Props = $props();

  const esqueleto = $derived(estudio.versoActivo ? esqueletoDe(estudio.versoActivo) : []);

  function medida(milisegundos: number): string {
    return `${milisegundos.toLocaleString('es', { maximumFractionDigits: 1 })} ms`;
  }
</script>

<footer
  class="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-t border-borde bg-panel px-4 py-2 text-xs text-tenue"
>
  {#if estudio.filaActiva}
    <span>Barra {estudio.filaActiva.barra}</span>
    <span class="tabular-nums">{estudio.filaActiva.conteo} sílabas</span>
    <span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span>Esqueleto</span>
      <span class="font-letra text-sm text-texto" title="Las vocales tónicas van en mayúscula">
        {#each esqueleto as { vocal, tonica }, indice (indice)}{indice > 0
            ? '-'
            : ''}{#if tonica}<strong>{vocal.toUpperCase()}</strong>{:else}{vocal}{/if}{/each}
      </span>
    </span>
  {:else}
    <span>Línea sin sílabas</span>
  {/if}

  <span class="ml-auto hidden gap-4 tabular-nums md:flex">
    <span>Análisis {medida(estudio.analizada.milisegundos)}</span>
    {#if estudio.ingles.fase === 'listo'}
      <span title="Tiempo que ocupó el hilo principal al llegar el diccionario">
        Diccionario {medida(estudio.ingles.milisegundos)}
      </span>
    {/if}
  </span>
</footer>
