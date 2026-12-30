// Bot de WhatsApp de Crecea. Zernio avisa de cada mensaje; cada conversación tiene su objeto Chat y el negocio, su objeto Tienda.
import { MODELO, anotadas, atiende, atiendeDueno, deHistoria, paraWeb, porModelo, transmite } from './charla.js';
import { Estudio, deEstudio } from './estudio.js';
import { ARMADAS, GUIA, NOMBRES } from './guia.js';
import { escucha, VOZ } from './voz.js';
import { plano, usd, bs, usdABs, verTasa } from '../app/logica.js';

const S = 1e3, MIN = 60 * S, H = 60 * MIN;
export const TIEMPOS = {
  junta: 8 * S,         // espera por si el cliente sigue escribiendo
  historias: 30 * S,    // espera por si un dueño sigue anotando historias
  dentro: 15 * MIN,     // alguien de la tienda escribió en cualquier chat: el bot calla en todos
  chat: 2 * H,          // alguien de la tienda escribió en este chat: es suyo
  modo: H,             // un dueño probando como cliente que deja de escribir: vuelve a administrador
  viejo: H,             // mensajes atrasados o del historial: no se contestan
  guarda: 7 * 24 * H,   // conversación sin movimiento: se borra
};
const TOPE_DIA = 40, SOLO = { audio: VOZ, image: '[imagen]', video: '[video]', sticker: '[sticker]', file: '[archivo]' };
// Mientras la tienda duerme (NOCHE, «22-8») el bot solo avisa de que está fuera de horario; a la hora de abrir contesta lo que nadie haya contestado.
// Cloudflare da 10.000 neuronas gratis al día. Dice que vuelven a medianoche UTC, pero suelen tardar unas 24 horas desde que se
// agotan (cloudflare-docs#34137): no se promete hora y se vuelve a probar cada media hora, que sin cupo no gasta nada.
const SIN_CUPO = /\b4006\b|daily free allocation/i;
const ESPERA = 'Gracias por escribirnos. Danos un momento y te respondemos por aquí. ¿Hay algo más que quieras consultarnos?';
const FUERA = '¡Hola! Gracias por escribirnos. Por ahora estamos fuera de horario laboral, pero te responderemos con la brevedad posible. ¿Hay algo más que quieras dejarnos anotado?';
// Devuelve null de día y, de noche, cuál noche es y cuándo se abre. Venezuela va siempre cuatro horas por detrás de UTC.
export function noche(env, t = Date.now()) {
  const [a, b] = (env.NOCHE || '').split('-').map(Number); if (!(a >= 0 && b >= 0) || a === b) return null;
  const local = t - 4 * H, h = Math.floor(local / H) % 24, dia = Math.floor(local / (24 * H)), larga = a > b; if (larga ? h < a && h >= b : h < a || h >= b) return null;
  const abre = dia + (larga && h >= a ? 1 : 0); return { id: abre, abre: abre * 24 * H + b * H + 4 * H };
}
const cifras = (x) => String(x || '').replace(/\D/g, '');
const obj = (espacio, nombre) => { const o = espacio.get(espacio.idFromName(nombre)); return async (ruta, d) => (await o.fetch(`https://x/${ruta}`, { method: 'POST', body: JSON.stringify(d || {}) })).json(); };
const esDueno = (env, tel) => !!tel && (env.DUENOS || '').split(',').some((x) => cifras(x) === tel);
// Un dueño puede hablar como cliente para probar el bot: /cliente entra y /admin sale. Apagar clientes funciona siempre.
const MODO = /^\s*(?:\/\s*|(?:modo|barra)\s+)(cliente|admin|administrador|due[nñ]o)\s*[.!]?\s*$/i, INTERRUPTOR = /^\s*(?:encender|prender|activar|apagar|desactivar|pausar)\s+clientes\s*[.!]?\s*$/i, esOrden = (t) => MODO.test(t) || INTERRUPTOR.test(t);
// «responde 3: solo en negro» contesta la pregunta 3 de un cliente. También vale deslizar el mensaje de la pregunta.
const RESPONDE = /^\s*(?:responde(?:r|le)?|respuesta|r)\s*(?:a\s+)?(?:la\s+)?(?:pregunta\s+)?(?:n\.?\s*º?\s*|#)?(\d+)\s*(?:[:.,)-]\s*|\s)([\s\S]*\S)/i;
const pregunta = (x) => `Pregunta n.º ${x.n} de ${x.nombre || 'un cliente'}${x.tel ? ` (+${x.tel})` : ''}:\n«${x.q}»${x.dijo && plano(x.dijo) !== plano(x.q) ? `\nEscribió: «${x.dijo}»` : ''}\n\nNo tengo ese dato. Le dije que lo consulto y le aviso. Desliza este mensaje, escribe la respuesta y yo se la doy.`;
// «historia T900 Ultra», respondiendo a la historia o suelto: de qué producto es. Vale 24 horas, igual que en WhatsApp. Se guarda un día más para contestar por la mañana a quien escribió de noche, cuando aún valía.
const HISTORIA = /^\s*(?:(?:esta|la|nueva)\s+)*(?:historia|estado)s?(?=\s*[:,-]|\s+(?:de(?:l)?|es|son|con|nueva)\b|\s+\S)(?:\s+(?:de(?:l| la| los| las)?|es|son|con|nueva|hoy)(?![\p{L}]))*\s*[:,-]?\s*([\s\S]+)$/iu, DE_ESTADO = /^\s*(?:(?:esta|la|nueva)\s+)*estado/i;
const DURA = 24 * H;
// Meta da a cada persona un código distinto para la misma historia, con el teléfono dentro: solo vale la parte del mensaje.
export const claveCita = (id) => { if (!id) return null; try { const m = /[0-9A-F]{16,}(?![^]*[0-9A-F]{16})[^]*$/i.exec(atob(String(id).replace(/^wamid\./, '').replace(/-/g, '+').replace(/_/g, '/'))); if (m) return m[0].replace(/\0+$/, '').toUpperCase(); } catch { /* No venía así: vale entero. */ } return String(id); };
const mismos = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id);
const nombreFijo = (x) => plano(x).replace(/[^\p{L}\p{N}+]+/gu, ' ').trim(), redondo = (t) => t.replace(/,00$/, ''), NOTAS = 40;
// Precios BCV: los de la web (assets/fotos/precios.json, { id en Crecea: dólares }) y, para lo que no está en ella o si no carga, el secreto PRECIOS,
// { "id o nombre del producto": dólares }. Los que se enseñan por chat mandan sobre estos. Se busca antes por id: los nombres los cambian.
// Fotos del catálogo de cada producto: la web publica assets/fotos/fotos.json, { "id o nombre": ["archivo.jpg"] }. Si no carga, el bot sigue sin fotos.
const clave = (k) => (/^[\da-f]{8}-[\da-f-]{27}$/.test(k) ? k : nombreFijo(k)), suyo = (de, p) => de[p.id] ?? de[nombreFijo(p.nombre)];
let album = { en: 0, de: {} }, dePrecios = { en: 0, de: {} };
async function preciosDe(env) {
  if (Date.now() - dePrecios.en >= 10 * MIN) try { const r = await fetch(`${env.WEB}/assets/fotos/precios.json`, { signal: AbortSignal.timeout(8 * S) }); if (!r.ok) throw new Error(r.status); dePrecios = { en: Date.now(), de: Object.fromEntries(Object.entries(await r.json()).filter(([, v]) => v > 0).map(([k, v]) => [clave(k), Math.round(v * 100)])) }; }
  catch (x) { console.error('Precios:', x?.message); dePrecios.en = Date.now() - 9 * MIN; }
  return { ...inicial(env), ...dePrecios.de };
}
async function fotosDe(env) {
  if (Date.now() - album.en < 10 * MIN) return album.de;
  const base = `${env.WEB}/assets/fotos/`;
  try { const r = await fetch(`${base}fotos.json`, { signal: AbortSignal.timeout(8 * S) }); if (!r.ok) throw new Error(r.status); const de = {}; for (const [k, v] of Object.entries(await r.json())) de[clave(k)] = v.filter((x) => /^[\w-]+\.(jpg|png|mp4)$/.test(x)).map((x) => base + x); album = { en: Date.now(), de }; }
  catch (x) { console.error('Fotos:', x?.message); album.en = Date.now() - 9 * MIN; }
  return album.de;
}
// Los dueños también dicen «q10», pero Crecea lo tiene con otro nombre.
const suNombre = (x) => { if (typeof x !== 'string') return x; const xs = Object.entries(NOMBRES).filter(([k, [n]]) => !porModelo(k, x) && porModelo(n, x)); return xs.length === 1 ? xs[0][0] : x; };
const aCrecea = (n, a) => (n === 'buscar_productos' && a?.texto ? { ...a, texto: suNombre(a.texto) } : n === 'preparar_venta' ? { ...a, productos: a.productos.map((p) => ({ ...p, producto: suNombre(p.producto) })) } : a);
const inicial = (env) => { const r = {}; try { for (const [k, v] of Object.entries(JSON.parse(env.PRECIOS || '{}'))) { const n = clave(k), c = Math.round(v * 100); r[n] = n in r && r[n] !== c ? 0 : c; } } catch { console.error('PRECIOS no se puede leer'); } return r; };
const tienda = (env) => obj(env.TIENDA, 'tienda');
async function crecea(env, name, a) {
  const r = await env.CRECEA.fetch('https://crecea/mcp', { method: 'POST', headers: { authorization: `Bearer ${env.LLAVE}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } }) });
  if (r.status === 401) return { error: 'La llave de Crecea ya no es válida. Crea otra en Ajustes → Asistentes y vuelve a activar el bot.' }; if (!r.ok) throw new Error(`Crecea ${r.status}`);
  const { result, error } = await r.json(); if (error) throw new Error(error.message); const t = result.content[0].text; return result.isError ? { error: t } : JSON.parse(t);
}
// Lo que la web pregunta: qué hay y qué se agotó, producto por producto. Aquí nunca salen cantidades, costos, ventas ni el precio en divisas; el BCV sí, que es el que se da a todos. La web los enlaza por su id: el nombre lo cambian a menudo.
const PARA_WEB = { 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }; let hayWeb = { en: 0, r: null };
async function existencias(env) {
  if (Date.now() - hayWeb.en > MIN) try { hayWeb = { en: Date.now(), r: await obj(env.TIENDA, 'web')('web') }; } catch (x) { console.error('Web:', x?.message); hayWeb = { en: Date.now(), r: null }; }
  return hayWeb.r?.productos ? Response.json(hayWeb.r, { headers: { ...PARA_WEB, 'cache-control': 'public, max-age=60' } }) : new Response('Sin datos', { status: 503, headers: { ...PARA_WEB, 'cache-control': 'no-store' } });
}

async function firmado(crudo, firma, secreto) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return /^[0-9a-f]{64}$/.test(firma) && crypto.subtle.verify('HMAC', k, Uint8Array.from(firma.match(/../g), (x) => parseInt(x, 16)), new TextEncoder().encode(crudo));
}
async function zernio(env, ruta, d, clave) {
  const r = await fetch(`https://zernio.com/api/v1/inbox/conversations/${ruta}`, { method: 'POST', headers: { authorization: `Bearer ${env.ZERNIO}`, 'content-type': 'application/json', ...(clave && { 'idempotency-key': clave }) }, body: JSON.stringify(d), signal: AbortSignal.timeout(20 * S) });
  if (!r.ok) throw new Error(`Zernio ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json().catch(() => ({}));
}
// Si el texto lleva la web, sale como tarjeta con el logo y un botón: la miniatura que WhatsApp pone a los enlaces de un bot se ve borrosa.
export function tarjeta(env, texto = '') {
  const web = (env.WEB || '').replace(/^https?:\/\//, ''); if (!env.LOGO || !web || texto.length > 1024) return null;
  const va = texto.match(new RegExp(`(?<![\\w.@/-])(?:https?://)?${web.replaceAll('.', '\\.')}(?![\\w@:-]|\\.\\w)((?:/[\\w%-]+)*/?(?:[?#][\\w%=&-]+)?)`, 'i')); if (!va) return null;
  return { type: 'cta_url', header: { type: 'image', image: { link: env.LOGO } }, body: { text: texto }, action: { name: 'cta_url', parameters: { display_text: 'Ver la web', url: `https://${web}${va[1].startsWith('/') ? '' : '/'}${va[1]}` } } };
}
// Si se había acabado el cupo de IA y ya volvió, se lo dice a los dueños. De noche espera, y sin nadie a quien escribir ni lo mira.
async function volvio(env) {
  const t = await tienda(env)('estado'), van = Object.values(t.duenos).filter((d) => esDueno(env, d.tel) && Date.now() - d.ts < 23 * H); if (!t.sinCupo || !van.length || noche(env)) return;
  // Ya comprobado, solo queda avisar a quien falte: no se gasta más IA.
  if (!t.vuelta) try { await env.AI.run(MODELO, { messages: [{ role: 'user', content: 'Hola' }], max_tokens: 1 }); await tienda(env)('estado', { vuelta: [] }); } catch (x) { if (!SIN_CUPO.test(x?.message)) console.error(x?.message); return; }
  const dichos = [...(t.vuelta || [])], message = `Ya volvió el cupo de IA: el bot responde otra vez.${t.encendido ? ' A los clientes que quedaron esperando les contesto yo.' : '\n\nPara probarlo, escribe /cliente y hazle una pregunta. Para que atienda al público, escribe: encender clientes'}`;
  for (const d of van) if (!dichos.includes(d.tel)) try { await zernio(env, `${d.conv}/messages`, { accountId: d.cuenta, message }, `volvio-${t.sinCupo}-${d.tel}`); dichos.push(d.tel); await tienda(env)('estado', { vuelta: dichos }); } catch (x) { console.error(x?.message); }
  if (van.every((d) => dichos.includes(d.tel))) await tienda(env)('estado', { sinCupo: 0 });
}
// La foto que se subió a Crecea, solo de lo que hay a la venta.
async function fotoWeb(env, id) {
  const r = await obj(env.TIENDA, 'web')('foto', { id }).catch(() => ({})), m = /^data:(image\/(?:webp|jpeg|png));base64,([\w+/=]+)$/.exec(r.foto || '');
  return m ? new Response(Uint8Array.from(atob(m[2]), (x) => x.charCodeAt(0)), { headers: { ...PARA_WEB, 'content-type': m[1], 'cache-control': 'public, max-age=3600' } }) : new Response('Sin foto', { status: 404, headers: { ...PARA_WEB, 'cache-control': 'public, max-age=60' } });
}
export default {
  async scheduled(e, env) { await volvio(env); },
  async fetch(p, env) {
    if (p.method === 'GET' && new URL(p.url).pathname === '/existencias') return existencias(env);
    const f = p.method === 'GET' && /^\/foto\/([\w-]{3,100})$/.exec(new URL(p.url).pathname); if (f) return fotoWeb(env, f[1]);
    if (p.method !== 'POST' || new URL(p.url).pathname !== '/zernio') return new Response('Bot de Crecea', { status: 404 });
    if (!env.FIRMA) return new Response('Sin activar', { status: 503 });
    const crudo = await p.text(); if (!(await firmado(crudo, p.headers.get('x-zernio-signature') || '', env.FIRMA))) return new Response('Firma no válida', { status: 401 });
    const e = JSON.parse(crudo), m = e.message;
    if (!['message.received', 'message.sent'].includes(e.event) || e.test || m?.platform !== 'whatsapp' || (env.CUENTA && e.account?.id !== env.CUENTA) || e.metadata?.standby) return new Response(null, { status: 200 });
    await obj(env.CHAT, m.conversationId)('mensaje', e); return new Response(null, { status: 200 });
  },
};

export class Tienda {
  constructor(ctx, env) { this.s = ctx.storage; this.env = env; this.estudio = new Estudio(ctx.storage, env); }
  // Los chats pasados se leen en un objeto aparte, «estudio», para no estorbar al que atiende.
  alarm() { return this.estudio.alarm(); }
  async fetch(p) {
    const d = await p.json(); if (new URL(p.url).pathname === '/web') return Response.json(await this.web()); if (new URL(p.url).pathname === '/foto') return Response.json(await this.foto(d.id)); if (new URL(p.url).pathname === '/historias') return Response.json(await this.historias(d)); if (new URL(p.url).pathname === '/saber') return Response.json(await this.saber(d)); if (new URL(p.url).pathname === '/estudio') return Response.json(await this.estudio.orden(d)); if (new URL(p.url).pathname === '/consulta') return Response.json(await this.consulta(d));
    // «sinCupo»: desde cuándo falta. Empieza en 1 porque se publicó con el cupo agotado.
    const e = { encendido: false, humano: 0, duenos: {}, sinCupo: 1, ...(await this.s.get('e')) };
    if (d.humano) e.humano = Math.max(e.humano, d.humano);
    if ('encendido' in d) e.encendido = d.encendido;
    if (d.dueno) e.duenos[d.dueno.conv] = d.dueno;
    // Si se acaba otra vez después de volver, empieza de nuevo.
    if ('sinCupo' in d) { e.sinCupo = d.sinCupo && ((!e.vuelta && e.sinCupo) || d.sinCupo); e.vuelta = null; }
    if (d.vuelta && e.sinCupo) e.vuelta = d.vuelta;
    if (Object.keys(d).length) await this.s.put('e', e);
    return Response.json(e);
  }
  // Lo que los clientes preguntaron y el bot no sabía. Pasadas 23 horas WhatsApp ya no deja contestar.
  async consulta(d) {
    const k = { ultimo: 0, xs: [], ...(await this.s.get('consultas')) }, ahora = Date.now(); k.xs = k.xs.filter((x) => ahora - x.ts < TIEMPOS.guarda).slice(-60); let nueva = null;
    const de = (n) => k.xs.find((x) => x.n === n);
    if (d.nueva) { nueva = k.xs.find((x) => x.clave === d.nueva.clave); if (!nueva) { nueva = { ...d.nueva, n: ++k.ultimo, ts: ahora, ids: [] }; k.xs.push(nueva); } }
    if (d.avisada) de(d.avisada.n)?.ids.push(d.avisada.id || '-');
    if (d.cierra) for (const x of k.xs) if (x.conv === d.cierra && !x.r) x.cerrada = true;
    // Solo uno contesta cada pregunta, aunque respondan dos a la vez. Si no llega a enviarla, a los 15 minutos queda libre.
    let tomada = false; if (d.toma) { const x = de(d.toma.n); tomada = !!x && !x.r && !x.cerrada && (!x.toma || x.toma.clave === d.toma.clave || ahora - x.toma.ts > 15 * MIN); if (tomada) x.toma = { clave: d.toma.clave, ts: x.toma?.clave === d.toma.clave ? x.toma.ts : ahora }; }
    if (d.suelta) delete de(d.suelta)?.toma;
    if (d.hecha && de(d.hecha.n)) de(d.hecha.n).r = d.hecha.r;
    if (Object.keys(d).length) await this.s.put('consultas', k);
    return { xs: k.xs, nueva, tomada, abiertas: k.xs.filter((x) => !x.r && !x.cerrada && ahora - x.ts < 23 * H) };
  }
  // Una sola lectura de Crecea cada 2 minutos para todas las visitas. Si falla, vale la última durante una hora; después la web se queda como estaba.
  web() {
    return this.leyendo ||= (async () => {
      const g = await this.s.get('web'), edad = g ? Date.now() - g.en : Infinity; if (edad < 2 * MIN) return g.r;
      try {
        const n = await crecea(this.env, 'buscar_productos', {}); if (n.error || !n.productos?.length) throw new Error(n.error || 'sin productos');
        if (n.encontrados > n.productos.length) throw new Error('lista incompleta'); const { precios } = await tienda(this.env)('saber'), base = await preciosDe(this.env), r = { productos: n.productos.map((x) => { const c = precios[x.id] ?? suyo(base, x) ?? 0; return { id: x.id, hay: x.quedan > 0, ...paraWeb({ ...x, nombre: NOMBRES[nombreFijo(x.nombre)]?.[0] || x.nombre }), ...(c > 0 && { precio: c / 100 }) }; }) };
        await this.s.put('web', { en: Date.now(), r }); return r;
      } catch (x) { console.error('Web:', x?.message); return edad < H ? g.r : {}; }
    })().finally(() => { this.leyendo = null; });
  }
  async foto(id) {
    if (!(await this.web()).productos?.some((x) => x.id === id && x.hay)) return {};
    const g = (this.fotos ||= new Map()).get(id); if (g && Date.now() - g.en < (g.r.foto ? H : 5 * 6e4)) return g.r;
    const r = await crecea(this.env, 'foto_producto', { producto: id }); const van = r.error ? {} : r; this.fotos.set(id, { en: Date.now(), r: van }); return van;
  }
  // De qué producto es cada historia: { clave, ps, ts }. Sin clave, solo se sabe que está puesta hoy.
  async historias(d) {
    const ahora = Date.now(); let xs = ((await this.s.get('historias')) || []).filter((x) => ahora - x.ts < 2 * DURA); const igual = (a, b) => a.length === b.length && a.every((n) => b.includes(n));
    if (d.quita) xs = [];
    if (d.nueva) { const { clave, ps } = d.nueva; xs = xs.filter((x) => (clave && x.clave === clave ? false : !igual(x.ps, ps) || (x.clave && x.clave !== clave && clave) || (x.clave && !clave))); xs = [...xs, { clave: clave || null, ps, ts: ahora }].slice(-300); }
    if (d.quita || d.nueva) await this.s.put('historias', xs);
    // `en`: cuándo escribió el cliente. Las de hoy son las que ya estaban anotadas entonces.
    const en = d.en || ahora; return { xs, hoy: [...new Set(xs.filter((x) => x.ts <= en + S && en - x.ts < DURA).flatMap((x) => x.ps))] };
  }
  // Lo que le enseñan los dueños. Repetir la misma nota no la duplica.
  async saber(d) {
    const k = { notas: [], precios: {}, ultimo: 0, ...(await this.s.get('saber')) }; let mas = {};
    if (d.precio) k.precios[d.precio.id] = d.precio.c;
    if (d.olvida) k.notas = k.notas.filter((x) => x.n !== d.olvida);
    if (d.nota) { const ya = k.notas.find((x) => x.t === d.nota); if (ya) mas = { numero: ya.n }; else if (k.notas.length >= NOTAS) mas = { lleno: true }; else { k.notas.push({ n: ++k.ultimo, t: d.nota }); mas = { numero: k.ultimo }; } }
    if (Object.keys(d).length) await this.s.put('saber', k);
    return { ...k, ...mas };
  }
}

export class Chat {
  constructor(ctx, env) { this.s = ctx.storage; this.env = env; }
  async fetch(p) { const d = await p.json(); await (new URL(p.url).pathname === '/anota' ? this.anota(d.t, d.id) : this.entra(d)); return Response.json({}); }

  async entra(e) {
    const m = e.message, ts = Date.parse(m.sentAt), ahora = Date.now(), sale = m.direction === 'outgoing'; if (!(ahora - ts < (sale ? TIEMPOS.chat : TIEMPOS.viejo))) return;
    const humano = sale && (m.source === 'whatsapp_business_app' || m.sentVia === 'human'); if (sale && !humano) return;
    const tel = cifras(sale ? e.conversation?.participantId : m.sender.phoneNumber || m.sender.id), dueno = esDueno(this.env, tel);
    // Que alguien de la tienda escriba en cualquier chat calla al bot en todos.
    const t = await tienda(this.env)('estado', humano ? { humano: ts } : dueno ? { dueno: { conv: m.conversationId, cuenta: e.account.id, tel, ts } } : {});
    const vistos = (await this.s.get('vistos')) || []; if (vistos.includes(m.platformMessageId)) return; await this.s.put('vistos', [...vistos, m.platformMessageId].slice(-400));
    // Si el número dejó de ser (o pasó a ser) de un dueño, no arrastra nada de lo anterior.
    if (((await this.s.get('conv')) || { dueno }).dueno !== dueno) await this.olvida();
    if (sale && !dueno) await this.s.put({ humano: Math.max((await this.s.get('humano')) || 0, ts), pend: [], salida: null });
    // Si alguien de la tienda ya lo atiende, su pregunta no hace falta contestarla por aquí.
    if (humano && !dueno) await tienda(this.env)('consulta', { cierra: m.conversationId });
    // Apagado no se guarda lo que escriben los clientes; solo que alguien de la tienda los atendió.
    if (!dueno && !t.encendido) return this.s.setAlarm(ahora + TIEMPOS.guarda);
    const tipo = m.attachments?.[0]?.type, texto = [m.text?.trim().slice(0, 1500), tipo && (SOLO[tipo] || SOLO.file), e.metadata?.referredProduct && '[pregunta por un producto del catálogo que no puedes ver: pregunta cuál es]'].filter(Boolean).join(' ') || '[mensaje sin texto]';
    // Si responde a algo, su código: puede ser una historia de la tienda.
    const hist = sale ? null : claveCita(e.metadata?.quotedMessageId);
    const charla = [...((await this.s.get('charla')) || []), { id: m.platformMessageId, de: sale ? 'tienda' : 'cliente', t: texto, ts, ...(hist && { hist }), ...(hist && e.metadata.quotedMessage && { citado: true }) }]; await this.s.put('charla', charla.slice(-24));
    if (sale && dueno) return;
    const pend = (await this.s.get('pend')) || []; if (!sale && (dueno || ahora - ((await this.s.get('humano')) || 0) > TIEMPOS.chat)) pend.push({ id: m.platformMessageId, ts: ahora, m: ts, t: texto, ...(hist && { hist }), ...(tipo === 'audio' && m.attachments[0].url && { audio: m.attachments[0].url }), ...(dueno && e.metadata?.quotedMessageId && { cita: [e.metadata.quotedMessageId, e.metadata.quotedMessage?.platformMessageId].filter(Boolean), ajena: !e.metadata.quotedMessage }) });
    await this.s.put({ pend, conv: { id: m.conversationId, cuenta: e.account.id, nombre: m.sender?.name && !sale ? m.sender.name : e.conversation?.participantName || '', tel, dueno } });
    // Probando como cliente espera lo mismo que con uno de verdad.
    const rapido = dueno && (pend.some((x) => esOrden(x.t)) || !(ahora - ((await this.s.get('modo')) || 0) < TIEMPOS.modo));
    // Un dueño que va respondiendo a varias historias: se espera a que termine para confirmarlas todas en un solo mensaje.
    if (rapido && pend.length && pend.every((x) => x.ajena) && !(await tienda(this.env)('consulta')).xs.some((y) => y.ids.some((i) => pend.some((x) => x.cita.includes(i))))) return this.s.setAlarm(Math.min(ahora + TIEMPOS.historias, pend[0].ts + 10 * TIEMPOS.historias));
    await this.s.setAlarm(!pend.length ? ahora + TIEMPOS.guarda : rapido ? ahora + S : Math.min(ahora + TIEMPOS.junta, pend[0].ts + 5 * TIEMPOS.junta));
  }

  async alarm() {
    const pend = (await this.s.get('pend')) || [], conv = await this.s.get('conv');
    if (!pend.length || !conv) { const u = ((await this.s.get('charla')) || []).at(-1)?.ts || 0; return Date.now() - u >= TIEMPOS.guarda - MIN ? this.s.deleteAll() : this.s.setAlarm(u + TIEMPOS.guarda); }
    if (conv.dueno && !esDueno(this.env, conv.tel)) return this.olvida();
    try { await (conv.dueno ? this.alDueno(conv, pend) : this.alCliente(conv, pend)); }
    catch (x) {
      if (SIN_CUPO.test(x?.message)) try { return await this.sinCupo(conv, pend); } catch (y) { x = y; }
      console.error(x?.message); const n = ((await this.s.get('intentos')) || 0) + 1;
      if (n < 4) { await this.s.put('intentos', n); return this.s.setAlarm(Date.now() + n * MIN); }
      // A un dueño se le atiende mensaje por mensaje: se descarta solo el que falló.
      await this.quita(conv.dueno ? (await this.s.get('salida'))?.van || pend.slice(0, 1) : (await this.s.get('salida'))?.para || pend); if (!conv.dueno) await this.avisa(conv, 'No pude contestarle').catch(() => {});
    }
  }
  olvida() { return this.s.delete(['charla', 'pend', 'salida', 'propuesta', 'ensayo', 'corte', 'intentos', 'conv', 'modo', 'dictado']); }
  // Quita solo lo atendido: si llegó algo nuevo mientras tanto, sigue pendiente.
  async quita(hechos) {
    const quedan = ((await this.s.get('pend')) || []).filter((x) => !hechos.some((h) => h.id === x.id)); await this.s.put('pend', quedan); await this.s.delete(['salida', 'intentos']);
    await this.s.setAlarm(Date.now() + (quedan.length ? S : TIEMPOS.guarda));
  }
  // Cambia cada nota de voz por lo que dice, justo antes de contestar: lo que no se va a atender no se escucha.
  async oye(conv, pend) {
    const voces = pend.filter((x) => x.audio); if (!voces.length) return pend;
    const n = await this.crecea('buscar_productos', {}).catch(() => ({})), nombres = (n.productos || []).filter((p) => p.quedan > 0).map((p) => p.nombre), dicho = new Map();
    await Promise.all(voces.map(async (x) => {
      try { dicho.set(x.id, await escucha(this.env, x.audio, conv.cuenta, nombres)); }
      catch (e) { console.error(e?.message); if (((await this.s.get('intentos')) || 0) < 2) throw e; dicho.set(x.id, null); }
    }));
    const cambia = (x) => { if (!dicho.has(x.id)) return x; const { audio, ...r } = x, t = dicho.get(x.id); return t ? { ...r, t: r.t.replace(VOZ, () => t), ...(audio && { voz: t }) } : r; };
    await this.s.put({ pend: ((await this.s.get('pend')) || []).map(cambia), charla: ((await this.s.get('charla')) || []).map(cambia) }); return pend.map(cambia);
  }
  // Con la misma clave, Zernio no repite lo que ya salió. Una foto que no se puede enviar no estropea la respuesta.
  async envia(conv, sal) {
    await this.dice(conv.id, conv.cuenta, sal.texto, sal.clave); let salen = 0;
    for (const [i, f] of (sal.fotos || []).entries()) {
      try { await this.zernio(`${conv.id}/messages`, { accountId: conv.cuenta, attachmentUrl: f.url, attachmentType: f.tipo, ...(f.pie && { message: f.pie }) }, `${sal.clave}-${i}`); salen++; }
      catch (x) { if (!/^Zernio 4(?!09|29)/.test(x?.message)) throw x; console.error(x.message); }
    }
    // WhatsApp las rechazó todas: que no se quede esperándolas.
    const falta = sal.fotos?.length && !salen ? `No me dejó enviarte la foto. La puedes ver en la web: ${this.env.WEB}` : ''; if (falta) await this.dice(conv.id, conv.cuenta, falta, `${sal.clave}-web`);
    await this.anota(falta ? `${sal.texto}\n${falta}` : anotadas(sal.fotos, sal.texto), sal.clave);
  }
  async anota(t, id = crypto.randomUUID()) { const antes = (await this.s.get('charla')) || []; if (!antes.some((x) => x.id === id)) await this.s.put('charla', [...antes, { id, de: 'tienda', t, ts: Date.now() }].slice(-24)); }

  async alCliente(conv, pend) {
    const t = await tienda(this.env)('estado'); if (!t.encendido) return this.quita(pend);
    const libre = t.humano + TIEMPOS.dentro; if (libre > Date.now()) return this.s.setAlarm(libre + S);
    const dia = Math.floor(Date.now() / 864e5), h = (await this.s.get('hoy')) || {}, n = h.dia === dia ? h.n : 0; if (n >= TOPE_DIA) return this.quita(pend);
    // Un envío que ya se intentó se repite igual, con su misma clave: pudo haber llegado. Si no se intentó y el cliente siguió escribiendo, se piensa otra vez.
    let sal = await this.s.get('salida'); if (sal && !sal.intentada && !mismos(sal.para, pend)) sal = null;
    const ya = noche(this.env); if (ya && !sal?.intentada) return this.deNoche(conv, pend, ya);
    if (!sal) {
      pend = await this.oye(conv, pend); const saber = await this.saber(), [d, ps] = await this.catalogo(saber), { abiertas } = await tienda(this.env)('consulta'), [charla, HISTORIAS] = await this.conHistorias(await this.s.get('charla'));
      const r = await atiende(this.env.AI, { ...d, HISTORIAS, PEND: pend.map((x) => x.id), ANOCHE: pend.some((x) => noche(this.env, x.ts)), PREGUNTADO: abiertas.filter((x) => x.conv === conv.id).map((x) => x.q) }, ps, charla.slice(-Math.max(16, pend.length + 4)), saber.notas.map((x) => x.t));
      // Mientras pensaba pudo escribir el cliente o alguien de la tienda: entonces esto ya no vale.
      if (!mismos((await this.s.get('pend')) || [], pend)) return;
      sal = { ...r, clave: crypto.randomUUID(), para: pend }; await this.s.put('salida', sal);
    }
    if (sal.texto) {
      if (!sal.persona) await this.zernio(`${conv.id}/typing`, { accountId: conv.cuenta }).catch(() => {});
      await new Promise((ok) => setTimeout(ok, this.env.SIN_PAUSA ? 0 : Math.min(1500 + sal.texto.length * 25, 6000)));
      const y = await tienda(this.env)('estado'), z = await this.s.get('salida'); if (z?.clave !== sal.clave || (!sal.intentada && !mismos((await this.s.get('pend')) || [], pend))) return;
      // Pudo hacerse de noche mientras pensaba.
      if (!y.encendido || y.humano + TIEMPOS.dentro > Date.now() || (!sal.intentada && noche(this.env))) return this.s.setAlarm(Date.now() + S);
      await this.s.put('salida', { ...sal, intentada: true });
      await this.envia(conv, sal); await this.s.put('hoy', { dia, n: n + 1 });
    }
    // La pregunta queda guardada antes de dar el mensaje por atendido: si falla, se reintenta.
    if (sal.consulta) await this.pregunta(conv, sal);
    await this.quita(sal.para); if (sal.persona && !sal.consulta) await this.avisa(conv, 'Te necesita').catch((x) => console.error(x?.message));
  }

  // Sin cupo de IA no se queda callado: lo dice, avisa a la tienda y contesta lo pendiente cuando vuelve.
  async sinCupo(conv, pend) {
    await tienda(this.env)('estado', { sinCupo: Date.now() });
    const hoy = ((await this.s.get('pend')) || []).filter((x) => pend.some((y) => y.id === x.id)); if (!hoy.length) return;
    if (conv.dueno) {
      await this.zernio(`${conv.id}/messages`, { accountId: conv.cuenta, message: 'Se acabó el cupo gratis de IA, así que este mensaje no lo pude procesar y no anoté nada. Puede tardar hasta 24 horas en volver. Cuando vuelva te aviso por aquí y me lo escribes otra vez.' }, `cupo-${hoy[0].id}`);
      // Una orden que venga detrás no usa la IA: se atiende aparte.
      const o = hoy.findIndex((x) => esOrden(x.t)); return this.quita(o > 0 ? hoy.slice(0, o) : hoy);
    }
    const t = await tienda(this.env)('estado'); if (!t.encendido || t.humano + TIEMPOS.dentro > Date.now() || noche(this.env)) return this.s.setAlarm(Date.now() + S);
    // El texto y el aviso van por separado: si uno falla se repite solo ese, y lo que escribió el cliente sigue pendiente pase lo que pase.
    const c = await this.s.get('cupo'), va = c?.id === hoy[0].id ? c : { id: hoy[0].id, n: 0 };
    if (!va.dicho) try { await this.zernio(`${conv.id}/messages`, { accountId: conv.cuenta, message: ESPERA }, `cupo-${va.id}`); va.dicho = true; } catch (x) { console.error(x?.message); }
    if (!va.avisado) va.avisado = !!(await this.aUno(t.duenos, `Se acabó el cupo gratis de IA y no pude contestarle a ${conv.nombre || 'un cliente'}${conv.tel ? ` (+${conv.tel})` : ''}\n«${hoy.map((x) => x.t).join(' ').slice(0, 300)}»\n\n${va.dicho ? 'Le pedí que espere un momento. ' : ''}Contéstale tú si puedes: el cupo puede tardar hasta 24 horas en volver. Cuando vuelva, si nadie le ha contestado, lo hago yo.`, `cupo-${va.id}`));
    const otra = !(va.dicho && va.avisado) && ++va.n < 4; await this.s.put('cupo', va); await this.s.delete('intentos');
    // Mientras avisaba pudo llegar otro mensaje o contestar alguien de la tienda, que ya dejaron puesta su alarma.
    if (mismos((await this.s.get('pend')) || [], hoy)) await this.s.setAlarm(Date.now() + (otra ? va.n * MIN : H / 2 + Math.floor(Math.random() * 5 * MIN)));
  }

  // Una vez por noche le dice al cliente que está fuera de horario y se lo cuenta a la tienda. Lo que escribió queda pendiente hasta que abra.
  async deNoche(conv, pend, { id, abre }) {
    // Sin cupo, la nota de voz se escucha al abrir.
    try { pend = await this.oye(conv, pend); } catch (x) { if (!SIN_CUPO.test(x?.message)) throw x; } await this.s.delete(['salida', 'intentos']);
    // Mientras escuchaba un audio pudo contestar alguien de la tienda o llegar otro mensaje.
    if (!mismos((await this.s.get('pend')) || [], pend)) return;
    // No todos a la vez: cada chat, en algún momento de los primeros cinco minutos.
    await this.s.setAlarm(abre + Math.floor(Math.random() * 5 * MIN)); if ((await this.s.get('noche')) === id) return;
    // Si por esto mismo ya se le pidió esperar y la tienda ya lo sabe, no se repite.
    const c = await this.s.get('cupo'); if (c?.id === pend[0].id && c.dicho && c.avisado) return;
    let sale = true; try { await this.zernio(`${conv.id}/messages`, { accountId: conv.cuenta, message: FUERA }, `noche-${id}-${conv.id}`); } catch (x) {
      console.error(x?.message); const n = ((await this.s.get('fallos')) || 0) + 1; await this.s.put('fallos', n); if (n < 4) return this.s.setAlarm(Date.now() + n * MIN);
      sale = false;
    }
    await this.s.put('noche', id); await this.s.delete('fallos'); if (sale) await this.anota(FUERA, `noche-${id}`);
    const { duenos } = await tienda(this.env)('estado'), hora = new Date(abre - 4 * H).getUTCHours();
    await this.aUno(duenos, `Escribió fuera de horario: ${conv.nombre || 'un cliente'}${conv.tel ? ` (+${conv.tel})` : ''}\n«${pend.map((x) => x.t).join(' ').slice(0, 300)}»\n\n${sale ? 'Le dije que le responderemos pronto. ' : ''}Si a las ${hora}:00 nadie le ha contestado, le contesto yo.`, `noche-${id}-${conv.id}`);
  }
  // Escribe al primer número de DUENOS y, si WhatsApp no deja, al siguiente. Solo se puede a quien escribió en las últimas 24 horas.
  async aUno(duenos, message, clave) {
    const van = (this.env.DUENOS || '').split(',').map(cifras).flatMap((tel) => Object.values(duenos).filter((d) => d.tel === tel && Date.now() - d.ts < 23 * H));
    for (const d of van) try { return (await this.zernio(`${d.conv}/messages`, { accountId: d.cuenta, message }, `${clave}-${d.tel}`)) || {}; } catch (e) { console.error(e?.message); }
    return null;
  }

  // A cada mensaje que responde a una historia conocida le pone de qué producto es. Devuelve también las de hoy.
  async conHistorias(charla) { const en = charla.filter((x) => x.de === 'cliente').at(-1)?.ts, { xs, hoy } = await obj(this.env.TIENDA, 'tienda')('historias', { en }); return [charla.map((x) => { const h = x.hist && xs.find((y) => y.clave === x.hist && x.ts - y.ts < DURA); return h ? { ...x, historia: h.ps } : x; }), hoy]; }
  // «historia …»: guarda de qué producto es la historia. Null si habla de otra cosa.
  async deHistoria(p, texto, orden) {
    const pide = obj(this.env.TIENDA, 'tienda'), suya = claveCita(p.cita?.[0]), clave = /^\s*(?:las\s+)?(?:historias|estados)\b/i.test(texto) && /[,;\n]|\s[ye]\s/i.test(texto) ? null : suya;
    if (/^(?:quita|quitar|borra|borrar|olvida|elimina|eliminar) (?:las |la |todas las )?historias?(?: de hoy)?$/.test(orden)) { await pide('historias', { quita: true }); return { texto: 'Listo, ya no tengo ninguna historia anotada.', conserva: true }; }
    if (/^(?:las |mis )?historias?(?: de hoy)?$/.test(orden)) {
      if (clave) return { texto: 'Dime de qué producto es esa historia. Respóndele otra vez con, por ejemplo: «historia T900 Ultra».', conserva: true };
      const { hoy } = await pide('historias'); return { texto: hoy.length ? `Historias de hoy:\n${hoy.map((x) => `• ${x}`).join('\n')}\n\nPara quitarlas: «quitar historias».` : 'No tengo ninguna historia anotada hoy. Escríbeme las que publiques, por ejemplo: «historias: T900 Ultra, S88».', conserva: true };
    }
    const m = HISTORIA.exec(texto) || (suya && p.ajena ? [texto, texto] : null); if (!m || (DE_ESTADO.test(texto) && !clave)) return null;
    // Respondiendo a la historia basta el nombre («T900 Ultra»): si no es justo el de un producto, habla de otra cosa.
    const suelto = m[0] === m[1];
    if (p.voz && !suelto) return { texto: 'La historia escríbemela, por favor, para no confundir el modelo. Por ejemplo: «historia T900 Ultra».', conserva: true };
    const { van, dudas } = deHistoria((await this.catalogo(await this.saber()))[1], m[1]); if (suelto && (dudas.length || !van.length)) return null;
    const duda = dudas.map(({ t, ns }) => (ns.length ? `«${t}» puede ser:\n${ns.slice(0, 8).map((x) => `• ${x}`).join('\n')}` : `No encuentro «${t}» en Crecea.`)).join('\n\n');
    // En una lista suelta, las que sí entendió quedan anotadas.
    if (!van.length || (dudas.length && clave)) return { texto: `No anoté la historia. ${duda}\n\nEscríbemela otra vez con el nombre completo${clave ? ', respondiendo a la historia' : ''}.`, conserva: true };
    // Sueltas, cada producto es de una historia distinta; respondiendo, son todos de esa.
    if (clave) await pide('historias', { nueva: { clave, ps: van } }); else for (const x of van) await pide('historias', { nueva: { ps: [x] } });
    const lista = van.map((x) => `• ${x}`).join('\n'), { hoy } = await pide('historias');
    return { texto: clave ? `Historia anotada:\n${lista}\n\nDurante 24 horas, a quien responda a esa historia preguntando el precio se lo doy directo.` : `Historias de hoy anotadas:\n${lista}\n\nDurante 24 horas, a quien pregunte solo «precio» le doy ${hoy.length > 1 ? `los precios de las ${hoy.length} historias de hoy` : 'ese precio'}.${duda ? `\n\nEstas no las anoté:\n\n${duda}\n\nMándamelas otra vez con el nombre completo: «historias: …», y las sumo.` : ''}`, conserva: true, ...(clave && { anotada: van }) };
  }
  // Contesta como a un cliente, sin enviarle nada a nadie más.
  async ensaya(texto, hist) {
    const antes = ((await this.s.get('ensayo')) || []).filter((x) => Date.now() - x.ts < H / 2), ens = [...antes, { de: 'cliente', t: texto || 'Hola', ts: Date.now(), ...(hist && { hist }) }], saber = await this.saber(), [d, ps] = await this.catalogo(saber), [charla, HISTORIAS] = await this.conHistorias(ens), a = await atiende(this.env.AI, { ...d, HISTORIAS }, ps, charla, saber.notas.map((x) => x.t));
    await this.s.put('ensayo', [...ens, { de: 'tienda', t: anotadas(a.fotos, a.texto || '(no contesto)'), ts: Date.now() }].slice(-16)); return { fotos: a.fotos, texto: `${a.texto || '(Aquí no contestaría nada.)'}${a.consulta ? `\n\n(Aquí les preguntaría a ustedes: «${a.consulta}»)` : a.falta ? `\n\n(No tengo guardados los datos ${a.falta}. Escribe /admin y enséñamelos: «${/Binance/.test(a.falta) ? 'Aprende: Binance, correo…, alias…' : 'Aprende: pago móvil, teléfono…, cédula…, banco…'}».)` : a.persona ? '\n\n(Aquí les avisaría para que lo atiendan.)' : ''}` };
  }
  async alDueno(conv, pend) {
    const cola = pend, modo = (await this.s.get('modo')) || 0, cliente = pend[0].ts - modo < TIEMPOS.modo; if (!(await this.s.get('salida'))) pend = await this.oye(conv, cliente ? pend : pend.slice(0, 1));
    const p = pend[0], fin = pend.findIndex((x) => esOrden(x.t)),
      // Como cliente, los mensajes seguidos se contestan juntos.
      van = cliente && fin !== 0 ? pend.slice(0, fin < 0 ? pend.length : fin) : [p], hilo = [...((await this.s.get('charla')) || []).filter((x) => x.id !== p.id && x.ts <= p.m), { id: p.id, de: 'cliente', t: p.t, ts: p.m }];
    let sal = await this.s.get('salida');
    if (!sal) {
      // Un precio dictado se guarda cuando lo confirma por escrito: entonces vale como si lo hubiera escrito.
      const dictado = await this.s.get('dictado'), acepta = /^\s*s[ií]\W*$/i.test(p.t), repite = dictado && !p.voz && acepta && p.m >= Math.floor(dictado.vista / S) * S + S ? dictado.t : null; 
      if (repite) hilo.splice(0, hilo.length, { id: p.id, de: 'cliente', t: repite, ts: p.m });
      const texto = repite || p.t, orden = plano(texto).replace(/[^\p{L}\p{N} ]/gu, '').trim(), guardada = await this.s.get('propuesta'),
        // WhatsApp da la hora en segundos: un «sí» solo vale si se escribió después de recibir el resumen.
        prop = guardada && p.m >= Math.floor(guardada.vista / S) * S + S ? guardada.codigo : null, prueba = /^prueba\b[\s:,.-]*/i.exec(texto), pasa = MODO.exec(texto)?.[1].toLowerCase();
      let r;
      if (pasa === 'cliente') {
        if (guardada) r = { texto: `Antes dime si ${guardada.anula ? 'anulo' : 'guardo'} la venta que quedó pendiente: SÍ o NO. Después escribe /cliente.`, conserva: true };
        else { await this.s.delete('ensayo'); await this.s.put('modo', Date.now()); r = { texto: 'Modo cliente: desde ahora te contesto como a un cliente, aunque los clientes estén apagados. Aquí no anoto ventas ni aprendo nada.\n\nPara volver, escribe /admin.', cierra: true }; }
      } else if (pasa) { await this.s.delete(['modo', 'ensayo']); r = { texto: `${cliente ? 'Modo administrador: ya puedes anotar ventas, ver el inventario y enseñarme.' : 'Ya estás en modo administrador.'}`, conserva: !cliente, cierra: cliente }; }
      else if (/^(encender|prender|activar) clientes$/.test(orden)) { await tienda(this.env)('estado', { encendido: true }); r = { texto: 'Clientes encendido: desde ahora contesto yo. Si alguien de ustedes escribe desde el teléfono, me aparto.', conserva: true }; }
      else if (/^(apagar|desactivar|pausar) clientes$/.test(orden)) { await tienda(this.env)('estado', { encendido: false }); r = { texto: 'Clientes apagado: no contesto a nadie. Tus ventas las sigo anotando.', conserva: true }; }
      else if (cliente && /^[\s>«»"“”*]*(?:(?:aprende|apr[eé]ndete)\s*[:,]|historias?\s*:)/i.test(texto)) r = { texto: 'Eso no lo guardé: estás en modo cliente y aquí no aprendo nada.\n\nEscribe /admin y mándamelo otra vez.', cierra: true };
      else if (cliente) { const t = await this.ensaya(van.map((x) => x.t).join('\n'), van.findLast((x) => x.hist)?.hist); await this.s.put('modo', Date.now()); r = { ...t, cierra: true }; }
      else if (p.t === VOZ) r = { texto: 'No pude entender esa nota de voz. ¿Me lo escribes o la grabas otra vez?', conserva: true };
      else if ((r = await deEstudio((d) => obj(this.env.TIENDA, 'estudio')('estudio', d), (d) => obj(this.env.TIENDA, 'tienda')('saber', d), { conv: conv.id, cuenta: conv.cuenta, clave: p.id }, texto, orden))) { /* Hablaba de los chats pasados o de sus propuestas. */ }
      else if ((r = await this.deConsulta(p, texto, orden))) { /* Era la respuesta a una pregunta de un cliente. */ }
      else if ((r = await this.deHistoria(p, texto, orden))) {
        // Las que vienen detrás van en la misma confirmación.
        const { xs } = await tienda(this.env)('consulta'), rs = [r];
        for (const x of cola.slice(1)) {
          if (!r.anotada || x.audio || !x.ajena || esOrden(x.t) || xs.some((y) => y.ids.some((i) => x.cita.includes(i)))) break;
          const otra = await this.deHistoria(x, x.t, plano(x.t).replace(/[^\p{L}\p{N} ]/gu, '').trim()); if (!otra) break; rs.push(otra); van.push(x);
        }
        if (rs.length > 1) { const si = rs.flatMap((x) => x.anotada || []); r = { conserva: true, texto: [`Historias anotadas (${rs.filter((x) => x.anotada).length}):\n${si.map((x) => `• ${x}`).join('\n')}`, ...rs.filter((x) => !x.anotada).map((x) => x.texto), 'Durante 24 horas, a quien responda a esas historias preguntando el precio se lo doy directo.'].join('\n\n') }; }
      }
      else if (guardada && p.voz && acepta) r = { texto: `Para ${guardada.anula ? 'anular' : 'guardar'} la venta necesito que me lo escribas: SÍ.`, conserva: true };
      else if (dictado && acepta && !repite) r = { texto: 'Por seguridad, eso confírmalo por escrito. Mándamelo otra vez y después escribe SÍ.', conserva: true };
      else if (guardada && !prop) r = { texto: `Ese mensaje me llegó antes de que vieras el resumen. Revísalo y dime si ${guardada.anula ? 'anulo' : 'guardo'} la venta: SÍ o NO.`, conserva: true };
      else if (orden === 'estado') { const t = await tienda(this.env)('estado'); r = { texto: `Clientes: ${t.encendido ? 'encendido' : 'apagado'}.${t.humano + TIEMPOS.dentro > Date.now() ? ' Ahora mismo callado porque alguien de ustedes escribió hace poco.' : ''}`, propuesta: prop }; }
      else if (prueba) r = { ...(await this.ensaya(texto.slice(prueba[0].length))), propuesta: prop };
      else {
        // El hilo empieza de nuevo después de guardar o descartar, para no mezclar ventas.
        const desde = (await this.s.get('corte')) || 0; r = await atiendeDueno(this.env.AI, (n, a) => this.crecea(n, aCrecea(n, a)), hilo.filter((x) => x.ts >= desde || x.id === p.id).slice(-10), prop, Object.assign(await this.saber(), { abiertas: (await tienda(this.env)('consulta')).abiertas, anula: guardada?.anula, dictado: !!p.voz }));
        // Lo recién enseñado se prueba sin las respuestas de antes.
        if (r.ensenado) await this.s.delete('ensayo');
      }
      if (modo && !cliente && !pasa) { await this.s.delete(['modo', 'ensayo']); r.texto = `(Pasó un rato sin mensajes, así que volviste a modo administrador.)\n\n${r.texto}`; }
      if (cliente && INTERRUPTOR.test(texto)) await this.s.put('modo', Date.now());
      // Lo escuchado se enseña, para que se vea si entendió mal.
      if (!cliente && p.voz) r.texto = `Escuché: «${p.voz}»\n\n${r.texto}`;
      // Las preguntas que no se pudieron avisar a tiempo van después de la siguiente respuesta, cada una en su mensaje para poder deslizarla.
      const tarde = cliente || pasa ? [] : (await tienda(this.env)('consulta')).abiertas.filter((x) => !x.ids.length && x.n !== r.cliente?.n);
      if (tarde.length) r.tarde = tarde.slice(0, 5);
      sal = { ...r, van, clave: crypto.randomUUID() }; // Lo dictado se da por usado a la vez que se guarda la respuesta: si algo falla antes, el «sí» no puede acabar confirmando otra cosa.
      await this.s.put({ salida: sal, dictado: null, ...(r.cierra && { corte: Date.now() }) });
      // La propuesta nueva no se puede confirmar hasta que su resumen se haya entregado.
      if (!r.conserva && r.propuesta !== guardada?.codigo) await this.s.delete('propuesta');
    }
    if (sal.cliente) {
      const x = sal.cliente, quien = x.nombre || 'el cliente', { tomada } = await tienda(this.env)('consulta', { toma: { n: x.n, clave: sal.clave } });
      if (!tomada) sal.texto = `Alguien de la tienda ya le contestó a ${quien}, así que no envié la tuya.`;
      else try {
        await this.dice(x.conv, x.cuenta, x.texto, `r-${sal.clave}`);
        await obj(this.env.CHAT, x.conv)('anota', { t: x.texto, id: `r-${sal.clave}` }); await tienda(this.env)('consulta', { hecha: { n: x.n, r: x.r } });
        sal.texto = `${sal.texto}Listo, le respondí a ${quien}:\n«${x.texto}»\n\nPara que lo recuerde con otros clientes, escribe «aprende ${x.n}».`;
      } catch (e) { if (!/^Zernio 4(?!09|29)/.test(e?.message)) throw e; console.error(e.message); await tienda(this.env)('consulta', { suelta: x.n }); sal.texto = `${sal.texto}WhatsApp no me dejó responderle a ${quien}. Escríbele tú desde el teléfono de la tienda.`; }
      delete sal.cliente; await this.s.put('salida', sal);
    }
    await this.envia(conv, sal); if (sal.propuestas?.length) await obj(this.env.TIENDA, 'estudio')('estudio', { vistas: sal.propuestas, de: conv.id });
    for (const x of sal.tarde || []) try { const r = await this.zernio(`${conv.id}/messages`, { accountId: conv.cuenta, message: pregunta(x) }, `q-${x.clave}-${conv.tel}`); await tienda(this.env)('consulta', { avisada: { n: x.n, id: r?.data?.messageId } }); } catch (e) { console.error(e?.message); }
    if (sal.propuesta && (await this.s.get('propuesta'))?.codigo !== sal.propuesta) await this.s.put('propuesta', { codigo: sal.propuesta, vista: Date.now(), anula: !!sal.anula });
    if (sal.dictado) await this.s.put('dictado', { t: sal.dictado, vista: Date.now() });
    await this.quita(sal.van || [p]);
  }

  // Le pregunta a la tienda lo que no sabe: primero al primer número de DUENOS y, si no se puede, al siguiente.
  async pregunta(conv, sal) {
    const { nueva: x } = await tienda(this.env)('consulta', { nueva: { clave: sal.clave, conv: conv.id, cuenta: conv.cuenta, nombre: conv.nombre, tel: conv.tel, q: sal.consulta, dijo: sal.para.map((y) => y.t).join(' ').slice(0, 300) } }); if (x.ids.length) return;
    const { duenos } = await tienda(this.env)('estado'), r = await this.aUno(duenos, pregunta(x), `q-${sal.clave}`); if (r) await tienda(this.env)('consulta', { avisada: { n: x.n, id: r.data?.messageId } });
  }
  // Si el dueño contesta la pregunta de un cliente, la prepara para enviarla. Devuelve null si habla de otra cosa.
  async deConsulta(p, texto, orden) {
    const dicho = RESPONDE.exec(texto), guarda = /^aprende(?:te|la)?(?: la)? (\d+)$/.exec(orden), lista = /^(preguntas|pendientes|preguntas pendientes)$/.test(orden); if (!dicho && !guarda && !lista && !p.cita) return null;
    const { xs, abiertas } = await tienda(this.env)('consulta');
    if (lista) return { texto: abiertas.length ? `Faltan por contestar:\n${abiertas.slice(-15).map((x) => `${x.n}. ${x.nombre || 'Cliente'}: «${x.q}»`).join('\n')}\n\nEscribe, por ejemplo: «responde ${abiertas[0].n}: …».` : 'No hay preguntas de clientes por contestar.', conserva: true };
    if (guarda) {
      const x = xs.find((y) => y.n === +guarda[1]); if (!x?.r) return { texto: `No tengo una respuesta tuya con el número ${guarda[1]}.`, conserva: true };
      const t = `Si preguntan «${x.q}», la respuesta es: ${x.r}`.slice(0, 400), r = await obj(this.env.TIENDA, 'tienda')('saber', { nota: t });
      return { texto: r.lleno ? `Ya tengo ${r.notas.length} cosas aprendidas, que es el máximo. Escribe «lo aprendido» y quita alguna.` : `Aprendido (n.º ${r.numero}): «${t}».\n\nSi no quedó bien: «olvida ${r.numero}».`, conserva: true };
    }
    const x = dicho ? xs.find((y) => y.n === +dicho[1]) : xs.find((y) => y.ids.some((i) => p.cita.includes(i))); if (!x) return dicho ? { texto: `No tengo ninguna pregunta con el número ${dicho[1]}. Escribe «preguntas» para ver las que faltan.`, conserva: true } : null;
    if (!abiertas.some((y) => y.n === x.n)) return { texto: x.r ? `Esa ya se la respondí a ${x.nombre || 'ese cliente'}: «${x.r}».` : x.cerrada ? `Alguien de la tienda ya atendió a ${x.nombre || 'ese cliente'} en su chat, así que no le envié nada.` : `Pasó casi un día desde que ${x.nombre || 'ese cliente'} preguntó y WhatsApp ya no me deja escribirle. Hazlo desde el teléfono de la tienda.`, conserva: true };
    const a = (dicho ? dicho[2] : texto).trim(), quien = x.nombre || 'el cliente'; if (/^\[[^\]]*\]$/.test(a)) return { texto: `Solo puedo pasarle texto a ${quien}. Escríbeme la respuesta.`, conserva: true };
    // Un audio puede entenderse mal: antes de que le llegue al cliente, lo confirma por escrito.
    if (p.voz) return { texto: `¿Se lo digo así a ${quien}? Preguntó: «${x.q}»\n\nEscribe SÍ y se lo envío.`, conserva: true, dictado: `responde ${x.n}: ${a}` };
    return { texto: '', conserva: true, cliente: { n: x.n, conv: x.conv, cuenta: x.cuenta, nombre: x.nombre, r: a, texto: await transmite(this.env.AI, this.env.NOMBRE, x.q, a) } };
  }

  // WhatsApp solo deja escribir a quien escribió en las últimas 24 horas: avisa a los dueños que lo hicieron.
  async avisa(conv, motivo) {
    if (Date.now() - ((await this.s.get('aviso')) || 0) < 2 * H) return;
    const { duenos } = await tienda(this.env)('estado'), u = ((await this.s.get('charla')) || []).filter((x) => x.de === 'cliente').at(-1)?.t || '';
    for (const d of Object.values(duenos)) if (esDueno(this.env, d.tel) && Date.now() - d.ts < 23 * H) await this.zernio(`${d.conv}/messages`, { accountId: d.cuenta, message: `${motivo}: ${conv.nombre || 'un cliente'}${conv.tel ? ` (+${conv.tel})` : ''}\n«${u.slice(0, 200)}»` });
    await this.s.put('aviso', Date.now());
  }
  async saber() {
    const pide = obj(this.env.TIENDA, 'tienda'), [k, album, base] = await Promise.all([pide('saber'), fotosDe(this.env), preciosDe(this.env)]); k.fotos = (p) => suyo(album, p) || [];
    // Precio en bolívares a tasa BCV; null si nadie lo ha puesto. El de divisas es el de Crecea.
    k.centavos = (p) => k.precios[p.id] ?? suyo(base, p) ?? 0; k.bcv = (p) => (k.centavos(p) > 0 ? `${redondo(usd(k.centavos(p)))} BCV` : null);
    k.bs = (p, tasa) => (tasa && k.centavos(p) > 0 ? bs(usdABs(k.centavos(p), Math.round(tasa * 1e4))) : null);
    k.cambia = async (d) => { const r = await pide('saber', d); k.notas = r.notas; k.precios = r.precios; return r; };
    return k;
  }
  // Datos de la tienda y productos con sus tres precios. En bolívares, solo con la tasa de hoy.
  async catalogo(saber) { const n = await this.crecea('buscar_productos', {}); if (n.error) throw new Error(`Crecea: ${n.error}`); const t = Math.round((n.tasa_de_hoy || 0) * 1e4), { NOMBRE, CATALOGO, WEB, DATOS, HORARIO, ABIERTO, CIERRE } = this.env;
    return [{ NOMBRE, CATALOGO, WEB, DATOS, HORARIO, ABIERTO, CIERRE, TASA: t ? `Bs ${verTasa(t)}` : null, GUIA }, n.productos.flatMap((p) => {
      const [nombre, alias] = NOMBRES[nombreFijo(p.nombre)] || [p.nombre], uno = { nombre, ...(alias && { alias }), quedan: p.quedan, precio: saber.bcv(p), divisas: redondo(p.precio), bolivares: saber.bs(p, n.tasa_de_hoy), fotos: saber.fotos(p) }; if (!ARMADAS.de.test(plano(p.nombre))) return [uno];
      // Armada es otra fila con su propio precio, para que pase por las mismas comprobaciones que los demás.
      const c = saber.centavos(p), bcv = c > 0 ? c + ARMADAS.mas : 0; return [{ ...uno, armada: false }, { ...uno, nombre: `${nombre} ARMADA`, armada: true, precio: bcv ? `${redondo(usd(bcv))} BCV` : null, divisas: redondo(usd(+cifras(p.precio) + ARMADAS.mas)), bolivares: bcv && t ? bs(usdABs(bcv, t)) : null }];
    })]; }
  crecea(name, a) { return crecea(this.env, name, a); }
  zernio(ruta, d, clave) { return zernio(this.env, ruta, d, clave); }
  // Si WhatsApp rechaza la tarjeta, el mismo texto sale normal.
  async dice(conv, accountId, message, clave) {
    const interactive = tarjeta(this.env, message);
    if (interactive) try { return await this.zernio(`${conv}/messages`, { accountId, interactive }, `${clave}-tarjeta`); }
    catch (x) { if (!/^Zernio 4(?!09|29)/.test(x?.message)) throw x; console.error(x.message); }
    return this.zernio(`${conv}/messages`, { accountId, message }, clave);
  }
}
