import type { ClavesDeRima } from '@rhymelab/motor';
import type { FiltrosDeRima } from '../../logica/sugerencias';
import { ConsultaDeRimas, type EstadoDeConsulta } from '../../red/consulta-de-rimas';

/** Busca rimas de una palabra. Solo consulta al pedirlo o al cambiar un filtro. */
export class BuscadorDeRimas {
  estado = $state.raw<EstadoDeConsulta>({ fase: 'inicio' });
  // Los dos idiomas: la rima es de sonido, y una palabra inglesa no tiene rimas en español.
  filtros = $state.raw<FiltrosDeRima>({ tipo: 'consonante', idioma: 'todos', silabas: null });

  #claves: ClavesDeRima | null = null;
  readonly #consulta = new ConsultaDeRimas((estado) => (this.estado = estado));

  buscar(claves: ClavesDeRima): void {
    this.#claves = claves;
    this.repetir();
  }

  filtrar(cambios: Partial<FiltrosDeRima>): void {
    this.filtros = { ...this.filtros, ...cambios };
    if (this.#claves !== null) this.#consulta.pedirConEspera(this.#claves, this.filtros);
  }

  repetir(): void {
    if (this.#claves !== null) this.#consulta.pedir(this.#claves, this.filtros);
  }

  cancelar(): void {
    this.#consulta.cancelar();
  }
}
