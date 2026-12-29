<script lang="ts">
  import type { PalabraPronunciada } from '@rhymelab/motor';
  import { untrack } from 'svelte';
  import type { DetalleDePalabra } from '../logica/palabra';
  import { borradorDe, dividirEnSilabas, leerPronunciacion } from '../logica/pronunciacion';

  interface Props {
    id: string;
    palabra: DetalleDePalabra;
    alGuardar: (entrada: PalabraPronunciada) => void;
  }

  const { id, palabra, alGuardar }: Props = $props();

  // Se monta al abrir el diálogo: parte de la lectura de ese momento.
  const inicial = untrack(() => borradorDe(palabra));
  let escritas = $state(inicial.escritas);
  let sonidos = $state(inicial.sonidos);
  let tonicas = $state.raw(inicial.tonicas);
  let error = $state('');

  const silabas = $derived(dividirEnSilabas(sonidos));

  function alternarTonica(indice: number) {
    tonicas = tonicas.includes(indice)
      ? tonicas.filter((tonica) => tonica !== indice)
      : [...tonicas, indice];
  }

  function guardar(evento: SubmitEvent) {
    evento.preventDefault();
    const resultado = leerPronunciacion(palabra.texto, { escritas, sonidos, tonicas });
    if (resultado.valida) alGuardar(resultado.entrada);
    else error = resultado.error;
  }
</script>

<form {id} class="flex flex-col gap-5" onsubmit={guardar} novalidate>
  <div>
    <label for="{id}-escritas" class="text-sm font-semibold">Sílabas como se escriben</label>
    <p id="{id}-ayuda-escritas" class="mt-1 mb-2 text-sm text-tenue">
      Separa la palabra con guiones, sin quitar letras. Ejemplo: free-style.
    </p>
    <input
      id="{id}-escritas"
      class="campo"
      autocapitalize="off"
      autocomplete="off"
      spellcheck="false"
      aria-describedby="{id}-ayuda-escritas {id}-error"
      aria-invalid={error !== ''}
      bind:value={escritas}
    />
  </div>

  <div>
    <label for="{id}-sonidos" class="text-sm font-semibold">Sílabas como suenan</label>
    <p id="{id}-ayuda-sonidos" class="mt-1 mb-2 text-sm text-tenue">
      Escribe un sonido por letra, sin tildes: k en «casa», s en «cielo», y en «lluvia», rr en
      «rosa». La g suena siempre como en «gato». Ejemplo: fri-stail.
    </p>
    <input
      id="{id}-sonidos"
      class="campo"
      autocapitalize="off"
      autocomplete="off"
      spellcheck="false"
      aria-describedby="{id}-ayuda-sonidos {id}-error"
      aria-invalid={error !== ''}
      bind:value={sonidos}
    />
  </div>

  <fieldset>
    <legend class="text-sm font-semibold">Sílabas con acento</legend>
    <div class="mt-2 flex flex-wrap gap-x-5 gap-y-2">
      {#each silabas as silaba, indice (indice)}
        <label class="flex min-h-9 items-center gap-2 font-letra">
          <input
            type="checkbox"
            class="size-4 accent-activo"
            checked={tonicas.includes(indice)}
            onchange={() => alternarTonica(indice)}
          />
          {silaba || 'vacía'}
        </label>
      {/each}
    </div>
  </fieldset>

  <p id="{id}-error" role="alert" class="text-sm text-aviso empty:hidden">{error}</p>
</form>
