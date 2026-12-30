<script lang="ts">
  import { LIMITES } from '@rhymelab/contratos';
  import { untrack } from 'svelte';

  interface Props {
    id: string;
    etiqueta: string;
    inicial: string;
    campo?: HTMLInputElement;
    /** Devuelve el error, o `null` si se guardó. */
    alGuardar: (nombre: string) => Promise<string | null>;
  }

  let { id, etiqueta, inicial, campo = $bindable(), alGuardar }: Props = $props();

  // Se monta al abrir el diálogo: parte del nombre de ese momento.
  let nombre = $state(untrack(() => inicial));
  let error = $state('');

  async function guardar(evento: SubmitEvent) {
    evento.preventDefault();
    const limpio = nombre.trim();
    error = limpio === '' ? 'Escribe un nombre.' : ((await alGuardar(limpio)) ?? '');
  }
</script>

<form {id} onsubmit={(evento) => void guardar(evento)} novalidate>
  <label for="{id}-nombre" class="mb-2 block text-sm font-semibold">{etiqueta}</label>
  <input
    bind:this={campo}
    id="{id}-nombre"
    class="campo"
    autocomplete="off"
    maxlength={LIMITES.titulo}
    aria-describedby="{id}-error"
    aria-invalid={error !== ''}
    bind:value={nombre}
  />
  <p id="{id}-error" role="alert" class="mt-2 text-sm text-aviso empty:hidden">{error}</p>
</form>
