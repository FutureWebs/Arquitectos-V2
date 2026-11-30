import { Injectable, signal } from '@angular/core';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, onSnapshot, Firestore } from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { Floor, Apartment } from '../models/building.models';
import { EstadoUnidad, textoDisponibilidad } from '../models/embed-protocol';
import { esEmbebido } from '../models/embed-origins';
import edificiosData from '../data/data.json';

interface DeptoDinamicoFirebase {
  id: string;
  estado: EstadoUnidad;
  disponibilidadText?: string;
}

@Injectable({
  providedIn: 'root'
})
export class BuildingDataService {
  private app: ReturnType<typeof initializeApp> | null = null;
  private db: Firestore | null = null;

  public edificioPisos = signal<Floor[]>([]);

  /** Pisos estáticos del JSON: fuente de las unidades dibujadas (códigos del APP_READY). */
  public readonly pisosBase: Floor[] = (edificiosData as any).Building.pisos as Floor[];

  constructor() {
    // MODO EMBEBIDO: sin Firebase (contrato new-changes.md § Publicación:
    // "sin conectarse a Firebase"). El JSON local pinta los estados base y la
    // verdad de estados la da el CONFIG del showroom (reemplazo total).
    if (esEmbebido()) {
      this.edificioPisos.set(this.pisosDesdeJson());
      return;
    }

    // Standalone: como siempre — Firestore en tiempo real con fallback al JSON.
    this.app = initializeApp(environment.firebaseConfig);
    this.db = getFirestore(this.app);
    this.sincronizarDatos('edificio_1');
  }

  /** Pisos del JSON local con los textos de disponibilidad derivados. */
  private pisosDesdeJson(): Floor[] {
    const pisosBase: Floor[] = (edificiosData as any).Building.pisos;
    return pisosBase.map((piso) => ({
      ...piso,
      apartamentos: piso.apartamentos.map((apto: Apartment) => {
        const texto = textoDisponibilidad(apto.estado);
        return {
          ...apto,
          disponibilidadText: texto,
          datosEstaticos: {
            ...apto.datosEstaticos,
            disponibilidad: texto
          }
        };
      })
    }));
  }

  private sincronizarDatos(edificioId: string) {
    // 1. Extraemos los pisos base desde la estructura estática del JSON (fuente de respaldo)
    const pisosBase: Floor[] = (edificiosData as any).Building.pisos;

    // 2. Referencia a la colección en Firebase Firestore
    const deptosRef = collection(this.db!, `edificios/${edificioId}/departamentos`);

    // Función auxiliar para derivar el texto de disponibilidad según el estado
    const obtenerTextoDisponibilidad = (estado: string): string => {
      return textoDisponibilidad(estado as EstadoUnidad);
    };

    // 3. Nos suscribimos en tiempo real manejando posibles errores
    onSnapshot(deptosRef,
      (snapshot) => {

        const cambiosFirebase = new Map<string, DeptoDinamicoFirebase>();

        snapshot.docs.forEach(doc => {
          cambiosFirebase.set(doc.id, doc.data() as DeptoDinamicoFirebase);
        });

        // Fusionamos y derivamos el texto en base al estado
        const pisosActualizados = pisosBase.map(piso => ({
          ...piso,
          apartamentos: piso.apartamentos.map((apto: Apartment) => {
            const dinamico = cambiosFirebase.get(apto.id);

            if (dinamico) {
              // Obtenemos el estado (priorizando Firebase, si no el del JSON)
              const estadoFinal = dinamico.estado ?? apto.estado;
              // Derivamos el texto automáticamente del estado
              const textoFinal = obtenerTextoDisponibilidad(estadoFinal);

              return {
                ...apto,
                estado: estadoFinal,
                disponibilidadText: textoFinal,
                datosEstaticos: {
                  ...apto.datosEstaticos,
                  disponibilidad: textoFinal
                }
              };
            }

            // Si no está en Firebase, aseguramos también derivarlo del estado del JSON por coherencia
            const estadoJson = apto.estado;
            const textoJson = obtenerTextoDisponibilidad(estadoJson);

            return {
              ...apto,
              disponibilidadText: textoJson,
              datosEstaticos: {
                ...apto.datosEstaticos,
                disponibilidad: textoJson
              }
            };
          })
        }));

        // Actualizamos la señal reactiva
        this.edificioPisos.set(pisosActualizados);
      },
      (error) => {
        console.error("Error al sincronizar con Firebase, usando datos del JSON como respaldo:", error);

        // Aplicamos respaldo (mismo camino que el modo embebido)
        this.edificioPisos.set(this.pisosDesdeJson());
      }
    );
  }
}
