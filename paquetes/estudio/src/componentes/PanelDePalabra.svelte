<script lang="ts">
  import type { Cuenta } from '../cuenta/cuenta.svelte';
  import type { Estudio } from '../estudio.svelte';
  import AccionesDeRima from './AccionesDeRima.svelte';
  import DetalleDePalabra from './DetalleDePalabra.svelte';

  interface Props {
    estudio: Estudio;
    cuenta: Cuenta;
  }

  const { estudio, cuenta }: Props = $props();
  const id = $props.id();

  /** Solo importa en pantallas angostas, donde el panel se pliega bajo el editor. */
  let abierto = $state(false);
  let sugerenciasAbiertas = $state(false);
  const hayAccionDeRima = $derived(estudio.fragmentos.length > 0 || estudio.puedeQuitar);
</script>

<aside
  aria-label="Palabra y rima"
  class="flex max-h-[50dvh] shrink-0 flex-col overflow-y-auto border-t border-borde bg-panel lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l"
>
  <button
    type="button"
    class="flex min-h-11 items-center justify-between gap-3 px-4 text-left text-sm lg:hidden"
    aria-expanded={abierto}
    aria-controls="{id}-detalle"
    onclick={() => (abierto = !abierto)}
  >
    <span class="truncate font-letra">{estudio.palabra?.texto ?? 'Ninguna palabra'}</span>
    <span class="shrink-0 text-tenue">{abierto ? 'Ocultar detalle' : 'Ver detalle'}</span>
  </button>

  <div id="{id}-detalle" class={['px-4 pt-2 pb-4 lg:block lg:pt-4', !abierto && 'hidden']}>
    {#if estudio.palabra}
      <DetalleDePalabra {estudio} palabra={estudio.palabra} />
    {:else}
      <p class="text-sm text-tenue">Haz clic en una palabra para ver cómo se leyó.</p>
    {/if}
  </div>

  <div
    class={[
      'border-t border-borde px-4 py-4 lg:block',
      !abierto && !hayAccionDeRima && 'hidden',
    ]}
  >
    <AccionesDeRima {estudio} />
  </div>

  <div class={['border-t border-borde px-4 py-4 lg:block', !abierto && 'hidden']}>
    <button
      type="button"
      class="boton w-full"
      aria-expanded={sugerenciasAbiertas}
      aria-controls={sugerenciasAbiertas ? `${id}-sugerencias` : undefined}
      onclick={() => (sugerenciasAbiertas = !sugerenciasAbiertas)}
    >
      {sugerenciasAbiertas ? 'Ocultar sugerencias' : 'Sugerir rimas'}
    </button>
    {#if sugerenciasAbiertas}
      <div id="{id}-sugerencias" class="mt-4">
        {#await import('./sugerencias/PanelDeSugerencias.svelte')}
          <p class="text-sm text-tenue">Cargando las sugerencias</p>
        {:then { default: PanelDeSugerencias }}
          <PanelDeSugerencias {estudio} {cuenta} />
        {:catch}
          <p role="alert" class="text-sm text-aviso">
            No se pudieron cargar las sugerencias. Revisa tu conexión y ábrelas de nuevo.
          </p>
        {/await}
      </div>
    {/if}
  </div>
</aside>
