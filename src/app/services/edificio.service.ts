import { Injectable } from '@angular/core';
import { initializeApp, FirebaseApp } from 'firebase/app';
import { getFirestore, Firestore, doc, getDoc, collection, getDocs, updateDoc } from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { esEmbebido } from '../models/embed-origins';

@Injectable({
  providedIn: 'root'
})
export class EdificioService {
  private app: FirebaseApp | null = null;
  private db: Firestore | null = null;

  constructor() {
    // MODO EMBEBIDO: sin Firebase (este servicio es solo del panel admin,
    // que no forma parte del recorrido embebido).
    if (esEmbebido()) return;
    this.app = initializeApp(environment.firebaseConfig);
    this.db = getFirestore(this.app);
  }

  // Obtener la info del edificio (incluye el campo "activo" para el control de pagos)
  async getEdificioInfo(edificioId: string) {
    if (!this.db) return null;
    const docRef = doc(this.db, 'edificios', edificioId);
    const snap = await getDoc(docRef);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  }

  // Obtener los departamentos del edificio
  async getDepartamentos(edificioId: string) {
    if (!this.db) return [];
    const colRef = collection(this.db, `edificios/${edificioId}/departamentos`);
    const snapshot = await getDocs(colRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }

  // Actualizar el estado de un departamento
  async actualizarEstadoDepto(edificioId: string, deptoId: string, nuevoEstado: string) {
    if (!this.db) return;
    const docRef = doc(this.db, `edificios/${edificioId}/departamentos`, deptoId);
    await updateDoc(docRef, { estado: nuevoEstado });
  }
}
