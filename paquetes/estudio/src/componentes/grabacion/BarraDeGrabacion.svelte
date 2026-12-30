<script lang="ts">
  import { bpmEfectivo, posicionEn } from '@rhymelab/ritmo';
  import type { Grabador } from '../../grabacion/grabador.svelte';
  import { formatear } from '../../logica/entradas-del-reproductor';
  import { formatearDuracion } from '../../logica/tomas';
  import { reproductor } from '../../reproductor.svelte';
  import ControlDeDesfase from './ControlDeDesfase.svelte';

  interface Props {
    grabador: Grabador;
  }

  const { grabador }: Props = $props();

  const ocupado = $derived(grabador.fase === 'guardando' || grabador.fase === 'preparando');
  const ritmo = $derived.by(() => {
    const { bpm, compas, velocidad } = reproductor.ajustes;
    const oido = bpmEfectivo(bpm, reproductor.pista === null ? 1 : velocidad);
    return `${formatear(oido, 1)} BPM en ${compas.pulsos}/${compas.figura}`;
  });
  const compasInicial = $derived(
    posicionEn(reproductor.rejilla, grabador.inicioPrevisto).compas + 1,
  );
  const estado = $derived.by(() => {
    if (grabador.fase === 'preparando') return 'Permite el uso del micrófono para empezar';
    if (grabador.fase === 'entrada') return 'Cuenta de entrada';
    if (grabador.fase === 'grabando') return 'Grabando tu toma';
    if (grabador.fase === 'guardando') return 'Guardando tu toma';
    if (grabador.fase === 'escuchando') return 'Escuchando una toma';
    return '';
  });

  function alternarGrabacion() {
    if (grabador.grabando || grabador.fase === 'preparando') void grabador.terminar();
    else void grabador.grabar();
  }

  function alternarBeat() {
    if (reproductor.sonando) reproductor.detener();
    else void reproductor.reproducir();
  }
</script>

<div class="flex shrink-0 flex-wrap items-end gap-x-3 gap-y-2 border-t border-borde bg-panel px-4 py-3">
  <!-- El mismo botón empieza y termina: así el foco no se pierde a mitad de la toma. -->
  <button
    type="button"
    class="boton boton-principal w-32"
    disabled={grabador.fase === 'guardando' ||
      !grabador.puedeGuardar ||
      grabador.sinGuardar !== null ||
      reproductor.cargandoPista}
    onclick={alternarGrabacion}
  >
    <svg viewBox="0 0 24 24" class="size-4" fill="currentColor" aria-hidden="true">
      {#if grabador.grabando}
        <path d="M5 5h14v14H5z" />
      {:else}
        <circle cx="12" cy="12" r="8" />
      {/if}
    </svg>
    {#if grabador.fase === 'grabando'}
      Terminar
    {:else if grabador.fase === 'entrada' || grabador.fase === 'preparando'}
      Cancelar
    {:else}
      Grabar
    {/if}
  </button>
  <button
    type="button"
    class="boton"
    disabled={grabador.grabando ||
      ocupado ||
      grabador.fase === 'escuchando' ||
      reproductor.cargandoPista}
    onclick={alternarBeat}
  >
    {reproductor.sonando && !grabador.grabando ? 'Parar beat' : 'Ensayar'}
  </button>
  <ControlDeDesfase
    desfase={grabador.desfase}
    deshabilitado={grabador.fase === 'escuchando' || grabador.grabando}
    alCambiar={(desfase: number) => grabador.fijarDesfase(desfase)}
  />

  <div class="min-w-0 basis-full text-sm sm:basis-0 sm:grow">
    <!-- Alto mínimo: la cuenta no debe mover la letra que se está leyendo. -->
    <p class="flex min-h-7 items-center gap-2">
      {#if grabador.fase === 'entrada'}
        <span class="font-letra text-2xl leading-none font-semibold tabular-nums">
          {grabador.pulsoDeEntrada || '·'}
        </span>
      {:else if grabador.fase === 'grabando'}
        <span class="font-letra text-xl leading-none tabular-nums">
          {formatearDuracion(grabador.segundosGrabados)}
        </span>
      {/if}
      <!-- Oculto solo a la vista: un aviso con `display: none` puede no anunciarse. -->
      <span role="status" class="empty:sr-only">{estado}</span>
      {#if estado === ''}
        <span class="text-tenue">
          Desde el compás {compasInicial}, a {ritmo}, con un compás de entrada.
        </span>
      {/if}
    </p>
  </div>
</div>
