/**
 * Protocolo de comunicación iframe (web padre React/Skale On ↔ web hija Angular)
 * mediante window.postMessage + evento 'message'.
 *
 * Versión 2.0 (pedido del equipo de React — ver docs/new-changes.md):
 *   1. Hija carga + primera imagen en pantalla → envía { type: 'APP_READY',
 *      payload: { units: [...] } } con los códigos de todas las unidades dibujadas
 *   2. Padre responde → envía { type: 'CONFIG', payload: { units: [{code,status}] } }
 *      (reemplazo TOTAL: lo que no viene queda NO_DISPONIBLE)
 *   3. Hija pinta los 4 estados según el CONFIG (sin Firestore en embebido)
 *   4. Clic en una unidad → envía { type: 'UNIT_SELECTED', payload: { code } }
 *      y el padre abre SU ficha; la hija no abre nada propio
 *
 * El código es el de Skale On (lista de precios): texto de hasta 30 caracteres.
 * Es también el rótulo visible en el plano.
 *
 * Seguridad: solo se acepta mensaje que llega exactamente de window.parent con
 * un origen dentro de la allowlist (ver parent-bridge.service.ts).
 *
 * Ver docs/embed-protocol.md para el contrato completo y el ejemplo en React.
 */

import { Apartment, Floor } from './building.models';

/** Identidad de esta app al enviar mensajes. */
export const SOURCE_HIJA = 'torre-angular';

/** Versión del protocolo. Skale On elige cómo interpretar por este campo. */
export const PROTOCOLO_VERSION = '2.0';

/** Tipos de mensaje soportados (2.0). */
export const TIPO_MENSAJE = {
  APP_READY: 'APP_READY',
  CONFIG: 'CONFIG',
  UNIT_SELECTED: 'UNIT_SELECTED',
  /** showroom → 3D: "Ver en 3D" desde la ficha de una unidad (deseable). */
  FOCUS_UNIT: 'FOCUS_UNIT',
} as const;

export type TipoMensaje = (typeof TIPO_MENSAJE)[keyof typeof TIPO_MENSAJE];

/** Estados del protocolo (valores en inglés, los que manda Skale On). */
export type StatusUnidad = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'UNAVAILABLE';

/** Longitud máxima del código según el contrato. */
export const CODIGO_MAX_LENGTH = 30;

/**
 * Estados internos del modelo de datos (data.json / Firestore / vista).
 * NO_DISPONIBLE es el "no disponible" del contrato (UNAVAILABLE en el protocolo).
 */
export type EstadoUnidad = 'DISPONIBLE' | 'RESERVADO' | 'VENDIDO' | 'NO_DISPONIBLE';

/** Envelope común de todos los mensajes intercambiados. */
export interface MensajeEmbed<T = unknown> {
  source: string;
  type: TipoMensaje;
  version: string;
  payload: T;
}

/** Unidad según el CONFIG del padre: código de Skale On + estado. */
export interface UnidadExterna {
  code: string;
  status: StatusUnidad;
}

/** Payload recibido en CONFIG (2.0): lista completa de unidades. */
export interface ConfigPayload {
  units: UnidadExterna[];
}

/** Payload enviado en APP_READY (2.0): códigos dibujados por la hija. */
export interface AppReadyPayload {
  units: string[];
}

/** Payload enviado en UNIT_SELECTED (2.0): solo el código tocado. */
export interface UnitSelectedPayload {
  code: string;
}

/** Payload recibido en FOCUS_UNIT: abrir el piso de la unidad y resaltarla. */
export interface FocusUnitPayload {
  code: string;
}

/** Mensaje APP_READY (hija → padre). Con `targetOrigin` puede ir con '*'
 *  porque todavía no se conoce al padre y no lleva datos de nadie. */
export function mensajeAppReady(codigos: string[]): MensajeEmbed<AppReadyPayload> {
  return {
    source: SOURCE_HIJA,
    type: TIPO_MENSAJE.APP_READY,
    version: PROTOCOLO_VERSION,
    payload: { units: codigos },
  };
}

