<script lang="ts">
  import { cuentaRegresiva } from '../../entrenador/cuenta';
  import type { Entrenador } from '../../entrenador/entrenador.svelte';
  import type { Escena } from '../../entrenador/sesion';
  import { reproductor } from '../../reproductor.svelte';

  interface Props {
    entrenador: Entrenador;
    escena: Escena;
    botonDeTerminar?: HTMLButtonElement;
  }

  let { entrenador, escena, botonDeTerminar = $bindable() }: Props = $props();

  const cuenta = $derived.by(() => {
    if (escena.faltan === null) return null;
    const { pulso, fraccion } = reproductor.posicion();
    const pulsosPorCompas = reproductor.ajustes.compas.pulsos;
    return cuentaRegresiva(escena.faltan, entrenador.intervalo, { pulso, fraccion, pulsosPorCompas });
  });
</script>

<div class="flex flex-1 flex-col items-center justify-center gap-4 py-2 text-center lg:gap-2 lg:py-0">
  <!-- Solo el estímulo se anuncia: la cuenta regresiva taparía la voz. -->
  <p
    role="status"
    class="flex min-h-[2.4em] max-w-4xl items-center text-3xl leading-tight font-semibold text-balance sm:text-5xl lg:min-h-[1.25em]"
  >
    {escena.estimulo ?? 'Prepárate'}
  </p>

  <div class="h-1 w-full max-w-md overflow-hidden rounded-full bg-borde" aria-hidden="true">
    <div
      class="h-full origin-left bg-activo"
      style:transform={`scaleX(${cuenta?.restante ?? 1})`}
    ></div>
  </div>

  <p class="text-sm text-tenue">
    {#if entrenador.esperaElBeat}
      El beat está detenido. Ponlo de nuevo para seguir.
    {:else if cuenta}
      <span class="font-letra text-xl text-texto tabular-nums">{cuenta.numero}</span>
      {cuenta.unidad} para el cambio
    {:else}
      Empieza en el próximo compás
    {/if}
  </p>

  <p class="text-base">
    <span class="text-tenue">Sigue:</span>
    {escena.siguiente}
  </p>

  <div class="flex flex-wrap justify-center gap-2">
    {#if entrenador.esperaElBeat}
      <button
        type="button"
        class="boton boton-principal"
        onclick={() => {
          botonDeTerminar?.focus();
          void reproductor.reproducir();
        }}
      >
        Reproducir beat
      </button>
    {/if}
    <button
      bind:this={botonDeTerminar}
      type="button"
      class="boton"
      onclick={() => entrenador.terminar()}
    >
      Terminar sesión
    </button>
  </div>
</div>
