<script lang="ts">
  interface Props {
    /** Las letras de la cuenta todavía no terminan de llegar. */
    esperandoLaCuenta: boolean;
    alVerLetras: () => void;
  }

  const { esperandoLaCuenta, alVerLetras }: Props = $props();
</script>

<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
  <div class="max-w-sm">
    <h2 class="text-lg font-semibold">
      {esperandoLaCuenta ? 'Trayendo tus letras' : 'Ninguna letra abierta'}
    </h2>
    <p class="mt-2 text-sm text-tenue">
      {esperandoLaCuenta
        ? 'Es la primera vez que usas tu cuenta en este navegador. Aparecerán apenas lleguen.'
        : 'Aquí aparecerá la letra que elijas, con sus rimas pintadas y las sílabas de cada barra.'}
    </p>
  </div>
  <button type="button" class="boton boton-principal" onclick={alVerLetras}>Ver letras</button>
</div>
