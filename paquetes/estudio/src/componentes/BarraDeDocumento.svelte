<script lang="ts">
  import type { CopiaLocal } from '../copia-local.svelte';
  import type { Cuenta } from '../cuenta/cuenta.svelte';
  import type { TipoDeDialogo } from '../logica/dialogos-de-letra';
  import BotonDeIcono from './biblioteca/BotonDeIcono.svelte';
  import AvisoDeNovedad from './cuenta/AvisoDeNovedad.svelte';
  import BotonDeCuenta from './cuenta/BotonDeCuenta.svelte';
  import EstadoDeSincronizacion from './cuenta/EstadoDeSincronizacion.svelte';
  import EstadoDeGuardado from './EstadoDeGuardado.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    idDeBiblioteca: string;
    bibliotecaAbierta: boolean;
    entrenadorAbierto: boolean;
    grabacionAbierta: boolean;
    alAlternarBiblioteca: () => void;
    alAlternarEntrenador: () => void;
    alAlternarGrabacion: () => void;
    /** Pide el historial o los enlaces de la letra abierta. */
    alPedirDeLetra: (tipo: TipoDeDialogo) => void;
  }

  const {
    copia,
    cuenta,
    idDeBiblioteca,
    bibliotecaAbierta,
    entrenadorAbierto,
    grabacionAbierta,
    alAlternarBiblioteca,
    alAlternarEntrenador,
    alAlternarGrabacion,
    alPedirDeLetra,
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
  <div class="flex min-w-0 flex-1 items-center gap-3 max-sm:order-first max-sm:basis-full">
    <p class="min-w-0 truncate text-sm">
      {#if copia.letraAbierta}
        <span class="text-tenue max-sm:hidden">{copia.libretaAbierta?.nombre} /</span>
        {copia.letraAbierta.titulo}
      {/if}
    </p>
    {#if copia.letraAbierta?.esCopia}
      <span class="shrink-0 rounded border border-control px-1.5 py-0.5 text-xs">
        Copia<span class="max-sm:sr-only">&nbsp;en conflicto</span>
      </span>
    {/if}
    {#if copia.letraAbierta}
      <div class="flex shrink-0">
        <BotonDeIcono
          etiqueta="Historial de la letra"
          icono="historial"
          alPulsar={() => alPedirDeLetra('historial')}
        />
        <BotonDeIcono
          etiqueta="Compartir la letra"
          icono="compartir"
          alPulsar={() => alPedirDeLetra('compartir')}
        />
      </div>
    {/if}
    <span class="ml-auto shrink-0"><EstadoDeGuardado {copia} /></span>
    <EstadoDeSincronizacion {cuenta} />
  </div>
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
  <BotonDeCuenta {cuenta} desactivado={copia.fase !== 'lista'} />
</div>
<AvisoDeNovedad {copia} />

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
