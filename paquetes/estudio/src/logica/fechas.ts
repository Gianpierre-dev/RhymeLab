const FECHA_Y_HORA = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

export const fechaYHora = (iso: string) => FECHA_Y_HORA.format(new Date(iso));
