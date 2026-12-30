<script lang="ts">
  import type { LineaDeLetra } from '../logica/lineas-de-letra';

  interface Props {
    linea: LineaDeLetra;
  }

  const { linea }: Props = $props();
</script>

{#if linea.fila}
  <!-- En pantallas angostas el conteo va bajo el número, como en el editor. -->
  <span
    class="flex w-12 shrink-0 flex-col items-end text-xs leading-4 tabular-nums sm:w-28 sm:flex-row sm:items-baseline sm:justify-between sm:pl-3 sm:text-[1em] sm:leading-8"
  >
    <span>{linea.fila.barra}</span>
    <span class="text-[0.6875rem] whitespace-nowrap text-tenue sm:text-[0.8em]">
      {linea.fila.conteo}
    </span>
  </span>
  <span class="min-w-0 break-words">
    {#each linea.fragmentos as { texto, marca, eco, calco }, orden (orden)}{#if marca || eco || calco}<span
          class={[marca?.clase, eco?.clase, calco?.clase]}
          style={marca?.estilo}
          title={[eco?.titulo, calco?.titulo].filter(Boolean).join(' · ') || undefined}
          >{texto}</span
        >{:else}{texto}{/if}{/each}
  </span>
{:else}
  <span class="min-h-8 pl-15 sm:pl-32">
    {#each linea.fragmentos as { texto }, orden (orden)}{texto}{/each}
  </span>
{/if}
