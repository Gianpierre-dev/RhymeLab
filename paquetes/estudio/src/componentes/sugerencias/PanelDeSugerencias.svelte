<script lang="ts">
  import type { SugerenciaDeRima, TipoDeRima } from '@rhymelab/contratos';
  import { onMount } from 'svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import type { Estudio } from '../../estudio.svelte';
  import type { FiltrosDeRima } from '../../logica/sugerencias';
  import Segmentado from '../Segmentado.svelte';
  import { BuscadorDeRimas } from './buscador.svelte';

  interface Props {
    estudio: Estudio;
    cuenta: Cuenta;
  }

  const { estudio, cuenta }: Props = $props();
  const id = $props.id();
  const buscador = new BuscadorDeRimas();
  const filtrar = (cambios: Partial<FiltrosDeRima>) => buscador.filtrar(cambios);

  const TIPOS = [
    { valor: 'consonante', texto: 'Consonante' },
    { valor: 'asonante', texto: 'Asonante' },
  ] as const;
  const IDIOMAS = [
    { valor: 'espanol', texto: 'Español' },
    { valor: 'ingles', texto: 'Inglés' },
    { valor: 'todos', texto: 'Los dos' },
  ] as const;
  const SILABAS = [1, 2, 3, 4, 5, 6, 7, 8];

  /** La palabra que la próxima inserción reemplaza si el cursor sigue en ella. */
  let consultada = $state('');
  /** Texto del que se buscaron rimas, tal como estaba escrito. */
  let buscado = $state('');
  let raiz = $state<HTMLElement>();

  const hayPermiso = $derived(cuenta.tieneSesion && buscador.estado.fase !== 'sinSesion');
  const tramo = $derived.by(() => {
    const { tramoDeRima, texto } = estudio;
    return tramoDeRima && texto.slice(tramoDeRima.inicio, tramoDeRima.fin);
  });

  const grupos = $derived(
    buscador.estado.fase === 'lista' ? buscador.estado.grupos : { consonantes: [], asonantes: [] },
  );
  const cantidad = $derived(grupos.consonantes.length + grupos.asonantes.length);

  function buscar() {
    const { tramoDeRima } = estudio;
    const claves = tramoDeRima && estudio.clavesDe(tramoDeRima);
    if (claves === null) return;
    consultada = claves.palabra;
    buscado = tramo ?? '';
    buscador.buscar(claves);
  }

  function insertar(sugerencia: string) {
    estudio.insertarSugerencia(sugerencia, consultada);
    // Elegir otra la cambia, para poder probar varias.
    consultada = sugerencia.normalize('NFC').toLowerCase();
  }

  // El panel de la palabra es largo: sin esto, lo que se pidió puede quedar fuera de la vista.
  $effect(() => {
    if (buscador.estado.fase !== 'buscando') raiz?.scrollIntoView({ block: 'start' });
  });

  onMount(() => {
    if (cuenta.tieneSesion) buscar();
    return () => buscador.cancelar();
  });
</script>

{#snippet grupo(titulo: string, sugerencias: readonly SugerenciaDeRima[])}
  {#if sugerencias.length > 0}
    <h4 class="mt-3 mb-1.5 text-xs text-tenue">{titulo}</h4>
    <ul class="flex flex-wrap gap-1.5">
      {#each sugerencias as { palabra, idioma } (`${idioma} ${palabra}`)}
        <li>
          <button
            type="button"
            lang={idioma === 'ingles' ? 'en' : 'es'}
            class="min-h-9 rounded border border-control px-2.5 font-letra text-sm hover:bg-realce"
            onclick={() => insertar(palabra)}
          >
            {palabra}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<div bind:this={raiz}>
  {#if !hayPermiso}
    <p class="text-sm text-tenue">
      Las sugerencias salen de un diccionario que está en el servidor: hace falta una cuenta. Lo demás
      funciona sin ella.
    </p>
    <button type="button" class="boton mt-3" onclick={() => (cuenta.dialogoAbierto = true)}>
      {cuenta.usuario === null ? 'Crear cuenta o ingresar' : 'Ingresar de nuevo'}
    </button>
  {:else}
    <div class="flex flex-col gap-3">
      <Segmentado
        etiqueta="Tipo de rima"
        opciones={TIPOS}
        valor={buscador.filtros.tipo}
        alElegir={(tipo: TipoDeRima) => filtrar({ tipo })}
      />
      <Segmentado
        etiqueta="Idioma"
        opciones={IDIOMAS}
        valor={buscador.filtros.idioma}
        alElegir={(idioma: FiltrosDeRima['idioma']) => filtrar({ idioma })}
      />
      <div class="flex flex-col gap-1">
        <label for="{id}-silabas" class="text-xs text-tenue">Sílabas</label>
        <select
          id="{id}-silabas"
          class="min-h-10 w-fit rounded border border-control bg-fondo px-2 text-sm"
          value={buscador.filtros.silabas === null ? '' : String(buscador.filtros.silabas)}
          onchange={({ currentTarget: { value } }) =>
            filtrar({ silabas: value === '' ? null : Number(value) })}
        >
          <option value="">Cualquier cantidad</option>
          {#each SILABAS as cantidad (cantidad)}
            <option value={String(cantidad)}>{cantidad}</option>
          {/each}
        </select>
      </div>
      {#if tramo === null}
        <p class="text-sm text-tenue">Pon el cursor en una palabra o selecciona un tramo.</p>
      {:else}
        <button type="button" class="boton w-full" onclick={buscar}>
          <span class="truncate">Buscar rimas de «{tramo}»</span>
        </button>
      {/if}
    </div>

    <div class="mt-3" aria-busy={buscador.estado.fase === 'buscando'}>
      {#if buscador.estado.fase === 'error'}
        <p role="alert" class="text-sm text-aviso">{buscador.estado.motivo}</p>
        <button type="button" class="mt-2 text-sm underline" onclick={() => buscador.repetir()}>
          Reintentar
        </button>
      {:else if buscador.estado.fase === 'lista'}
        <p role="status" class="text-sm break-words">
          {#if cantidad === 0}
            No hay sugerencias para «{buscado}» con estos filtros. Prueba con otro tipo de rima, otro
            idioma u otra cantidad de sílabas.
          {:else}
            {cantidad} {cantidad === 1 ? 'sugerencia' : 'sugerencias'} para «{buscado}»
          {/if}
        </p>
        {@render grupo('Consonantes', grupos.consonantes)}
        {@render grupo('Asonantes', grupos.asonantes)}
      {:else if buscador.estado.fase === 'buscando'}
        <p role="status" class="text-sm text-tenue">Buscando rimas</p>
      {/if}
    </div>
  {/if}
</div>
