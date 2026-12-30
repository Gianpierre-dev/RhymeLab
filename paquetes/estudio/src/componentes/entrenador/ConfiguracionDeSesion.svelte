<script lang="ts">
  import type { ModoDeEntrenamiento } from '@rhymelab/contratos';
  import { bpmEfectivo } from '@rhymelab/ritmo';
  import type { Intervalo } from '../../almacen/tipos';
  import type { Entrenador } from '../../entrenador/entrenador.svelte';
  import { NOMBRES_DE_MODO } from '../../entrenador/modos';
  import { formatear, leerEntero } from '../../logica/entradas-del-reproductor';
  import { reproductor } from '../../reproductor.svelte';
  import CampoNumerico from '../reproductor/CampoNumerico.svelte';
  import Segmentado from '../Segmentado.svelte';

  interface Props {
    entrenador: Entrenador;
    botonDeEmpezar?: HTMLButtonElement;
  }

  let { entrenador, botonDeEmpezar = $bindable() }: Props = $props();

  const MODOS = Object.entries(NOMBRES_DE_MODO).map(([valor, texto]) => ({
    valor: valor as ModoDeEntrenamiento,
    texto,
  }));
  const UNIDADES = [
    { valor: 'compases', texto: 'Compases' },
    { valor: 'segundos', texto: 'Segundos' },
  ] as const;
  const RANGOS = { compases: [1, 64], segundos: [2, 600] } as const;

  const rango = $derived(RANGOS[entrenador.unidad]);
  const ritmo = $derived.by(() => {
    const { bpm, compas, velocidad } = reproductor.ajustes;
    return `${formatear(bpmEfectivo(bpm, velocidad), 1)} BPM en ${compas.pulsos}/${compas.figura}`;
  });
</script>

<div class="flex flex-wrap items-start gap-x-6 gap-y-3">
  <!-- En pantallas angostas los cuatro modos no caben en una fila. -->
  <div class="max-sm:[&_[role=radiogroup]]:flex-wrap">
    <Segmentado
      etiqueta="Estímulos"
      opciones={MODOS}
      valor={entrenador.modo}
      alElegir={(modo: ModoDeEntrenamiento) => (entrenador.modo = modo)}
    />
  </div>
  <Segmentado
    etiqueta="Cambiar por"
    opciones={UNIDADES}
    valor={entrenador.unidad}
    alElegir={(unidad: Intervalo['unidad']) => (entrenador.unidad = unidad)}
  />
  {#key entrenador.unidad}
    <CampoNumerico
      etiqueta="Cada"
      valor={entrenador.intervalo.cada}
      leer={(texto: string) => leerEntero(texto, rango[0], rango[1])}
      ayuda={`De ${rango[0]} a ${rango[1]}`}
      alCambiar={(cantidad: number) =>
        (entrenador.cantidades = { ...entrenador.cantidades, [entrenador.unidad]: cantidad })}
    />
  {/key}
</div>

<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
  <button
    bind:this={botonDeEmpezar}
    type="button"
    class="boton boton-principal"
    disabled={entrenador.empezando || reproductor.cargandoPista}
    onclick={() => void entrenador.empezar()}
  >
    Empezar
  </button>
  <p class="min-w-0 text-sm text-tenue">
    {#if entrenador.unidad === 'compases'}
      Cambia al empezar el compás, a {ritmo}. El tempo y la pista se eligen en Beat.
    {:else}
      Puedes entrenar en silencio o poner una base en Beat.
    {/if}
  </p>
</div>
