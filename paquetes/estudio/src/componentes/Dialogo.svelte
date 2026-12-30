<script lang="ts">
  import { Dialog } from 'bits-ui';
  import type { Snippet } from 'svelte';

  interface Props {
    abierto: boolean;
    titulo: string;
    descripcion: string;
    /** Pone el foco al abrir. Sin esto, va al primer control. */
    alAbrir?: () => void;
    /** Devuelve el foco a quien abrió el diálogo. */
    alCerrar: () => void;
    children: Snippet;
    /** Botones de acción. */
    pie: Snippet;
  }

  let { abierto = $bindable(), titulo, descripcion, alAbrir, alCerrar, children, pie }: Props =
    $props();
</script>

<!-- Cabecera y pie fijos: solo se desplaza el cuerpo. -->
<Dialog.Root bind:open={abierto}>
  <Dialog.Portal>
    <!-- Mismo nivel que el contenido: el de una confirmación también cubre el diálogo que la pide. -->
    <Dialog.Overlay class="fixed inset-0 z-50 bg-fondo/80" />
    <Dialog.Content
      class="fixed inset-x-3 top-1/2 z-50 mx-auto flex max-h-[calc(100dvh-1.5rem)] max-w-lg -translate-y-1/2 flex-col rounded-md border border-control bg-panel"
      onOpenAutoFocus={(evento) => {
        if (alAbrir === undefined) return;
        evento.preventDefault();
        alAbrir();
      }}
      onCloseAutoFocus={(evento) => {
        evento.preventDefault();
        alCerrar();
      }}
    >
      <header class="flex shrink-0 items-start gap-4 border-b border-borde px-5 py-4">
        <div class="mr-auto min-w-0">
          <Dialog.Title class="text-lg font-semibold">{titulo}</Dialog.Title>
          <Dialog.Description class="mt-1 text-sm break-words text-tenue">
            {descripcion}
          </Dialog.Description>
        </div>
        <Dialog.Close class="boton shrink-0">Cerrar</Dialog.Close>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {@render children()}
      </div>
      <footer class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-borde px-5 py-4">
        {@render pie()}
      </footer>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
