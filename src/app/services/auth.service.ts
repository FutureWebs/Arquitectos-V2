import { Injectable } from '@angular/core';
import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, Firestore, doc, getDoc } from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { esEmbebido } from '../models/embed-origins';
import { BehaviorSubject } from 'rxjs';

export interface UserProfile {
  uid: string;
  email: string;
  rol: 'superadmin' | 'cliente';
  edificio_id?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private app: FirebaseApp | null = null;
  private auth: Auth | null = null;
  private db: Firestore | null = null;

  private userProfileSubject = new BehaviorSubject<UserProfile | null>(null);
  public userProfile$ = this.userProfileSubject.asObservable();

  constructor() {
    // MODO EMBEBIDO: sin Firebase (contrato new-changes.md § Publicación).
    // El login/admin no existen dentro del recorrido embebido.
    if (esEmbebido()) return;

    this.app = initializeApp(environment.firebaseConfig);
    this.auth = getAuth(this.app);
    this.db = getFirestore(this.app);

    onAuthStateChanged(this.auth, async (firebaseUser) => {
      if (firebaseUser) {
        const userDocRef = doc(this.db!, 'usuarios', firebaseUser.uid);
        const userSnap = await getDoc(userDocRef);

        if (userSnap.exists()) {
          this.userProfileSubject.next({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            ...userSnap.data()
          } as UserProfile);
        }
      } else {
        this.userProfileSubject.next(null);
      }
    });
  }

  async login(email: string, pass: string) {
    if (!this.auth) throw new Error('Login no disponible en modo embebido');
    const credential = await signInWithEmailAndPassword(this.auth, email, pass);
    return credential.user;
  }

  async logout() {
    if (!this.auth) return;
    await signOut(this.auth);
  }
}
