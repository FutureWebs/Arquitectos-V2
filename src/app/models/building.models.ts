import { EstadoUnidad } from './embed-protocol';

// --- DENTRO DE FIREBASE (Datos mutables modificables por el Admin) ---
export interface DeptoDinamicoFirebase {
  id: string;                      // Ej: "Apto-5A"
  estado: EstadoUnidad;
  precio: number;
  disponibilidadText?: string;     // Ej: "Disponible para vender", "Reservado"
  // Permite sobreescribir características si el admin lo cambia
  cochera?: boolean;
}

// --- DENTRO DEL JSON LOCAL (Estructura visual pesada) ---
export interface InfoDeptoEstatico {
  titulo: string;
  edificio: string;
  piso: string;
  tipologia: string;
  metrosCuadrados: number;
  banios: number;
  dormitorios: number;
  lavadero: boolean;
  balcon: boolean;
  cochera: boolean;
  fotoTitulo: string;
  imagenes: string[];
  plano: string;
  planta3D: string;
}

export interface Apartment {
  id: string;                     // Clave primaria de cruce (ej: "Apto-5A")
  /**
   * Código de Skale On (lista de precios), ej: "1-11". Es el rótulo visible
   * en el plano y la identidad en el protocolo 2.0. Si falta, se deriva
   * `piso-número` (ver codigoDeUnidad en embed-protocol.ts).
   */
  code?: string;
  svgPathCode: string;            // Trazo SVG
  datosEstaticos: InfoDeptoEstatico;

  badgeCoords: { x: number; y: number }; // Centro del badge en coordenadas SVG (1920x1080)
  estado: EstadoUnidad;
  precio?: number;
  disponibilidadText?: string;
}

export interface Floor {
  nivel: number;
  nombre: string;
  planoFondoSvg: string;
  apartamentos: Apartment[];
}

export interface Building {
  id: string;
  nombre: string;
  pisos: Floor[];
}
