<script lang="ts">
  import type { CopiaLocal } from '../copia-local.svelte';
  import EstadoDeGuardado from './EstadoDeGuardado.svelte';

  interface Props {
    copia: CopiaLocal;
    idDeBiblioteca: string;
    bibliotecaAbierta: boolean;
    entrenadorAbierto: boolean;
    grabacionAbierta: boolean;
    alAlternarBiblioteca: () => void;
    alAlternarEntrenador: () => void;
    alAlternarGrabacion: () => void;
  }

  const {
    copia,
    idDeBiblioteca,
    bibliotecaAbierta,
    entrenadorAbierto,
    grabacionAbierta,
    alAlternarBiblioteca,
    alAlternarEntrenador,
    alAlternarGrabacion,
  }: Props = $props();
</script>

<!-- En el celular, el título y el guardado van en su propia línea, sobre los botones. -->
<div
  class="flex items-center gap-x-3 gap-y-2 border-b border-borde bg-panel px-3 py-2 max-sm:flex-wrap sm:px-4"
>
  <button
    type="button"
    class={['boton shrink-0', bibliotecaAbierta && 'boton-principal']}
    aria-expanded={bibliotecaAbierta}
    aria-controls={bibliotecaAbierta ? idDeBiblioteca : undefined}
    disabled={copia.fase !== 'lista'}
    onclick={alAlternarBiblioteca}
  >
    Letras
  </button>
  <p class="mr-auto min-w-0 truncate text-sm max-sm:order-first max-sm:basis-[70%]">
    {#if copia.letraAbierta}
      <span class="text-tenue max-sm:hidden">{copia.libretaAbierta?.nombre} /</span>
      {copia.letraAbierta.titulo}
    {/if}
  </p>
  <div class="shrink-0 max-sm:order-first"><EstadoDeGuardado {copia} /></div>
  <button
    type="button"
    class={['boton shrink-0', entrenadorAbierto && 'boton-principal']}
    aria-expanded={entrenadorAbierto}
    onclick={alAlternarEntrenador}
  >
    Entrenar
  </button>
  <button
    type="button"
    class={['boton shrink-0', grabacionAbierta && 'boton-principal']}
    aria-expanded={grabacionAbierta}
    disabled={copia.fase === 'abriendo' || (copia.fase === 'lista' && copia.idAbierta === null)}
    onclick={alAlternarGrabacion}
  >
    Grabación
  </button>
</div>

{#if copia.fase === 'sinCopia'}
  <p role="alert" class="border-b border-borde bg-panel px-4 py-2 text-sm text-aviso">
    Este navegador no permite guardar. Copia tu letra antes de cerrar la página.
  </p>
{:else if copia.guardado.fase === 'error'}
  <div
    class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-borde bg-panel px-4 py-2 text-sm"
  >
    <p role="alert" class="text-aviso">No se guardó el último cambio. {copia.guardado.motivo}</p>
    <button type="button" class="underline" onclick={() => copia.reintentar()}>Reintentar</button>
  </div>
{/if}
<p
  role="alert"
  class="border-b border-borde bg-panel px-4 py-2 text-sm text-aviso empty:hidden"
>{copia.error}</p>
