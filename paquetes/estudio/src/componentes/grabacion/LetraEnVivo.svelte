<script lang="ts">
  import type { LineaDeLetra } from '../../logica/lineas-de-letra';
  import ContenidoDeLinea from '../ContenidoDeLinea.svelte';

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
  {#each lineas as linea, indice (indice)}
    <li
      class={[
        'flex items-baseline gap-3 border-l-4 pr-4 sm:gap-4',
        indice === activa ? 'border-activo bg-seleccion' : 'border-transparent',
      ]}
      aria-current={indice === activa ? 'true' : undefined}
    >
      <ContenidoDeLinea {linea} />
    </li>
  {/each}
  <!-- Deja centrar también la última barra. -->
  <li role="presentation" class="h-[30vh]"></li>
</ol>
