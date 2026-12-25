// Única pieza que habla con Supabase: cuentas y registros. Se carga solo cuando hace falta.
import { CONFIG } from './config.js';
import { fusionar, paraNube, valido } from './fusion.js';
let sb, crear;
async function sdk() { crear ??= (await import('./supabase/supabase.js')).createClient; return (sb ??= crear(CONFIG.url, CONFIG.clave, { auth: { storageKey: 'crecea_sesion', detectSessionInUrl: false } })); }
const TEXTOS = {
  user_already_exists: 'Ya hay una cuenta con ese correo. Entra con tu contraseña.', email_exists: 'Ya hay una cuenta con ese correo. Entra con tu contraseña.', email_address_invalid: 'Revisa el correo.', validation_failed: 'Revisa el correo.',
  invalid_credentials: 'El correo o la contraseña no son correctos.', weak_password: 'Usa una contraseña más larga, con letras y números.', same_password: 'Esa ya es tu contraseña. Escribe otra.',
  otp_expired: 'El código no es correcto o ya venció. Pide otro.', otp_disabled: 'El código no es correcto o ya venció. Pide otro.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos.', over_email_send_rate_limit: 'Acabamos de enviarte un correo. Espera un minuto antes de pedir otro.',
};
export const mensaje = (x) => TEXTOS[x?.code] || (x?.name === 'AuthRetryableFetchError' ? 'No se pudo conectar. Revisa tu internet e inténtalo otra vez.' : null);
const dato = (u) => (u ? { uid: u.id, correo: u.email } : null);
const bien = ({ data, error }) => { if (error) throw error; return data; };
// Con la verificación activa todavía no hay sesión: devuelve { pendiente } y falta escribir el código que llega al correo.
export const registrar = async (email, password) => {
  const { user, session } = bien(await (await sdk()).auth.signUp({ email, password }));
  if (!session && user?.identities?.length === 0) throw { code: 'user_already_exists' }; // Supabase no lo dice como error
  return session ? dato(user) : { pendiente: true };
};
export const verificar = async (email, token, type) => dato(bien(await (await sdk()).auth.verifyOtp({ email, token, type })).user);
export const reenviar = async (email, type) => { const { auth } = await sdk(); bien(type === 'recovery' ? await auth.resetPasswordForEmail(email) : await auth.resend({ type, email })); };
export const entrar = async (email, password) => dato(bien(await (await sdk()).auth.signInWithPassword({ email, password })).user);
// Recuperar la contraseña usa una sesión aparte: así nunca toca la cuenta que esté abierta en otra pestaña.
// El código sirve una sola vez; si después falla el cambio, se conserva para reintentar con el mismo.
let aparte = null;
export async function cambiarConCodigo(email, token, password) {
  await sdk(); const clave = `${email} ${token}`;
  if (aparte?.clave !== clave) {
    const c = crear(CONFIG.url, CONFIG.clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'crecea_recuperar' } });
    bien(await c.auth.verifyOtp({ email, token, type: 'recovery' })); aparte = { clave, c };
  }
  const { error } = await aparte.c.auth.updateUser({ password });
  if (error && error.code !== 'same_password') { if (/session|jwt/i.test(`${error.code} ${error.name}`)) aparte = null; throw error; }
  const u = await entrar(email, password); aparte = null; return u;
}
export const cambiarClave = async (password) => { bien(await (await sdk()).auth.updateUser({ password })); };
export const salir = async () => { await (await sdk()).auth.signOut({ scope: 'local' }); };
// Sin internet lanza un error en vez de decir que no hay sesión.
export const sesion = async () => dato(bien(await (await sdk()).auth.getSession()).session?.user);

// Llaves de los asistentes. A la cuenta solo llega la huella: la llave se enseña una vez y no se puede volver a ver.
export const conexiones = async (negocio) => bien(await (await sdk()).from('conexiones').select('id,nombre,creada,usada').eq('negocio', negocio).order('creada'));
export const conectar = async (negocio, nombre, huella) => { bien(await (await sdk()).from('conexiones').insert({ negocio, nombre, huella })); };
export const desconectar = async (id) => { bien(await (await sdk()).from('conexiones').delete().eq('id', id)); };

