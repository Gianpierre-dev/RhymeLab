<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import { entrenadorDe } from '../../entrenador/entrenador.svelte';
  import { reproductor } from '../../reproductor.svelte';
  import ConfiguracionDeSesion from './ConfiguracionDeSesion.svelte';
  import EscenaDeSesion from './EscenaDeSesion.svelte';
  import ResumenDeSesion from './ResumenDeSesion.svelte';

  interface Props {
    copia: CopiaLocal;
  }

  const { copia }: Props = $props();
  const entrenador = $derived(entrenadorDe(copia));
  const enSesion = $derived(entrenador.escena !== null);

  let botonDeEmpezar = $state<HTMLButtonElement>();
  let botonDeTerminar = $state<HTMLButtonElement>();
  let huboSesion = false;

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
  {/if}
  <p role="alert" class="text-sm text-aviso empty:hidden">{reproductor.error}</p>
</section>
