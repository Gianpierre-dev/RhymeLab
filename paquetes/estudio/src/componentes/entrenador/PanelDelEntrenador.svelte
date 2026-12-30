<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import { entrenadorDe } from '../../entrenador/entrenador.svelte';
  import { reproductor } from '../../reproductor.svelte';
  import ConfiguracionDeSesion from './ConfiguracionDeSesion.svelte';
  import DialogoDeEstadisticas from './DialogoDeEstadisticas.svelte';
  import DialogoDeEstimulos from './DialogoDeEstimulos.svelte';
  import EscenaDeSesion from './EscenaDeSesion.svelte';
  import ResumenDeSesion from './ResumenDeSesion.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
  }

  const { copia, cuenta }: Props = $props();
  const entrenador = $derived(entrenadorDe(copia));
  const enSesion = $derived(entrenador.escena !== null);

  let botonDeEmpezar = $state<HTMLButtonElement>();
  let botonDeTerminar = $state<HTMLButtonElement>();
  let huboSesion = false;
  let botonDeEstimulos = $state<HTMLButtonElement>();
  let botonDeEstadisticas = $state<HTMLButtonElement>();
  let estimulosAbiertos = $state(false);
  let estadisticasAbiertas = $state(false);

  // El botón recién usado desaparece: el foco pasa al que ocupa su lugar.
  $effect(() => {
    if (enSesion) botonDeTerminar?.focus();
    else if (huboSesion) botonDeEmpezar?.focus();
    huboSesion ||= enSesion;
  });

  $effect(() => {
    if (!enSesion) return;
    let cuadro = requestAnimationFrame(function mirar() {
      entrenador.mirar();
      cuadro = requestAnimationFrame(mirar);
    });
    return () => cancelAnimationFrame(cuadro);
  });

  // Al cerrar el panel ya no hay cómo terminarla.
  $effect(() => () => entrenador.terminar());
</script>

<section
  aria-label="Entrenador de freestyle"
  class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t border-borde bg-panel px-4 py-4 lg:max-h-[50dvh] lg:flex-none"
>
  {#if entrenador.escena}
    <EscenaDeSesion {entrenador} escena={entrenador.escena} bind:botonDeTerminar />
  {:else}
    <ConfiguracionDeSesion {entrenador} bind:botonDeEmpezar />
    {#if entrenador.ultima}
      <ResumenDeSesion sesion={entrenador.ultima} />
    {/if}
    <div class="flex flex-wrap gap-2">
      <button
        bind:this={botonDeEstimulos}
        type="button"
        class="boton"
        disabled={copia.fase !== 'lista'}
        onclick={() => (estimulosAbiertos = true)}
      >
        Mis estímulos
      </button>
      <button
        bind:this={botonDeEstadisticas}
        type="button"
        class="boton"
        disabled={copia.fase !== 'lista'}
        onclick={() => (estadisticasAbiertas = true)}
      >
        Estadísticas
      </button>
    </div>
    <DialogoDeEstimulos
      {copia}
      modo={entrenador.modo}
      bind:abierto={estimulosAbiertos}
      alCerrar={() => botonDeEstimulos?.focus()}
    />
    <DialogoDeEstadisticas
      {copia}
      {cuenta}
      bind:abierto={estadisticasAbiertas}
      alCerrar={() => botonDeEstadisticas?.focus()}
    />
  {/if}
  <p role="alert" class="text-sm text-aviso empty:hidden">{reproductor.error}</p>
</section>
