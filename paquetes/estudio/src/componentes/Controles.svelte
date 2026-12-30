<script lang="ts">
  import type { Estudio } from '../estudio.svelte';
  import type { Ajustes } from '../logica/ajustes';
  import { MINIMOS_DE_INTERNAS, type Vista } from '../logica/vista';
  import Segmentado from './Segmentado.svelte';

  interface Props {
    estudio: Estudio;
    id: string;
    /** Solo importa en pantallas angostas; en las anchas siempre están a la vista. */
    abierto: boolean;
  }

  const { estudio, id, abierto }: Props = $props();

  const FILTROS = [
    { valor: 'todas', texto: 'Todas' },
    { valor: 'multisilabicas', texto: 'Solo multisilábicas' },
  ] as const;
  const MINIMOS = MINIMOS_DE_INTERNAS.map((minimo) => ({
    valor: `${minimo}`,
    texto: minimo === 1 ? '1 (todas)' : `${minimo}`,
    minimo,
  }));
  /** Opciones de las capas que se ven o se ocultan: ecos y sonidos repetidos. */
  const ECOS = [
    { valor: 'si', texto: 'Ver' },
    { valor: 'no', texto: 'Ocultar' },
  ] as const;
  const PERFILES_FONETICOS = [
    { valor: 'latino', texto: 'Latino' },
    { valor: 'castellano', texto: 'Castellano' },
    { valor: 'caribeno', texto: 'Caribeño' },
  ] as const;
  const TOLERANCIAS = [
    { valor: 'estricta', texto: 'Estricta' },
    { valor: 'flexible', texto: 'Flexible' },
  ] as const;
  const ALCANCES = [
    { valor: '2', texto: '2' },
    { valor: '4', texto: '4' },
    { valor: '8', texto: '8' },
    { valor: '16', texto: '16' },
    { valor: 'todo', texto: 'Todo' },
  ] as const;

  function ajustar(cambios: Partial<Ajustes>) {
    estudio.ajustes = { ...estudio.ajustes, ...cambios };
  }

  function elegirMinimo(valor: string) {
    const opcion = MINIMOS.find((candidata) => candidata.valor === valor);
    if (opcion !== undefined) estudio.vista = { ...estudio.vista, minimoInternas: opcion.minimo };
  }
</script>

<section
  {id}
  aria-label="Ajustes"
  class={[
    'max-h-[55dvh] flex-wrap gap-x-6 gap-y-3 overflow-y-auto border-b border-borde bg-panel px-4 py-3 lg:flex lg:max-h-none',
    abierto ? 'flex' : 'hidden',
  ]}
>
  <Segmentado
    etiqueta="Rimas a la vista"
    opciones={FILTROS}
    valor={estudio.vista.filtro}
    alElegir={(filtro: Vista['filtro']) => (estudio.vista = { ...estudio.vista, filtro })}
  />
  <Segmentado
    etiqueta="Mínimo de sílabas en internas"
    opciones={MINIMOS}
    valor={`${estudio.vista.minimoInternas}`}
    alElegir={elegirMinimo}
  />
  <Segmentado
    etiqueta="Ecos de consonantes"
    opciones={ECOS}
    valor={estudio.vista.ecos ? 'si' : 'no'}
    alElegir={(valor: (typeof ECOS)[number]['valor']) =>
      (estudio.vista = { ...estudio.vista, ecos: valor === 'si' })}
  />
  <Segmentado
    etiqueta="Sonidos repetidos"
    opciones={ECOS}
    valor={estudio.vista.calcos ? 'si' : 'no'}
    alElegir={(valor: (typeof ECOS)[number]['valor']) =>
      (estudio.vista = { ...estudio.vista, calcos: valor === 'si' })}
  />
  <Segmentado
    etiqueta="Perfil fonético"
    opciones={PERFILES_FONETICOS}
    valor={estudio.ajustes.perfil}
    alElegir={(perfil: Ajustes['perfil']) => ajustar({ perfil })}
  />
  <Segmentado
    etiqueta="Tolerancia"
    opciones={TOLERANCIAS}
    valor={estudio.ajustes.tolerancia}
    alElegir={(tolerancia: Ajustes['tolerancia']) => ajustar({ tolerancia })}
  />
  <Segmentado
    etiqueta="Alcance en versos"
    opciones={ALCANCES}
    valor={estudio.ajustes.alcance}
    alElegir={(alcance: Ajustes['alcance']) => ajustar({ alcance })}
  />
</section>
