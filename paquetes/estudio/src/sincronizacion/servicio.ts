import type { Usuario } from '@rhymelab/contratos';
import type { Almacen } from '../almacen/tipos';
import type { CopiaLocal } from '../copia-local.svelte';
import type { Cuenta, ServicioDeSincronizacion } from '../cuenta/cuenta.svelte';
import { pedirUsuario } from '../cuenta/sesion';
import { ErrorDeApi, FallaDeConexion } from '../red/cliente';
import { mensajeDeError } from '../red/mensajes';
import { conTurno } from '../red/turno';
import { iniciarRespaldo } from '../respaldo/servicio';
import { Programador, type Falla } from './programador';
import { Sincronizador } from './sincronizador';
import { transporteHttp } from './transporte-http';

interface Partes {
  readonly copia: CopiaLocal;
  readonly almacen: Almacen;
  readonly cuenta: Cuenta;
  readonly usuario: Usuario;
}

function clasificar(error: unknown): Falla {
  if (error instanceof FallaDeConexion) return { fase: 'sinConexion' };
  if (error instanceof ErrorDeApi && error.estado === 401) return { fase: 'sinSesion' };
  console.warn('No se pudo sincronizar.', error);
  const espera = error instanceof ErrorDeApi ? error.esperaSegundos : null;
  return {
    fase: 'error',
    motivo: mensajeDeError(error),
    ...(espera !== null && { esperaMs: espera * 1000 }),
  };
}

/** Conecta el ciclo de sincronización con la red, la copia local y los avisos del navegador. */
export function iniciarSincronizacion({
  copia,
  almacen,
  cuenta,
  usuario,
}: Partes): ServicioDeSincronizacion {
  const canal = new BroadcastChannel(`rhymelab.novedades.${usuario.id}`);
  canal.onmessage = () => void copia.refrescar();

  const sincronizador = new Sincronizador({
    almacen,
    transporte: transporteHttp,
    escribir: async (tarea) => {
      if (await copia.recibir(tarea)) canal.postMessage(null);
    },
  });

  /** La cookie puede ser de otra cuenta que ingresó en este navegador: nada debe subir a ella. */
  async function comprobarSesion(): Promise<void> {
    const { id } = await pedirUsuario('/api/sesion');
    if (id !== usuario.id) throw new ErrorDeApi(401, 'sin_sesion', 'La sesión es de otra cuenta.');
  }

  const enSesion = <T>(tarea: () => Promise<T>): Promise<T> =>
    conTurno(async () => {
      await comprobarSesion();
      return tarea();
    });

  async function contar(): Promise<void> {
    cuenta.resumen = await almacen.sincronia.resumir();
  }

  async function sincronizar(): Promise<void> {
    try {
      await enSesion(() => sincronizador.ejecutar());
      cuenta.estaAlDia = true;
      respaldo.alSincronizar();
      await copia.estrenarSiHaceFalta();
    } finally {
      await contar();
    }
  }

  const programador = new Programador({
    ejecutar: sincronizar,
    clasificar,
    alCambiar: (estado) => (cuenta.estado = estado),
    hayConexion: () => navigator.onLine,
    estaVisible: () => !document.hidden,
  });

  const respaldo = iniciarRespaldo({
    almacen,
    usuario,
    enSesion,
    mostrar: (estados) => (cuenta.respaldo = estados),
    alSubir: () => programador.pedir('ahora'),
    alBajar: () => {
      copia.novedadesDeArchivos += 1;
      canal.postMessage(null);
    },
  });

  copia.alGuardar = () => {
    void contar();
    respaldo.revisar();
    programador.pedir('guardado');
  };
  window.addEventListener('online', () => programador.pedir('ahora'));
  window.addEventListener('offline', () => programador.pedir('ahora'));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) programador.pedir('pestana');
  });

  const sincronizarYa = () => {
    respaldo.reintentar();
    void almacen.sincronia.liberar().finally(() => programador.pedir('ahora'));
  };
  async function ponerAlDia(): Promise<void> {
    await copia.guardarTodo();
    try {
      await sincronizar();
    } catch (error) {
      // Que el estado de la cuenta también cuente lo que pasó.
      programador.pedir('ahora');
      throw error;
    }
  }

  sincronizarYa();
  return { sincronizarYa, ponerAlDia };
}
