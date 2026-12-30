<script lang="ts">
  interface Props {
    alVerLetras: () => void;
  }

  const { alVerLetras }: Props = $props();
</script>

<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
  <div class="max-w-sm">
    <h2 class="text-lg font-semibold">Ninguna letra abierta</h2>
    <p class="mt-2 text-sm text-tenue">
      Aquí aparecerá la letra que elijas, con sus rimas pintadas y las sílabas de cada barra.
    </p>
  </div>
  <button type="button" class="boton boton-principal" onclick={alVerLetras}>Ver letras</button>
</div>
