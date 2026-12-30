/** Lo que el panel de letras le pide al usuario antes de cambiar algo. */
export type Pedido =
  | {
      readonly tipo: 'nombre';
      readonly titulo: string;
      readonly descripcion: string;
      readonly etiqueta: string;
      readonly inicial: string;
      readonly accion: string;
      /** Devuelve si se pudo. */
      readonly alAceptar: (nombre: string) => Promise<boolean>;
    }
  | {
      readonly tipo: 'borrado';
      readonly titulo: string;
      readonly descripcion: string;
      readonly consecuencia: string;
      readonly accion: string;
      readonly alAceptar: () => Promise<boolean>;
    };
