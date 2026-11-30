import { Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { Apartment, Floor } from '../models/building.models';
import { esEmbebido, esOrigenAutorizado } from '../models/embed-origins';
import {
  ConfigPayload,
  EstadoUnidad,
  FocusUnitPayload,
  StatusUnidad,
  TIPO_MENSAJE,
  UnidadExterna,
  codigoDeUnidad,
  codigosDibujados,
  estadoInterno,
  esConfigMsg,
  esFocusUnitMsg,
  esMensajeEmbed,
  mensajeAppReady,
  mensajeUnitSelected,
  textoDisponibilidad,
} from '../models/embed-protocol';

/**
 * Puente de comunicación con la web padre (Skale On) — protocolo 2.0.
 *
 * - Recibe { type: 'CONFIG', payload: { units: [{code,status}] } }: el CONFIG es
 *   COMPLETO y reemplaza al anterior. Lo que no viene queda NO_DISPONIBLE.
 *   Puede llegar antes de que carguen los pisos (se aplica cuando estén).
 * - Envía { type: 'APP_READY', payload: { units: [códigos] } } cuando la
 *   primera imagen está en pantalla, y { type: 'UNIT_SELECTED', payload: {code} }
 *   al tocar una unidad, para que el padre abra SU ficha.
 *
 * Seguridad (ver embed-protocol.ts y docs/new-changes.md):
 * - Solo se acepta mensaje que llega exactamente de window.parent.
 * - Origen: se valida con esOrigenAutorizado() (embed-origins.ts): wildcard
 *   https://*.skaleon.ai parseando la URL (sin suffix-match ingenuo) + los
 *   orígenes de desarrollo configurados en environment.embed.
 * - El origen aceptado se guarda y Toda respuesta usa ese targetOrigin
 *   validado — nunca '*'. APP_READY es la única excepción (aún no se conoce
 *   al padre y no lleva datos de nadie).
 */
@Injectable({ providedIn: 'root' })
export class ParentBridgeService {

  /** CONFIG vigente (null mientras no llegue el primero). */
  unidadesConfig = signal<UnidadExterna[] | null>(null);

  /** Se incrementa con cada CONFIG recibido (para refrescar la vista). */
  configVersion = signal(0);

  /**
   * Último FOCUS_UNIT recibido (showroom → 3D: "Ver en 3D").
   * El `seq` hace que re-enviar el MISMO código vuelva a disparar la acción
   * (un signal con el mismo string no notificaría cambios).
   */
  focusSolicitado = signal<{ code: string; seq: number } | null>(null);
  private focusSeq = 0;

  /** Origen validado del padre, aprendido del primer mensaje aceptado.
   *  Es el targetOrigin de todas nuestras respuestas (nunca '*'). */
  private origenPadre: string | null = null;

  constructor() {
    window.addEventListener('message', this.onMensaje);
  }

  /** ¿Estamos dentro del iframe de la web padre? */
  esEmbebido(): boolean {
    return esEmbebido();
  }

  /** Hija → Padre: "estoy lista, con estos códigos dibujados" (APP_READY 2.0).
   *  Se envía con targetOrigin '*': todavía no conocemos al padre y el
   *  mensaje no lleva datos de nadie (regla del contrato). */
  avisarListo(codigos: string[]): void {
    if (!this.esEmbebido()) return;
    window.parent.postMessage(mensajeAppReady(codigos), '*');
  }

  /** Hija → Padre: unidad tocada (UNIT_SELECTED 2.0, solo el código).
   *  Responde SIEMPRE al origen validado aprendido del CONFIG; si aún no
   *  llegó ningún mensaje válido del padre, no se envía (no hay destino
   *  validado al que responder). */
  notificarUnidad(codigo: string): void {
    if (!this.esEmbebido() || !this.origenPadre) return;
    window.parent.postMessage(mensajeUnitSelected(codigo), this.origenPadre);
  }

  /** Código de Skale On de una unidad (para UNIT_SELECTED). */
  codigoDe(piso: Floor, apto: Apartment): string {
    return codigoDeUnidad(piso, apto);
  }

  /** Todos los códigos dibujados (para APP_READY). */
  codigosDibujados(pisos: Floor[]): string[] {
    return codigosDibujados(pisos);
  }

  /**
   * Aplica el CONFIG a nuestros pisos: REEMPLAZO TOTAL por código de Skale On.
   * Idempotente: si Firestore reemplaza los pisos, el effect del MainComponent
   * vuelve a llamar esto y el CONFIG se re-aplica entero.
   */
  aplicarConfig(pisos: Floor[], unidades: UnidadExterna[]): void {
    const porCodigo = new Map<string, StatusUnidad>();
    for (const u of unidades) {
      porCodigo.set(u.code, u.status);
    }

    for (const piso of pisos) {
      for (const apto of piso.apartamentos) {
        const status = porCodigo.get(codigoDeUnidad(piso, apto));
        // El CONFIG es toda la verdad: lo que no viene se ve NO_DISPONIBLE
        const estado: EstadoUnidad = status !== undefined ? estadoInterno(status) : 'NO_DISPONIBLE';
        apto.estado = estado;
        apto.disponibilidadText = textoDisponibilidad(estado);
      }
    }
  }

  private onMensaje = (event: MessageEvent): void => {
    // Solo mensajes provenientes de nuestro iframe padre
    if (!this.esEmbebido() || event.source !== window.parent) return;

    // Origen validado: allowlist + wildcard https://*.skaleon.ai (embed-origins.ts).
    // Si no pasa, el mensaje se ignora por completo.
    if (!esOrigenAutorizado(event.origin, environment.embed)) return;

    if (!esMensajeEmbed(event.data)) return;

    // Aprendemos el origen validado: es el targetOrigin de todas nuestras
    // respuestas (nunca '*'). Ya pasó allowlist + forma de sobre.
    this.origenPadre = event.origin;

    if (event.data.type === 'CONFIG' && esConfigMsg(event.data)) {
      const payload = event.data.payload as ConfigPayload;
      this.unidadesConfig.set(payload.units);
      this.configVersion.update((v) => v + 1);
    }

    // "Ver en 3D": abrir el piso de la unidad y resaltarla (FOCUS_UNIT 2.0)
    if (event.data.type === TIPO_MENSAJE.FOCUS_UNIT && esFocusUnitMsg(event.data)) {
      const payload = event.data.payload as FocusUnitPayload;
      this.focusSolicitado.set({ code: payload.code, seq: ++this.focusSeq });
    }
  };
}
