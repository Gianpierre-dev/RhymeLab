<script lang="ts">
  import type { DatosDeSesion } from '../../almacen/tipos';
  import { NOMBRES_DE_MODO } from '../../entrenador/modos';

  interface Props {
    sesion: DatosDeSesion;
  }

  const { sesion }: Props = $props();

  const duracion = $derived.by(() => {
    const segundos = `${sesion.duracionSegundos % 60}`.padStart(2, '0');
    return `${Math.floor(sesion.duracionSegundos / 60)}:${segundos}`;
  });
  const cantidad = $derived(sesion.estimulos.length);
</script>

<p role="status" class="text-sm">
  Última sesión: {NOMBRES_DE_MODO[sesion.modo]}, {cantidad}
  {cantidad === 1 ? 'estímulo' : 'estímulos'} en {duracion}.
</p>