const PAGINA = 400;
export function escuchar(uid, desde, alLlegar, alFallar) {
  let vivo = true, bajando = false, otra = false, cursor = desde, reloj, canal;
  const parar = () => { vivo = false; clearInterval(reloj); document.removeEventListener('visibilitychange', alVolver); removeEventListener('online', bajar); if (canal) sb.removeChannel(canal); };
  async function bajar() {
    if (!vivo) return; if (bajando) { otra = true; return; } bajando = true;
    try {
      do {
        otra = false;
        for (let lleno = true; vivo && lleno;) {
          const fs = bien(await sb.from('registros').select('a,d,s').eq('usuario', uid).gt('s', cursor).order('s').limit(PAGINA)); if (!vivo) return;
          lleno = fs.length === PAGINA; const hasta = fs.at(-1)?.s ?? cursor;
          await alLlegar(fs, hasta, !lleno); cursor = hasta; // solo avanza cuando ya quedó guardado aquí
        }
      } while (otra && vivo);
    } catch (x) { if (vivo) { parar(); alFallar(x); } }
    bajando = false;
  }
  const alVolver = () => { if (!document.hidden) bajar(); };
  sdk().then(() => {
    if (!vivo) return;
    // El aviso en vivo solo dice «hay algo nuevo»; por si se corta, también se mira cada minuto.
    canal = sb.channel(`registros-${uid}`).on('postgres_changes', { event: '*', schema: 'public', table: 'registros', filter: `usuario=eq.${uid}` }, bajar).subscribe((e) => e === 'SUBSCRIBED' && bajar());
    reloj = setInterval(() => !document.hidden && bajar(), 60e3); document.addEventListener('visibilitychange', alVolver); addEventListener('online', bajar); bajar();
  }).catch((x) => vivo && (parar(), alFallar(x)));
  return parar;
}
// Combina con lo que haya en la cuenta y guarda solo si nadie se adelantó; si no, vuelve a combinar.
export async function subir(uid, regs) {
  await sdk(); let quedan = regs.map((r) => ({ ...r, d: JSON.parse(r.d) }));
  for (let i = 0; quedan.length && i < 6; i++) {
    const leer = quedan.filter((r) => r.a !== 'movimientos' || i).map((r) => r.k), hay = new Map();
    for (let j = 0; j < leer.length; j += 60) for (const f of bien(await sb.from('registros').select('k,d,s').eq('usuario', uid).in('k', leer.slice(j, j + 60)))) hay.set(f.k, f);
    const lote = quedan.map((r) => { const o = hay.get(r.k); return { k: r.k, a: r.a, s: o?.s || 0, d: o && valido(r.a, o.d) ? paraNube(r.a, fusionar(r.a, r.d, o.d)) : r.d }; });
    const choque = new Set(bien(await sb.rpc('subir', { cuenta: uid, regs: lote }))); quedan = quedan.filter((r) => choque.has(r.k));
  }
  if (quedan.length) throw new Error('Otro dispositivo está guardando a la vez.');
}
// Una página: { imagen } o { texto }. El lector comprueba la sesión y el máximo diario.
const LECTOR = {
  sesion: 'Vuelve a entrar en tu cuenta para usar el asistente.', limite: 'Llegaste al máximo de páginas de hoy. Mañana puedes seguir, o sube un Excel.', agotado: 'El asistente llegó a su límite de hoy. Prueba mañana o sube un Excel.',
  grande: 'La imagen es demasiado grande.', lectura: 'El asistente no pudo leer esta página. Prueba con una foto más nítida y de cerca.',
};
export async function leerProductos(parte) {
  const { session } = bien(await (await sdk()).auth.getSession()); if (!session) throw Object.assign(new Error(LECTOR.sesion), { lector: true, parar: true });
  const r = await fetch(CONFIG.lector, { method: 'POST', headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify(parte), signal: AbortSignal.timeout(180e3) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(LECTOR[j.error] || LECTOR.lectura), { lector: true, parar: ['sesion', 'limite', 'agotado'].includes(j.error) }); return j;
}
