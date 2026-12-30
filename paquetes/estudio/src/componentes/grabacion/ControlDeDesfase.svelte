<script lang="ts">
  import { leerEntero } from '../../logica/entradas-del-reproductor';
  import { DESFASE_MAXIMO } from '../../logica/preferencias-de-grabacion';
  import CampoNumerico from '../reproductor/CampoNumerico.svelte';

  interface Props {
    /** Compases que espera la letra; negativo si se adelanta. */
    desfase: number;
    deshabilitado: boolean;
    alCambiar: (desfase: number) => void;
  }

  const { desfase, deshabilitado, alCambiar }: Props = $props();
</script>

<!-- Los botones hacen falta: el teclado numérico del celular puede no tener el signo menos. -->
<fieldset disabled={deshabilitado} class="flex items-end gap-1 disabled:opacity-60">
  <legend class="sr-only">Desfase de la letra</legend>
  <button
    type="button"
    class="boton px-3!"
    aria-label="Adelantar la letra un compás"
    title="Adelantar la letra un compás"
    disabled={desfase <= -DESFASE_MAXIMO}
    onclick={() => alCambiar(desfase - 1)}
  >
    −
  </button>
  <CampoNumerico
    etiqueta="Desfase"
    valor={desfase}
    leer={(texto: string) => leerEntero(texto, -DESFASE_MAXIMO, DESFASE_MAXIMO)}
    ayuda="Compases enteros"
    {alCambiar}
  />
  <button
    type="button"
    class="boton px-3!"
    aria-label="Atrasar la letra un compás"
    title="Atrasar la letra un compás"
    disabled={desfase >= DESFASE_MAXIMO}
    onclick={() => alCambiar(desfase + 1)}
  >
    +
  </button>
</fieldset>
