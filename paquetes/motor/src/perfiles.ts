import type { PerfilFonetico } from './tipos';

export const PERFILES = {
  latino: { distincionZ: false, sFinal: 'plena', adoComoAo: false },
  castellano: { distincionZ: true, sFinal: 'plena', adoComoAo: false },
  caribeno: { distincionZ: false, sFinal: 'omitida', adoComoAo: true },
} as const satisfies Record<string, PerfilFonetico>;
