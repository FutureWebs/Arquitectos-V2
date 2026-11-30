export const environment = {
  production: false,
  firebaseConfig: {
    apiKey: "AIzaSyDvMu6-8qtszSxd11s-IhOQ-hz3iFgJXSw",
    authDomain: "future-e5d0f.firebaseapp.com",
    projectId: "future-e5d0f",
    storageBucket: "future-e5d0f.firebasestorage.app",
    messagingSenderId: "409236120599",
    appId: "1:409236120599:web:5d7ef275d074572208a852",
    measurementId: "G-Z2HH78RXH2"
  },

  // Integración con la web padre (iframe) — ver src/app/models/embed-protocol.ts
  // y la validación de orígenes en src/app/models/embed-origins.ts
  embed: {
    // DEV: wildcard *.skaleon.ai + orígenes de desarrollo configurados
    // (el showroom dev de Skale On corre en :5173; nuestro arnés en :4400;
    //  :4200 es ng serve; :4500 es el simulador Showroom-Test).
    // En producción NO se aceptan orígenes localhost.
    allowedOrigins: [
      "http://localhost:5173",
      "http://localhost:4400",
      "http://localhost:4200",
      "http://localhost:4500",
    ],
    allowedPatterns: ["https://*.skaleon.ai"],
  },
};
