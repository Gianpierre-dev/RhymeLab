<script lang="ts">
  import { lineaActiva } from '@rhymelab/ritmo';
  import { untrack } from 'svelte';
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import type { Estudio } from '../../estudio.svelte';
  import type { Grabador } from '../../grabacion/grabador.svelte';
  import { lineasDeLetra } from '../../logica/lineas-de-letra';
  import { reproductor } from '../../reproductor.svelte';
  import BarraDeGrabacion from './BarraDeGrabacion.svelte';
  import CalibracionDeLatencia from './CalibracionDeLatencia.svelte';
  import LetraEnVivo from './LetraEnVivo.svelte';
  import ListaDeTomas from './ListaDeTomas.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    estudio: Estudio;
    grabador: Grabador;
  }

  const { copia, cuenta, estudio, grabador }: Props = $props();
  const id = $props.id();

  /** Solo importa en pantallas angostas, donde el panel se pliega bajo la letra. */
  let abierto = $state(false);

  const lineas = $derived(
    lineasDeLetra(estudio.texto, estudio.analizada.analisis, estudio.vista),
  );
  const consumeCompas = $derived(lineas.map(({ fila }) => fila !== null));
  const activa = $derived(lineaActiva(grabador.compas, grabador.desfase, consumeCompas));
  const enMarcha = $derived(reproductor.sonando || grabador.fase !== 'reposo');
  const cantidad = $derived(grabador.tomas.length);

  $effect(() => {
    const letraId = copia.idAbierta;
    untrack(() => void grabador.usarLetra(letraId));
  });

  $effect(() => {
    if (copia.novedadesDeArchivos > 0) untrack(() => void grabador.releerTomas());
  });

  $effect(() => {
    if (!enMarcha) {
      // Lee el cabezal y la rejilla: se repite solo cuando cambian.
      grabador.mirar();
      return;
    }
    let cuadro = requestAnimationFrame(function mirar() {
      grabador.mirar();
      cuadro = requestAnimationFrame(mirar);
    });
    return () => cancelAnimationFrame(cuadro);
  });

  // Al cerrar la vista no queda el micrófono abierto ni un beat que no se puede detener.
  $effect(() => () => {
    grabador.salir();
    reproductor.detener();
  });
</script>

<section aria-label="Grabación" class="flex min-h-0 flex-1 flex-col lg:flex-row">
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    <LetraEnVivo {lineas} {activa} />
    <BarraDeGrabacion {grabador} />
    <p role="alert" class="bg-panel px-4 pb-3 text-sm text-aviso empty:hidden">{grabador.error}</p>
    <p role="status" class="bg-panel px-4 pb-3 text-sm text-tenue empty:sr-only">{grabador.aviso}</p>
    {#if grabador.sinGuardar}
      <div class="flex gap-2 bg-panel px-4 pb-3">
        <button
          type="button"
          class="boton boton-principal"
          onclick={() => void grabador.guardarPendiente()}
        >
          Reintentar
        </button>
        <button type="button" class="boton" onclick={() => grabador.descartarPendiente()}>
          Descartar toma
        </button>
      </div>
    {/if}
    {#if !grabador.puedeGuardar}
      <p class="bg-panel px-4 pb-3 text-sm text-aviso">
        Este navegador no permite guardar, así que no se pueden grabar tomas.
      </p>
    {/if}
  </div>

  <aside
    aria-label="Latencia y tomas"
    class="flex max-h-[45dvh] shrink-0 flex-col overflow-y-auto border-t border-borde bg-panel lg:max-h-none lg:w-96 lg:border-t-0 lg:border-l"
  >
    <button
      type="button"
      class="flex min-h-11 shrink-0 items-center justify-between gap-3 px-4 text-left text-sm lg:hidden"
      aria-expanded={abierto}
      aria-controls="{id}-panel"
      onclick={() => (abierto = !abierto)}
    >
      <span>{cantidad === 1 ? '1 toma' : `${cantidad} tomas`}</span>
      <span class="shrink-0 text-tenue">{abierto ? 'Ocultar tomas' : 'Ver tomas y latencia'}</span>
    </button>
    <div
      id="{id}-panel"
      class={['flex-col gap-6 px-4 pt-2 pb-4 lg:flex lg:pt-4', abierto ? 'flex' : 'hidden']}
    >
      <!-- La lista crece sin límite: va al final para no esconder la latencia. -->
      <CalibracionDeLatencia {grabador} />
      <ListaDeTomas {copia} {cuenta} {grabador} />
    </div>
  </aside>
</section>
