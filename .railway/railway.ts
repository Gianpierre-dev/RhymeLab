/**
 * Infraestructura del proyecto en Railway. Las variables no se gestionan aquí: se
 * definen en el servicio, porque el repositorio es público.
 *
 *     railway config plan     # muestra qué cambiaría, sin tocar nada
 *     railway config apply    # lo aplica
 */
import { defineRailway, github, postgres, project, service } from 'railway/iac';

const REGION = 'us-west2';

export default defineRailway(() => {
  const baseDeDatos = postgres('Postgres', {
    region: REGION,
    volume: {
      alerts: { usage: { '100': {}, '80': {}, '95': {} } },
      allowOnlineResize: true,
      backupSchedules: ['DAILY', 'MONTHLY', 'WEEKLY'],
      region: REGION,
      sizeMB: 50000,
    },
  });
  baseDeDatos.deploy = { multiRegionConfig: { [REGION]: { numReplicas: 1 } } };
  // Sin dirección pública: solo se llega por la red privada del proyecto.
  baseDeDatos.networking = { privateNetworkEndpoint: 'postgres' };

  // Un solo servicio: la API sirve también la aplicación. Cada push a `main` lo despliega.
  const rhymelab = service('rhymelab', {
    source: github('Gianpierre-dev/RhymeLab'),
    build: { buildEnvironment: 'V3', builder: 'DOCKERFILE', dockerfilePath: 'Dockerfile' },
    // La versión nueva recibe tráfico solo cuando atiende y su base contesta; si no, sigue la anterior.
    healthcheck: '/salud',
    healthcheckTimeout: 120,
    replicas: { [REGION]: 1 },
  });

  return project('rhymelab', {
    variables: { managed: false },
    resources: [rhymelab, baseDeDatos],
  });
});
