// Datos públicos del proyecto de Supabase (no son secretos: la seguridad está en supabase.sql).
// Con `url` vacía la app funciona sin cuentas, solo en el dispositivo.
export const CONFIG = {
  url: 'https://vhnpfxrtbickaqxuosmn.supabase.co',
  clave: 'sb_publishable_8MjoRiFev2Bqlr4lk4G96Q_5Qe_rFs0', // clave publicable («sb_publishable_…»), nunca la secreta
  lector: 'https://crecea-lector.crecea.workers.dev', // dirección del lector con IA (carpeta lector/); si se deja vacía, no se leen fotos ni PDF
  correos: false, // códigos por correo: verificación y «Olvidé mi contraseña» (SMTP propio en Supabase)
};
export const hayNube = () => !!CONFIG.url;
export const hayIA = () => hayNube() && !!CONFIG.lector;
export const hayCorreos = () => hayNube() && CONFIG.correos;
