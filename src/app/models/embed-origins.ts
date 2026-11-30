/**
 * Validación de orígenes del iframe padre (Skale On) — protocolo 2.0.
 *
 * Regla del contrato (docs/new-changes.md § Protocolo 2.0):
 *   "acepten un mensaje solo si event.source === window.parent y
 *    event.origin es https://<algo>.skaleon.ai (o un origen de desarrollo
 *    configurado: http://localhost:5173 es nuestro showroom en desarrollo
 *    y http://localhost:4400 su arnés de prueba)"
 *
 * El wildcard NO es un suffix-match ingenuo: se parsea la URL y se exige
 * protocolo https + hostname con sufijo ".skaleon.ai" (el punto inicial
 * descarta trampas tipo "evillskaleon.ai" o "skaleon.ai.evil.com").
 *
 * Módulo puro sin imports: testeable aislado (ver scripts de verificación).
 */

/** Config de orígenes permitidos del padre (la define environments/embed). */
export interface EmbedOriginConfig {
  /** Orígenes exactos, ej: "http://localhost:4400". */
  allowedOrigins: string[];
  /** Patrones con wildcard de subdominio, ej: "https://*.skaleon.ai". */
  allowedPatterns: string[];
}

/** Orígenes que el browser reporta cuando no hay uno real (iframe sandbox, file:). */
const ORIGENES_NULOS = new Set(['', 'null', 'undefined']);

/** ¿Estamos dentro de un iframe (modo embebido del showroom)? */
export function esEmbebido(): boolean {
  try {
    return !!window.parent && window.parent !== window;
  } catch {
    return true; // cross-origin sin acceso → asumimos embebido (más estricto)
  }
}

/** ¿Este origin pasa la allowlist? */
export function esOrigenAutorizado(
  origin: string,
  config: EmbedOriginConfig | null | undefined
): boolean {
  if (!config || typeof origin !== 'string' || ORIGENES_NULOS.has(origin)) return false;
  if (Array.isArray(config.allowedOrigins) && config.allowedOrigins.includes(origin)) return true;
  if (Array.isArray(config.allowedPatterns)) {
    return config.allowedPatterns.some((p) => matchOrigen(origin, p));
  }
  return false;
}

/** Compara un origin contra un patrón ("https://*.skaleon.ai" o uno exacto). */
function matchOrigen(origin: string, patron: string): boolean {
  const sep = patron.indexOf('://');
  if (sep < 0) return false;
  const protocolo = patron.slice(0, sep + 3); // incluye "://"
  const hostPatron = patron.slice(sep + 3);
  if (!origin.startsWith(protocolo)) return false;

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  // Forma canónica exigida: sin path, sin credenciales, sin basura.
  // (event.origin del browser ya es canónico; esto descarta cualquier truco.)
  if (url.origin !== origin) return false;

  // Si el patrón no especifica puerto, el origin tampoco debe traer uno
  // (el contrato es https://<algo>.skaleon.ai — el 443 implícito no pinta
  //  ":443" en el origin, pero uno distinto sí aparecería).
  if (!hostPatron.includes(':') && url.port !== '') return false;

  const host = url.hostname; // sin puerto y en minúsculas
  if (hostPatron.startsWith('*.')) {
    // "*.skaleon.ai" → sufijo ".skaleon.ai" con al menos un label antes:
    // exige el punto inicial, así "evillskaleon.ai" o "skaleon.ai.evil.com"
    // no matchean jamás.
    const sufijo = hostPatron.slice(1); // ".skaleon.ai"
    return host.endsWith(sufijo) && host.length > sufijo.length;
  }
  return host === hostPatron;
}
