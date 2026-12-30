<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import type { PistaGuardada } from '../../reproductor-guardado';
  import { reproductor } from '../../reproductor.svelte';
  import ControlDeCompas from './ControlDeCompas.svelte';
  import ControlDeLoop from './ControlDeLoop.svelte';
  import ControlDePista from './ControlDePista.svelte';
  import ControlDeTempo from './ControlDeTempo.svelte';
  import FormaDeOnda from './FormaDeOnda.svelte';
  import PropuestaDeTempo from './PropuestaDeTempo.svelte';
  import Transporte from './Transporte.svelte';
  import VelocidadYTono from './VelocidadYTono.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    /** `null` si el navegador no deja guardar. */
    biblioteca: PistaGuardada | null;
  }

  const { copia, cuenta, biblioteca }: Props = $props();
  const id = $props.id();

  /** Solo importa en pantallas angostas, para dejarle lugar a la letra mientras suena. */
  let abierto = $state(true);
  let enMarcha = $state.raw(reproductor.posicion());
  const posicion = $derived(reproductor.sonando ? enMarcha : reproductor.posicion());

  $effect(() => {
    if (!reproductor.sonando) return;
    let cuadro = requestAnimationFrame(function mirar() {
      enMarcha = reproductor.posicion();
      cuadro = requestAnimationFrame(mirar);
    });
    return () => cancelAnimationFrame(cuadro);
  });

  // Al cerrar el panel ya no hay cómo detenerlo.
  $effect(() => () => reproductor.detener());
</script>

<section
  aria-label="Reproductor de beats"
  class="relative flex max-h-[60dvh] shrink-0 flex-col overflow-y-auto border-t border-borde bg-panel"
>
  <div class="flex flex-wrap items-center gap-x-2 gap-y-3 px-4 py-3 sm:gap-x-4">
    <Transporte {reproductor} {posicion} />
    <button
      type="button"
      class="boton ml-auto lg:hidden"
      aria-expanded={abierto}
      aria-controls="{id}-controles"
      onclick={() => (abierto = !abierto)}
    >
      {abierto ? 'Menos' : 'Más'}
    </button>
    <div class={['min-w-0 basis-full lg:flex lg:flex-1', !abierto && 'hidden']}>
      <ControlDePista {reproductor} />
    </div>
  </div>

  <div
    id="{id}-controles"
    class={['flex-col gap-3 px-4 pb-4 lg:flex', abierto ? 'flex' : 'hidden']}
  >
    {#if reproductor.propuesta}
      <PropuestaDeTempo {reproductor} propuesta={reproductor.propuesta} />
    {/if}
    {#if reproductor.pista}
      {#key reproductor.pista}
        <FormaDeOnda {reproductor} pista={reproductor.pista} {posicion} />
      {/key}
    {/if}
    <div class="flex flex-wrap items-start gap-x-6 gap-y-3">
      <ControlDeTempo {reproductor} />
      <ControlDeCompas {reproductor} />
      {#if reproductor.pista}
        <ControlDeLoop {reproductor} pista={reproductor.pista} />
        <VelocidadYTono {reproductor} />
      {/if}
    </div>
    {#if biblioteca !== null && copia.conCuenta}
      {#await import('./TusPistas.svelte') then { default: TusPistas }}
        <TusPistas {copia} {cuenta} {biblioteca} />
      {:catch}
        <p role="alert" class="text-sm text-aviso">
          No se pudieron cargar tus pistas. Revisa tu conexión y abre Beat de nuevo.
        </p>
      {/await}
    {/if}
  </div>

  <p role="alert" class="px-4 pb-3 text-sm text-aviso empty:hidden">{reproductor.error}</p>
  <p role="status" class="sr-only">{reproductor.aviso}</p>
</section>
