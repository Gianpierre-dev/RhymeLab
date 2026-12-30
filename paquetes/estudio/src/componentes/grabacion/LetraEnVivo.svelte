<script lang="ts">
  import type { LineaDeLetra } from '../../logica/lineas-de-letra';

  interface Props {
    lineas: readonly LineaDeLetra[];
    /** Índice de la línea que toca; `null` si la letra no empezó o ya terminó. */
    activa: number | null;
  }

  const { lineas, activa }: Props = $props();

  let lista = $state<HTMLOListElement>();

  /** Se mueve solo la letra: `scrollIntoView` también arrastraría la página en el celular. */
  $effect(() => {
    const linea = activa === null ? null : lista?.children[activa];
    if (!(linea instanceof HTMLElement) || lista === undefined) return;
    const centrada = linea.offsetTop - (lista.clientHeight - linea.offsetHeight) / 2;
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    lista.scrollTo({ top: centrada, behavior: quieto ? 'auto' : 'smooth' });
  });
</script>

<!-- Con `tabindex` se puede desplazar con las flechas en cualquier navegador. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<ol
  bind:this={lista}
  tabindex="0"
  aria-label="Letra"
  class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 font-letra text-[clamp(1rem,0.9rem+0.4vw,1.1875rem)] leading-8 [word-spacing:normal] focus-visible:-outline-offset-2"
>
  {#each lineas as { fila, fragmentos }, indice (indice)}
    <li
      class={[
        'flex items-baseline gap-3 border-l-4 pr-4 sm:gap-4',
        indice === activa ? 'border-activo bg-seleccion' : 'border-transparent',
      ]}
      aria-current={indice === activa ? 'true' : undefined}
    >
      {#if fila}
        <!-- En pantallas angostas el conteo va bajo el número, como en el editor. -->
        <span
          class="flex w-12 shrink-0 flex-col items-end text-xs leading-4 tabular-nums sm:w-28 sm:flex-row sm:items-baseline sm:justify-between sm:pl-3 sm:text-[1em] sm:leading-8"
        >
          <span>{fila.barra}</span>
          <span class="text-[0.6875rem] whitespace-nowrap text-tenue sm:text-[0.8em]">
            {fila.conteo}
          </span>
        </span>
        <span class="min-w-0 break-words">
          {#each fragmentos as { texto, marca }, orden (orden)}{#if marca}<span
                class={marca.clase}
                style={marca.estilo}>{texto}</span
              >{:else}{texto}{/if}{/each}
        </span>
      {:else}
        <span class="min-h-8 pl-15 sm:pl-32">
          {#each fragmentos as { texto }, orden (orden)}{texto}{/each}
        </span>
      {/if}
    </li>
  {/each}
  <!-- Deja centrar también la última barra. -->
  <li role="presentation" class="h-[30vh]"></li>
</ol>
