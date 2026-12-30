<script lang="ts">
  import { onMount } from 'svelte';
  import BarraDeEstado from './componentes/BarraDeEstado.svelte';
  import Controles from './componentes/Controles.svelte';
  import Editor from './componentes/Editor.svelte';
  import Encabezado from './componentes/Encabezado.svelte';
  import PanelDePalabra from './componentes/PanelDePalabra.svelte';
  import { Estudio } from './estudio.svelte';

  const estudio = new Estudio();
  const idDeControles = 'controles';
  let controlesAbiertos = $state(false);
  let beatAbierto = $state(false);

  const cargarReproductor = () =>
    import('./componentes/reproductor/PanelDelReproductor.svelte');

  onMount(() => {
    // Tras el primer dibujo: el editor ya funciona mientras llega el diccionario.
    const espera = requestAnimationFrame(() => void estudio.cargarIngles());
    return () => cancelAnimationFrame(espera);
  });
</script>

<div class="flex h-dvh flex-col">
  <Encabezado {estudio} {idDeControles} bind:controlesAbiertos bind:beatAbierto />
  <Controles {estudio} id={idDeControles} abierto={controlesAbiertos} />
  <div class="flex min-h-0 flex-1 flex-col lg:flex-row">
    <main class="flex min-h-0 min-w-0 flex-1 flex-col">
      <h1 class="sr-only">Editor de barras</h1>
      <Editor {estudio} />
      <BarraDeEstado {estudio} />
    </main>
    <PanelDePalabra {estudio} />
  </div>
  {#if beatAbierto}
    {#await cargarReproductor()}
      <p class="border-t border-borde bg-panel px-4 py-3 text-sm text-tenue">
        Cargando el reproductor
      </p>
    {:then { default: PanelDelReproductor }}
      <PanelDelReproductor />
    {:catch}
      <p role="alert" class="border-t border-borde bg-panel px-4 py-3 text-sm text-aviso">
        No se pudo cargar el reproductor. Revisa tu conexión y ábrelo de nuevo.
      </p>
    {/await}
  {/if}
  <p class="sr-only" role="status">{estudio.aviso}</p>
</div>
