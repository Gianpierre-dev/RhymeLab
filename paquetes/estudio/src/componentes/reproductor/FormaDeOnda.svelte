<script lang="ts">
  import { calcularPicos, regionDeLoop, tiempoDeCompas, tiempoDePulso } from '@rhymelab/ritmo';
  import { untrack } from 'svelte';
  import { formatear, leerNumero } from '../../logica/entradas-del-reproductor';
  import {
    acercar,
    aPixel,
    aTiempo,
    encuadrar,
    lineasVisibles,
    muestrasVisibles,
    seguir,
    type Ventana,
  } from '../../logica/onda';
  import type { PosicionMusical } from '../../logica/planificador';
  import { loopVigente } from '../../logica/transporte';
  import type { Pista, Reproductor } from '../../reproductor.svelte';
  import CampoNumerico from './CampoNumerico.svelte';
  import { dibujarOnda } from './dibujar-onda';

  interface Props {
    reproductor: Reproductor;
    pista: Pista;
    posicion: PosicionMusical;
  }

  const { reproductor, pista, posicion }: Props = $props();
  const id = $props.id();

  const ALTO = 104;
  const ACERCAMIENTO = 2;

  let ancho = $state(0);
  let canvas = $state<HTMLCanvasElement>();
  let vista = $state.raw(untrack(() => ({ inicio: 0, duracion: pista.duracion })));
  /** El próximo clic marca el primer tiempo en lugar de saltar. */
  let marcando = $state(false);

  const escala = window.devicePixelRatio;
  const ventana = $derived<Ventana>(
    encuadrar({ ...vista, ancho: Math.max(1, ancho) }, pista.duracion),
  );
  const picos = $derived(
    calcularPicos(
      muestrasVisibles(pista.muestras, ventana, pista.duracion),
      Math.max(1, Math.round(ventana.ancho * escala)),
    ),
  );
  const lineas = $derived(lineasVisibles(reproductor.rejilla, ventana));
  const loop = $derived(loopVigente(reproductor.ajustes, pista.duracion));
  const region = $derived(loop === undefined ? null : regionDeLoop(reproductor.rejilla, loop));
  const { primerTiempo } = $derived(reproductor.ajustes);

  $effect(() => {
    if (canvas === undefined || ancho === 0) return;
    dibujarOnda(canvas, { ventana, alto: ALTO, picos, lineas, primerTiempo, region }, escala);
  });

  $effect(() => {
    if (!reproductor.sonando) return;
    const siguiente = seguir(ventana, posicion.tiempoDePista, pista.duracion);
    if (siguiente !== ventana) vista = siguiente;
  });

  function usarPunto(tiempo: number) {
    if (marcando) reproductor.marcarPrimerTiempo(tiempo);
    else reproductor.saltar(tiempo);
    marcando = false;
  }

  function acercarVista(factor: number) {
    const { tiempoDePista } = posicion;
    const aLaVista =
      tiempoDePista >= ventana.inicio && tiempoDePista <= ventana.inicio + ventana.duracion;
    const centro = aLaVista ? tiempoDePista : ventana.inicio + ventana.duracion / 2;
    vista = acercar(ventana, factor, centro, pista.duracion);
  }

  function destinoDeTecla(tecla: string): number | undefined {
    const { rejilla } = reproductor;
    switch (tecla) {
      case 'ArrowRight':
        return tiempoDePulso(rejilla, posicion.indiceDePulso + 1);
      case 'ArrowLeft':
        return tiempoDePulso(rejilla, posicion.indiceDePulso - 1);
      case 'PageUp':
        return tiempoDeCompas(rejilla, posicion.compas + 1);
      case 'PageDown':
        return tiempoDeCompas(rejilla, posicion.compas - 1);
      case 'Home':
        return 0;
      case 'End':
        return pista.duracion;
      default:
        return undefined;
    }
  }

  function manejarTecla(evento: KeyboardEvent) {
    if (evento.key === 'Escape') marcando = false;
    if (evento.key === 'Enter' && marcando) usarPunto(posicion.tiempoDePista);
    const destino = destinoDeTecla(evento.key);
    if (destino === undefined) return;
    evento.preventDefault();
    reproductor.saltar(destino);
    vista = seguir(ventana, Math.min(Math.max(0, destino), pista.duracion), pista.duracion);
  }
</script>

<div class="flex flex-col gap-2">
  <div
    bind:clientWidth={ancho}
    role="slider"
    tabindex="0"
    aria-label="Posición en la pista"
    aria-describedby="{id}-guia"
    aria-valuemin={0}
    aria-valuemax={Math.round(pista.duracion)}
    aria-valuenow={Math.round(posicion.tiempoDePista)}
    aria-valuetext={`Compás ${posicion.compas + 1}, pulso ${posicion.pulso + 1}`}
    class={[
      'relative overflow-hidden rounded border border-borde bg-fondo select-none',
      marcando ? 'cursor-crosshair' : 'cursor-pointer',
    ]}
    onclick={({ clientX, currentTarget }) =>
      usarPunto(aTiempo(ventana, clientX - currentTarget.getBoundingClientRect().left))}
    onkeydown={manejarTecla}
  >
    <canvas bind:this={canvas} class="block w-full" style:height="{ALTO}px" aria-hidden="true"
    ></canvas>
    <div
      class="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-activo"
      style:transform="translateX({aPixel(ventana, posicion.tiempoDePista)}px)"
    ></div>
  </div>

  <div class="flex flex-wrap items-end gap-x-3 gap-y-2">
    <button
      type="button"
      class={['boton', marcando && 'boton-principal']}
      aria-pressed={marcando}
      onclick={() => (marcando = !marcando)}
    >
      Marcar primer tiempo
    </button>
    <CampoNumerico
      etiqueta="Primer tiempo (s)"
      valor={primerTiempo}
      decimales={3}
      paso={0.01}
      leer={(texto: string) => leerNumero(texto, 0, pista.duracion)}
      ayuda={`De 0 a ${formatear(Math.floor(pista.duracion), 0)}`}
      alCambiar={(tiempo: number) => reproductor.marcarPrimerTiempo(tiempo)}
    />
    <p id="{id}-guia" class="min-w-0 flex-1 basis-52 self-center text-xs text-tenue">
      {#if marcando}
        Haz clic donde cae el primer golpe. Con el teclado, muévete por la onda y pulsa Enter.
      {:else}
        Haz clic para saltar. Con el teclado: flechas por pulso, Re Pág y Av Pág por compás.
      {/if}
    </p>
    <div role="group" aria-label="Acercamiento de la onda" class="flex gap-1">
      <button
        type="button"
        class="boton w-10 px-0!"
        aria-label="Alejar"
        title="Alejar"
        disabled={ventana.duracion >= pista.duracion}
        onclick={() => acercarVista(1 / ACERCAMIENTO)}
      >
        −
      </button>
      <button
        type="button"
        class="boton w-10 px-0!"
        aria-label="Acercar"
        title="Acercar"
        disabled={ventana.duracion <= 1}
        onclick={() => acercarVista(ACERCAMIENTO)}
      >
        +
      </button>
    </div>
  </div>
</div>
