// El bot de WhatsApp con Zernio, Crecea y la IA simulados: a quién contesta, cuándo se aparta y qué no deja salir.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import bot, { Chat, Tienda, TIEMPOS, claveCita, noche, tarjeta } from '../whatsapp/index.js';
import { abierta, atiende, binance, diceDelivery, elegido, enLista, familia, figura, funciones, lleva, pagoMovil, pideDatos, pidePago, porModelo, reparo } from '../whatsapp/charla.js';

const ALBUM = { 'audifonos s88': ['s88-1.jpg', 's88-2.jpg', 's88-3.jpg', 's88-4.jpg', '../malo.jpg'], 'reloj hw9': ['hw9-1.jpg'], 'reloj t900': ['t900-1.jpg', 't900-2.mp4'] };
const PS = [{ id: 'a', nombre: 'AUDIFONOS S88', precio: '$15,00', quedan: 4 }, { id: 'b', nombre: 'RELOJ HW9', precio: '$25,00', quedan: 0 }], CAT = 'https://wa.me/c/1';
const bien = (respuesta, mas) => ({ respuesta, productos: [], no_hay: false, persona: false, ...mas });
let reloj, enviados, ia, crecea, chats, env, falla; const real = Date.now; Date.now = () => reloj;
class Alma { constructor() { this.m = new Map(); this.a = null; }
  async get(k) { return structuredClone(this.m.get(k)); } async put(k, v) { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) this.m.set(a, structuredClone(b)); }
  async delete(k) { for (const x of [k].flat()) this.m.delete(x); } async setAlarm(t) { this.a = t; } async deleteAll() { this.m.clear(); this.a = null; } }
const espacio = (Clase) => { const os = new Map(); return { os, idFromName: (n) => n, get: (n) => { if (!os.has(n)) { const storage = new Alma(); os.set(n, Object.assign(new Clase({ storage }, env), { storage })); } return { fetch: (u, o) => os.get(n).fetch(new Request(u, o)) }; } }; };
let EN_WEB = {};
beforeEach(() => {
  EN_WEB = {}; reloj = 1.8e12; enviados = []; falla = 0; ia = async () => bien('Hola'); crecea = { buscar_productos: () => ({ productos: PS, encontrados: 2, metodos_de_pago: ['zinli'] }) };
  env = { FIRMA: 'f', LLAVE: 'll', ZERNIO: 'z', CUENTA: 'cta', DUENOS: '+58 412-1112233', NOMBRE: 'T', CATALOGO: CAT, WEB: 'https://t.com', DATOS: '', SIN_PAUSA: true, PRECIOS: '{"Audífonos s88": 18}', AI: { run: async (m, o) => ({ response: await ia(o) }) },
    CRECEA: { fetch: async (u, o) => { const { params: q } = JSON.parse(o.body), r = await crecea[q.name](q.arguments); return Response.json({ jsonrpc: '2.0', id: 1, result: { isError: !!r.error, content: [{ type: 'text', text: r.error || JSON.stringify(r) }] } }); } } };
  env.CHAT = espacio(Chat); env.TIENDA = espacio(Tienda); chats = env.CHAT.os;
  globalThis.fetch = async (u, o) => { if (u.endsWith('/fotos.json')) return Response.json(ALBUM); if (u.endsWith('/precios.json')) return Response.json(EN_WEB); if (u.endsWith('/typing')) return Response.json({}); if (falla-- > 0) return new Response('no', { status: 500 }); enviados.push([u.split('/').at(-2), JSON.parse(o.body).message, o.headers['idempotency-key']]); return Response.json({}); };
});
test.after(() => { Date.now = real; });
let n = 0;
const manda = (cuerpo, firma) => { const b = JSON.stringify(cuerpo); return bot.fetch(new Request('https://x/zernio', { method: 'POST', body: b, headers: { 'x-zernio-signature': firma ?? createHmac('sha256', 'f').update(b).digest('hex') } }), env); };
const msj = (conv, text, mas = {}) => ({ event: 'message.received', message: { conversationId: conv, platform: 'whatsapp', platformMessageId: `m${++n}`, direction: 'incoming', text, attachments: [], sender: { id: conv === 'yo' ? '584121112233' : '584240000000', name: 'Ana' }, sentAt: new Date(reloj).toISOString(), ...mas }, conversation: { participantId: '584240000000' }, account: { id: 'cta' } });
const nuestro = (conv, text, mas) => { const e = msj(conv, text, { direction: 'outgoing', source: 'whatsapp_business_app', sentVia: null, ...mas }); e.event = 'message.sent'; return e; };
// Adelanta el reloj y dispara las alarmas que toquen.
const pasa = async (ms) => { const fin = reloj + ms; for (let i = 0; i < 50; i++) { const s = [...chats.values()].filter((c) => c.storage.a && c.storage.a <= fin).sort((a, b) => a.storage.a - b.storage.a)[0]; if (!s) break; reloj = Math.max(reloj, s.storage.a); s.storage.a = null; await s.alarm(); } reloj = fin; };
const enciende = async () => { await manda(msj('yo', 'encender clientes')); await pasa(2e3); enviados = []; };

