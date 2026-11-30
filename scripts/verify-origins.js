/**
 * Verificación de la validación de orígenes (Fase 2 — protocolo 2.0).
 *
 * Ejecutar con Node 22+ (usa strip-types para importar el .ts puro):
 *   node --experimental-strip-types scripts/verify-origins.js
 *
 * Cubre el contrato de docs/new-changes.md § Protocolo 2.0:
 *   "acepten un mensaje solo si event.source === window.parent y
 *    event.origin es https://<algo>.skaleon.ai (o un origen de desarrollo
 *    configurado: http://localhost:5173 ... y http://localhost:4400 ...)"
 */
import { esOrigenAutorizado } from '../src/app/models/embed-origins.ts';

const prod = { allowedOrigins: [], allowedPatterns: ['https://*.skaleon.ai'] };
const dev = {
  allowedOrigins: ['http://localhost:5173', 'http://localhost:4400'],
  allowedPatterns: ['https://*.skaleon.ai'],
};

/** [origin, config, esperado] */
const casos = [
  // --- wildcard https://*.skaleon.ai (producción) ---
  ['https://showroom.skaleon.ai', prod, true],
  ['https://otro-proyecto.skaleon.ai', prod, true],
  ['https://a.b.skaleon.ai', prod, true],
  // --- trampas de dominio (deben rechazarse SIEMPRE) ---
  ['https://skaleon.ai', prod, false],              // el contrato dice <algo>.skaleon.ai
  ['https://evil-skaleon.ai', prod, false],
  ['https://evillskaleon.ai', prod, false],          // sin el punto inicial
  ['https://skaleon.ai.evil.com', prod, false],      // subdominio al revés
  ['https://evil.com/?x=skaleon.ai', prod, false],
  ['https://skaleon.ai@evil.com', prod, false],       // credential trick
  ['https://skaleon.ai.', prod, false],              // dot final
  // --- forma canónica del origin ---
  ['http://showroom.skaleon.ai', prod, false],        // solo https
  ['https://showroom.skaleon.ai:8443', prod, false],  // puerto no especificado en el contrato
  ['https://showroom.skaleon.ai/', prod, false],
  ['javascript:alert(1)', prod, false],
  ['not-a-url', prod, false],
  ['null', prod, false],
  ['', prod, false],
  // --- orígenes de desarrollo configurados ---
  ['http://localhost:4400', dev, true],              // arnés de prueba
  ['http://localhost:5173', dev, true],              // showroom dev de Skale On
  ['http://localhost:9999', dev, false],             // puerto no listado
  ['https://localhost:4400', dev, false],            // esquema no listado
  ['http://localhost:4400', prod, false],            // localhost NUNCA en prod
  // --- casos extra ---
  ['https://showroom.skaleon.ai', null, false],      // config inexistente
  ['https://showroom.skaleon.ai', undefined, false],
];

let fallos = 0;
for (const [origin, config, esperado] of casos) {
  let obtenido;
  try {
    obtenido = esOrigenAutorizado(origin, config);
  } catch (e) {
    obtenido = 'THROW: ' + e.message;
  }
  if (obtenido !== esperado) {
    fallos++;
    console.log(`✗ ${JSON.stringify(origin)} → ${obtenido} (esperaba ${esperado})`);
  }
}

if (fallos) {
  console.log(`\n${fallos} FALLOS de ${casos.length}`);
  process.exit(1);
}
console.log(`OK — ${casos.length}/${casos.length} casos de validación de orígenes ✓`);
