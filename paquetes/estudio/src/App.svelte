<script lang="ts">
  import { onMount } from 'svelte';
  import BarraDeDocumento from './componentes/BarraDeDocumento.svelte';
  import BarraDeEstado from './componentes/BarraDeEstado.svelte';
  import PanelDeBiblioteca from './componentes/biblioteca/PanelDeBiblioteca.svelte';
  import Controles from './componentes/Controles.svelte';
  import Editor from './componentes/Editor.svelte';
  import Encabezado from './componentes/Encabezado.svelte';
  import PanelDePalabra from './componentes/PanelDePalabra.svelte';
  import SinLetra from './componentes/SinLetra.svelte';
  import { CopiaLocal } from './copia-local.svelte';
  import { Estudio } from './estudio.svelte';

  const estudio = new Estudio();
  const copia = new CopiaLocal(estudio);
  const idDeControles = 'controles';
  const idDeBiblioteca = 'biblioteca';
  /** Desde aquí los paneles van uno junto al otro; es el `lg` de los estilos. */
  const PANTALLA_ANCHA = '(min-width: 64rem)';

  let controlesAbiertos = $state(false);
  let beatAbierto = $state(false);
  let bibliotecaAbierta = $state(false);
  let entrenadorAbierto = $state(false);

  const hayLetra = $derived(copia.fase === 'sinCopia' || copia.idAbierta !== null);

  /** La pista guardada se pide junto con el panel, para que ya aparezca al abrirlo. */
  async function cargarReproductor() {
    const [{ enlazarReproductor }, panel] = await Promise.all([
      import('./reproductor-guardado'),
      import('./componentes/reproductor/PanelDelReproductor.svelte'),
    ]);
    await enlazarReproductor(copia);
    return panel.default;
  }

  async function cargarEntrenador() {
    const [{ enlazarReproductor }, panel] = await Promise.all([
      import('./reproductor-guardado'),
      import('./componentes/entrenador/PanelDelEntrenador.svelte'),
    ]);
    await enlazarReproductor(copia);
    return panel.default;
  }

  function alternarEntrenador() {
    entrenadorAbierto = !entrenadorAbierto;
    if (entrenadorAbierto) bibliotecaAbierta = false;
  }

  /** En pantallas angostas la lista tapa el editor: se cierra al elegir. */
  function mostrarEditor() {
    if (!matchMedia(PANTALLA_ANCHA).matches) bibliotecaAbierta = false;
  }

  onMount(() => {
    // Tras el primer dibujo: el editor ya funciona mientras llega el diccionario.
    const espera = requestAnimationFrame(() => void estudio.cargarIngles());
    return () => cancelAnimationFrame(espera);
  });

  $effect(() => copia.anotarAjustes(estudio.ajustes, estudio.vista));
</script>

<!-- En el celular, ocultar la pestaña puede ser el último aviso antes de cerrarla. -->
<svelte:document onvisibilitychange={() => document.hidden && copia.asegurar()} />
<svelte:window onpagehide={() => copia.asegurar()} />

{#snippet avisoDeCarga(texto: string)}
  <p class="border-t border-borde bg-panel px-4 py-3 text-sm text-tenue">{texto}</p>
{/snippet}

{#snippet avisoDeFallo(texto: string)}
  <p role="alert" class="border-t border-borde bg-panel px-4 py-3 text-sm text-aviso">{texto}</p>
{/snippet}

<div class="flex h-dvh flex-col">
  <Encabezado {estudio} {idDeControles} bind:controlesAbiertos bind:beatAbierto />
  <BarraDeDocumento
    {copia}
    {idDeBiblioteca}
    {bibliotecaAbierta}
    {entrenadorAbierto}
    alAlternarBiblioteca={() => (bibliotecaAbierta = !bibliotecaAbierta)}
    alAlternarEntrenador={alternarEntrenador}
  />
  <Controles {estudio} id={idDeControles} abierto={controlesAbiertos} />
  <!-- En pantallas angostas, la lista de letras y el entrenador ocupan el lugar del editor. -->
  <div
    class={[
      'flex min-h-0 flex-1 flex-col lg:flex-row',
      entrenadorAbierto && !bibliotecaAbierta && 'max-lg:hidden',
    ]}
  >
    {#if bibliotecaAbierta}
      <PanelDeBiblioteca {copia} id={idDeBiblioteca} alAbrir={mostrarEditor} />
    {/if}
    <main
      class={['flex min-h-0 min-w-0 flex-1 flex-col', bibliotecaAbierta && 'max-lg:hidden']}
    >
      <h1 class="sr-only">Editor de barras</h1>
      {#if hayLetra}
        <Editor {estudio} />
        <BarraDeEstado {estudio} />
      {:else if copia.fase === 'lista'}
        <SinLetra alVerLetras={() => (bibliotecaAbierta = true)} />
      {:else}
        <p class="p-4 text-sm text-tenue">Abriendo tus letras</p>
      {/if}
    </main>
    {#if hayLetra}
      <div class={['contents', bibliotecaAbierta && 'max-lg:hidden']}>
        <PanelDePalabra {estudio} />
      </div>
    {/if}
  </div>
  {#if entrenadorAbierto}
    <div class={['contents', bibliotecaAbierta && 'max-lg:hidden']}>
      {#await cargarEntrenador()}
        {@render avisoDeCarga('Cargando el entrenador')}
      {:then PanelDelEntrenador}
        <PanelDelEntrenador {copia} />
      {:catch}
        {@render avisoDeFallo(
          'No se pudo cargar el entrenador. Revisa tu conexión y ábrelo de nuevo.',
        )}
      {/await}
    </div>
  {/if}
  {#if beatAbierto}
    {#await cargarReproductor()}
      {@render avisoDeCarga('Cargando el reproductor')}
    {:then PanelDelReproductor}
      <PanelDelReproductor />
    {:catch}
      {@render avisoDeFallo(
        'No se pudo cargar el reproductor. Revisa tu conexión y ábrelo de nuevo.',
      )}
    {/await}
  {/if}
  <p class="sr-only" role="status">{estudio.aviso}</p>
  <p class="sr-only" role="status">{copia.aviso}</p>
</div>
