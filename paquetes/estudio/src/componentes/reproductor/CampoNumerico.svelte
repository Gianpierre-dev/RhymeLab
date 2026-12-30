<script lang="ts">
  import { formatear } from '../../logica/entradas-del-reproductor';

  interface Props {
    etiqueta: string;
    valor: number;
    decimales?: number;
    /** Cuánto cambia con las flechas arriba y abajo. */
    paso?: number;
    /** `undefined` si lo escrito no vale. */
    leer: (texto: string) => number | undefined;
    /** Qué se acepta, para explicarlo cuando no vale. */
    ayuda: string;
    alCambiar: (valor: number) => void;
  }

  const { etiqueta, valor, decimales = 0, paso = 1, leer, ayuda, alCambiar }: Props = $props();
  const id = $props.id();

  /** Lo que se está escribiendo; `null` cuando el campo muestra el valor vigente. */
  let borrador = $state<string | null>(null);
  let invalido = $state(false);

  function proponer(texto: string) {
    const leido = leer(texto);
    invalido = leido === undefined;
    if (leido === undefined) return;
    borrador = null;
    alCambiar(leido);
  }

  /**
   * No se usa `change`: no avisa si se escribe lo mismo que se veía, y el valor vigente puede
   * tener más decimales que los mostrados.
   */
  function confirmar() {
    if (borrador !== null) proponer(borrador);
  }

  function manejarTecla(evento: KeyboardEvent) {
    if (evento.key === 'Enter') confirmar();
    const sentido = { ArrowUp: 1, ArrowDown: -1 }[evento.key];
    if (sentido === undefined) return;
    evento.preventDefault();
    const siguiente = leer(formatear(valor + sentido * paso, decimales));
    if (siguiente !== undefined) proponer(formatear(siguiente, decimales));
  }
</script>

<div class="flex flex-col gap-1">
  <!-- La ayuda va junto a la etiqueta para que un error no mueva los controles vecinos. -->
  <div class="flex gap-2 text-xs">
    <label for={id} class="text-tenue">{etiqueta}</label>
    <span id="{id}-ayuda" class={invalido ? 'text-aviso' : 'sr-only'}>{ayuda}</span>
  </div>
  <input
    {id}
    class="campo h-10 w-20! py-0! tabular-nums"
    inputmode="decimal"
    autocomplete="off"
    aria-invalid={invalido}
    aria-describedby="{id}-ayuda"
    value={borrador ?? formatear(valor, decimales)}
    oninput={({ currentTarget }) => (borrador = currentTarget.value)}
    onblur={confirmar}
    onkeydown={manejarTecla}
  />
</div>
