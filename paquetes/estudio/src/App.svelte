<script lang="ts">
  import { onMount } from 'svelte';
  import { depositoDelNavegador } from './almacen/rescate';
  import BarraDeDocumento from './componentes/BarraDeDocumento.svelte';
  import BarraDeEstado from './componentes/BarraDeEstado.svelte';
  import PanelDeBiblioteca from './componentes/biblioteca/PanelDeBiblioteca.svelte';
  import Controles from './componentes/Controles.svelte';
  import Editor from './componentes/Editor.svelte';
  import Encabezado from './componentes/Encabezado.svelte';
  import PanelDePalabra from './componentes/PanelDePalabra.svelte';
  import SinLetra from './componentes/SinLetra.svelte';
  import { CopiaLocal } from './copia-local.svelte';
  import { Cuenta } from './cuenta/cuenta.svelte';
  import { Estudio } from './estudio.svelte';

  const estudio = new Estudio();
  const cuenta = new Cuenta(depositoDelNavegador());
  const copia = new CopiaLocal(estudio, cuenta.usuario?.id ?? null);
  const idDeControles = 'controles';
  const idDeBiblioteca = 'biblioteca';
  /** Desde aquí los paneles van uno junto al otro; es el `lg` de los estilos. */
  const PANTALLA_ANCHA = '(min-width: 64rem)';

  let controlesAbiertos = $state(false);
  let beatAbierto = $state(false);
  let bibliotecaAbierta = $state(false);
  let entrenadorAbierto = $state(false);
  let grabacionAbierta = $state(false);
  /** El diálogo sigue montado al cerrarse, para que devuelva el foco. */
  let seAbrioLaCuenta = $state(false);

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

  async function cargarGrabacion() {
    const [{ enlazarReproductor }, { grabadorDe }, vista] = await Promise.all([
      import('./reproductor-guardado'),
      import('./grabacion/grabador.svelte'),
      import('./componentes/grabacion/VistaDeGrabacion.svelte'),
    ]);
    await enlazarReproductor(copia);
    return { VistaDeGrabacion: vista.default, grabador: await grabadorDe(copia) };
  }

  /** Entrenar y grabar mandan sobre el mismo beat: van de a uno. */
  function alternarEntrenador() {
    entrenadorAbierto = !entrenadorAbierto;
    if (!entrenadorAbierto) return;
    bibliotecaAbierta = false;
    grabacionAbierta = false;
  }

  function alternarGrabacion() {
    grabacionAbierta = !grabacionAbierta;
    if (!grabacionAbierta) return;
    entrenadorAbierto = false;
    mostrarEditor();
  }

  /** Vuelve al botón de la cuenta, o al control desde el que se abrió. */
  let abridorDeLaCuenta: HTMLElement | null = null;

  // Cambiar de cuenta recarga la página: lo que se graba o se entrena se cierra antes, y así se guarda.
  $effect(() => {
    if (!cuenta.dialogoAbierto) return;
    const { activeElement } = document;
    abridorDeLaCuenta = activeElement instanceof HTMLElement ? activeElement : null;
    seAbrioLaCuenta = true;
    grabacionAbierta = false;
    entrenadorAbierto = false;
  });

  /** En pantallas angostas la lista tapa el editor: se cierra al elegir. */
  function mostrarEditor() {
    if (!matchMedia(PANTALLA_ANCHA).matches) bibliotecaAbierta = false;
  }

  onMount(() => {
    // Tras el primer dibujo: el editor ya funciona mientras llega el diccionario.
    const espera = requestAnimationFrame(() => void estudio.cargarIngles());
    void cuenta.iniciar(copia);
    return () => cancelAnimationFrame(espera);
  });

  $effect(() => copia.anotarAjustes(estudio.ajustes, estudio.vista));
</script>

<!-- En el celular, ocultar la pestaña puede ser el último aviso antes de cerrarla. -->
<svelte:document onvisibilitychange={() => document.hidden && copia.asegurar()} />
<svelte:window
  onpagehide={() => copia.asegurar()}
  onstorage={() => cuenta.alCambiarElDeposito()}
/>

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
    {cuenta}
    {idDeBiblioteca}
    {bibliotecaAbierta}
    {entrenadorAbierto}
    {grabacionAbierta}
    alAlternarBiblioteca={() => (bibliotecaAbierta = !bibliotecaAbierta)}
    alAlternarEntrenador={alternarEntrenador}
    alAlternarGrabacion={alternarGrabacion}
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
      <h1 class="sr-only">{grabacionAbierta ? 'Grabación' : 'Editor de barras'}</h1>
      {#if hayLetra}
        {#if grabacionAbierta}
          {#await cargarGrabacion()}
            {@render avisoDeCarga('Cargando la grabación')}
          {:then { VistaDeGrabacion, grabador }}
            <VistaDeGrabacion {copia} {estudio} {grabador} />
          {:catch}
            {@render avisoDeFallo(
              'No se pudo cargar la grabación. Revisa tu conexión y ábrela de nuevo.',
            )}
          {/await}
        {/if}
        <!-- El editor sigue montado: es quien analiza la letra que se ve al grabar. -->
        <div class={grabacionAbierta ? 'hidden' : 'contents'}>
          <Editor {estudio} />
          <BarraDeEstado {estudio} />
        </div>
      {:else if copia.fase === 'lista'}
        <SinLetra
          esperandoLaCuenta={cuenta.usuario !== null &&
            !cuenta.estaAlDia &&
            cuenta.estado.fase === 'sincronizando' &&
            copia.letras.length === 0}
          alVerLetras={() => (bibliotecaAbierta = true)}
        />
      {:else}
        <p class="p-4 text-sm text-tenue">Abriendo tus letras</p>
      {/if}
    </main>
    {#if hayLetra && !grabacionAbierta}
      <div class={['contents', bibliotecaAbierta && 'max-lg:hidden']}>
        <PanelDePalabra {estudio} {cuenta} />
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
  {#if cuenta.dialogoAbierto || seAbrioLaCuenta}
    {#await import('./componentes/cuenta/DialogoDeCuenta.svelte')}
      <p class="sr-only" role="status">Abriendo tu cuenta</p>
    {:then { default: DialogoDeCuenta }}
      <DialogoDeCuenta {copia} {cuenta} alCerrar={() => abridorDeLaCuenta?.focus()} />
    {:catch}
      {@render avisoDeFallo('No se pudo cargar tu cuenta. Revisa tu conexión y ábrela de nuevo.')}
    {/await}
  {/if}
  <p class="sr-only" role="status">{estudio.aviso}</p>
  <p class="sr-only" role="status">{copia.aviso}</p>
</div>
