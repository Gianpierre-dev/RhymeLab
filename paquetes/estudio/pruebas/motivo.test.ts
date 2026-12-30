import { expect, it } from 'vitest';
import { motivoDe } from '../src/almacen/motivo';

it.each([
  [new Error('La letra supera el límite.'), 'La letra supera el límite.'],
  [new DOMException('Quota exceeded', 'QuotaExceededError'), 'No queda espacio en este navegador.'],
  [
    new DOMException('The database connection is closing', 'InvalidStateError'),
    'RhymeLab se actualizó en otra pestaña. Recarga esta página.',
  ],
  [new DOMException('Unknown', 'UnknownError'), 'El navegador rechazó la operación.'],
  ['texto suelto', 'El navegador rechazó la operación.'],
])('explica %s en español', (error, motivo) => {
  expect(motivoDe(error)).toBe(motivo);
});
