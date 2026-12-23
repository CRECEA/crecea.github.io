// Datos públicos del proyecto de Firebase (no son secretos: la seguridad está en firestore.rules y App Check).
// Con `firebase: null` la app funciona sin cuentas, solo en el dispositivo.
export const CONFIG = {
  firebase: null, // { apiKey, authDomain, projectId, appId }
  recaptcha: '', // clave de sitio de reCAPTCHA Enterprise; sin ella no hay lector con IA
  modelo: 'gemini-3.5-flash-lite',
};
export const hayNube = () => !!CONFIG.firebase;
export const hayIA = () => hayNube() && !!CONFIG.recaptcha;
