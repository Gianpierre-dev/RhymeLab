<script lang="ts">
  interface Props {
    etiqueta: string;
    /** Valor con su unidad, visible y para lectores de pantalla. */
    texto: string;
    valor: number;
    minimo: number;
    maximo: number;
    paso: number;
    alCambiar: (valor: number) => void;
  }

  const { etiqueta, texto, valor, minimo, maximo, paso, alCambiar }: Props = $props();
  const id = $props.id();
</script>

<div class="flex min-w-0 flex-1 flex-col gap-1">
  <label for={id} class="text-xs text-tenue">
    {etiqueta} <span class="text-texto tabular-nums">{texto}</span>
  </label>
  <input
    {id}
    type="range"
    class="h-10 w-full accent-activo"
    min={minimo}
    max={maximo}
    step={paso}
    value={valor}
    aria-valuetext={texto}
    oninput={({ currentTarget }) => alCambiar(currentTarget.valueAsNumber)}
  />
</div>