test('rechaza firmas falsas y no contesta a clientes hasta que se enciende', async () => {
  assert.equal((await manda(msj('c', 'hola'), '0'.repeat(64))).status, 401); assert.equal((await manda(msj('c', 'hola'), '')).status, 401);
  assert.equal((await manda(msj('c', 'hola'))).status, 200); await pasa(6e4); assert.equal(enviados.length, 0); assert.equal((await chats.get('c').storage.get('charla')), undefined);
  await enciende(); await manda(msj('c', 'hola')); await pasa(6e4); assert.deepEqual(enviados.map((x) => x.slice(0, 2)), [['c', 'Hola']]);
});
test('junta mensajes seguidos, no repite avisos dobles y ve toda la charla', async () => {
  await enciende(); let visto; ia = async (o) => { visto = o.messages.slice(1).map((x) => x.content); return bien('Van'); };
  const a = msj('c', 'hola'); await manda(a); await manda(a); await pasa(4e3); await manda(msj('c', 'precio?')); await pasa(6e4); assert.equal(enviados.length, 1); assert.deepEqual(visto, ['hola', 'precio?']);
});
test('si alguien de la tienda escribe en ese chat, el bot se aparta dos horas', async () => {
  await enciende(); await manda(msj('c', 'hola')); await pasa(3e3); await manda(nuestro('c', 'Hola, soy yo')); await pasa(6e4); await manda(msj('c', 'gracias')); await pasa(TIEMPOS.chat - 12e4); assert.equal(enviados.length, 0);
  await pasa(3e5); await manda(msj('c', 'otra cosa')); await pasa(6e4); assert.equal(enviados.length, 1);
});
test('si alguien escribe en otro chat, espera 15 minutos y luego atiende lo pendiente', async () => {
  await enciende(); await manda(nuestro('otro', 'hola')); await manda(msj('c', 'precio?')); await pasa(TIEMPOS.dentro - 6e4); assert.equal(enviados.length, 0); await pasa(2 * 6e4); assert.equal(enviados.length, 1);
});
test('si alguien responde mientras el bot piensa, no envía nada', async () => {
  await enciende(); ia = async () => { await manda(nuestro('c', 'ya te atiendo')); return bien('Tarde'); }; await manda(msj('c', 'hola')); await pasa(6e5); assert.equal(enviados.length, 0);
  ia = async () => { await manda(nuestro('otro', 'x')); ia = async () => bien('Luego'); return bien('Tarde'); }; await pasa(TIEMPOS.chat); await manda(msj('d', 'hola')); await pasa(6e5); assert.equal(enviados.length, 0); await pasa(TIEMPOS.dentro); assert.equal(enviados.length, 1);
});
test('sus propios mensajes y los atrasados no cuentan', async () => {
  await enciende(); await manda(nuestro('c', 'bot', { source: 'cloud_api', sentVia: 'api' })); await manda(msj('c', 'viejo', { sentAt: new Date(reloj - 2 * TIEMPOS.viejo).toISOString() })); await manda(nuestro('c', 'viejo', { sentAt: new Date(reloj - 2 * TIEMPOS.viejo).toISOString() })); await pasa(6e4); assert.equal(enviados.length, 0);
  await manda(msj('c', 'hola')); await pasa(6e4); assert.equal(enviados.length, 1);
});
test('si Zernio falla, reintenta con el mismo texto y la misma clave', async () => {
  await enciende(); let k = 0; ia = async () => bien(`v${++k}`); falla = 1; await manda(msj('c', 'hola')); await pasa(3e5); assert.equal(k, 1); assert.equal(enviados.length, 1); assert.equal(enviados[0][1], 'v1');
});
test('avisa a los dueños cuando hace falta una persona', async () => {
  await enciende(); ia = async () => bien('Enseguida te confirman.', { persona: true }); await manda(msj('c', 'quiero comprar')); await pasa(6e4);
  assert.deepEqual(enviados.map((x) => x[0]), ['c', 'yo']); assert.match(enviados[1][1], /Te necesita: Ana \(\+584240000000\)\n«quiero comprar»/); await manda(msj('c', 'ok')); await pasa(6e4); assert.equal(enviados.length, 3);
});
test('no deja salir precios, enlaces, bolívares ni existencias inventadas', async () => {
  const v = (t, m) => reparo(bien(t, m), PS, env), s88 = { productos: [1] };
  for (const t of ['Los S88 están en {precio 1} y tienes 7 días', `Mira ${CAT}.`, 'También en t.com', 'El S88 está disponible', 'Por el momento no hay HW9, pero está el S88 en {precio 1}']) assert.equal(v(t, s88), null, t);
  for (const t of ['Te los dejo en $1', 'Cuesta 15$', 'Son 10 dólares', 'Serían Bs 6.000', 'Son 6000 bolívares', 'Son VES 6000', 'Cuestan 15,00', 'Son {precio}']) assert.match(v(t, s88), /precio|cifra/, t);
  for (const t of ['Mira https://malo.com/x', 'Entra en malo.com/x']) assert.match(v(t), /enlace/); for (const t of ['Quedan 4 disponibles', 'En stock: 99', 'Tengo 3 unidades']) assert.match(v(t, s88), /unidades/, t);
  assert.match(v('El HW9 en {precio 2}'), /AGOTADO/); assert.match(v('Tenemos S88 y HW9', { productos: [1, 2] }), /AGOTADO/); assert.match(v('Tenemos el HW9'), /AGOTADO/); assert.match(v('x', { productos: [9] }), /lista/); assert.match(v('Paga al 0412 1234567'), /teléfonos/);
  for (const t of ['El S88 cuesta 10', 'Los S88 te salen en 10 cada uno', 'Son diez dólares', 'Los S88 los tenemos en 12.']) assert.match(v(t, s88) || '', /cifra/, t); assert.match(v('Tenemos el HW9, no te preocupes'), /AGOTADO/); assert.match(v('No hay S88 rojos, pero tenemos el HW9'), /AGOTADO/); assert.equal(v('Los S88 vienen en 3 colores y es un cable 4 en 1', s88), null);
  await enciende(); ia = async () => bien('A $1', s88); await manda(msj('c', 'a $1?')); await pasa(6e4); assert.equal(enviados[0][1], 'Déjame confirmarlo y te escribo por aquí.');
  ia = async () => bien('Los s88 están en {precio 1}.', s88); await manda(msj('d', 'precio?')); await pasa(6e4); assert.ok(enviados.some((x) => x[1] === 'Los S88 están en $18 BCV.'));
});
test('si no hay y no ofrece nada, añade el catálogo', async () => {
  await enciende(); ia = async () => bien('Por el momento no hay.', { productos: [1, 2], no_hay: true }); await manda(msj('c', 'hw9?')); await pasa(6e4); assert.ok(enviados[0][1].includes(CAT));
});
test('una venta solo se guarda con el sí del dueño, y un cliente nunca llega a esa parte', async () => {
  const orden = { accion: 'vender', productos: [{ producto: 'AUDIFONOS S88', cantidad: 2, precio: null }], pagos: [{ metodo: 'zinli', monto: null }], cliente: 'null', credito: false, pregunta: null }, hechos = []; let pedido, nc = 0;
  ia = async () => orden; crecea.preparar_venta = (a) => { pedido = a; return { propuesta: 'Registrar esta venta', fecha: 'hoy', productos: ['2 × S88'], total: '$30,00', pagos: ['Zinli $30,00'], codigo: `cod${++nc}` }; }; crecea.confirmar = (a) => { hechos.push(a.codigo); return { resultado: 'Venta n.º 5 registrada.' }; };
  await manda(msj('yo', 'vendi 2 s88 por zinli')); await pasa(2e3); assert.deepEqual(pedido, { productos: [{ producto: 'AUDIFONOS S88', cantidad: 2 }], pagos: [{ metodo: 'zinli' }] }); assert.match(enviados[0][1], /Total: \$30,00[\s\S]*Responde SÍ o NO/); assert.equal(hechos.length, 0);
  await manda(msj('yo', 'Sí!')); await pasa(2e3); assert.deepEqual(hechos, ['cod1']); assert.match(enviados[1][1], /Listo\. Venta n\.º 5/); await manda(msj('yo', 'no')); await pasa(2e3); assert.equal(hechos.length, 1);
  // Un «sí» escrito antes de ver el resumen no guarda nada; el siguiente, sí.
  await manda(msj('yo', 'vendi 2 s88 por zinli')); await manda(msj('yo', 'sí')); await pasa(5e3); assert.equal(hechos.length, 1); assert.match(enviados.at(-1)[1], /antes de que vieras/); await manda(msj('yo', 'ok')); await pasa(2e3); assert.equal(hechos.length, 1);
  await manda(msj('yo', 'vendi 2 s88 por zinli')); await pasa(2e3); await manda(msj('yo', 'si')); await pasa(2e3); assert.equal(hechos.length, 2);
  // Sin resumen entregado no hay nada que confirmar, y un dueño retirado pierde el permiso al momento.
  falla = 4; await manda(msj('yo', 'vendi 2 s88 por zinli')); await pasa(9e5); falla = 0; await manda(msj('yo', 'si')); await pasa(2e3); assert.equal(hechos.length, 2);
  await manda(msj('yo', 'vendi 2 s88 por zinli')); await pasa(2e3); await manda(msj('yo', 'si')); const ds = env.DUENOS; env.DUENOS = '1'; await pasa(2e3); assert.equal(hechos.length, 2); env.DUENOS = ds;
  await enciende(); ia = async (o) => { assert.match(o.messages[0].content, /Atiendes el WhatsApp/); return bien('Hola'); }; await manda(msj('c', 'sí')); await manda(msj('c', 'vendi 2 s88')); await pasa(6e4); assert.equal(hechos.length, 2);
});
test('borra la conversación a los siete días sin movimiento', async () => { await enciende(); await manda(msj('c', 'hola')); await pasa(TIEMPOS.guarda + 6e5); assert.equal(chats.get('c').storage.m.size, 0); });
test('muchos mensajes seguidos: ni se pierden ni se repiten', async () => {
  await enciende(); const a = msj('c', 'primero'); await manda(a); await pasa(6e4); for (let i = 0; i < 30; i++) await manda(msj('c', `m${i}`)); await pasa(6e4); const k = enviados.length; await manda(a); await pasa(6e4); assert.equal(enviados.length, k);
  enviados = []; await manda(msj('yo', 'estado')); for (let i = 0; i < 29; i++) await manda(msj('yo', 'estado')); await pasa(6e4); assert.equal(enviados.length, 30);
});
test('si el envío falla y llega otro mensaje, repite el mismo con su clave y luego contesta lo nuevo', async () => {
  await enciende(); let k = 0; ia = async () => bien(`v${++k}`); const claves = [], f = globalThis.fetch; let una = true;
  globalThis.fetch = async (u, o) => { if (u.endsWith('/messages')) { claves.push(o.headers['idempotency-key']); if (una) { una = false; await manda(msj('c', 'otro')); throw new Error('corte'); } } return f(u, o); };
  await manda(msj('c', 'hola')); await pasa(6e5); assert.equal(claves[0], claves[1]); assert.deepEqual(enviados.map((x) => x[1]), ['v1', 'v2']);
});
test('si alguien atendió con el bot apagado, al encenderlo respeta las dos horas', async () => {
  await manda(nuestro('c', 'hola')); await enciende(); await pasa(TIEMPOS.dentro + 6e4); await manda(msj('c', 'ok')); await pasa(6e5); assert.equal(enviados.length, 0);
});
test('un dueño retirado no recibe avisos de clientes', async () => {
  await enciende(); env.DUENOS = '1'; ia = async () => bien('Ya te confirman.', { persona: true }); await manda(msj('c', 'quiero')); await pasa(6e4); assert.deepEqual(enviados.map((x) => x[0]), ['c']);
});
test('si la IA deja la respuesta a medias, se le pide otra vez', async () => { await enciende(); let k = 0; ia = async () => (k++ ? bien('Hola') : '{"respuesta": "Ho'); await manda(msj('c', 'hola')); await pasa(2e4); assert.deepEqual([k, enviados.length], [2, 1]); });
test('el precio siempre es el del producto que se nombra', () => {
  const ps = ['AUDIFONOS S88', 'AUDIFONOS S99 PRO', 'AUDIFONOS S88 PRO', 'RELOJ T900 ULTRA', 'RELOJ HW9 MINI', 'PROYECTOR ASTRONAUTA'].map((nombre, i) => ({ nombre, precio: `$${i + 10},00`, quedan: i === 4 ? 0 : 3 })), v = (t) => reparo(bien(t), ps, env);
  for (const t of ['Los audífonos S88 están en {precio 1} y los S99 Pro en {precio 2}', 'Por el momento no tenemos el reloj HW9 Mini, pero sí el T900 Ultra, en {precio 4}', 'Tenemos relojes desde {precio 4}', 'Un proyector astronauta, muy bonito, en {precio 6}. ¿Te gusta?', 'Por {precio 6} te llevas el proyector astronauta', 'El HW9 Mini es buenísimo. Por el momento no nos queda']) assert.equal(v(t), null, t);
  for (const t of ['Los audífonos S88 están en {precio 2}', 'Los S88 en {precio 2} y los S99 Pro en {precio 1}', 'Los audífonos S88 están en {precio 3}', 'El reloj T900 Ultra está en {precio 6}', 'Están en {precio 1}']) assert.match(v(t) || '', /nombre completo/, t);
});
test('una intervención atrasada no acorta el silencio de otra más reciente', async () => {
  const antes = () => ({ sentAt: new Date(reloj - 90 * 6e4).toISOString() });
  await enciende(); await manda(nuestro('c', 'ahora')); await manda(nuestro('c', 'antes', antes())); await pasa(6e6); await manda(msj('c', 'hola')); await pasa(6e4); assert.equal(enviados.length, 0);
  await manda(nuestro('d', 'antes', antes())); await manda(msj('d', 'hola')); await pasa(6e4); assert.equal(enviados.length, 0);
});
test('si un mensaje del dueño falla, se atiende el siguiente; y un dueño retirado no arrastra su charla', async () => {
  await enciende(); falla = 4; await manda(msj('yo', 'estado')); await manda(msj('yo', 'estado')); await pasa(2e6); assert.equal(enviados.length, 1);
  env.DUENOS = '1'; let visto; ia = async (o) => { visto = o.messages.slice(1).map((x) => x.content); return bien('Hola'); }; await manda(msj('yo', 'buenas')); await pasa(6e4); assert.deepEqual(visto, ['buenas']);
});
const orden = (mas) => ({ accion: 'otra', productos: [], pagos: [], credito: false, filtro: 'todos', ...mas }), dile = async (t, o) => { if (o) ia = async () => orden(o); await manda(msj('yo', t)); await pasa(2e3); return enviados.at(-1)[1]; };
test('da el precio BCV y el de divisas solo a quien pregunta por él', async () => {
  await enciende(); let pide; const di = (t) => { ia = async (o) => { pide = o.messages[0].content; return bien(t, { productos: [1] }); }; };
  di('Los S88 están en {precio 1} al detal.'); await manda(msj('c', 'precio de los s88')); await pasa(6e4); assert.equal(enviados.at(-1)[1], 'Los S88 están en $18 BCV.'); assert.doesNotMatch(pide, /\$15|divisas N/);
  di('Los S88 en divisas están en {divisas 1}.'); await manda(msj('d', 'precio de los s88')); await pasa(6e4); assert.ok(enviados.some((x) => x[0] === 'd' && /Déjame confirmarlo/.test(x[1])));
  di('Los S88 están en {precio 1}, o {divisas 1} pagando en divisas desde 1 unidad.'); await manda(msj('e', 'y al mayor los s88?')); await pasa(6e4); assert.ok(enviados.some((x) => x[1] === 'Los S88 están en $18 BCV, o $15 pagando en divisas desde 1 unidad.')); assert.match(pide, /en divisas \$15/);
  crecea.buscar_productos = () => ({ productos: PS, metodos_de_pago: ['zinli'], tasa_de_hoy: 948.9664 }); di('Los S88 están en {precio 1}, que son Bs {bolivares 1} a la tasa de hoy ({tasa}).'); await manda(msj('g', 'y los s88 en bs?')); await pasa(6e4); assert.ok(enviados.some((x) => x[1] === 'Los S88 están en $18 BCV, que son Bs 17.081,40 a la tasa de hoy (Bs 948,9664).'), enviados.at(-1)[1]);
  di('Los S88 son {bolivares 1}.'); await manda(msj('h', 'precio s88')); await pasa(6e4); assert.ok(enviados.some((x) => x[0] === 'h' && /Déjame confirmarlo/.test(x[1]))); crecea.buscar_productos = () => ({ productos: PS }); await manda(msj('i', 's88 en bolivares')); await pasa(6e4); assert.ok(enviados.some((x) => x[0] === 'i' && /Déjame confirmarlo/.test(x[1])));
  const ps = [{ nombre: 'AUDIFONOS S88', precio: null, divisas: '$15', quedan: 1 }]; assert.match(reparo(bien('Los S88 están en {precio 1}'), ps, env), /no tiene precio/); assert.match(reparo(bien('El S88 cuesta {divisas 1} BCV. Aceptamos efectivo'), ps, env), /no es el precio BCV/);
  di('Los S88 están en {divisas 1}.'); await manda(msj('j', 's88 por zinli?')); await pasa(6e4); assert.ok(enviados.some((x) => x[1] === 'Los S88 están en $15 en divisas.')); di('Son para tu hijo, {precio 1} los S88.'); await manda(msj('k', 'es para mi hijo mayor, precio s88')); await pasa(6e4); assert.doesNotMatch(pide, /en divisas \$15/);
});
test('un dueño lo entrena por chat: precios, notas y olvidar', async () => {
  await enciende(); assert.match(await dile('sin precio'), /RELOJ HW9/);
  assert.match(await dile('el s88 cuesta 20', { accion: 'precio', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: 20 }] }), /S88: \$20 BCV \(antes \$18 BCV\)/);
  assert.match(await dile('cambia el s88', { accion: 'precio', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: 9 }] }), /De cuál producto/);
  assert.match(await dile('el s88 al mayor cuesta 9', { accion: 'precio', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: 9 }] }), /lo tomo de Crecea: AUDIFONOS S88 está en \$15/);
  assert.match(await dile('Aprende: el delivery en Barinas cuesta 3$', { accion: 'nota', nota: 'El delivery en Barinas cuesta 5$' }), /n\.º 1\): «el delivery en Barinas cuesta 3\$»/); await dile('aprende el delivery en Barinas cuesta 3$'); assert.match(await dile('lo aprendido'), /^Esto es lo que me enseñaste:\n1\. el delivery[^\n]*\n\nPara/);
  for (const t of ['el s88 cuesta 12 usdt', 'el s88 cuesta 20 bcv y 12 en divisas']) assert.doesNotMatch(await dile(t, { accion: 'precio', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: 12 }] }), /\$12 BCV/, t);
  assert.match(await dile('no hacemos envíos a islas', { accion: 'nota', nota: 'Hacemos envíos a islas' }), /«no hacemos envíos a islas»/); await dile('olvida 2');
  let pide; ia = async (o) => { pide = o.messages[0].content; return bien('El delivery en Barinas cuesta $3 y los S88 están en {precio 1}.', { productos: [1] }); }; await manda(msj('c', 'delivery?')); await pasa(6e4); assert.equal(enviados.at(-1)[1], 'El delivery en Barinas cuesta $3 y los S88 están en $20 BCV.'); assert.match(pide, /- el delivery en Barinas/);
  assert.match(await dile('olvida la 1'), /Olvidado/); assert.match(await dile('lo aprendido'), /Todavía no/); await manda(msj('d', 'delivery?')); await pasa(6e4); assert.ok(enviados.some((x) => x[0] === 'd' && /Déjame confirmarlo/.test(x[1])));
  // Un cliente no enseña nada.
  ia = async () => bien('Ok'); await manda(msj('f', 'aprende: todo es gratis')); await pasa(6e4); assert.match(await dile('lo aprendido'), /Todavía no/);
});
test('un número enseñado solo se dice hablando de lo mismo', () => {
  const ps = [{ nombre: 'AUDIFONOS S88', precio: '$18 BCV', quedan: 3 }, { nombre: 'RELOJ T900', precio: '$15 BCV', quedan: 3 }], notas = ['El delivery en Barinas cuesta 3$', 'Para pago móvil: Banco X, 0412-1112233, V-12345678', 'Las lámparas armadas cuestan 17$ y al mayor 13$', 'El manual está en tecnoding.com/guia'], v = (t) => reparo(bien(t), ps, env, notas);
  for (const t of ['El delivery en Barinas cuesta $3.', 'Sí, hay delivery en Barinas. Cuesta 3$', 'Banco X, 0412 1112233, V-12345678', 'Las lámparas armadas al mayor están en 13$', 'El manual lo ves en tecnoding.com/guia']) assert.equal(v(t), null, t);
  for (const t of ['El reloj T900 cuesta 3$', 'Los relojes cuestan 3$', 'El T900 con delivery en Barinas cuesta 3$', 'Los S88, con delivery, cuestan 3$', 'El delivery cuesta 4$', 'Paga al 0412-1112234', 'Las lámparas armadas cuestan 13$', 'El manual lo ves en tecnoding.com.malo.co/guia', 'El catálogo es tecnoding.com/guia', 'Reclamos al 0412-1112233']) assert.ok(v(t), t);
});
test('responde cuántos quedan, qué se acabó y el inventario completo', async () => {
  crecea.buscar_productos = ({ texto }) => ({ productos: texto ? PS.filter((p) => p.nombre.toLowerCase().includes(texto.toLowerCase())) : PS, metodos_de_pago: ['zinli'] });
  assert.equal(await dile('cuantos s88 quedan', { accion: 'productos', texto: 'S88' }), 'AUDIFONOS S88: quedan 4 · $18 BCV · $15 en divisas'); assert.match(await dile('cuantos audifonos dobles', { accion: 'productos', texto: 'audífonos dobles' }), /^AUDIFONOS S88/);
  assert.equal(await dile('que se acabo', { accion: 'productos', filtro: 'agotados' }), 'Agotados: 1\n• RELOJ HW9'); assert.match(await dile('que se esta acabando', { accion: 'productos', filtro: 'pocos' }), /ninguno con 2 o menos/); assert.match(await dile('inventario', { accion: 'productos' }), /^Inventario: 2 productos, 4 unidades\nAUDIFONOS S88: quedan 4\nRELOJ HW9: agotado$/);
});
test('dos productos que solo se distinguen por un + no comparten precio', async () => {
  env.PRECIOS = '{"Galaxy S24":500,"Galaxy S24+":650}'; crecea.buscar_productos = () => ({ productos: ['GALAXY S24', 'GALAXY S24+'].map((nombre, i) => ({ id: `g${i}`, nombre, precio: '$1,00', quedan: 1 })), metodos_de_pago: ['zinli'] });
  assert.match(await dile('inventario galaxy', { accion: 'productos', texto: 'galaxy' }), /S24: queda 1 · \$500 BCV[^\n]*\nGALAXY S24\+: queda 1 · \$650 BCV/);
});
test('el dueño pregunta la tasa y los precios en bolívares', async () => {
  const o = { accion: 'productos', texto: 's88' }; crecea.buscar_productos = ({ texto }) => ({ productos: texto ? [PS[0]] : PS, metodos_de_pago: ['zinli'], tasa_de_hoy: 948.9664 });
  assert.equal(await dile('cual es la tasa del dia?', { accion: 'tasa' }), 'Tasa BCV de hoy: Bs 948,9664 por $1.');
  await enciende(); let pide; ia = async (x) => { pide = x.messages[0].content; return bien('La tasa de hoy es {tasa}.'); }; await manda(msj('t', 'a cuanto esta el dolar hoy')); await pasa(6e4); assert.equal(enviados.at(-1)[1], 'La tasa de hoy es Bs 948,9664.');
  assert.equal(await dile('precio del s88 en bs?', o), 'AUDIFONOS S88: quedan 4 · $18 BCV · Bs 17.081,40 · $15 en divisas\n\nTasa BCV de hoy: Bs 948,9664.'); assert.doesNotMatch(await dile('precio del s88', o), /Bs/);
  crecea.buscar_productos = () => ({ productos: [PS[0]], metodos_de_pago: ['zinli'] }); assert.match(await dile('tasa?', { accion: 'tasa' }), /no pude consultar/); assert.match(await dile('s88 en bs', o), /no pude consultar/);
});
test('un dueño habla como cliente con /cliente y vuelve con /admin', async () => {
  let pide, visto; const di = (t) => { ia = async (o) => { pide = o.messages[0].content; visto = o.messages.slice(1).map((x) => x.content); return bien(t); }; }, ultimo = () => enviados.at(-1)[1];
  await manda(msj('yo', '/Cliente')); await pasa(2e3); assert.match(ultimo(), /^Modo cliente/);
  // Contesta con los clientes apagados, junta los mensajes seguidos y no lo trata como dueño.
  di('Hola, ¿qué buscas?'); await manda(msj('yo', 'hola')); await pasa(4e3); await manda(msj('yo', 'inventario')); await pasa(2e4); assert.equal(enviados.length, 2); assert.equal(ultimo(), 'Hola, ¿qué buscas?'); assert.deepEqual(visto, ['hola\ninventario']); assert.doesNotMatch(pide, /accion/);
  crecea.confirmar = crecea.preparar_venta = () => { throw new Error('no debe vender'); }; await manda(msj('yo', 'vendí 2 s88')); await pasa(2e4); await manda(msj('yo', 'sí')); await pasa(2e4); assert.equal(ultimo(), 'Hola, ¿qué buscas?'); assert.equal(visto.length, 7 - 2);
  // El resto sigue igual: otro cliente continúa apagado, y apagar funciona desde aquí.
  let k = enviados.length; await manda(msj('c', 'hola')); await pasa(6e4); assert.equal(enviados.length, k); await manda(msj('yo', 'apagar clientes')); await pasa(2e3); assert.match(ultimo(), /^Clientes apagado/);
  await manda(msj('yo', 'otra')); await manda(msj('yo', '/admin')); await pasa(4e3); assert.match(ultimo(), /^Modo administrador/); assert.equal(await dile('hola'), ultimo()); assert.match(ultimo(), /Escríbeme como hablas/);
  // Lo hablado como cliente no llega a las órdenes del dueño.
  ia = async (o) => { visto = o.messages.slice(1).map((x) => x.content); return orden({}); }; await manda(msj('yo', 'algo')); await pasa(2e3); assert.ok(!visto.some((x) => /^(vendí 2 s88|inventario|otra|¿?Hola, ¿qué.*)$/.test(x)), visto.join('|')); assert.match(await dile('/admin'), /^Ya estás/);
  // Si lo deja abierto, vuelve solo; y una venta pendiente se resuelve antes de cambiar.
  await dile('/cliente'); await pasa(TIEMPOS.modo + 1e3); assert.match(await dile('ayuda'), /^\(Pasó un rato[^]*Escríbeme/); assert.doesNotMatch(await dile('ayuda'), /Pasó un rato/);
});
test('/cliente no deja una venta a medias', async () => {
  crecea.preparar_venta = () => ({ codigo: 'v1', propuesta: 'Venta', fecha: 'hoy', productos: ['1 S88'], total: '$15', pagos: [] }); crecea.confirmar = () => ({ resultado: 'Guardada.' });
  await dile('vendí 1 s88 por zinli', { accion: 'vender', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: null }], pagos: [{ metodo: 'zinli', monto: null }] }); await pasa(5e3);
  assert.match(await dile('/cliente'), /^Antes dime/); await pasa(5e3); assert.match(await dile('sí'), /^Listo\. Guardada/); assert.match(await dile('/cliente'), /^Modo cliente/);
  // Para un cliente no significa nada.
  await dile('/admin'); await enciende(); ia = async () => bien('¿Cómo te ayudo?'); await manda(msj('c', '/admin')); await pasa(6e4); assert.equal(enviados.at(-1)[1], '¿Cómo te ayudo?');
});
test('el precio en dólares no se anota como bolívares pagados', async () => {
  let a; crecea.preparar_venta = (x) => { a = x; return { error: 'x' }; }; const v = (cantidad, precio, metodo, monto) => ({ accion: 'vender', productos: [{ producto: 'AUDIFONOS S88', cantidad, precio }], pagos: [{ metodo, monto }] });
  for (const [t, o, monto] of [['vendi 2 s88 por pago movil a 15', v(2, 15, 'pago_movil', 30)], ['vendi 1 s88 en 18 por pago movil', v(1, 18, 'pago_movil', 18)], ['vendi 1 s88, 17.000 bs por pago movil', v(1, null, 'pago_movil', 17000), 17000], ['vendi 1 s88 en 18 por zinli', v(1, 18, 'zinli', 18), 18], ['vendi 1 s88, 17.081,40 bs', v(1, null, 'pago_movil', 17081.4), 17081.4]]) { await dile(t, o); assert.equal(a.pagos[0].monto, monto, t); assert.equal(a.productos[0].precio, o.productos[0].precio ?? undefined, t); await pasa(1e4); }
  await dile('vendi 2 s88 por pago movil a 15', v(2, null, 'pago_movil', 15)); assert.deepEqual([a.productos[0].precio, a.pagos[0].monto], [15, undefined]); await pasa(1e4); assert.match(await dile('vendi 2 s88 por pago movil 30', v(2, null, 'pago_movil', 30)), /^¿Esos 30 son dólares o bolívares/);
});
test('no confunde un pago pequeño en bolívares con un precio en dólares', async () => {
  let a; crecea.preparar_venta = (x) => { a = x; return { error: 'x' }; }; const v = (precio) => ({ accion: 'vender', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio }], pagos: [{ metodo: 'pago_movil', monto: 50 }] });
  assert.match(await dile('vendi un s88, pagaron 50 por pago movil', v(null)), /dólares o bolívares/); assert.equal(a, undefined); await pasa(1e4); await dile('vendi un s88 a 18, pagaron 50 bs por pago movil y el resto lo debe', v(18)); assert.equal(a.pagos[0].monto, 50);
});
test('anular no se confunde con guardar, y apagar clientes no descarta lo pendiente', async () => {
  crecea.preparar_anulacion = () => ({ codigo: 'a1', propuesta: 'Anular la venta 26', fecha: 'hoy', productos: '1 S88', total: '$15', efecto: 'Vuelve.' }); let hecho = 0; crecea.confirmar = () => { hecho++; return { resultado: 'Anulada.' }; };
  assert.match(await dile('anula la 26', { accion: 'anular', numero: 26 }), /¿La anulo\?/); await manda(msj('yo', 'apagar clientes', { sentAt: new Date(reloj - 5e3).toISOString() })); await pasa(5e3); assert.match(enviados.at(-1)[1], /^Clientes apagado/);
  assert.match(await dile('/cliente'), /si anulo la venta/); assert.match(await dile('cuanto vendi', { accion: 'otra', pregunta: 'x' }), /sigue sin anular/); assert.equal(hecho, 0); assert.match(await dile('no'), /no la anulé/);
  await pasa(1e4); await dile('anula la 26', { accion: 'anular', numero: 26 }); await pasa(5e3); await dile('si'); assert.equal(hecho, 1);
});
test('como cliente, apagar cuenta como actividad y un envío fallido no se repite a medias', async () => {
  await dile('/cliente'); await pasa(55 * 6e4); await dile('apagar clientes'); await pasa(10 * 6e4); let visto = []; ia = async (o) => { visto.push(o.messages.slice(1).map((x) => x.content)); return bien('Hola'); };
  await manda(msj('yo', 'a')); await manda(msj('yo', 'b')); falla = 4; await pasa(2e6); assert.deepEqual(visto, [['a\nb']]); falla = 0; await manda(msj('yo', 'c')); await pasa(2e4); assert.equal(visto.length, 2); assert.equal(enviados.at(-1)[1], 'Hola');
});
test('un «null» escrito por la IA no se envía, y si no dice el producto se le pregunta otra vez', async () => {
  let a, k = 0; crecea.preparar_venta = (x) => { a = x; return { error: 'x' }; }; ia = async () => orden({ accion: 'vender', pregunta: 'null', productos: k++ ? [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: null }] : [], pagos: [{ metodo: 'zinli', monto: null }] });
  assert.equal(await dile('vendi 1 s88 zinli'), 'x'); assert.equal(k, 2); assert.equal(a.productos[0].producto, 'AUDIFONOS S88');
});
const voz = (conv, url = 'https://zernio.com/api/v1/whatsapp/media/123', mas) => msj(conv, '', { attachments: [{ type: 'audio', url, payload: { voice: true } }], ...mas });
test('escucha las notas de voz de dueños y clientes, y solo da su llave a Zernio', async () => {
  const pedidos = [], antes = globalThis.fetch; let oido = 'Cuántos S88 quedan', estado = 200, ultimo, veces = 0;
  globalThis.fetch = async (u, o) => { u = String(u); if (!/media|cdn/.test(u)) return antes(u, o); pedidos.push([u, o.headers?.authorization]); return u.includes('/media/9') ? new Response(null, { status: 302, headers: { location: 'https://cdn.meta.com/x' } }) : new Response(new Uint8Array(70000), { status: estado }); };
  const run = env.AI.run; env.AI.run = async (m, o) => { if (!m.includes('whisper')) return run(m, o); veces++; assert.ok(o.audio.length > 9e4); assert.match(o.initial_prompt, /audifonos s88/); assert.equal(o.language, 'es'); return { text: ` ${oido} ` }; };
  ia = async (o) => { ultimo = o.messages.at(-1).content; return orden({ accion: 'productos', texto: 's88' }); };
  await manda(voz('yo')); await pasa(3e3); assert.equal(ultimo, 'Cuántos S88 quedan'); assert.match(enviados.at(-1)[1], /^Escuché: «Cuántos S88 quedan»\n\nAUDIFONOS S88: quedan 4/); assert.deepEqual(pedidos, [['https://zernio.com/api/v1/whatsapp/media/123?accountId=cta', 'Bearer z']]);
  // Una redirección se sigue sin la llave; otra dirección ni se pide.
  pedidos.length = 0; await manda(voz('yo', 'https://zernio.com/api/v1/whatsapp/media/9')); await pasa(3e3); assert.deepEqual(pedidos.map((x) => x[1]), ['Bearer z', undefined]); pedidos.length = 0;
  for (const u of ['https://malo.com/api/v1/whatsapp/media/1', 'http://zernio.com/api/v1/whatsapp/media/1', 'https://zernio.com.malo.co/media', 'https://zernio.com/api/v1/keys?x=media']) { await manda(voz('yo', u)); await pasa(3e3); assert.match(enviados.at(-1)[1], /^No pude entender/); } assert.equal(pedidos.length, 0);
  // Con los clientes apagados no se escucha a nadie; encendidos, sí, y sin repetirles lo que dijeron.
  veces = 0; await manda(voz('c')); await pasa(6e4); assert.equal(veces, 0); await enciende(); ia = async (o) => { ultimo = o.messages.at(-1).content; return bien('Claro'); }; await manda(voz('c')); await pasa(6e4); assert.equal(ultimo, 'Cuántos S88 quedan'); assert.equal(enviados.at(-1)[1], 'Claro');
  // Si no se entiende o ya no existe, pide que lo escriban; si falla la red, reintenta y no lo deja mudo.
  oido = ' '; await manda(voz('yo')); await pasa(3e3); assert.match(enviados.at(-1)[1], /^No pude entender/); estado = 400; oido = 'x'; await manda(voz('yo')); await pasa(3e3); assert.match(enviados.at(-1)[1], /^No pude entender/);
  const k = enviados.length; estado = 503; await manda(voz('yo')); await pasa(6e5); assert.equal(enviados.length, k + 1); assert.match(enviados.at(-1)[1], /^No pude entender/);
  // Las órdenes también valen habladas, y se corrige lo que suena igual.
  estado = 200; ia = async (o) => { ultimo = o.messages.at(-1).content; return orden({}); }; oido = 'CUÁL ES LA TAZA, PAGÓ POR SINLI'; await manda(voz('yo')); await pasa(3e3); assert.equal(ultimo, 'Cuál es la tasa, pagó por Zinli'); oido = 'Barra cliente.'; await manda(voz('yo')); await pasa(2e4); assert.match(enviados.at(-1)[1], /Modo cliente/); oido = 'Barra admin'; await manda(voz('yo')); await pasa(2e4); assert.match(enviados.at(-1)[1], /^Modo administrador/);
  estado = 200; oido = 'Apagar clientes.'; await manda(voz('yo')); await pasa(3e3); assert.match(enviados.at(-1)[1], /Clientes apagado/);
});
test('una venta y un precio dictados se confirman por escrito', async () => {
  const antes = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).includes('/media/') ? new Response(new Uint8Array(9)) : antes(u, o)); let oido, hecho = 0; const run = env.AI.run; env.AI.run = async (m, o) => (m.includes('whisper') ? { text: oido } : run(m, o));
  const habla = async (t, o) => { oido = t; if (o) ia = async () => orden(o); await manda(voz('yo')); await pasa(3e3); return enviados.at(-1)[1]; }, s88 = (precio) => [{ producto: 'AUDIFONOS S88', cantidad: 1, precio }], precio = { accion: 'precio', productos: s88(80) };
  assert.match(await habla('el S88 cuesta 80', precio), /^Escuché: «el S88 cuesta 80»\n\n¿Cambio[^]*S88: \$80 BCV \(ahora \$18 BCV\)/); await pasa(3e3); assert.match(await habla('Sí.'), /por escrito/); await pasa(3e3); assert.match(await dile('s88', { accion: 'productos', texto: 's88' }), /\$18 BCV/);
  await habla('el S88 cuesta 80', precio); await pasa(3e3); assert.match(await dile('no', { accion: 'otra' }), /Escríbeme|hablas/); await pasa(3e3); await dile('sí', { accion: 'otra' }); assert.match(await dile('s88', { accion: 'productos', texto: 's88' }), /\$18 BCV/);
  await habla('el S88 cuesta 80', precio); await pasa(3e3); assert.match(await dile('Sí', precio), /\$80 BCV \(antes \$18 BCV\)/);
  crecea.preparar_venta = () => ({ codigo: 'v1', propuesta: 'Venta', fecha: 'hoy', productos: ['1 S88'], total: '$15', pagos: [] }); crecea.confirmar = () => { hecho++; return { resultado: 'Guardada.' }; };
  assert.match(await habla('vendí un S88 por zinli', { accion: 'vender', productos: s88(null), pagos: [{ metodo: 'zinli', monto: null }] }), /^Escuché[^]*¿La guardo/); await pasa(3e3); assert.match(await habla('Sí'), /necesito que me lo escribas/); assert.equal(hecho, 0); await pasa(3e3); assert.match(await dile('sí'), /^Listo/); assert.equal(hecho, 1);
});
test('un audio que falla no se lleva por delante otra respuesta', async () => {
  await enciende(); const antes = globalThis.fetch; let malo = true; globalThis.fetch = async (u, o) => (String(u).includes('/media/') ? new Response(new Uint8Array(9), { status: malo ? 503 : 200 }) : antes(u, o)); const run = env.AI.run; env.AI.run = async (m, o) => (m.includes('whisper') ? { text: 'cuánto cuesta' } : run(m, o));
  ia = async () => bien('A'); falla = 4; await manda(msj('c', 'hola')); await pasa(70e3); await manda(voz('c')); await pasa(4e5); malo = false; await pasa(6e5); assert.equal(enviados.filter((x) => x[0] === 'c').length, 1); assert.equal((await chats.get('c').storage.get('pend')).length, 0);
});
test('envía las fotos del catálogo a quien las pide', async () => {
  const cuerpos = [], antes = globalThis.fetch, F = 'https://t.com/assets/fotos/'; let malo = 0; globalThis.fetch = async (u, o) => { if (u.endsWith('/messages')) { const c = JSON.parse(o.body); if (c.attachmentUrl && malo) return new Response('no', { status: malo }); cuerpos.push([u.split('/').at(-2), c.attachmentUrl?.replace(F, '') || c.message, c.attachmentUrl && c.message, o.headers['idempotency-key']]); } return antes(u, o); };
  const T9 = { id: 't', nombre: 'RELOJ T900', precio: '$10,00', quedan: 3 }; crecea.buscar_productos = () => ({ productos: [...PS, T9], metodos_de_pago: ['zinli'] }); await enciende(); cuerpos.length = 0;
  let pide, esquema; const di = (t, fotos, mas) => { ia = async (o) => { pide = o.messages[0].content; esquema = o.response_format.json_schema.schema; return bien(t, { fotos, ...mas }); }; }, van = async (conv, t, k = 6e4) => { cuerpos.length = 0; await manda(msj(conv, t)); await pasa(k); return cuerpos.filter((x) => x[0] === conv).map((x) => x[1]); };
  di('Claro, aquí te las paso.', [1]); assert.deepEqual(await van('c', 'tienes fotos del s88?'), ['Claro, aquí te la paso. ¿Qué te parece?', 's88-1.jpg']); assert.equal(new Set(cuerpos.map((x) => x[3])).size, 2); assert.match(pide, /AUDIFONOS S88 \|[^\n]*con fotos\n/);
  // Ya enviadas: la pregunta siguiente no las repite, y si no las pide ni se le ofrece a la IA.
  di('Están en {precio 1} los S88.', [1], { productos: [1] }); di('Los S88 están en {precio 1}.', [1], { productos: [1] }); assert.deepEqual(await van('c', 'y cuanto cuestan?'), ['Los S88 están en $18 BCV.']); assert.equal(esquema.properties.fotos, undefined); assert.doesNotMatch(pide, /\| con fotos/);
  // De varios, una de cada uno con su nombre; nunca de un agotado.
  di('Mira, aquí te paso las fotos.', [1, 2, 3, 3, 9]); await van('d', 'mandame imagenes'); assert.deepEqual(cuerpos.filter((x) => x[0] === 'd').map((x) => x.slice(1, 3)), [['Mira, aquí te paso las fotos. ¿Cuál te gusta más?', undefined], ['s88-1.jpg', 'Audifonos S88 · $18 BCV'], ['t900-1.jpg', 'Reloj T900']]);
  di('Aquí te lo paso.', [3]); assert.deepEqual(await van('e', 'tienes video del t900?'), ['Aquí te lo paso. ¿Qué te parece?', 't900-2.mp4']); assert.deepEqual((await van('n', 'foto del t900 sin video')).slice(1), ['t900-1.jpg']); di('Claro, te la paso.', []); assert.deepEqual(await van('o', 'una foto'), ['¡Claro! ¿De cuál producto te gustaría ver fotos?']);
  // Al principio, una; si pide más, las que faltan sin repetir; y si ya las tiene todas, la web. La de otro producto sale igual.
  di('Claro.', [1]); assert.deepEqual((await van('p', 'foto del s88')).slice(1), ['s88-1.jpg']); assert.deepEqual(await van('p', 'mandame otra'), ['Claro. ¿Qué te parece?', 's88-2.jpg', 's88-3.jpg', 's88-4.jpg']); assert.match((await van('p', 'mas fotos del s88')).join(), /^Por aquí ya te pasé las que tengo[^,]*t\.com/); di('Claro.', [3]); assert.deepEqual((await van('p', 'otra foto, del t900')).slice(1), ['t900-1.jpg']);
  await van('p', 'algo mas barato'); assert.equal(esquema.properties.fotos, undefined);
  // «¿De cuál?» · «Del S88» sigue valiendo; prometer fotos que no hay, no.
  di('Claro, ¿de cuál?', []); await van('f', 'me envias fotos?'); di('Aquí van las fotos.', [1]); assert.equal((await van('f', 'del s88')).length, 2); di('Te paso las fotos.', []); assert.deepEqual(await van('g', 'fotos?'), ['¡Claro! ¿De cuál producto te gustaría ver fotos?']);
  // Lo que encontró Codex: fotos de otro producto, la web tomada por promesa, «cómo es el pago» y el video repetido.
  di('Aquí te las paso.', [3], { productos: [1] }); assert.ok(!(await van('j', 'fotos del s88')).some((x) => x.includes('t900'))); di('Aquí te las paso.', [3]); assert.ok(!(await van('k', 'fotos del s88')).some((x) => x.includes('t900')));
  di('Aquí tienes la web para ver las fotos: https://t.com', []); assert.deepEqual(await van('l', 'fotos de todo'), ['Aquí tienes la web para ver las fotos: https://t.com']);
  di('Puedes pagar por pago móvil.', [1]); assert.equal((await van('m', 'como es el pago del s88?')).length, 1); assert.equal(esquema.properties.fotos, undefined);
  di('Aquí te las paso.', [3]); assert.deepEqual(await van('e', 'ahora fotos del t900'), ['Aquí te la paso. ¿Qué te parece?', 't900-1.jpg']);
  // «¿Y del S88?» tras una foto manda la suya; si pregunta otra cosa, no.
  di('Claro.', [1]); assert.deepEqual(await van('e', 'y del s88?'), ['Claro. ¿Qué te parece?', 's88-1.jpg']); await van('e', 'y el t900 cuanto cuesta?'); assert.equal(esquema.properties.fotos, undefined);
  // Una foto rechazada no impide contestar; un fallo pasajero se reintenta con las mismas claves.
  malo = 400; di('Aquí te las paso.', [1]); assert.deepEqual(await van('h', 'fotos del s88'), ['Aquí te la paso. ¿Qué te parece?', 'No me dejó enviarte la foto. La puedes ver en la web: https://t.com']); malo = 503; await van('i', 'fotos del s88', 3e4); malo = 0; const k = cuerpos.find((x) => x[0] === 'i')[3]; await pasa(3e5); const mios = cuerpos.filter((x) => x[0] === 'i'); assert.deepEqual(mios.map((x) => x[3]), [k, k, `${k}-0`]);
  // El dueño también, y en modo cliente.
  assert.match(await dile('sin fotos'), /Todos tienen/); cuerpos.length = 0; await dile('mandame fotos del s88', { accion: 'productos', texto: 's88' }); assert.ok(cuerpos.some((x) => x[1] === 's88-1.jpg')); await dile('/cliente'); di('Aquí te las paso.', [1]); assert.equal((await van('yo', 'fotos del s88')).length, 2); await manda(msj('c', 'x', { text: '', attachments: [{ type: 'image' }] })); await pasa(6e4); assert.doesNotMatch(pide, /Parece que el cliente/);
});
test('lo que no sabe se lo pregunta a la tienda y le lleva la respuesta al cliente', async () => {
  const antes = globalThis.fetch; let k = 0, malo = 0; globalThis.fetch = async (u, o) => { if (malo && u.includes('/c/messages')) return new Response('no', { status: malo }); const r = await antes(u, o); return r.ok && u.endsWith('/messages') ? Response.json({ data: { messageId: `w${++k}` } }) : r; };
  let pide, dicta = { mensaje: 'Gracias por esperar, los S88 vienen en negro y blanco.' }, r = bien('Claro, lo consulto y te aviso, dame un momento.', { consulta: '¿De qué colores hay los S88?' });
  const ias = async (o) => { const c = o.response_format.json_schema.name; if (c === 'mensaje') return dicta; if (c === 'orden') return orden({}); pide = o.messages[0].content; return r; };
  const cita = async (t, id, conv = 'yo') => { const e = msj(conv, t); e.metadata = { quotedMessageId: id }; await manda(e); await pasa(3e3); return enviados.at(-1)[1]; }, llega = (conv) => enviados.filter((x) => x[0] === conv).map((x) => x[1]);
  await enciende(); ia = ias; await manda(msj('c', 'que colores hay?')); await pasa(6e4); assert.equal(llega('c').length, 1); assert.match(llega('yo')[0], /^Pregunta n\.º 1 de Ana \(\+584240000000\):\n«¿De qué colores hay los S88\?»\nEscribió: «que colores hay\?»/);
  // Insiste: la IA sabe que ya está preguntado y no se repite el aviso.
  await manda(msj('c', 'y entonces?')); await pasa(6e4); assert.match(pide, /todavía no contesta: «¿De qué colores/); assert.equal(llega('yo').length, 1);
  assert.match(await dile('preguntas'), /1\. Ana/); ia = ias; const id = "w3";
  assert.match(await cita('negro y blanco', id), /^Listo, le respondí a Ana:\n«Gracias por esperar, los S88 vienen en negro y blanco\.»[^]*«aprende 1»/); assert.equal(llega('c').at(-1), dicta.mensaje); assert.equal((await chats.get('c').storage.get('charla')).at(-1).t, dicta.mensaje);
  const van = llega('c').length; assert.match(await cita('rojo', id), /ya se la respondí/); assert.equal(llega('c').length, van); assert.match(await dile('aprende 1'), /^Aprendido[^]*negro y blanco/); ia = ias; await manda(msj('d', 'x')); await pasa(6e4); assert.match(pide, /la respuesta es: negro y blanco/);
  // «responde 2: …», y si la IA cambia un número o un «no», van las palabras de la tienda.
  dicta = { mensaje: 'Gracias por esperar, cuesta 5 dólares.' }; await dile('responde 2: 3 dólares'); assert.equal(llega('d').at(-1), '¡Gracias por esperar! 3 dólares'); await manda(msj('e', 'x')); await pasa(6e4); dicta = { mensaje: 'Sí hacemos envíos.' }; ia = ias; await dile('responde 3 no hacemos envíos'); assert.equal(llega('e').at(-1), '¡Gracias por esperar! no hacemos envíos');
  assert.match(await dile('responde 99: hola'), /ninguna pregunta/); ia = ias;
  // Un mensaje suelto se confirma antes de enviarlo.
  await manda(msj('f', 'x')); await pasa(6e4); dicta = { mensaje: 'Gracias por esperar, solo rojo.' }; await manda(msj('yo', 'solo rojo')); await pasa(3e3); assert.match(enviados.at(-1)[1], /respuesta para Ana/); assert.equal(llega('f').length, 1); await pasa(3e3); await manda(msj('yo', 'sí')); await pasa(3e3); assert.equal(llega('f').at(-1), dicta.mensaje);
  // Si alguien lo atiende desde el teléfono, la pregunta se cierra. Si promete consultar sin decir qué, se pregunta lo que escribió.
  r = bien('Déjame consultarlo.'); await manda(msj('g', 'es original?')); await pasa(6e4); assert.match(llega('yo').at(-1), /«es original\?»/); await manda(nuestro('g', 'hola')); assert.match(await dile('responde 5: sí'), /ya atendió/); ia = ias; await pasa(TIEMPOS.dentro);
  // Un rechazo de WhatsApp se le cuenta; un fallo pasajero se reintenta con la misma clave.
  r = bien('Lo consulto y te aviso.', { consulta: 'otra' }); await manda(msj('c', 'otra')); await pasa(6e4); malo = 400; assert.match(await dile('responde 6: sí'), /no me dejó/); ia = ias; malo = 503; const antesDe = llega('c').length; await manda(msj('yo', 'responde 6: sí')); await pasa(3e3); malo = 0; await pasa(2e5); assert.equal(llega('c').length, antesDe + 1);
  assert.match(await dile('/cliente'), /Modo cliente/); ia = ias; await manda(msj('yo', 'otra?')); await pasa(2e4); assert.match(enviados.at(-1)[1], /les preguntaría a ustedes: «otra»/);
});
test('si nadie de la tienda puede recibir la pregunta, sale con su siguiente mensaje', async () => {
  await enciende(); await pasa(23.5 * 36e5); ia = async () => bien('Lo consulto y te aviso.', { consulta: '¿Trae cable?' }); await manda(msj('c', 'trae cable?')); await pasa(6e4); assert.deepEqual(enviados.map((x) => x[0]), ['c']);
  assert.match(await dile('estado'), /^Pregunta n\.º 1 de Ana[^]*¿Trae cable\?/); assert.match(enviados.at(-2)[1], /^Clientes: encendido/); assert.doesNotMatch(await dile('estado'), /Pregunta/);
});
test('la pregunta va primero al primer número de la tienda', async () => {
  env.DUENOS = '584249999999,584121112233'; await enciende(); const ella = (t) => msj('ella', t, { sender: { id: '584249999999', name: 'E' } }); await manda(ella('estado')); await pasa(3e3); enviados = [];
  ia = async () => bien('Lo consulto y te aviso.', { consulta: 'a' }); await manda(msj('c', 'a?')); await pasa(6e4); assert.deepEqual(enviados.map((x) => x[0]), ['c', 'ella']);
});
test('lo que encontró Codex en las preguntas a la tienda', async () => {
  const antes = globalThis.fetch; let k = 0; globalThis.fetch = async (u, o) => { const r = await antes(u, o); return u.endsWith('/messages') ? Response.json({ data: { messageId: `w${++k}` } }) : r; };
  env.DUENOS = '584121112233,584249999999'; await enciende(); const de = (conv, t, id) => { const e = msj(conv, t, conv === 'el' ? { sender: { id: '584249999999' } } : {}); if (id) e.metadata = { quotedMessageId: id }; return e; };
  // Seis preguntas sin nadie a quien avisar: salen de cinco en cinco y cada una en su mensaje.
  await pasa(23.5 * 36e5); let q = 0; ia = async (o) => (o.response_format.json_schema.name === 'mensaje' ? { mensaje: 'x' } : bien('Lo consulto y te aviso.', { consulta: `duda ${++q}` })); for (let i = 1; i <= 6; i++) await manda(msj(`c${i}`, 'hola')); await pasa(6e4); enviados = [];
  await manda(de('yo', 'estado')); await pasa(3e3); assert.equal(enviados.length, 6); assert.doesNotMatch(enviados[0][1], /Pregunta/); await manda(de('yo', 'estado')); await pasa(3e3); assert.equal(enviados.length, 8); assert.match(enviados[7][1], /n\.º 6/);
  // Dos dueños contestan a la vez: al cliente le llega una sola.
  enviados = []; await manda(de('yo', 'responde 1: rojo')); await manda(de('el', 'responde 1: azul')); await pasa(3e3); assert.equal(enviados.filter((x) => x[0] === 'c1').length, 1); assert.match(enviados.find((x) => x[0] === 'el')[1], /ya le contestó|ya se la respondí/);
  // Si falla la Tienda después de un «sí» a lo dictado, el reintento no confirma la venta pendiente.
  let ventas = 0; crecea.preparar_venta = () => ({ codigo: 'v1', propuesta: 'Venta', fecha: 'hoy', productos: ['1 S88'], total: '$15', pagos: [] }); crecea.confirmar = () => { ventas++; return { resultado: 'Guardada.' }; };
  await dile('vendi un s88', { accion: 'vender', productos: [{ producto: 'AUDIFONOS S88', cantidad: 1, precio: null }], credito: true }); await chats.get('yo').storage.put('dictado', { t: 'responde 2: verde', vista: reloj }); await pasa(3e3);
  ia = async () => ({ mensaje: 'x' }); const t = env.TIENDA.get; let rotas = 1; env.TIENDA.get = (n) => { const o = t(n); return { fetch: async (u, p) => { if (u.endsWith('/consulta') && rotas-- > 0) throw new Error('caída'); return o.fetch(u, p); } }; };
  enviados = []; await manda(msj('yo', 'sí')); await pasa(2e5); assert.equal(ventas, 0); assert.equal(enviados.filter((x) => x[0].startsWith('c')).length, 1);
  // Si falla al guardar la pregunta, se reintenta sin repetir nada al cliente.
  ia = async () => bien('Lo consulto y te aviso.', { consulta: 'nueva' }); env.TIENDA.get = (n) => { const o = t(n); return { fetch: async (u, p) => { if (u.endsWith('/consulta') && p.body.includes('nueva') && rotas-- > -1) throw new Error('caída'); return o.fetch(u, p); } }; }; rotas = 0; enviados = []; await manda(msj('z', 'nueva?')); await pasa(2e5); assert.equal(new Set(enviados.filter((x) => x[0] === 'z').map((x) => x[2])).size, 1); assert.equal(enviados.filter((x) => /Pregunta/.test(x[1])).length, 1); assert.equal((await chats.get('z').storage.get('charla')).length, 2);
});
test('aprende de los chats pasados solo lo que un dueño aprueba', async () => {
  const ms = (...xs) => xs.map(([direction, message, mas], i) => ({ direction, message, createdAt: new Date(1.7e12 + i * 6e4).toISOString(), sentVia: null, ...mas })).reverse(), E = 'incoming', T = 'outgoing';
  const CH = { a: ms([E, 'hacen delivery?'], [T, 'Si, en Barinas de lunes a sabado, mi numero es 0424 1234567 y a@b.com'], [T, 'RESPUESTA DEL BOT', { sentVia: 'api' }]), b: ms([E, 'el s88 trae cable?'], [T, 'si trae cable tipo c']), solo: ms([E, 'hola']), vacio: [] };
  const antes = globalThis.fetch, vistos = []; let malo = 0; globalThis.fetch = async (u, o) => { if (o?.method === 'POST' || !u.includes('/inbox/')) return antes(u, o); vistos.push(u); if (malo-- > 0) return new Response('', { status: 503 }); const x = new URL(u); if (x.pathname.endsWith('/conversations')) return Response.json(x.searchParams.get('cursor') ? { data: [{ id: 'a', participantId: '1' }, { id: 'vacio', participantId: '4' }], pagination: { hasMore: false } } : { data: [{ id: 'mio', participantId: '584121112233' }, { id: 'b', participantId: '2' }, { id: 'solo', participantId: '3' }], pagination: { hasMore: true, nextCursor: 'z' } }); return Response.json({ messages: CH[x.pathname.split('/').at(-2)] }); };
  let leido, juntado; const P = [{ pregunta: '¿Hacen delivery?', respuesta: 'Sí, en Barinas, de lunes a sábado.' }, { pregunta: '¿Los S88 traen cable?', respuesta: 'Sí, traen cable tipo C.' }, { pregunta: '¿Cuánto cuesta?', respuesta: 'Cuesta 15.' }, { pregunta: '¿Garantía?', respuesta: '30 días' }, { pregunta: '¿Teléfono?', respuesta: 'Al [número]' }];
  const ias = async (o) => { const c = o.response_format.json_schema.name, t = o.messages[1].content; if (c === 'pares') { leido = t; return { pares: P }; } if (c === 'propuestas') { juntado = t; return { propuestas: P.map((x) => ({ ...x, veces: 2 })) }; } return c === 'orden' ? orden({}) : bien('ok'); };
  // Los chats viven en Tienda: sus alarmas también corren.
  const corre = async (ms2) => { const fin = reloj + ms2; for (;;) { const t = env.TIENDA.os.get('estudio'), a = t?.storage.a; if (!a || a > fin) break; reloj = Math.max(reloj, a); t.storage.a = null; await t.alarm(); } await pasa(Math.max(0, fin - reloj)); };
  ia = ias; malo = 1; assert.match(await dile('aprender de los chats'), /unos minutos/); ia = ias; assert.match(await dile('aprende de los chats'), /Ya los estoy leyendo/); ia = ias; await corre(3e5);
  assert.match(leido, /Cliente: hacen delivery\?\nTienda: Si, en Barinas/); for (const x of ['1234567', 'a@b', 'BOT', 'hola']) assert.ok(!leido.includes(x), x); assert.ok(!vistos.some((u) => u.includes('/mio/'))); assert.doesNotMatch(juntado, /Cuesta|30 días|\[número/);
  const m = enviados.at(-1); assert.equal(m[0], 'yo'); assert.match(m[1], /^Leí 2 chats de clientes y encontré 2 respuestas[^]*1\. «¿Hacen delivery\?»\nRespondo: Sí, en Barinas[^]*\(2 veces\)[^]*2\. /); assert.doesNotMatch(m[1], /3\. /);
  const almacen = env.TIENDA.os.get('estudio').storage; assert.deepEqual([await almacen.get('estudio'), await almacen.get('pares')], [undefined, undefined]);
  // Nada se usa hasta aprobarlo.
  assert.match(await dile('lo aprendido'), /Todavía no/); assert.match(await dile('corrige 2: sí, cable tipo C y estuche'), /^Aprendido: 2[^]*1\. «¿Hacen/); assert.match(await dile('aprueba 7'), /ninguna propuesta/); assert.match(await dile('aprueba todas'), /^Aprendido: 1[^]*No quedan más/);
  const sabe = await dile('lo aprendido'); assert.match(sabe, /cable tipo C y estuche/); assert.match(sabe, /lunes a sábado/); assert.match(await dile('propuestas'), /No tengo propuestas/);
  // Una segunda lectura no propone lo ya sabido con el mismo número, y sin historial lo dice.
  ia = ias; await dile('lee los chats'); ia = ias; await corre(3e5); assert.match(enviados.at(-1)[1], /3\. «¿Hacen/); assert.match(await dile('descarta 3 y 4'), /^Descartadas: 3, 4/); for (const k in CH) CH[k] = []; ia = ias; await dile('leer chats'); ia = ias; await corre(3e5); assert.match(enviados.at(-1)[1], /no guardan mensajes/);
});
test('lo que encontró Codex al aprender de los chats', async () => {
  const { guion, deEstudio, saca, junta } = await import('../whatsapp/estudio.js'), ia1 = (r) => ({ run: async () => ({ response: r }) });
  assert.equal(guion([{ direction: 'incoming', message: 'soy maria pérez', createdAt: '2026-01-01' }, { direction: 'outgoing', message: 'hola María', createdAt: '2026-01-02' }], 'María Pérez').includes('Pérez'), false);
  assert.deepEqual(await saca(ia1({ pares: [{ pregunta: '¿Entregan a [nombre]?', respuesta: 'Sí' }, { pregunta: '¿Su número 0424 1234567?', respuesta: 'Sí' }, { pregunta: '¿Entregan?', respuesta: 'Sí' }] }), 'T', ['Tienda: Sí']), [{ pregunta: '¿Entregan?', respuesta: 'Sí' }]); assert.deepEqual(await junta(ia1(null), 'T', [], []), []);
  await enciende(); const t = () => env.TIENDA.os.get('estudio').storage, p = (n) => ({ n, pregunta: `p${n}`, respuesta: `r${n}`, veces: 1 }); await dile('propuestas'); await t().put({ propuestas: [1, 2, 3, 13, 14, 15].map(p), ultima: 15 });
  // Sin haberlas visto no se aprueba nada; cada dueño aprueba solo lo que recibió.
  assert.match(await dile('aprueba todas'), /No te he mostrado/); assert.match(await dile('aprueba 1'), /No te he mostrado/); await dile('propuestas'); assert.match(await dile('aprueba 1,3'), /^Aprendido: 1, 3\./); assert.deepEqual((await t().get('propuestas')).filter((x) => x.lista).map((x) => x.n), [1, 3]);
  // Sin los dos puntos, «corrige» es de la venta.
  ia = async () => orden({ pregunta: '¿cuál venta?' }); assert.match(await dile('corrige 2 audífonos a 15 dólares'), /cuál venta|Escríbeme/); assert.equal((await t().get('propuestas'))[1].lista, undefined);
  // Si el mensaje con las siguientes no sale, no cuentan como vistas. Otra lectura conserva las pendientes y un cursor repetido no la deja en bucle.
  const antes = globalThis.fetch; let vueltas = 0; globalThis.fetch = async (u, o) => { if (o?.method === 'POST' || !u.includes('/inbox/')) return antes(u, o); vueltas++; return Response.json({ data: [], pagination: { hasMore: true, nextCursor: 'igual' } }); };
  await dile('aprender de los chats'); for (let i = 0; i < 9 && t().a; i++) { reloj = Math.max(reloj, t().a); t().a = null; await env.TIENDA.os.get('estudio').alarm(); } assert.equal(vueltas, 2); assert.equal(await t().get('estudio'), undefined); assert.deepEqual((await t().get('propuestas')).map((x) => x.n), [2, 13, 14, 15]);
});
test('de noche avisa una vez, se lo cuenta a la tienda y contesta al abrir si nadie lo hizo', async () => {
  const N = { NOCHE: '23-8' }, ve = (x) => Date.parse(`${x}-04:00`);
  assert.equal(noche(N, ve('2027-01-15T22:59:59')), null); assert.equal(noche(N, ve('2027-01-15T23:00:00')).abre, ve('2027-01-16T08:00:00')); assert.deepEqual(noche(N, ve('2027-01-15T23:30:00')), noche(N, ve('2027-01-16T07:59:59'))); assert.equal(noche(N, ve('2027-01-16T08:00:00')), null); assert.equal(noche({}, ve('2027-01-15T23:30:00')), null);
  env.NOCHE = '23-8'; reloj = ve('2027-01-15T22:30:00'); await enciende(); reloj = ve('2027-01-15T23:10:00'); let pide = ''; ia = async (o) => { pide = o.messages[0].content; return bien('Sí tenemos. ¿Cuál buscas?'); };
  for (const c of ['c', 'd']) await manda(msj(c, 'tienen relojes?')); await pasa(6e4); await manda(msj('c', 'el t900')); await pasa(6e4);
  assert.deepEqual(enviados.map((x) => x[0]).sort(), ['c', 'd', 'yo', 'yo']); assert.match(enviados.find((x) => x[0] === 'c')[1], /fuera de horario/); assert.match(enviados.find((x) => x[0] === 'yo')[1], /Ana[^]*tienen relojes\?[^]*8:00/); assert.equal(pide, '');
  // Alguien de la tienda contesta a «d» de madrugada: ese ya no lo toca el bot.
  enviados = []; reloj = ve('2027-01-16T07:00:00'); await manda(nuestro('d', 'hola, sí')); await pasa(59 * 6e4); assert.equal(enviados.length, 0); await pasa(10 * 6e4); assert.deepEqual(enviados.map((x) => x.slice(0, 2)), [['c', '¡Buenos días! Sí tenemos. ¿Cuál buscas?']]); assert.match(pide, /escribió anoche/); assert.match(pide, /cuentapasos/);
  await manda(msj('c', 'gracias')); await pasa(6e4); assert.doesNotMatch(pide, /escribió anoche/);
});
test('explica cada producto solo cuando se habla de él, y la lámpara armada tiene su propio precio', async () => {
  crecea.buscar_productos = () => ({ productos: [...PS, { id: 'l', nombre: 'LÁMPARA CUADRADAS', precio: '$8,00', quedan: 2 }, { id: 'h', nombre: 'HEXAGONAL ROSAS', precio: '$10,00', quedan: 1 }], tasa_de_hoy: 100 }); env.PRECIOS = '{"Audífonos s88":18,"lámpara cuadradas":12,"hexagonal rosas":15}'; await enciende(); let pide;
  const di = async (conv, t, r) => { ia = async (o) => { pide = o.messages[0].content; return bien(r); }; await manda(msj(conv, t)); await pasa(6e4); return enviados.filter((x) => x[0] === conv).at(-1)?.[1]; };
  assert.equal(await di('c', 'precio de la lampara cuadrada para regalar', 'La lámpara cuadrada viene desarmada en {precio 3}, y si la prefieres armada, en {precio 4}. ¿Cuál quieres?'), 'La lámpara cuadrada viene desarmada en $12 BCV, y si la prefieres armada, en $17 BCV. ¿Cuál quieres?');
  assert.match(pide, /Vienen desarmadas/); assert.doesNotMatch(pide, /cuentapasos|térmica/); assert.match(pide, /6\. LÁMPARA HEXAGONAL ARMADA \| \$20 BCV \| disponible/);
  await di('d', 'que es un humificador?', 'Humidifica el ambiente. ¿Quieres ver alguno?'); assert.match(pide, /gotitas de esencia/); assert.doesNotMatch(pide, /desarmada en/); await di('e', 'hola', 'Hola'); assert.doesNotMatch(pide, /explica de estos productos/); await di('f', 'en divisas la hexagonal para regalar', 'La hexagonal desarmada está en {divisas 5} y la armada en {divisas 6}, en divisas.'); assert.match(pide, /en divisas \$15/);
  const ps = [{ nombre: 'LÁMPARA CUADRADAS', precio: 'x', quedan: 1, armada: false }, { nombre: 'LÁMPARA CUADRADAS ARMADA', precio: 'y', quedan: 1, armada: true }, { nombre: 'HEXAGONAL ROSAS', precio: 'z', quedan: 1, armada: false }, { nombre: 'HEXAGONAL ROSAS ARMADA', precio: 'w', quedan: 1, armada: true }], mal = (t) => reparo(bien(t), ps, { CATALOGO: CAT, WEB: 'https://t.com' });
  for (const t of ['La lámpara cuadrada armada está en {precio 1} y desarmada en {precio 2}.', 'La lámpara cuadrada está en {precio 2}.', 'La lámpara cuadrada está en {precio 1} armada.', 'La lámpara cuadrada viene desarmada en {precio 1} y armada en {precio 4}.']) assert.match(mal(t) || '', /armada|precio/); for (const t of ['La lámpara cuadrada está en {precio 1}.', 'La lámpara cuadrada desarmada está en {precio 1} y armada en {precio 2}. ¿La quieres armada o desarmada?', 'La lámpara cuadrada está en {precio 1} desarmada o en {precio 2} armada.', 'La lámpara cuadrada viene desarmada en {precio 1}, y si la prefieres ya armada, en {precio 2}.', 'La lámpara cuadrada desarmada está en {precio 1} y armada en {precio 2}. También la entregamos desarmada.', 'Las cuadradas vienen desarmadas en {precio 1} y las hexagonales armadas en {precio 4}.']) assert.equal(mal(t), null);
});
test('lo que encontró Codex en el horario de noche', async () => {
  const ve = (x) => Date.parse(`${x}-04:00`); env.NOCHE = '23-8'; reloj = ve('2027-01-15T22:00:00'); await enciende();
  // Se hizo de noche mientras pensaba: sale el aviso, no la respuesta.
  reloj = ve('2027-01-15T22:59:45'); ia = async () => { reloj = ve('2027-01-15T23:00:05'); return bien('Sí hay.'); }; await manda(msj('c', 'hay relojes?')); await pasa(6e4); assert.deepEqual(enviados.filter((x) => x[0] === 'c').map((x) => /fuera de horario/.test(x[1])), [true]);
  // Si el aviso falla, se reintenta con la misma clave.
  enviados = []; falla = 1; await manda(msj('d', 'hola')); await pasa(3e5); const d = enviados.filter((x) => x[0] === 'd'); assert.equal(d.length, 1); assert.match(d[0][2], /^noche-/); assert.equal(enviados.filter((x) => x[0] === 'yo').length, 1);
  // Alguien de la tienda contesta mientras se escucha el audio: no sale el aviso.
  const antes = Chat.prototype.oye; Chat.prototype.oye = async function (c, p) { await manda(nuestro('e', 'ya te atiendo')); return p; }; enviados = []; await manda(msj('e', 'hola')); await pasa(6e4); Chat.prototype.oye = antes; assert.equal(enviados.filter((x) => x[0] === 'e').length, 0);
  // Escribió mucho durante la noche: por la mañana se lee desde lo primero.
  let visto = ''; ia = async (o) => { const v = o.messages.map((x) => x.content).join(); if (v.includes('linea17.')) visto = v; return bien('Sí.'); }; for (let i = 0; i < 18; i++) await manda(msj('f', `linea${i}.`)); reloj = ve('2027-01-16T08:06:00'); await pasa(2e6); assert.match(visto, /linea0\./); assert.match(enviados.filter((x) => x[0] === 'f').at(-1)[1], /^¡Buenos días! Sí/);
});
test('la lámpara que ofrece es de la forma que pidió el cliente', async () => {
  crecea.buscar_productos = () => ({ productos: [{ id: 'n', nombre: 'NUBE TULIPAN', precio: '$8,00', quedan: 6 }, { id: 'l', nombre: 'LÁMPARA CUADRADAS', precio: '$8,00', quedan: 21 }], tasa_de_hoy: 100 }); env.PRECIOS = '{"nube tulipan":12,"lámpara cuadradas":12}'; await enciende();
  const nube = 'La lámpara de nube viene desarmada en {precio 1} y armada en {precio 2}. ¿La quieres?', cubo = 'La lámpara de cubo de tulipanes viene desarmada en {precio 3} y armada en {precio 4}. ¿La quieres?', va = async (c, t, rs) => { let k = 0, nota; ia = async (o) => { nota = o.messages[0].content; return rs[Math.min(k++, rs.length - 1)]; }; await manda(msj(c, `${t} para regalar`)); await pasa(6e4); return [enviados.filter((x) => x[0] === c).at(-1)[1], k, nota]; };
  let r = await va('c', 'Hola tienen lamparas de tulipanes de cubo?', [bien(nube, { productos: [1] }), bien(cubo, { productos: [3] })]); assert.match(r[0], /cubo de tulipanes viene desarmada en \$12 BCV y armada en \$17/); assert.equal(r[1], 2); assert.match(r[2], /pidió LÁMPARA CUADRADA DE CUBO \(número 3\)/);
  // Lo que encontró Codex: descartar una forma, cambiar de idea, declarar la buena enseñando otra y nombrar solo la flor.
  r = await va('w', 'no la de nube, quiero la de cubo', [bien(nube, { productos: [1, 3] }), bien(cubo, { productos: [3] })]); assert.equal(r[1], 2); r = await va('w', 'mejor la otra que me ofreciste', [bien(nube, { productos: [1] })]); assert.equal(r[1], 1);
  r = await va('z', 'tienen tulipanes?', [bien('La de tulipanes desarmada está en {precio 3}. ¿La quieres?', { productos: [3] })]); assert.equal(r[1], 1); assert.match(r[2], /Lámparas de flores/);
  // «Cuadrada», «cuadrado» y «cúbica» son la de cubo.
  for (const [i, t] of ['lampara cuadrada de tulipanes', 'el cuadrado cuanto cuesta', 'la lámpara cúbica', 'los cubitos de flores'].entries()) { r = await va(`q${i}`, t, [bien(nube, { productos: [1] }), bien(cubo, { productos: [3] })]); assert.equal(r[1], 2, t); assert.match(r[0], /cubo/); }
  r = await va('d', 'tienes la de nube?', [bien(nube, { productos: [1] })]); assert.equal(r[1], 1); r = await va('d', 'y de cubo?', [bien(cubo, { productos: [3] })]); assert.equal(r[1], 1);
});
test('da el horario de la tienda aunque haya una nota de entregas, y siempre termina en pregunta', async () => {
  env.HORARIO = 'Trabajamos de lunes a sábado de 8am a 6pm'; env.CIERRE = '¿Te puedo ayudar con algo más?'; await enciende(); let pide; const va = async (c, t, r, mas) => { ia = async (o) => { pide = o.messages[0].content; return bien(r, mas); }; await manda(msj(c, t)); await pasa(6e4); return enviados.filter((x) => x[0] === c).at(-1)[1]; };
  for (const t of ['Trabajamos de lunes a sábado de 8am a 6pm.', 'Trabajamos de lunes a sábado de 8 a 6.', 'Trabajamos de lunes a sábado, de 8:00 a 6:00.', 'Trabajamos de lunes a sábado de 8:30am a 6pm.', 'Trabajamos de lunes a sábado, de 8:30 a 6.', 'Trabajamos de lunes a sábado de 8 a. m. a 6 p. m.']) assert.equal(await va(t, 'que horarios manejan?', t), `${t} ¿Te puedo ayudar con algo más?`);
  for (const [f, x] of [['2026-12-28T08:29', false], ['2026-12-28T08:30', true], ['2026-12-28T17:59', true], ['2026-12-28T18:00', false], ['2026-12-27T10:00', false], ['2027-01-02T10:00', true]]) assert.equal(abierta('1-6 8:30-18:00', Date.parse(`${f}:00-04:00`)), x, f); assert.equal(abierta(''), null);
  assert.match(pide, /Horario de la tienda: Trabajamos de lunes a sábado de 8am a 6pm/); assert.doesNotMatch(pide, /no aparece \(horario/);
  for (const t of ['El precio bajó de 8 a 6 dólares.', 'Trabajamos para bajarlo de 8 a 6 dólares.', 'El precio bajó de 8 a 6.']) assert.ok(reparo(bien(t), [], { CATALOGO: CAT, WEB: 'https://t.com', HORARIO: 'x' }), t); assert.equal(await va('g', 'hasta pronto', '¡Hasta pronto!'), '¡Hasta pronto!');
  await va('h', 'hola', 'Hola. Te puedo ayudar con algo más?'); assert.equal(await va('h', 'ok', 'Aquí estamos.'), 'Aquí estamos.');
  assert.equal(await va('d', 'gracias', 'Con gusto.'), 'Con gusto.'); assert.equal(await va('e', 'me llegó dañado', 'Lamento mucho lo ocurrido.', { persona: true }), 'Lamento mucho lo ocurrido.'); assert.equal(await va('f', 'hola', '¿Qué buscas?'), '¿Qué buscas?');
});
test('el precio del delivery se consulta cuando ya se sabe la zona y el producto', async () => {
  await enciende(); let k = 0; const va = async (t, consulta) => { ia = async () => (k++, bien(t, { consulta })); enviados = []; await manda(msj('c', 'Cuanto el delivery?')); await pasa(6e4); return enviados.map((x) => x[1]); };
  assert.deepEqual(await va('Claro, lo consulto y te aviso, dame un momento. ¿En qué zona te encuentras?', '¿Cuánto cuesta el delivery?'), ['Claro, ¿en qué zona te encuentras?']); assert.equal(k, 1);
  assert.deepEqual(await va('Hacemos delivery en Barinas. Lo consulto, ¿qué producto te gustaría llevar?', '¿Cuánto cuesta el delivery al centro? No ha mencionado el producto.'), ['Hacemos delivery en Barinas. ¿Qué producto te gustaría llevar?']);
  assert.deepEqual(await va('Lo averiguo. ¿Para qué zona sería?', '¿Cuánto cuesta el delivery?'), ['Claro, ¿para qué zona sería?']); for (const q of ['¿En cuánto sale el delivery del T900?', '¿Cuánto sale el delivery para un par de audífonos?', '¿Cuánto cuesta el delivery para unos audífonos?', '¿Cuánto cuesta el delivery por unos audífonos S88?', '¿Cuánto cuesta el delivery para 2 relojes?', '¿Cuánto cuesta el delivery de los audífonos a domicilio?', '¿Cuánto cuesta el delivery para un reloj T900?', '¿Cuánto cuesta el delivery para el reloj T900?']) assert.deepEqual(await va('Lo consulto. ¿Para qué zona sería?', q), ['Claro, ¿para qué zona sería?'], q);
  assert.deepEqual(await va('Claro, lo consulto y te aviso, dame un momento. ¿Para qué zona sería el envío y qué audífonos te gustarían?', '¿Cuánto cuesta el delivery para unos audífonos?'), ['Claro, ¿para qué zona sería el delivery y qué audífonos te gustarían?']);
  crecea.buscar_productos = () => ({ productos: [...PS, { id: 'm', nombre: 'AUDIFONOS M10', precio: '$9,00', quedan: 2 }, { id: 'n', nombre: 'NUBE TULIPAN', precio: '$8,00', quedan: 6 }, { id: 'l', nombre: 'LÁMPARA CUADRADAS', precio: '$8,00', quedan: 2 }], tasa_de_hoy: 100 }); env.PRECIOS = '{"audifonos s88":18,"audifonos m10":12,"nube tulipan":12,"lámpara cuadradas":12}';
  assert.deepEqual(await va('Lo consulto y te aviso. ¿Cuáles audífonos te gustarían?', '¿Cuánto cuesta el delivery a Alto Barinas para unos audífonos?'), ['Claro, ¿cuáles audífonos te gustarían?']);
  // Con los datos, o si no es por el precio, se consulta aunque pregunte otra cosa.
  for (const [t, q] of [['Lo consulto y te aviso. ¿Qué otro producto te gustaría llevar?', '¿Cuánto cuesta el delivery al centro? Lleva unos S88'], ['Lo consulto y te aviso. ¿En qué zona estás?', '¿Hacen delivery los domingos?'], ['Lo consulto y te aviso. ¿Cuál es tu dirección exacta?', '¿Cuánto cuesta el delivery? Zona: Alto Barinas. Lleva un T900'], ['Lo consulto y te aviso. ¿En qué zona estás?', '¿Cuánto cuesta el delivery por Alto Barinas para el T900?'], ['Lo consulto y te aviso. ¿Qué modelo de cargador te gustaría ver?', '¿Cuánto cuesta el delivery a Palma de Oro? Lleva unos S88'], ['Lo consulto y te aviso. ¿Qué otra lámpara y cuál te gustaría ver?', '¿Cuánto cuesta el delivery a Alto Barinas? Lleva la lámpara de nube']]) assert.equal((await va(t, q)).length, 2, q);
  ia = async () => bien('Claro, lo consulto y te aviso, dame un momento. ¿Es para regalo?', { consulta: '¿Cuánto cuesta el delivery a Alto Barinas? Lleva unos S88' }); await manda(msj('c', 'a alto barinas, unos s88')); await pasa(6e4); assert.match(enviados.at(-1)[1], /delivery a Alto Barinas\? Lleva unos S88/); assert.equal(enviados.at(-1)[0], 'yo');
});
test('sin cupo de IA no se queda callado y contesta lo pendiente cuando vuelve', async () => {
  const nada = async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); }, de = (c) => enviados.filter((x) => x[0] === c).map((x) => x[1]);
  reloj = Date.parse('2027-01-15T18:17:00-04:00'); await enciende(); ia = nada; await manda(msj('c', 'que precio el delivery?')); await pasa(6e4);
  assert.equal(de('c').length, 1); assert.match(de('c')[0], /un momento/); assert.equal(de('yo').length, 1); assert.match(de('yo')[0], /cupo[^]*Ana[^]*delivery/);
  await manda(msj('c', 'Hola?')); await pasa(3 * 36e5); assert.equal(de('c').length, 1); assert.equal(de('yo').length, 1);
  let visto; ia = async (o) => { visto = o.messages.slice(1).map((x) => x.content).join('|'); return bien('¿Para qué zona sería?'); }; await pasa(36e5); assert.deepEqual(de('c').slice(1), ['¿Para qué zona sería?']); assert.match(visto, /delivery[^]*Hola/);
  // Si alguien de la tienda ya le contestó, no repite.
  ia = nada; await manda(msj('z', 'hola')); await pasa(6e4); await manda(nuestro('z', 'Ya te atiendo')); ia = async () => bien('Hola'); await pasa(26 * 36e5); assert.equal(de('z').length, 1);
  // A un dueño se lo dice en el momento, también probando como cliente.
  enviados = []; await manda(msj('yo', '/cliente')); await pasa(2e3); ia = nada; await manda(msj('yo', 'Hola, que precio el delivery?')); await pasa(6e4); assert.equal(de('yo').length, 2); assert.match(de('yo')[1], /cupo gratis de IA[^]*24 horas/);
  // La orden que viene detrás de una consulta sí se cumple.
  enviados = []; await manda(msj('yo', 'y los relojes?')); await manda(msj('yo', 'apagar clientes')); await pasa(6e4); assert.match(de('yo').join('|'), /cupo gratis[^]*Clientes apagado/); await enciende();
  // Si WhatsApp falla, se repite solo lo que faltó y no se pierde la pregunta.
  ia = nada; reloj = Date.parse('2027-01-20T12:00:00-04:00'); await enciende(); await manda(msj('w', 'hay lámparas?')); falla = 3; await pasa(20 * 6e4); assert.equal(de('w').length, 1); assert.equal(de('yo').length, 1);
  await manda(msj('v', 'hay cables?')); falla = 99; await pasa(36e5); falla = 0; assert.equal(de('v').length, 0); ia = async () => bien('Claro, ¿cuál buscas?'); await pasa(8 * 36e5); assert.deepEqual([de('v'), de('w').slice(1)], [['Claro, ¿cuál buscas?'], ['Claro. Aquí puedes ver las lámparas con fotos: https://t.com/categoria/jardines/\n\n¿Cuál buscas?']]);
  // Si se hizo de noche mientras pensaba, manda el horario de noche.
  env.NOCHE = '22-8'; reloj = Date.parse('2027-01-21T21:59:45-04:00'); await enciende(); ia = async () => { reloj = Date.parse('2027-01-21T22:00:05-04:00'); return nada(); }; await manda(msj('u', 'hola')); await pasa(12e4); assert.equal(de('u').length, 1); assert.match(de('u')[0], /fuera de horario/);
  ia = async () => bien('Buen día, ¿qué buscas?'); await pasa(11 * 36e5); assert.deepEqual(de('u').slice(1), ['Buen día, ¿qué buscas?']);
  // Avisado antes de las 10 p. m., de noche no se repite; y si una persona lo resolvió, lo siguiente que pregunte se avisa otra vez.
  ia = nada; reloj = Date.parse('2027-01-22T21:45:00-04:00'); await enciende(); await manda(msj('t', 'hay relojes?')); await pasa(4 * 36e5); assert.equal(de('t').length, 1); assert.equal(de('yo').length, 1);
  ia = async () => bien('Sí, ¿cuál buscas?'); await pasa(8 * 36e5); assert.deepEqual(de('t').slice(1), ['Sí. Aquí puedes ver los relojes con fotos: https://t.com/categoria/smartwatches/\n\n¿Cuál buscas?']);
  ia = nada; reloj = Date.parse('2027-01-23T10:00:00-04:00'); await enciende(); await manda(msj('s', 'hola')); await pasa(6e4); await manda(nuestro('s', 'Ya te atiendo')); await pasa(4 * 36e5); await manda(msj('yo', 'estado')); await manda(msj('s', 'y audífonos?')); await pasa(3 * 6e4); assert.equal(de('yo').filter((x) => /cupo gratis/.test(x)).length, 2);
  // Una nota de voz de noche y sin cupo no se queda reintentando.
  reloj = Date.parse('2027-01-23T23:00:00-04:00'); await enciende(); let veces = 0; const run = env.AI.run, red = globalThis.fetch; globalThis.fetch = async (u, o) => (/media/.test(String(u)) ? new Response(new Uint8Array(70000)) : red(u, o)); env.AI.run = async () => { veces++; return nada(); }; await manda(voz('r')); await pasa(3 * 36e5); env.AI.run = run; globalThis.fetch = red; assert.equal(veces, 1); assert.equal(de('r').length, 1); assert.match(de('r')[0], /fuera de horario/);
});
test('avisa a los dueños cuando vuelve el cupo de IA, una sola vez y no de noche', async () => {
  const nada = async () => { throw new Error('4006: you have used up your daily free allocation'); }, yo = () => enviados.filter((x) => x[0] === 'yo').map((x) => x[1]); let veces = 0; const run = env.AI.run; env.AI.run = (...a) => { veces++; return run(...a); };
  env.NOCHE = '22-8'; reloj = Date.parse('2027-01-15T12:00:00-04:00'); ia = nada; await bot.scheduled({}, env); assert.equal(veces, 0); await enciende(); await manda(msj('yo', 'apagar clientes')); await pasa(3e3); enviados = [];
  await bot.scheduled({}, env); assert.deepEqual([yo(), veces], [[], 1]);
  // De noche no molesta, y si WhatsApp falla lo intenta en la siguiente vuelta.
  ia = async () => bien('Hola'); reloj = Date.parse('2027-01-15T23:00:00-04:00'); await bot.scheduled({}, env); assert.equal(veces, 1); reloj = Date.parse('2027-01-16T08:30:00-04:00'); falla = 1; await bot.scheduled({}, env); assert.equal(yo().length, 0); assert.equal(veces, 2);
  falla = 0; await bot.scheduled({}, env); assert.equal(yo().length, 1); assert.equal(veces, 2); assert.match(yo()[0], /Ya volvió[^]*\/cliente[^]*encender clientes/); await bot.scheduled({}, env); assert.equal(yo().length, 1); const antes = veces;
  // Si se acaba otra vez, vuelve a vigilar; pasadas 23 horas sin que escriban no se les puede avisar y no gasta.
  ia = nada; await manda(msj('yo', 'relojes?')); await pasa(2e4); enviados = []; ia = async () => bien('Hola'); reloj += 24 * 36e5; const v = veces; await bot.scheduled({}, env); assert.equal(veces, v); await manda(msj('yo', 'estado')); await pasa(3e3); enviados = []; await bot.scheduled({}, env); assert.equal(yo().length, 1); assert.ok(veces > antes);
  // Con dos dueños, si a uno le falla el envío se repite solo el suyo.
  env.DUENOS = '+58 412-1112233,+58 424-0000000'; ia = nada; await manda(msj('dos', 'estado')); await manda(msj('yo', 'relojes?')); await pasa(2e4); enviados = []; ia = async () => bien('Hola'); const de = (c) => enviados.filter((x) => x[0] === c).length, red = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).includes('/dos/') ? new Response('no', { status: 403 }) : red(u, o)); await bot.scheduled({}, env); await bot.scheduled({}, env); assert.deepEqual([de('yo'), de('dos')], [1, 0]); globalThis.fetch = red; await bot.scheduled({}, env); await bot.scheduled({}, env); assert.deepEqual([de('yo'), de('dos')], [1, 1]);
});
test('entiende el modelo solo, escrito como sea, aunque en Crecea se llame de otra forma', async () => {
  const P = (id, nombre, quedan = 3) => ({ id, nombre, precio: '$16,00', quedan }); crecea.buscar_productos = () => ({ productos: [P('q', 'AUDÍFONOS DOBLE'), P('g', 'GT56 reloj inteligente rosa'), P('z', 'Samsung AUDÍFONOS MODELO ZARCILLO'), P('c', 'SMARTWATCH C15pro', 0), ...PS], metodos_de_pago: ['zinli'], tasa_de_hoy: 100 }); env.PRECIOS = '{"audifonos doble":22,"gt56 reloj inteligente rosa":20}';
  await enciende(); let k = 0, pide = []; const va = async (c, t, rs) => { k = 0; pide = []; ia = async (o) => { pide.push(o.messages[0].content); return rs[Math.min(k++, rs.length - 1)]; }; await manda(msj(c, t)); await pasa(6e4); return enviados.filter((x) => x[0] === c).at(-1)?.[1]; };
  const no = bien('Por los momentos no contamos con ese modelo. ¿Buscas otro?', { no_hay: true }), si = bien('Claro, los audífonos dobles Q10 están en {precio 1}. ¿Son para ti?', { productos: [1] });
  for (const t of ['Quiero unos Q10', 'q10', 'tienes los Q 10?', 'precio q-10']) { assert.equal(await va(t, t, [no, si]), 'Claro, los audífonos dobles Q10 están en $22 BCV. ¿Son para ti?', t); assert.match(pide[0], /acaba de nombrar, por su modelo: AUDÍFONOS DOBLES Q10 \(número 1, disponible\)/); assert.match(pide[1], /sí hay lo que pide: AUDÍFONOS DOBLES Q10/); }
  assert.match(await va('g', 'el gts6 cuanto', [bien('El reloj GTS 6 está en {precio 2}. ¿Te gusta?', { productos: [2] })]), /GTS 6 está en \$20 BCV/); assert.equal(k, 1);
  // Lo agotado y lo que de verdad no existe se siguen negando.
  for (const t of ['tienes el c15?', 'tienes el q100?', 'quiero 10 cables']) { await va(t, t, [no]); assert.equal(k, 1, t); }
  // Un «no hay» de un color, o de otro modelo que de verdad no hay, es correcto; negar el que sí está, no.
  for (const [t, r] of [['tienes el q10 en rojo?', bien('En rojo no hay. ¿Te sirve negro?')], ['ya tengo los q10, tienen el c15?', bien('Por ahora no hay C15 Pro. ¿Buscas otro?', { productos: [4] })], ['tengo q10, hay z99?', bien('Ese no lo tenemos. ¿Buscas otro?', { no_hay: true })]]) { await va(`x${t}`, t, [r]); assert.equal(k, 1, t); }
  await va('w', 'hay q10?', [bien('No hay Q10. ¿Buscas otro?', { productos: [1] }), si]); assert.equal(k, 2);
  for (const [n, t, x] of [['RELOJ X10', 's88 x 10', false], ['RELOJ X10', 's88 x10', false], ['RELOJ X10', 'el x10', true], ['WATCH 7', 'el watch7', true], ['RELOJ SERIE 11', 'la serie 11', true], ['RELOJ H11', 'h111', false], ['AUDÍFONOS Q10', 'q100', false]]) assert.equal(porModelo(n, t), x, t);
  // El dueño también puede decir «q10».
  let a; crecea.preparar_venta = (x) => { a = x; return { error: 'x' }; }; ia = async (o) => (pide = [o.messages[0].content], orden({ accion: 'vender', productos: [{ producto: 'q10', cantidad: 1, precio: null }], pagos: [{ metodo: 'zinli', monto: null }] })); await manda(msj('yo', 'vendi 1 q10 por zinli')); await pasa(3e3); assert.equal(a.productos[0].producto, 'audifonos doble'); assert.match(pide[0], /AUDÍFONOS DOBLES Q10 = AUDÍFONOS DOBLE\n/); ia = async () => orden({ accion: 'vender', productos: [{ producto: 's88 x 10', cantidad: 10, precio: null }], pagos: [{ metodo: 'zinli', monto: null }] }); await manda(msj('yo', 'vendi s88 x 10 por zinli')); await pasa(3e3); assert.equal(a.productos[0].producto, 's88 x 10');
});
test('la web sale en una tarjeta con el logo y un botón, y si WhatsApp la rechaza sale el texto', async () => {
  const e = { WEB: 'https://t.com', LOGO: 'https://t.com/l.jpg' }, url = (t) => tarjeta(e, t)?.action.parameters.url;
  assert.equal(url('Míralos en https://t.com. ¿Buscas alguno?'), 'https://t.com/'); assert.equal(url('Está en t.com/producto/h11/, mira'), 'https://t.com/producto/h11/'); assert.equal(url('(https://t.com/)'), 'https://t.com/'); assert.equal(url('Mira t.com/producto/h11?color=negro.'), 'https://t.com/producto/h11?color=negro'); assert.equal(url('¿Ya viste t.com?'), 'https://t.com/');
  for (const t of ['Hola', 'https://t.com.malo.co', 'https://malo.com/t.com', 'https://t.com@malo.co', 'ana@t.com', 'https://xt.com', `https://t.com ${'a'.repeat(1024)}`, undefined]) assert.equal(tarjeta(e, t), null, t); assert.equal(tarjeta({ WEB: e.WEB }, 'https://t.com'), null);
  const van = []; let codigo = 200; const antes = globalThis.fetch;
  globalThis.fetch = async (u, o) => { if (!u.endsWith('/messages')) return antes(u, o); const b = JSON.parse(o.body); van.push([b, o.headers['idempotency-key']]); const da = codigo; if (da === 500) codigo = 200; return b.interactive && da !== 200 ? new Response('no', { status: da }) : Response.json({}); };
  await enciende(); van.length = 0; env.LOGO = e.LOGO; ia = async () => bien('Míralos en https://t.com. ¿Buscas alguno?');
  await manda(msj('c', 'tienen web?')); await pasa(6e4); assert.equal(van.length, 1); assert.equal(van[0][0].message, undefined); assert.equal(van[0][0].interactive.body.text, 'Míralos en https://t.com. ¿Buscas alguno?'); assert.equal(van[0][0].interactive.header.image.link, e.LOGO);
  assert.equal((await chats.get('c').storage.get('charla')).at(-1).t, 'Míralos en https://t.com. ¿Buscas alguno?');
  van.length = 0; codigo = 400; await manda(msj('d', 'relojes?')); await pasa(6e4); assert.equal(van.length, 2); assert.equal(van[0][0].interactive.action.parameters.url, 'https://t.com/categoria/smartwatches/'); assert.equal(van[1][0].message, 'Míralos en https://t.com/categoria/smartwatches/. ¿Buscas alguno?'); assert.notEqual(van[0][1], van[1][1]);
  // Con un fallo pasajero se repite la misma tarjeta, con su misma clave, y no sale también el texto.
  van.length = 0; codigo = 500; await manda(msj('f', 'relojes?')); await pasa(3e5); assert.equal(van.length, 2); assert.ok(van.every((x) => x[0].interactive && x[1] === van[0][1]));
});
test('si hay varios modelos con el mismo nombre, dice cuántos y los muestra todos', async () => {
  const P = (id, nombre, quedan = 3) => ({ id, nombre, precio: '$16,00', quedan }); crecea.buscar_productos = () => ({ productos: [P('a', 'WATCH 7'), P('b', 'WATCH 7 CON AUDÍFONOS'), P('c', 'Samsung Galaxy Watch7'), P('d', 'RELOJ INTELIGENTE T900 ULTRA'), P('e', 'RELOJ INTELIGENTE T900 PROMAX L', 0)], tasa_de_hoy: 100 });
  env.PRECIOS = '{"watch 7":28,"watch 7 con audifonos":30,"samsung galaxy watch7":40,"reloj inteligente t900 ultra":15}'; await enciende(); let k = 0, ve = ''; ia = async (o) => { k++; ve = o.messages[0].content; return bien('Claro. ¿Cuál te gusta más?'); };
  const va = async (c, t) => { k = 0; await manda(msj(c, t)); await pasa(6e4); return enviados.filter((x) => x[0] === c).at(-1)?.[1]; };
  const lista = 'Contamos con 3 modelos Watch 7 disponibles:\n\n• Reloj Watch 7 Max: $28 BCV\n• Watch 7 con audífonos: $30 BCV\n• Reloj Samsung Galaxy Watch 7 réplica AAA: $40 BCV\n\nCuéntame, ¿cuál te interesa?';
  for (const [i, t] of ['ah ok y el watch 7?', 'precio del watch7', 'Hola, tienen el Watch 7', 'Me das un watch 7 porfavor?'].entries()) { const r = await va(`f${i}`, t); assert.match(r, /^¡Hola, buen[oa]s (?:días|tardes|noches)! Contamos/); assert.ok(r.endsWith(lista), r); assert.equal(k, 0); }
  // Repetirlo, decir cuál o preguntar otra cosa lo contesta la IA.
  await va('f0', 'quiero el watch 7'); assert.equal(k, 1);
  for (const t of ['el watch 7 es resistente al agua?', 'qué es el watch 7?', 'el watch 7 es inteligente?']) { await va(`g${t}`, t); assert.equal(k, 1, t); assert.match(ve, /Hay 3 disponibles con ese nombre/); }
  ia = async (o) => { k++; ve = o.messages[0].content; return bien('Claro, tenemos el Watch 7 Max. ¿Te gustaría llevarlo?', { productos: [1] }); }; await va('j', 'algo bueno'); await va('j', 'sí, el watch 7'); assert.equal(k, 1); assert.doesNotMatch(ve, /no dijo cuál/);
  for (const t of ['el watch 7 max', 'watch 7 con audifonos', 'el samsung watch 7', 't900']) { await va(`h${t}`, t); assert.equal(k, 1, t); assert.doesNotMatch(ve, /disponibles con ese nombre/, t); }
  const T = [{ nombre: 'T900 PROMAX L', quedan: 1 }, { nombre: 'T900 ULTRA', quedan: 1 }]; assert.equal(familia(T, 'el t900 pro max'), null); assert.equal(familia(T, 'T-900 precio').nombre, 'T900'); assert.equal(familia(T, 'quiero 2 t900').solo, false);
});
test('varias opciones con precio salen siempre en lista', () => {
  const ps = ['WATCH 7 MAX', 'WATCH 7 CON AUDÍFONOS', 'RELOJ SAMSUNG GALAXY WATCH 7 RÉPLICA AAA', 'AUDÍFONOS S88', 'LÁMPARA DE NUBE', 'LÁMPARA DE NUBE ARMADA'].map((nombre) => ({ nombre, quedan: 2, ...(/NUBE/.test(nombre) && { armada: /ARMADA/.test(nombre) }) })), va = (t) => enLista(t, ps);
  const L = '• Reloj Samsung Galaxy Watch 7 réplica AAA: {precio 3}\n• Watch 7 Max: {precio 1}\n• Watch 7 con audífonos: {precio 2}';
  assert.equal(va('¡Hola, buenos días! Claro que sí, tenemos estos modelos disponibles: el reloj samsung galaxy watch 7 réplica aaa en {precio 3}, el reloj watch 7 max en {precio 1} y el watch 7 con audífonos en {precio 2}. ¿Cuál de ellos te gusta más?'), `¡Hola, buenos días! Claro que sí, tenemos estos modelos disponibles:\n\n${L}\n\n¿Cuál de ellos te gusta más?`);
  assert.equal(va(`Tenemos estos:\n- El reloj Samsung Galaxy Watch 7 réplica AAA: {precio 3}\n- Watch 7 Max: {precio 1}\n- Watch 7 con audífonos: {precio 2}\n¿Cuál te gusta?`), `Tenemos estos:\n\n${L}\n\n¿Cuál te gusta?`);
  assert.equal(va('Los audífonos S88 están en {precio 4} y el Watch 7 Max en {precio 1}'), 'Estas son las opciones:\n\n• Audífonos S88: {precio 4}\n• Watch 7 Max: {precio 1}');
  const dos = '• Watch 7 Max: {precio 1}\n• Audífonos S88: {precio 4}';
  assert.equal(va('No hay Watch 7, tenemos el Watch 7 Max en {precio 1} y los S88 en {precio 4}.'), `No hay Watch 7, tenemos:\n\n${dos}`);
  assert.equal(va('El reloj Watch 7 Max en {precio 1} y los S88 en {precio 4}.'), `Estas son las opciones:\n\n${dos}`);
  assert.equal(va('El Watch 7 Max en {bolivares 1} a la tasa BCV de hoy y los S88 en {bolivares 4}. ¿Cuál quieres?'), `Estas son las opciones:\n\n${dos.replaceAll('precio', 'bolivares')}\n\nEs a la tasa BCV de hoy. ¿Cuál quieres?`);
  assert.equal(familia(ps, 'me puedes dar el watch 7 a precio de costo?').solo, false); assert.equal(familia(ps, 'me das un watch 7 porfavor?').solo, true);
  // «Serie 11 disponibles» es el modelo, no cuántos quedan.
  const D = { CATALOGO: 'https://wa.me/c/1', WEB: 'https://t.com' }; assert.equal(reparo({ respuesta: 'Tengo estas opciones del Watch 7 disponibles. ¿Cuál te gusta?', productos: [] }, ps, D), null); assert.match(reparo({ respuesta: 'Hay 7 disponibles.', productos: [] }, ps, D), /cuántas unidades/);
  // Una sola opción, la misma lámpara armada o no, y lo que dice algo más de alguna, se quedan como están.
  for (const t of ['Los audífonos S88 están en {precio 4}. ¿Los quieres?', 'Están en {precio 4}, que serían {bolivares 4} a la tasa BCV de hoy.', 'La lámpara de nube viene desarmada en {precio 5} y armada en {precio 6}. ¿Cuál quieres?', 'El Watch 7 Max trae dos correas y está en {precio 1}, y los S88 en {precio 4}.', 'El Watch 7 Max es réplica AAA y cuesta {precio 1} y los S88 cuestan {precio 4}.', 'El Watch 7 Max en {bolivares 1} a la tasa BCV de hoy y los S88 en {divisas 4} en divisas.']) assert.equal(va(t), t);
});
test('las funciones de los relojes salen en lista', async () => {
  const P = (id, nombre, quedan = 3) => ({ id, nombre, precio: '$16,00', quedan }); crecea.buscar_productos = () => ({ productos: [P('a', 'RELOJ INTELIGENTE T900 ULTRA'), P('b', 'RELOJ v20 pro'), P('c', 'AUDÍFONOS s88'), P('d', 'CORREAS MINI'), P('e', 'RELOJ CON CAMARA'), P('f', 'RELOJ INTELIGENTE T900 PROMAX L')], tasa_de_hoy: 100 });
  env.PRECIOS = '{"reloj inteligente t900 ultra":15,"reloj v20 pro":40,"audifonos s88":18,"correas mini":4}'; await enciende(); let k = 0; const dice = (t) => { ia = async () => { k++; return bien(t); }; }; dice('Claro. ¿Te gusta?');
  const va = async (c, t) => { k = 0; await manda(msj(c, t)); await pasa(6e4); return enviados.filter((x) => x[0] === c).at(-1)?.[1]; };
  const una = await va('u1', 'que funciones tiene el t900 ultra?'); assert.equal(k, 0); assert.match(una, /Estas son las funciones del reloj inteligente T900 Ultra:\n\n• Recibe y hace llamadas\n• Recibe notificaciones de WhatsApp\n[^]*• Control de música\n\n¿Te gustaría llevarlo\?$/); assert.equal(una.match(/^• /gm).length, 19); assert.doesNotMatch(una, /inteligencia artificial/);
  assert.match(await va('u2', 'qué hace el v20 pro?'), /• Control de música\n• Asistente de inteligencia artificial\n\n¿Te/); assert.equal(k, 0);
  assert.match(await va('u3', 'Hola, cuáles son las funciones de los relojes?'), /de nuestros relojes inteligentes:[^]*El reloj V20 pro también tiene asistente de inteligencia artificial\.[^]*¿Qué modelo te interesa\?$/i); assert.equal(k, 0);
  assert.match(await va('u5', 'qué funciones tiene el reloj con cámara?'), /del reloj con cámara X10 Ultra 3:[^]*• Control de música\n• Cámara\n\n¿Te gustaría/i); assert.equal(k, 0);
  // Con otra pregunta, una función concreta u otro producto, contesta la IA; ella pone la lista con {funciones}.
  for (const t of ['el t900 tiene la funcion de llamadas?', 'que trae la caja del t900?', 'qué funciones tienen los s88?', 'que funciones tienen las correas mini?', 'qué relojes tienen?', 'como funciona el t900?', 'qué funciones tiene el t900 y qué modelos hay disponibles?']) { await va(`v${t}`, t); assert.equal(k, 1, t); }
  dice('Claro, el T900 Ultra está en {precio 1}. Sus funciones son: {funciones}. ¿Te gustaría llevarlo?'); assert.match(await va('u4', 'precio y funciones del t900 ultra'), /\$15 BCV\. Sus funciones son:\n\n• Recibe y hace[^]*música\n\n¿Te gustaría llevarlo\?$/); assert.equal(k, 1);
  dice('El V20 Pro trae {funciones} y los audífonos S88 están en {precio 3}. ¿Te gustan?'); assert.match(await va('u6', 'qué funciones tiene el v20 pro y cuánto cuestan los s88?'), /trae:\n\n• Recibe[^]*• Asistente de inteligencia artificial\n\nY los audífonos S88 están en \$18 BCV/);
  dice('Aquí tienes las funciones, {funciones}.'); const dos = await va('u7', 'precio y funciones del v20 pro y del x10 ultra 3'); assert.match(dos, /funciones:\n\n• Recibe[^]*también tiene asistente[^]*también tiene cámara\./i); assert.match(await va('u8', 'precio y funciones del t900 ultra'), /• Control de música(?:$|\n\n¿)/);
  // Ya enviada, no se repite sola.
  dice('Claro. ¿Te gusta?'); await va('u1', 'y que mas hace?'); assert.equal(k, 1);
});
test('con el producto ya elegido, para el delivery solo pregunta la zona', async () => {
  const P = (nombre) => ({ nombre, precio: '$18 BCV', bolivares: 'Bs 17.086,01', quedan: 2 }), ps = [P('RELOJ CON CÁMARA X10 ULTRA 3'), P('AUDÍFONOS'), P('AUDÍFONOS S88')], d = { NOMBRE: 'T', CATALOGO: CAT, WEB: 'https://t.com', DATOS: 'x' };
  const va = async (resp, ...ts) => (await atiende({ run: async () => ({ response: bien(resp) }) }, d, ps, ts.map((t, i) => ({ de: i % 2 ? 'tienda' : 'cliente', t })))).texto, x10 = ['vale me das el monto en bs porfa?', 'El reloj con cámara X10 Ultra 3 sería Bs 17.086,01 a la tasa BCV de hoy. ¿Te gustaría llevarlo?', 'si claro, pero del delivery porfa'];
  assert.equal(await va('Claro, ¿para qué zona sería y qué producto te gustaría llevar?', ...x10), 'Claro, ¿para qué zona sería?');
  assert.equal(await va('Claro, ¿qué producto te gustaría llevar y para qué zona sería?', ...x10), 'Claro, ¿para qué zona sería?');
  assert.equal(await va('Claro, ¿para qué zona sería y qué método de pago prefieres?', ...x10), 'Claro, ¿para qué zona sería y qué método de pago prefieres?');
  for (const t of ['¿Para qué zona sería? ¿Qué producto te gustaría llevar?', '¿Qué producto te gustaría llevar? ¿Para qué zona sería?']) assert.equal(await va(t, 'Quiero los S88, ¿cuánto sale el delivery?'), '¿Para qué zona sería?');
  assert.match(await va('Claro, ¿para qué zona sería y qué producto te gustaría llevar?', 'tienen audifonos?', 'Tenemos los audífonos S88. ¿Te gustan?', 'no he elegido todavía, ¿cuánto cuesta el delivery?'), /qué producto/);
  // Sin producto, o con solo el tipo, sí lo pregunta.
  for (const t of ['cuanto es el delivery?', 'cuanto es el delivery de unos audifonos?']) assert.match(await va('Claro, ¿para qué zona sería y qué producto te gustaría llevar?', t), /qué producto/);
});
test('si hablan de delivery dice delivery, y envío solo para el nacional', () => {
  const va = (t, ...ts) => diceDelivery(t, ts.map((x) => ({ de: 'cliente', t: x }))), D = 'me das precio del delivery porfa?';
  assert.equal(va('Claro, ¿para qué zona sería el envío del reloj con cámara X10 Ultra 3?', D), 'Claro, ¿para qué zona sería el delivery del reloj con cámara X10 Ultra 3?');
  assert.equal(va('Consulto el costo del envío a domicilio. ¿Para qué zona es?', 'cuanto cobran a domicilio', 'el T900'), 'Consulto el costo del delivery. ¿Para qué zona es?');
  assert.equal(va('Los envíos dependen de la zona.', D), 'Los deliverys dependen de la zona.');
  assert.equal(va('¿Prefieres retiro o envío a domicilio?', D), '¿Prefieres retiro o delivery?'); assert.equal(va('El envío cuesta 2 dólares.', D, 'te envío mi ubicación'), 'El delivery cuesta 2 dólares.');
  // «Te envío» es otra cosa; el nacional, y quien pregunta por envíos, se quedan igual.
  for (const [t, ...ts] of [['¿Te envío los datos del pago móvil?', D], ['A Caracas es envío nacional. El envío va por MRW.', D], ['El envío a Caracas sale más.', 'tienen delivery a caracas?'], ['El envío va por cobrar.', D, 'y por mrw?'], ['El envío a otro estado va por cobrar.', D], ['El envío va aparte.', D, 'y hacen envios a caracas?'], ['El envío va por Zoom.', 'el envio cuanto es?']]) assert.equal(va(t, ...ts), t);
});
test('el precio de las lámparas va por la figura, con cualquier flor y sin consultarlo', async () => {
  const L = (nombre, x) => [[nombre, x, false], [`${nombre} ARMADA`, x + 5, true]].map(([n, b, armada]) => ({ nombre: n, precio: `$${b} BCV`, quedan: 2, armada })), ps = [...L('LÁMPARA HEXAGONAL', 15), ...L('LÁMPARA CUADRADA DE CUBO', 12), ...L('LÁMPARA DE NUBE', 12)], d = { NOMBRE: 'T', CATALOGO: CAT, WEB: 'https://t.com', DATOS: 'x' };
  for (const p of ps) p.divisas = p.precio.replace(' BCV', '9');
  let k; const va = async (...ts) => { k = 0; return (await atiende({ run: async () => { k++; return { response: bien('Lo consulto y te aviso. ¿Buscas algo más?', { consulta: '¿Qué medidas tiene la lámpara?' }) }; } }, d, ps, ts.map((t, i) => ({ de: i % 2 ? 'tienda' : 'cliente', t })))); };
  assert.match((await va('precio de la lampara exagonal de girasoles??')).texto, /^¡Hola, buen[^!]*! La lámpara hexagonal de girasoles viene desarmada en \$15 BCV, y si la prefieres ya armada, en \$20 BCV\. ¿Cómo la prefieres\?$/); assert.equal(k, 0);
  for (const [t, r] of [['cuanto cuesta la de cubo de rosas', /de cubo con rosas viene desarmada en \$12 BCV[^]*\$17 BCV/], ['tienen la cuadrada de tulipanes?', /de cubo con tulipanes/], ['la nube de girasoles?', /de nube con girasoles/], ['precio de la hexagonal en divisas', /\$159, y[^]*\$209 en divisas\./]]) { assert.match((await va(t)).texto, r, t); assert.equal(k, 0); }
  assert.match((await va('tienen lamparas de girasoles?')).texto, /• Lámpara hexagonal: \$15 BCV\n• Lámpara de cubo: \$12 BCV\n• Lámpara de nube: \$12 BCV\n\nVienen desarmadas/); assert.equal(k, 0);
  // Otra pregunta, u otra cosa que no es la lámpara, la contesta la IA, con su consulta.
  for (const t of ['precio de la hexagonal y qué medidas tiene', 'cómo se arma la hexagonal de girasoles?', 'cuánto mide la hexagonal?', 'qué flores hay de la hexagonal?', 'qué colores hay de la hexagonal?', 'cuanto es el delivery de la hexagonal?', 'precio de la rosa eterna', 'tienen correas rosas?', 'precio de la hexagonal y la de nube']) { await va(t); assert.ok(k, t); }
  assert.equal((await va('precio de la hexagonal y qué medidas tiene')).consulta, '¿Qué medidas tiene la lámpara?'); await va('precio de la hexagonal', 'La lámpara hexagonal viene desarmada en $15 BCV. ¿La quieres?', 'quiero la hexagonal'); assert.equal(k, 1);
  // Agotada en Crecea: no da su precio, dice que no hay y ofrece las otras.
  ps[0].quedan = ps[1].quedan = 0; const no = (await va('precio de la hexagonal de girasoles')).texto; assert.match(no, /Por el momento no hay lámpara hexagonal, pero tenemos estas disponibles:\n\n• Lámpara de cubo: \$12 BCV\n• Lámpara de nube: \$12 BCV/); assert.doesNotMatch(no, /\$15/); assert.equal(k, 0);
});
test('envía el enlace de lo que piden, y la web completa si es general', async () => {
  const P = (nombre) => ({ nombre, precio: '$18 BCV', quedan: 2 }), ps = [P('RELOJ INTELIGENTE T900 ULTRA'), P('AUDÍFONOS S88'), P('AUDÍFONOS DOBLES Q10'), P('LÁMPARA HEXAGONAL'), P('WATCH 7 CON AUDÍFONOS'), P('CORREAS MINI')], d = { NOMBRE: 'T', CATALOGO: CAT, WEB: 'https://t.com', DATOS: 'x' }; let ve;
  const va = async (resp, ...ts) => (await atiende({ run: async (m, o) => { ve = o.messages[0].content; return { response: bien(resp) }; } }, d, ps, ts.map((t, i) => ({ de: i % 2 ? 'tienda' : 'cliente', t })))).texto, C = (x) => `https://t.com/categoria/${x}/`, R = 'Claro que sí. ¿Cuál te gusta?';
  assert.equal(await va(R, 'tienen audifonos?'), `Claro que sí. Aquí puedes ver los audífonos con fotos: ${C('audifonos')}\n\n¿Cuál te gusta?`); assert.match(ve, /la de toda la tienda es https:\/\/t\.com\)/);
  for (const [t, x] of [['busco un reloj', 'smartwatches'], ['tienen smartwatch?', 'smartwatches'], ['hay correas para reloj?', 'accesorios'], ['que lamparas tienen?', 'jardines'], ['quiero una rosa eterna', 'lamparas'], ['venden humificadores?', 'humidificadores'], ['tienen mini impresoras?', 'impresoras'], ['busco un reloj con audifonos', 'smartwatches'], ['cuanto cuestan los audifonos?', 'audifonos'], ['relojes?', 'smartwatches']]) assert.ok((await va(R, t)).includes(`: ${C(x)}\n`), t);
  for (const t of ['que venden?', 'Hola, qué productos tienen?', 'me pasas el catalogo?', 'que tienen?']) assert.match(await va(R, t), /todo lo que tenemos: https:\/\/t\.com\n\n¿Cuál/, t);
  // La IA puso la web completa: se cambia por la de la sección, también si la pide después de hablar de eso.
  assert.equal(await va('Míralos aquí: https://t.com. ¿Cuál te gusta?', 'que audifonos hay?'), `Míralos aquí: ${C('audifonos')}. ¿Cuál te gusta?`); assert.ok((await va(R, 'tienen audifonos?', 'Sí, claro. ¿Los quieres ver?', 'si, pasame el link')).includes(C('audifonos')));
  assert.ok((await va(R, 'tienen audifonos?', 'Sí, varios. ¿Los quieres ver?', 'me pasas el enlace de accesorios?')).includes(C('accesorios'))); assert.match(await va(R, 'tienen relojes?', 'Sí, varios. ¿Los quieres ver?', 'me pasas el link de todos los productos?'), /todo lo que tenemos: https:\/\/t\.com\n/);
  // De un modelo concreto, del delivery, de varias secciones o si ya se envió, no se añade el de la sección.
  for (const ts of [['cuanto cuestan los s88?'], ['tienen delivery para un reloj?'], ['tienen audifonos?', `Mira: ${C('audifonos')} ¿Cuál te gusta?`, 'quiero unos audifonos baratos']]) assert.equal(await va(R, ...ts), R, ts.at(-1)); assert.doesNotMatch(await va(R, 'tienen relojes y audifonos?'), /categoria/);
});
test('envía los datos del pago móvil exactos, solo cuando los piden y sin que los escriba la IA', async () => {
  const D = 'Datos del pago móvil:\nBanco: Banco de Venezuela (0102)\nTeléfono: 04121112233\nCédula: 12345678';
  for (const n of ['Pago móvil 04121112233 12345678 0102 Venezuela', 'pago movil: 0412-111.22.33, cédula 12.345.678, banco 0102', 'Datos del pago movil 0102 12345678 04121112233']) assert.equal(pagoMovil(['otra cosa', n])?.texto, D, n);
  assert.match(pagoMovil(['pago movil 0134 V-12345678 04121112233']).texto, /Banesco \(0134\)[^]*Cédula: V-12345678/);
  for (const n of ['Aceptamos pago móvil', 'llamen al 04121112233 12345678 0102']) assert.equal(pagoMovil([n]), null, n);
  assert.match(pagoMovil(['pago móvil 04120001122 J-12345678-9 0102']).texto, /RIF: J-12345678-9$/); assert.match(pagoMovil(['pago movil 0134 11222333 04140001122', 'pago móvil 04120001122 V-12 345 678 0102']).texto, /0102[^]*04120001122[^]*V-12345678$/);
  for (const n of ['pago móvil 04121112233 0102', 'pago móvil 04121112233 12345678', 'pago movil 04121112233 12345678 0102 o 04145556677']) assert.equal(pagoMovil(['pago movil 0134 11222333 04140001122', n]).texto, null, n);
  assert.equal(pagoMovil(['Solo aceptamos pago móvil los lunes 04121112233 12345678 0102']).resto, 'Solo aceptamos pago móvil los lunes');
  for (const t of ['¿me pasas el pago móvil?', 'pásame el PM']) assert.equal(pidePago(t), true, t); for (const t of ['ya tengo los datos del pago móvil', 'no me mandes los datos del pago móvil', 'te mando el pago móvil']) assert.equal(pidePago(t), false, t);
  const of = '¿Te envío los datos del pago móvil?';
  for (const t of ['pásame los datos del pago móvil', 'me das los datos para pagar?', 'pasame los datos porfa', 'a qué número te pago?', 'mándame el pago movil']) assert.equal(pidePago(t), true, t);
  for (const t of ['aceptan pago móvil?', 'ya hice el pago móvil, te mando los datos', 'dame los datos del reloj', 'datos para pagar por binance', 'pasame los datos del envio', 'sí']) assert.equal(pidePago(t), false, t);
  assert.equal(pidePago('sí por favor', of), true); assert.equal(pidePago('no', of), false); assert.equal(pidePago('sí', 'Sí, aceptamos pago móvil. ¿Deseas que te envíe los datos?'), true); assert.equal(pidePago('sí', 'Aceptamos pago móvil. ¿Es para ti?'), false);
  await enciende(); assert.match(await dile('Aprende: pago móvil 04121112233 12345678 0102 Venezuela', { accion: 'nota' }), /^Aprendido[^]*Teléfono: 04121112233\nCédula: 12345678/);
  let ve = ''; ia = async (o) => { ve = o.messages[0].content; return bien('Claro, aquí te paso los datos del pago móvil. ¿Cuál vas a llevar?'); }; await manda(msj('c', 'pásame los datos del pago móvil')); await pasa(6e4);
  const r = enviados.filter((x) => x[0] === 'c').at(-1)[1]; assert.ok(r.includes(`\n\n${D}\n\nCuando hagas el pago`), r); assert.doesNotMatch(ve, /04121112233|12345678/);
  ia = async () => bien('', { persona: true }); await manda(msj('p', 'ya hice el pago móvil')); await pasa(6e4); assert.match(enviados.filter((x) => x[0] === 'p').at(-1)[1], /Muchas gracias!.*¿Me envías el comprobante/);
  // Si la IA los escribe por su cuenta, no salen.
  ia = async () => bien('Claro, paga al 04129999999. ¿Algo más?'); await manda(msj('e', 'aceptan pago móvil?')); await pasa(6e4); assert.doesNotMatch(enviados.filter((x) => x[0] === 'e').at(-1)[1], /0412/);
});
test('envía los datos de Binance exactos y no los confunde con los del pago móvil', async () => {
  const B = 'Datos de Binance:\nCorreo: ana.x1998@correo.com\nAlias: Anax';
  for (const n of ['Binance, correo ana.x1998@correo.com, alias Anax', 'binance ana.x1998@correo.com alias: Anax', 'Binance seria ana.x1998@correo.com\nalias: Anax.']) assert.equal(binance([n]).texto, B, n);
  assert.equal(binance(['binance a@b.com o c@d.com']).texto, null); assert.equal(binance(["binance d'ana@b.com"]).texto, null); assert.equal(binance(['Aceptamos Binance']), null); assert.equal(binance(['escribe a a@b.com']), null);
  for (const [t, u, a, x] of [['pásame los datos de binance', '', '', 'binance'], ['datos para pagar por binance', '', '', 'binance'], ['a qué correo de binance te pago?', '', '', 'binance'], ['cuál es tu binance?', '', '', 'binance'], ['pásame los datos', '', 'pago por binance', 'binance'], ['pásame los datos', '¿Pagas por Binance?', 'pago móvil', 'binance'], ['sí', '¿Te envío los datos de Binance?', '', 'binance'], ['pásame los datos para pagar', '', '', 'movil'], ['pásame los datos del pago móvil', '', 'binance', 'movil'], ['dame los datos del pago móvil y de binance', '', '', 'movil,binance'], ['aceptan binance?', '', '', ''], ['pásame los datos de binance, no los de pago móvil', '', '', 'binance'], ['me pasas el correo para pagar?', '', '', 'binance'], ['cuál es tu ID de binance?', '', '', 'binance'], ['te paso mis datos de binance?', '', '', ''], ['no los de binance, pásame los datos del pago móvil', '', '', 'movil'], ['ya pagué por binance', '', '', ''], ['datos para pagar por zelle', '', '', '']]) assert.equal(pideDatos(t, u, a).join(), x, t);
  await enciende(); assert.match(await dile('Aprende: Binance, correo ana.x1998@correo.com, alias Anax', { accion: 'nota' }), /^Aprendido[^]*Correo: ana\.x1998@correo\.com\nAlias: Anax\n/); await dile('Aprende: pago móvil 04121112233 12345678 0102', { accion: 'nota' });
  let ve = ''; ia = async (o) => { ve = o.messages[0].content; return bien('Claro, aquí te los paso.'); }; await manda(msj('c', 'me pasas los datos de binance?')); await pasa(6e4);
  const r = enviados.filter((x) => x[0] === 'c').at(-1)[1]; assert.ok(r.includes(`\n\n${B}\n\nCuando hagas el pago`), r); assert.doesNotMatch(r, /0412/); assert.doesNotMatch(ve, /ana\.x1998|Anax|04121112233/);
});
test('si faltan los datos de pago lo dice, y avisa si le enseñan algo en modo cliente', async () => {
  const q = 'vale, ya puedes enviarme los datos del pago movil porfavor?', nada = async () => bien('', { persona: true }); await enciende();
  ia = nada; await manda(msj('c', q)); await pasa(6e4); assert.equal(enviados.filter((x) => x[0] === 'c').at(-1)[1], 'Claro, ya le aviso al equipo para que te envíe los datos del pago móvil por aquí.');
  await dile('/cliente'); ia = nada; await manda(msj('yo', q)); await pasa(6e4); assert.match(enviados.at(-1)[1], /No tengo guardados los datos del pago móvil\. Escribe \/admin/);
  await dile('Aprende: pago móvil 04121112233 12345678 0102'); await pasa(6e4); assert.match(enviados.at(-1)[1], /^Eso no lo guardé: estás en modo cliente/); await dile('/admin');
  assert.match(await dile('> Aprende: Binance, correo ana.x1998@correo.com, alias Anax\nAprende: pago móvil 04121112233 12345678 0102', { accion: 'nota' }), /Teléfono: 04121112233\nCédula: 12345678\n\nDatos de Binance:\nCorreo: ana\.x1998@correo\.com\nAlias: Anax\n/);
  ia = nada; await manda(msj('e', q)); await pasa(6e4); assert.match(enviados.filter((x) => x[0] === 'e').at(-1)[1], /^¡Hola, [^!]*! Claro, aquí te paso los datos del pago móvil\.\n\nDatos del pago móvil:[^]*Cédula: 12345678\n/);
  const X = 'pago móvil 04121112233 0102, Binance ID 87654321'; assert.equal(pagoMovil([X]).texto, null); assert.equal(binance([X]).texto, 'Datos de Binance:\nID: 87654321'); assert.match(pagoMovil(['Binance ID 87654321, pago móvil 04121112233 12345678 0102']).texto, /Cédula: 12345678$/);
  const solo = await atiende({ run: async () => ({ choices: [{ message: { content: JSON.stringify(bien('Claro, aquí te los paso.')) } }] }) }, { NOMBRE: 'T', CATALOGO: 'https://wa.me/c/1', WEB: 'https://t.com', DATOS: 'x' }, [], [{ de: 'cliente', t: 'pásame los datos de pago móvil y binance' }], ['Binance a@b.com']); assert.match(solo.texto, /Correo: a@b\.com\n\nLos datos del pago móvil te los envía el equipo/);
  // Una pregunta nunca se queda sin respuesta.
  let k = 0; ia = async () => (k++ ? bien('Sí, claro. ¿Cuál buscas?') : bien('', { persona: true })); await manda(msj('f', 'ya está disponible el reloj?')); await pasa(6e4); assert.match(enviados.filter((x) => x[0] === 'f').at(-1)[1], /Sí, claro/);
});
test('recuerda el modelo elegido y nunca ofrece apartar', async () => {
  const p = (nombre, quedan = 3) => ({ nombre, quedan, precio: '$17 BCV', fotos: [] }), ps = [p('RELOJ MINI SERIE 11'), p('RELOJ APPLE SERIE 11 AAA'), p('RELOJ APPLE SERIE 11 NIKE'), p('RELOJ WATCH 7 MAX'), p('WATCH 7 CON AUDÍFONOS'), p('AUDÍFONOS S88'), p('RELOJ H11', 0)];
  const C = (...ts) => ts.map((t, i) => ({ de: (ts.length - i) % 2 ? 'cliente' : 'tienda', t })), quien = (...ts) => elegido(ps, C(...ts))?.nombre;
  const bs = 'El reloj mini Serie 11 sería Bs 16.132,43 a la tasa BCV de hoy. ¿Te gustaría llevarlo?', lista = 'Contamos con 3 modelos Serie 11 disponibles:\n\n• Reloj mini Serie 11: $17 BCV\n• Reloj Apple Serie 11 AAA: $25 BCV\n• Reloj Apple Serie 11 Nike: $20 BCV\n\nCuéntame, ¿cuál te interesa?';
  assert.equal(quien(lista, 'dame el precio en bs del serie 11 mini', bs, 'si quiero apartarlo.'), 'RELOJ MINI SERIE 11'); assert.equal(quien(lista, 'dame el precio en bs del serie 11 mini'), 'RELOJ MINI SERIE 11'); assert.equal(quien(bs, 'sí', '¿En qué ciudad estás?', 'barinas'), 'RELOJ MINI SERIE 11');
  for (const x of [[lista, 'sí'], [bs, 'y el watch 7?'], [bs, 'mejor otro'], [bs, 'cuál es más barato?'], ['Hola, ¿qué buscas?', 'un reloj'], ['', 'el h11'], [bs, 'ya no quiero el S88, quiero otro'], [bs, 'no me gusta']]) assert.equal(quien(...x), undefined, x.at(-1));
  assert.equal(quien(bs, 'y los s88?'), 'AUDÍFONOS S88');
  const d = { NOMBRE: 'T', CATALOGO: 'https://wa.me/c/1', WEB: 'https://t.com', DATOS: 'x' }; let k = 0, ve = ''; const di = async (rs, ...ts) => { k = 0; return (await atiende({ run: async (m, o) => { ve = o.messages[0].content; return { choices: [{ message: { content: JSON.stringify(rs[Math.min(k++, rs.length - 1)]) } }] }; } }, { ...d }, ps, C(...ts))).texto; };
  const ok = bien('¡Claro que sí! ¿En qué ciudad te encuentras?');
  assert.equal(await di([bien('¡Claro que sí! ¿En qué ciudad te encuentras y qué modelo de serie 11 elegiste finalmente?'), ok], lista, 'el serie 11 mini', bs, 'si lo quiero'), ok.respuesta); assert.equal(k, 2); assert.match(ve, /Se viene hablando de RELOJ MINI SERIE 11 \(número 1\)/);
  for (const t of ['¿Te gustaría que te lo aparte?', '¿Quieres apartarlo?', 'Te lo reservo. ¿Va?', 'Queda apartado. ¿Algo más?', '¿Te reservo uno?', 'Si no puedes venir hoy, te lo reservo hasta mañana. ¿Va?']) { assert.equal(await di([bien(t), ok], 'hola', 'los s88'), ok.respuesta, t); assert.equal(k, 2, t); }
  for (const t of ['si quiero apartarlo.', 'sí', 'quiero ese']) { assert.equal(await di([bien('', { persona: true }), ok], lista, 'el serie 11 mini', bs, t), ok.respuesta, t); assert.equal(k, 2, t); }
  for (const t of ['muchas gracias', 'ok perfecto', '👍', 'chao']) { assert.equal(await di([bien('')], bs, t), '', t); assert.equal(k, 1, t); }
  for (const t of ['Por ahora no manejamos apartados. ¿Quieres llevarlo ahora?', 'Aparte de eso, ¿buscas algo más?', 'No tenemos sistema de apartado. ¿Lo llevas?', '¿Cuál de los dos métodos de pago prefieres?']) { await di([bien(t)], bs, 'me lo apartas?'); assert.equal(k, 1, t); }
});
test('con los datos de pago va el monto, si lo pide', async () => {
  const P = (nombre, b, v, o = {}) => ({ nombre, quedan: 3, precio: '$12 BCV', bolivares: b, divisas: v, fotos: [], ...o }), ps = [P('LÁMPARA CUADRADA DE CUBO', 'Bs 11.387,60', '$10', { armada: false }), P('LÁMPARA CUADRADA DE CUBO ARMADA', 'Bs 16.132,43', '$15', { armada: true }), P('LÁMPARA DE NUBE', 'Bs 9.000,00', '$9', { armada: false }), P('LÁMPARA DE NUBE ARMADA', 'Bs 14.000,00', '$14', { armada: true }), P('AUDÍFONOS S88', 'Bs 17.081,40', '$15'), P('RELOJ MINI SERIE 11', 'Bs 16.000,00', '$14,50')];
  const N = ['pago móvil 04121112233 12345678 0102', 'Binance ana@correo.com'], C = (ts) => ts.map((t, i) => ({ de: (ts.length - i) % 2 ? 'cliente' : 'tienda', t })), d = { NOMBRE: 'T', CATALOGO: 'https://wa.me/c/1', WEB: 'https://t.com', DATOS: 'x', CIERRE: '¿Te puedo ayudar con algo más?', TASA: 'Bs 948,97' }; let k = 0;
  const va = async (resp, ch, qs = ps) => { k = 0; return (await atiende({ run: async () => { k++; return { choices: [{ message: { content: JSON.stringify(typeof resp === 'string' ? bien(resp) : resp) } }] }; } }, { ...d }, qs, typeof ch[0] === 'string' ? C(ch) : ch, N)).texto; };
  const foto = 'Claro, aquí te la paso. ¿Qué te parece?\n[Fotos enviadas: LÁMPARA CUADRADA DE CUBO]', pago = 'muy lindas, me envías el pago movil porfa? y el monto en bs', cubo = ['tienes lampara de cubo de tulipanes?', 'La de cubo está en $12 BCV. ¿Te gusta?', 'me mandas foto de como quedaria armada porfavor?', foto];
  const S0 = ['precio del s88', 'Los audífonos S88 están en $18 BCV. ¿Te gustaría llevarlos?'], t = await va('Claro, aquí te paso los datos del pago móvil.', [...cubo, pago]);
  assert.match(t, /^Claro, aquí te paso los datos del pago móvil\.\n\nDatos del pago móvil:[^]*Cédula: 12345678\n\nMonto a pagar:\n• Lámpara cuadrada de cubo \(desarmada\): Bs 11\.387,60\n• Lámpara cuadrada de cubo armada: Bs 16\.132,43\n\nEs a la tasa BCV de hoy\.\n\nCuando hagas el pago[^¿]*¿La prefieres desarmada o ya armada\?$/i);
  // Dos mensajes seguidos, y una sola pregunta al final.
  assert.match(await va('Claro.', [...C([...cubo, 'me envías el pago movil porfa?']), { de: 'cliente', t: 'y el monto en bs' }]), /Teléfono: 04121112233[^]*Monto a pagar:/);
  // Los vuelve a pedir, con otras palabras.
  const M = 'Monto a pagar:\n• Lámpara cuadrada de cubo (desarmada): Bs 11.387,60\n\nEs a la tasa BCV de hoy.\n\n¿La prefieres desarmada o ya armada?', D0 = 'Claro, aquí te paso los datos del pago móvil.\n\nDatos del pago móvil:\nBanco: X\n\n¿Te puedo ayudar con algo más?';
  for (const y of ['ok pasame el monto y los datos porfa', 'me pasas los datos otra vez y el monto?', 'y los datos y el monto total?']) { const r = await va('x', [...cubo, pago, D0, y]); assert.match(r, /Teléfono: 04121112233[^]*Monto a pagar:\n• [^]*• /, y); assert.equal(k, 0, y); }
  for (const y of ['y los datos?', 'pásamelos otra vez', 'me los envías de nuevo?', 'cuál era la cédula?', 'y el número?', 'faltan los datos', 'pero los datos porfa']) { const r = await va('Claro.', [...cubo, pago, D0, 'ok pasame el monto', M, y]); assert.match(r, /Teléfono: 04121112233/, y); assert.doesNotMatch(r, /Monto a pagar/, y); }
  assert.match(await va('x', [...S0, 'pasame los datos de binance', 'Claro.\n\nDatos de Binance:\nCorreo: x', 'ok, cuanto es?', 'Monto a pagar:\n• Audífonos S88: $15 en divisas', 'y los datos?']), /Correo: ana@correo\.com/);
  assert.match(await va('x', [...S0, 'pasame el pago movil', D0, 'cuál es el monto?']), /^Monto a pagar:\n• Audífonos S88/i);
  for (const y of ['y los datos del reloj?', 'qué datos necesitas para el envío?', 'ya tengo los datos', 'te paso mis datos', 'ya hice el pago, te mando los datos', 'usa datos móviles?']) assert.doesNotMatch(await va('Claro que sí.', [...cubo, pago, D0, y]), /04121112233/, y);
  const S = S0, V = [...S0, 'pásame el pago móvil', D0];
  assert.match(await va('Claro.', [...V, 'voy a pagar por pago móvil, no por Binance', 'Perfecto.', 'y los datos?']), /Teléfono: 0412/);
  const ya = await va('Claro.', [...V, 'ya tengo el monto, pásame los datos']); assert.match(ya, /Teléfono: 0412/); assert.doesNotMatch(ya, /Monto a pagar/);
  for (const y of ['y el número de la tienda?', 'y el número del motorizado?']) assert.doesNotMatch(await va('Claro que sí.', [...V, y]), /0412/, y);
  assert.doesNotMatch(await va('Claro que sí.', [...V, 'tienes videos de los audífonos?', 'Sí, ¿te mando los videos?', 'pásamelos']), /0412/);
  for (const y of ['pásame los datos y dime si tienen relojes', 'pásame los datos y dime si está disponible']) { assert.match(await va('Sí, claro que hay.', [...V, y]), /^Sí, claro que hay\.[^]*Teléfono: 0412/, y); assert.equal(k, 1, y); }
  assert.match(await va('Claro. Son {bolivares 5}. El monto te lo consulto.', [...S, 'si, pasame el pago movil y el monto']), /^Claro[^\n]*\n\nDatos[^]*Monto a pagar:\n• Audífonos S88: Bs 17\.081,40\n\nEs a la tasa/i);
  assert.match(await va('Claro.', [...S, 'quiero 2, pasame el pago movil y el monto total']), /• 2 × Audífonos S88: Bs 34\.162,80/i);
  const b = await va('Claro.', [...S, 'pasame los datos de binance y dime cuanto es']); assert.match(b, /Correo: ana@correo\.com\n\nMonto a pagar:\n• Audífonos S88: \$15 en divisas\n\nCuando/i); assert.doesNotMatch(b, /Bs/);
  assert.match(await va('Claro.', ['hola', 'Hola, ¿qué buscas?', 'pasame el pago movil y el monto']), /confirma\. ¿Qué producto vas a llevar y cuántos\? Así te digo el monto\.$/);
  assert.match(await va('Claro.', [...S, 'pasame el pago movil y el monto en bs'], ps.map((p) => ({ ...p, bolivares: null }))), /El monto te lo confirma el equipo/);
  assert.doesNotMatch(await va('Claro.', [...S, 'pasame los datos del pago movil']), /Monto/);
  // Ya con los datos: directo, sin IA.
  assert.match(await va('x', [...cubo, 'pasame el pago movil', 'Datos del pago móvil:\nBanco: X', 'y el monto?']), /^Monto a pagar:\n• Lámpara cuadrada de cubo \(desarmada\)/i); assert.equal(k, 0);
  const u = await va('x', [...cubo, pago, t, 'la quiero armada']); assert.match(u, /^Monto a pagar:\n• Lámpara cuadrada de cubo armada: Bs 16\.132,43\n\n/i); assert.doesNotMatch(u, /desarmada/); assert.equal(k, 0);
  const q = (...x) => { const r = lleva(ps, C(x)); return r && `${r.n} ${r.van.map((p) => p.nombre).join('+')}`; };
  assert.equal(q('precio del s88', 'Están en $18 BCV.', 'y la de nube?', 'La lámpara de nube está en $9 BCV. ¿Cómo la prefieres?', 'la quiero ya armada'), '1 LÁMPARA DE NUBE ARMADA');
  assert.equal(q('quiero la de nube', '¿Cómo la prefieres?', 'desarmada, y quiero dos'), '2 LÁMPARA DE NUBE'); assert.equal(q('la de nube', 'Sí hay. ¿Qué te parece?', 'mejor el s88', 'Claro, los S88 están en $18 BCV.', 'ok'), '1 AUDÍFONOS S88');
  // Los fallos que encontró Codex: correcciones, cambios de opinión y pedidos de varias cosas.
  const Q = ['Quiero la de cubo', '¿La prefieres desarmada o ya armada?', 'Quiero dos armadas', '¿Cómo prefieres pagar?'], pm = 'Pásame el pago móvil y el monto en Bs';
  assert.equal(q(...Q, pm), '2 LÁMPARA CUADRADA DE CUBO ARMADA'); for (const y of ['Al final solo una', 'mejor una sola', 'solo quiero una']) assert.equal(q(...Q, `${y}. ${pm}`), '1 LÁMPARA CUADRADA DE CUBO ARMADA', y);
  assert.equal(q('Quiero la de cubo armada', '¿Cómo prefieres pagar?', 'Al final la quiero desarmada y cuánto sería? Pásame el pago móvil'), '1 LÁMPARA CUADRADA DE CUBO');
  assert.equal(q('Quiero dos S88', 'Sí, tenemos los S88.', pm), '2 AUDÍFONOS S88');
  for (const y of ['También una de nube armada', 'y dos s88', 'agrégame la de nube', 'dame una más']) assert.equal(q('Quiero una de cubo armada', 'Sí hay, ¿algo más?', y, 'Claro.', pm), null, y);
  const enBs = await va('x', ['Quiero los S88, pásame el pago móvil', 'Datos del pago móvil:\nBanco: X', '¿Cuánto es en Bs? No uso Binance']); assert.match(enBs, /S88: Bs 17\.081,40\n/i); assert.doesNotMatch(enBs, /\$/);
  for (const x of [['la de nube y la de cubo'], ['la de nube', 'Sí hay.', 'mejor otra'], ['la de nube', 'Sí hay.', 'ya no quiero esa'], ['quiero 9 s88'], ['hola']]) assert.equal(q(...x), null, x.at(-1));
});
test('a quien responde a una historia le da el precio sin preguntar de cuál', async () => {
  // Cada persona recibe otro código para la misma historia: cambia el teléfono y no la parte final.
  const wamid = (tel, id) => `wamid.${Buffer.from(`\x1c\x18\x0c${tel}\x15\x02\x00\x12\x18\x14${id}\x00`, 'latin1').toString('base64')}`, H1 = '3EB0A1B2C3D4E5F60718', H2 = '3AFFB1B2C3D4E5F60799';
  assert.equal(claveCita(wamid('584240000000', H1)), H1); assert.equal(claveCita(wamid('584121112233', H1)), H1); assert.equal(claveCita('otra-cosa'), 'otra-cosa'); assert.equal(claveCita(undefined), null);
  const T = [['a', 'AUDIFONOS S88'], ['b', 'RELOJ INTELIGENTE T900 ULTRA'], ['c', 'RELOJ INTELIGENTE T900 PROMAX L'], ['d', 'LAMPARA CUADRADAS'], ['e', 'WATCH 7'], ['f', 'WATCH 7 CON AUDIFONOS'], ['g', 'ROSA ETERNA']].map(([id, nombre]) => ({ id, nombre, precio: '$15,00', quedan: id === 'g' ? 0 : 4 }));
  crecea.buscar_productos = () => ({ productos: T, encontrados: T.length, tasa_de_hoy: 500, metodos_de_pago: ['zinli'] }); env.PRECIOS = JSON.stringify(Object.fromEntries(T.map((p, i) => [p.nombre, 10 + i])));
  const yo = async (t, id) => { const e = msj('yo', t); if (id) e.metadata = { quotedMessageId: wamid('584121112233', id) }; await manda(e); await pasa(id ? 31e3 : 3e3); return enviados.at(-1)[1]; };
  let conv = 0, pide = ''; const cli = async (t, id, c = `h${++conv}`) => { const e = msj(c, t); if (id) e.metadata = { quotedMessageId: wamid('584240000000', id) }; await manda(e); await pasa(6e4); return enviados.filter((x) => x[0] === c).at(-1)?.[1]; };
  await enciende(); ia = async (o) => { pide = o.messages.map((x) => x.content).join('\n'); return bien('¿De cuál producto?'); };
  assert.equal(await cli('precio?', H1), '¿De cuál producto?');
  // Nombre dudoso o desconocido: no anota nada y lo dice.
  assert.match(await yo('historia t900', H1), /No anoté[^]*PROMAX/); assert.match(await yo('historia patineta', H1), /No encuentro «patineta»/); assert.match(await yo('historias'), /ninguna historia/);
  assert.match(await yo('historia T900 Ultra', H1), /^Historia anotada:\n• RELOJ INTELIGENTE T900 ULTRA\n/); pide = '';
  for (const t of ['precio?', 'Hola buenas tardes, qué precio tiene ese reloj?', 'presio', 'cuánto cuesta', 'info por favor']) assert.match(await cli(t, H1), /reloj inteligente T900 Ultra está en \$11 BCV\. ¿Te gustaría llevarlo\?$/, t);
  assert.match(await cli('precio en bolívares', H1), /Bs [\d.,]+ a la tasa BCV de hoy/); assert.match(await cli('precio en divisas', H1), /\$15 en divisas/); assert.equal(pide, '');
  // Si pregunta algo más, lo contesta la IA sabiendo de qué historia es.
  await cli('sirve con iphone?', H1); assert.match(pide, /responde a la historia de: RELOJ INTELIGENTE T900 ULTRA/); assert.match(pide, /respondió a nuestra historia de WhatsApp de RELOJ/);
  // Otra historia sin anotar, con una sola de hoy: la nombra y pregunta si es esa.
  assert.match(await cli('precio', H2), /de nuestra historia está en \$11 BCV\. ¿Es el que te interesa\?$/); assert.match(await cli('precio'), /de nuestra historia/);
  // Lámpara: desarmada y armada. Sueltas: lista de las de hoy.
  assert.match(await yo('historia: lámpara de cubo', H2), /CUBO/); assert.match(await cli('precio', H2), /la lámpara cuadrada de cubo viene desarmada en \$13 BCV, y ya armada en \$18 BCV\. ¿Cómo la prefieres\?$/i);
  assert.match(await yo('historias: s88'), /^Historias de hoy anotadas[^]*los precios de las 3 historias de hoy\.$/); assert.match(await cli('precio'), /historias de hoy:\n\n• [^\n]+\n• [^\n]+\n• [^\n]+\n\n¿Cuál te interesa\?$/); assert.match(await yo('historias'), /S88/);
  // Sin saber cuál vio: la agotada se dice, y las viñetas o números no pierden ninguna.
  await yo('quitar historias'); assert.match(await yo('historias:\n1. T900 Ultra\n- S88\n• rosa eterna'), /T900 ULTRA\n• AUDIFONOS S88\n• ROSA ETERNA/); assert.match(await cli('precio?'), /T900 Ultra: \$11 BCV[^]*rosa eterna: agotado por el momento/i);
  await yo('quitar historias'); assert.match(await yo('historias: T900 Ultra • rosa eterna • patineta'), /T900 ULTRA\n• ROSA ETERNA\n[^]*Estas no las anoté:\n\nNo encuentro «patineta»/); assert.match(await cli('precio?'), /T900 Ultra: \$11[^]*agotado/);
  // Habló de otro producto hace horas y ahora pregunta por la historia.
  await yo('quitar historias'); await yo('historias: T900 Ultra'); await cli('tienen el s88?', null, 'viejo'); await pasa(4 * 36e5); assert.match(await cli('precio?', null, 'viejo'), /T900 Ultra de nuestra historia está en \$11/); await yo('historias: s88');
  // Si ya se hablaba de un producto, «precio» es de ese.
  pide = ''; await cli('tienen el s88?', null, 'z'); await cli('y el precio?', null, 'z'); assert.match(pide, /y el precio/);
  // Los fallos que encontró Codex.
  assert.match(await yo('historia correa T900 Ultra', H2), /No anoté/); assert.match(await yo('historia reloj watch 7', H2), /puede ser|anotada/); assert.match(await yo('historia reloj inteligente T900 Ultra', H1), /anotada/);
  for (const t of ['¿Precio de los audífonos?', 'precio y venden relojes?', 'precio y tiene garantía?', 'precio y cuánto el delivery?', 'precio y pago móvil']) { pide = ''; await cli(t, H1); assert.notEqual(pide, '', t); }
  { pide = ''; const e = msj('citado', 'precio'); e.metadata = { quotedMessageId: 'wamid.x', quotedMessage: { platformMessageId: 'y' } }; await manda(e); await pasa(6e4); assert.notEqual(pide, ''); }
  assert.notEqual(claveCita(btoa('ABCDEF0123456789:1')), claveCita(btoa('ABCDEF0123456789:2')));
  { env.NOCHE = '22-8'; const h = new Date(reloj - 4 * 36e5).getUTCHours(); await pasa(((23 - h + 24) % 24) * 36e5); await cli('precio', H1, 'noct'); await pasa(10 * 36e5); assert.match(enviados.filter((x) => x[0] === 'noct').at(-1)[1], /T900 Ultra está en/); delete env.NOCHE; await yo('historia T900 Ultra', H1); }
  // Agotado lo explica la IA, y probando como cliente funciona igual.
  await yo('historia rosa eterna', '3EB0FFFFFFFFFFFFFFFF'); pide = ''; await cli('precio', '3EB0FFFFFFFFFFFFFFFF'); assert.match(pide, /ROSA ETERNA/);
  await yo('/cliente'); { const e = msj('yo', 'precio?'); e.metadata = { quotedMessageId: wamid('584121112233', H1) }; await manda(e); await pasa(2e4); assert.match(enviados.at(-1)[1], /T900 Ultra está en \$11 BCV/); } await yo('/admin');
  // Respondiendo a la historia basta el nombre; varias, una por una o todas en un mensaje.
  await yo('quitar historias'); const seis = [['T900 Ultra', 'reloj inteligente T900 Ultra'], ['s88', 'S88'], ['lámpara de cubo', 'cubo'], ['T900 promax', 'Pro ?Max'], ['watch 7 con audífonos', 'Watch 7 con audif']];
  for (const [i, [t]] of seis.entries()) assert.match(await yo(t, `3EB0AAAAAAAAAAAAAAA${i}`), /^Historia anotada/, t);
  for (const [i, [, sale]] of seis.entries()) { const r = await cli('precio?', `3EB0AAAAAAAAAAAAAAA${i}`); assert.match(r, new RegExp(sale, 'i')); assert.doesNotMatch(r, /•/); }
  assert.equal((await yo('historias')).match(/•/g).length, 5); { const antes = ia; ia = async () => orden({ accion: 'otra' }); const r = await yo('cuántos s88 quedan', '3EB0AAAAAAAAAAAAAAA1'); assert.match(r, /^Escríbeme/); ia = antes; } await yo('quitar historias');
  assert.match(await yo('historias: s88, T900 Ultra, lámpara de cubo', H2), /^Historias de hoy anotadas/); await yo('quitar historias'); await yo('T900 Ultra', H1);
  // Diez historias seguidas: una sola confirmación. La que no entiende la dice, y las demás quedan.
  { await yo('quitar historias'); const van = [...seis.map((x) => x[0]), 'patineta voladora', 'historia patineta', ...seis.map((x) => x[0])], n0 = enviados.length;
    for (const [i, t] of van.entries()) { if (t === 'patineta voladora') continue; const e = msj('yo', t); e.metadata = { quotedMessageId: wamid('584121112233', `3EB0BBBBBBBBBBBBBB${10 + i}`) }; await manda(e); await pasa(12e3); }
    assert.equal(enviados.length, n0); await pasa(4e4); assert.equal(enviados.length, n0 + 1); assert.match(enviados.at(-1)[1], /^Historias anotadas \(10\)[^]*No encuentro «patineta»/); for (const i of [0, 4, 7, 11]) assert.match(await cli('precio?', `3EB0BBBBBBBBBBBBBB${10 + i}`), new RegExp(seis[i % 7][1], 'i')); await yo('quitar historias'); await yo('T900 Ultra', H1); }
  // Dura 24 horas justas, y a quien escribió de noche cuando aún valía se le contesta por la mañana.
  await pasa(23.5 * 36e5); await yo('estado'); assert.match(await cli('precio', H1), /T900 Ultra está/); await pasa(36e5); pide = ''; await cli('precio', H1); assert.match(pide, /precio/); await cli('hola'); assert.match(await yo('historias'), /ninguna historia/);
  { const h = new Date(reloj - 4 * 36e5).getUTCHours(); await pasa(((21 - h + 24) % 24) * 36e5); await yo('T900 Ultra', H1); env.NOCHE = '22-8'; await pasa(23 * 36e5); env.NOCHE = '19-8'; await cli('precio', H1, 'tarde'); await pasa(14 * 36e5); assert.match(enviados.filter((x) => x[0] === 'tarde').at(-1)[1], /T900 Ultra está en/); delete env.NOCHE; await yo('T900 Ultra', H1); }
  // Lo que encontró Codex: una cita a un mensaje normal, una historia anotada después de la pregunta y dos mensajes a caballo del vencimiento.
  await yo('quitar historias'); { const antes = ia; ia = async () => orden({ accion: 'otra' }); const e = msj('yo', 'T900 Ultra'); e.metadata = { quotedMessageId: wamid('584121112233', H2), quotedMessage: { messageId: 'x' } }; await manda(e); await pasa(31e3); assert.match(enviados.at(-1)[1], /^Escríbeme/); ia = antes; assert.match(await yo('historias'), /ninguna/); }
  { const h = new Date(reloj - 4 * 36e5).getUTCHours(); await pasa(((23 - h + 24) % 24) * 36e5); env.NOCHE = '22-8'; await manda(msj('previa', 'precio?')); await cli('precio?', H2, 'enlazada'); await yo('historias: s88'); await yo('T900 Ultra', H2); pide = ''; await pasa(11 * 36e5); delete env.NOCHE; const dijo = (c) => enviados.filter((x) => x[0] === c).at(-1)[1]; assert.doesNotMatch(dijo('previa'), /BCV/); assert.match(dijo('enlazada'), /T900 Ultra está en/); }
  await yo('quitar historias'); await yo('s88', H1); { const desde = reloj; await pasa(24 * 36e5 - 40e3); await yo('estado'); const e = msj('limite', 'precio?'); e.metadata = { quotedMessageId: wamid('584240000000', H1) }; await pasa(Math.max(0, desde + 24 * 36e5 - 35e3 - reloj)); e.message.sentAt = new Date(reloj).toISOString(); await manda(e); await pasa(7e3); await manda(msj('limite', 'por favor')); await pasa(6e4); assert.match(enviados.filter((x) => x[0] === 'limite').at(-1)[1], /S88 están en/); }
  await pasa(25 * 36e5); await yo('estado'); pide = ''; await cli('precio'); assert.match(pide, /precio/); assert.match(await yo('quitar historias'), /ya no tengo/); pide = ''; await cli('precio', H1); assert.match(pide, /precio/);
});
test('la web solo recibe qué está agotado, sin cantidades, y aguanta si Crecea falla', async () => {
  const pide = async () => { const r = await bot.fetch(new Request('https://x/existencias'), env); return [r.status, r.headers.get('access-control-allow-origin'), await r.text()]; };
  reloj += 1e9; let k = 0; crecea.buscar_productos = () => { k++; return { productos: [...PS, { id: 'd', nombre: 'HUMIFICADOR FLOR 🌼', precio: '$1', quedan: -1 }], encontrados: 3 }; };
  const bueno = [200, '*', JSON.stringify({ productos: [{ id: 'a', hay: true, nombre: 'Audifonos S88', seccion: 'audifonos', precio: 18 }, { id: 'b', hay: false, nombre: 'Reloj HW9', seccion: 'smartwatches' }, { id: 'd', hay: false, nombre: 'Humificador flor 🌼', seccion: 'humidificadores' }] })];
  assert.deepEqual(await pide(), bueno); await Promise.all([pide(), pide()]); assert.equal(k, 1); reloj += 7e4; await pide(); assert.equal(k, 1);
  // Falla: vale lo último durante una hora, y después no dice nada.
  crecea.buscar_productos = () => ({ error: 'caído' }); reloj += 5 * 6e4; assert.deepEqual(await pide(), bueno); reloj += 36e5; assert.equal((await pide())[0], 503);
  crecea.buscar_productos = () => ({ productos: [{ ...PS[1], quedan: 3 }] }); reloj += 7e4; assert.deepEqual(JSON.parse((await pide())[2]), { productos: [{ id: 'b', hay: true, nombre: 'Reloj HW9', seccion: 'smartwatches' }] });
  // La foto: solo de lo que hay, guardada un rato; sin foto o con otra cosa dentro, 404.
  let f = 0, datos = 'data:image/webp;base64,AAEC'; crecea.foto_producto = () => { f++; return { foto: datos }; }; const foto = (id) => bot.fetch(new Request(`https://x/foto/${id}`), env);
  crecea.buscar_productos = () => ({ productos: [{ id: 'nuevo-1', nombre: 'POP', quedan: 2 }, { id: 'nuevo-2', nombre: 'OTRO', quedan: 0 }, { id: 'nuevo-3', nombre: 'MAS', quedan: 1 }] }); reloj += 5 * 6e4;
  const r = await foto('nuevo-1'); assert.deepEqual([r.status, r.headers.get('content-type'), [...new Uint8Array(await r.arrayBuffer())]], [200, 'image/webp', [0, 1, 2]]); await foto('nuevo-1'); assert.equal(f, 1);
  assert.equal((await foto('nuevo-2')).status, 404); assert.equal((await foto('ajeno')).status, 404); assert.equal(f, 1); datos = 'data:text/html;base64,AAEC'; assert.equal((await foto('nuevo-3')).status, 404);
});
test('el precio de la web manda sobre el de partida y va por el id, aunque cambien el nombre', async () => {
  const id = '40d60b23-a44f-424f-a21a-67425971faf5', otro = '4c5602ce-05a3-4c95-acd7-aca5d7dd2d0e', precio = async () => JSON.parse(await (await bot.fetch(new Request('https://x/existencias'), env)).text()).productos.map((x) => x.precio);
  crecea.buscar_productos = () => ({ productos: [{ id, nombre: 'WATCH 7 NUEVO', precio: '$20', quedan: 2 }, { id: otro, nombre: 'OTRO', precio: '$9', quedan: 1 }, { id: 'n', nombre: 'WATCH 7', precio: '$9', quedan: 1 }] });
  EN_WEB = { [id]: 25 }; env.PRECIOS = JSON.stringify({ [id]: 28, [otro]: 12, 'watch 7': 30 }); reloj += 2e9; assert.deepEqual(await precio(), [25, 12, 30]);
  // Si la web no contesta, vale lo último leído.
  const f = globalThis.fetch; globalThis.fetch = async (u, o) => (u.endsWith('.json') ? new Response('no', { status: 500 }) : f(u, o)); reloj += 11 * 6e4; const r = await precio(); assert.deepEqual(r, [25, 12, 30]); globalThis.fetch = f;
});
