// Notas de voz: se descargan de Zernio y las transcribe Whisper en Cloudflare (unas 47 neuronas por minuto). El audio no se guarda.
const MODELO = '@cf/openai/whisper-large-v3-turbo', MAXIMO = 2e6; // 2 MB: unos diez minutos de nota de voz
export const VOZ = '[nota de voz]';

const base64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

async function descarga(env, url, cuenta) {
  const u = new URL(url, 'https://zernio.com');
  // La llave solo va a la dirección de archivos de Zernio, nunca a otra ni a donde redirija.
  if (u.protocol !== 'https:' || !/^(www\.)?zernio\.com$/.test(u.hostname) || !/^\/api\/v\d+\/whatsapp\/media\/[\w.-]+$/.test(u.pathname)) return null;
  if (!u.searchParams.has('accountId')) u.searchParams.set('accountId', cuenta);
  let r = await fetch(u, { headers: { authorization: `Bearer ${env.ZERNIO}` }, redirect: 'manual', signal: AbortSignal.timeout(20e3) });
  if (r.status >= 300 && r.status < 400) { const a = new URL(r.headers.get('location'), u); if (a.protocol !== 'https:') return null; r = await fetch(a, { signal: AbortSignal.timeout(20e3) }); }
  if (r.status >= 500 || r.status === 429) throw new Error(`Audio ${r.status}`);
  if (!r.ok || +r.headers.get('content-length') > MAXIMO) { console.error(`Audio ${r.status}`); await r.body?.cancel(); return null; }
  const b = new Uint8Array(await r.arrayBuffer()); return b.length && b.length <= MAXIMO ? b : null;
}

// Devuelve lo que dice, o null si no se puede escuchar o no se entiende. Lanza si vale la pena reintentar.
export async function escucha(env, url, cuenta, nombres) {
  const b = await descarga(env, url, cuenta); if (!b) return null;
  // Las palabras de la tienda le enseñan a escribir «S88». Solo palabras sueltas: una frase de ejemplo la repite cuando el audio es corto.
  const r = await env.AI.run(MODELO, { audio: base64(b), language: 'es', vad_filter: true, condition_on_previous_text: false, initial_prompt: `S88, T900, tasa BCV, Zinli, Binance, pago móvil. ${nombres.join(', ').toLowerCase().replace(/\s*\b\d+\s?w\b/g, '')}`.slice(0, 600) });
  let t = (r.text || '').replace(/\s+/g, ' ').trim().slice(0, 1500); if (!/[\p{L}\p{N}]/u.test(t)) return null;
  // A veces lo escribe todo en mayúsculas, o confunde palabras que suenan igual.
  if (t.length > 12 && t === t.toUpperCase()) t = t[0] + t.slice(1).toLowerCase();
  t = t.replace(/\b[szc][ie]nl[iy]\b/gi, 'Zinli'); return nombres.some((x) => /\btazas?\b/i.test(x)) ? t : t.replace(/\b(t)aza\b/gi, '$1asa');
}
