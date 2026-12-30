<script lang="ts">
  import type { Cuenta } from '../../cuenta/cuenta.svelte';

  interface Props {
    cuenta: Cuenta;
    /** La copia local no se puede usar: no habría qué sincronizar. */
    desactivado: boolean;
  }

  const { cuenta, desactivado }: Props = $props();
  const texto = $derived(cuenta.tieneSesion ? 'Cuenta' : 'Ingresar');
</script>

<!-- En el celular no cabe el texto: queda el ícono, con su nombre accesible. -->
<button
  type="button"
  class="boton shrink-0 max-sm:w-10 max-sm:px-0"
  aria-haspopup="dialog"
  disabled={desactivado}
  onclick={() => (cuenta.dialogoAbierto = true)}
>
  <svg
    viewBox="0 0 24 24"
    class="size-4"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4.5-5 8-5s7 1 8 5" />
  </svg>
  <span class="max-sm:sr-only">{texto}</span>
</button>
