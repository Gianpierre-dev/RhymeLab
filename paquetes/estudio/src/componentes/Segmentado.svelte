<script lang="ts" generics="V extends string">
  import { RadioGroup } from 'bits-ui';

  interface Opcion {
    readonly valor: V;
    readonly texto: string;
  }

  interface Props {
    etiqueta: string;
    opciones: readonly Opcion[];
    valor: V;
    alElegir: (valor: V) => void;
  }

  const { etiqueta, opciones, valor, alElegir }: Props = $props();
  const id = $props.id();

  function elegir(elegido: string) {
    const opcion = opciones.find((candidata) => candidata.valor === elegido);
    if (opcion !== undefined) alElegir(opcion.valor);
  }
</script>

<div class="flex flex-col gap-1">
  <span id="{id}-etiqueta" class="text-xs text-tenue">{etiqueta}</span>
  <RadioGroup.Root
    bind:value={() => valor, elegir}
    orientation="horizontal"
    aria-labelledby="{id}-etiqueta"
    class="flex w-fit rounded border border-control bg-fondo p-0.5"
  >
    {#each opciones as opcion (opcion.valor)}
      <RadioGroup.Item
        value={opcion.valor}
        class="min-h-9 min-w-9 rounded-xs px-2.5 text-sm hover:bg-realce data-[state=checked]:bg-activo data-[state=checked]:font-semibold data-[state=checked]:text-sobre-activo lg:min-h-7 lg:min-w-8"
      >
        {opcion.texto}
      </RadioGroup.Item>
    {/each}
  </RadioGroup.Root>
</div>