/** Mensaje UNIT_SELECTED (hija → padre): el código de la unidad tocada. */
export function mensajeUnitSelected(code: string): MensajeEmbed<UnitSelectedPayload> {
  return {
    source: SOURCE_HIJA,
    type: TIPO_MENSAJE.UNIT_SELECTED,
    version: PROTOCOLO_VERSION,
    payload: { code },
  };
}

/** Guard: ¿el dato crudo parece un mensaje nuestro/ajeno del protocolo? */
export function esMensajeEmbed(data: unknown): data is MensajeEmbed {
  if (!data || typeof data !== 'object') return false;
  const m = data as Partial<MensajeEmbed>;
  return typeof m.type === 'string' && typeof m.version === 'string' && 'payload' in m;
}

/** Guard: ¿es un CONFIG 2.0 con forma válida?
 *  Rechaza el mensaje completo si alguna unidad no tiene la forma esperada
 *  (se valida antes de usar cualquier dato del payload). */
export function esConfigMsg(msg: MensajeEmbed): msg is MensajeEmbed<ConfigPayload> {
  if (msg.type !== TIPO_MENSAJE.CONFIG) return false;
  const payload = msg.payload as ConfigPayload | null;
  if (!payload || !Array.isArray(payload.units)) return false;
  return payload.units.every(
    (u) =>
      !!u &&
      typeof u === 'object' &&
      typeof (u as UnidadExterna).code === 'string' &&
      (u as UnidadExterna).code.length > 0 &&
      (u as UnidadExterna).code.length <= CODIGO_MAX_LENGTH &&
      typeof (u as UnidadExterna).status === 'string'
  );
}

/**
 * Guard: ¿es un FOCUS_UNIT con forma válida? (code: string ≤30, como todo
 * código de Skale On). Un payload inválido se ignora entero.
 */
export function esFocusUnitMsg(msg: MensajeEmbed): msg is MensajeEmbed<FocusUnitPayload> {
  if (msg.type !== TIPO_MENSAJE.FOCUS_UNIT) return false;
  const payload = msg.payload as FocusUnitPayload | null;
  return (
    !!payload &&
    typeof payload.code === 'string' &&
    payload.code.length > 0 &&
    payload.code.length <= CODIGO_MAX_LENGTH
  );
}

/**
 * Estado interno desde un status del protocolo.
 * Un valor desconocido se toma como UNAVAILABLE → NO_DISPONIBLE (regla del contrato).
 */
export function estadoInterno(status: StatusUnidad): EstadoUnidad {
  switch (status) {
    case 'AVAILABLE':
      return 'DISPONIBLE';
    case 'RESERVED':
      return 'RESERVADO';
    case 'SOLD':
      return 'VENDIDO';
    default:
      return 'NO_DISPONIBLE';
  }
}

/** Texto de disponibilidad derivado del estado interno (para vista/datos). */
export function textoDisponibilidad(estado: EstadoUnidad): string {
  switch (estado) {
    case 'DISPONIBLE':
      return 'Disponible';
    case 'RESERVADO':
      return 'Reservado';
    case 'VENDIDO':
      return 'Vendido';
    default:
      return 'No disponible';
  }
}

/** Extrae el número de depto de nuestro id interno ("P1-Apto-11" → 11). */
export function numeroDeId(id: string): number {
  const partes = id.split('-Apto-');
  const n = Number(partes[1]);
  return Number.isNaN(n) ? -1 : n;
}

/**
 * Código de Skale On de una unidad: el campo `code` de data.json si existe
 * (identidad dada por la lista de precios), si no se deriva `piso-número`,
 * que es el rótulo histórico del plano para este edificio.
 */
export function codigoDeUnidad(piso: Pick<Floor, 'nombre'>, apto: Pick<Apartment, 'id' | 'code'>): string {
  return apto.code ?? `${piso.nombre}-${numeroDeId(apto.id)}`;
}

/** Todos los códigos dibujados (para APP_READY), en orden de pisos. */
export function codigosDibujados(pisos: Floor[]): string[] {
  const codigos: string[] = [];
  for (const piso of pisos) {
    for (const apto of piso.apartamentos) {
      codigos.push(codigoDeUnidad(piso, apto));
    }
  }
  return codigos;
}
