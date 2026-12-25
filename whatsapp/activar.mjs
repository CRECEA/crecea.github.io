// Activa el bot de WhatsApp: node whatsapp/activar.mjs
// Pide las llaves en esta ventana, sin mostrarlas, y las guarda como secretos en Cloudflare. No quedan en ningún archivo.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url)), CONF = 'whatsapp/wrangler.jsonc', URL_BOT = 'https://crecea-whatsapp.crecea.workers.dev/zernio', API = 'https://zernio.com/api/v1';
// El número de la tienda sale del enlace del catálogo. Así no se elige por error el número de pruebas de Zernio.
const TIENDA = readFileSync(RAIZ + CONF, 'utf8').match(/wa\.me\/c\/(\d+)/)[1], tiene = (x, n) => (x && typeof x === 'object' ? Object.values(x).some((y) => tiene(y, n)) : String(x ?? '').replace(/\D/g, '') === n);
const fin = (m) => { console.error(`\n${m}`); process.exit(1); };
const pregunta = (texto, oculta) => new Promise((ok) => {
  const r = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculta) { r._writeToOutput = (s) => { if (s.includes(texto)) process.stdout.write(texto); }; }
  r.question(texto, (x) => { r.close(); if (oculta) process.stdout.write('\n'); ok(x.trim()); });
});
const z = async (ruta, llave, metodo = 'GET', d) => { const r = await fetch(API + ruta, { method: metodo, headers: { authorization: `Bearer ${llave}`, 'content-type': 'application/json' }, body: d && JSON.stringify(d) }), j = await r.json().catch(() => ({})); return { ok: r.ok, estado: r.status, j }; };
const wrangler = (args, input) => { const r = spawnSync('npx', ['wrangler', ...args, '-c', CONF], { cwd: RAIZ, input, shell: true, encoding: 'utf8' }); if (r.status !== 0) fin(`Cloudflare no aceptó el cambio:\n${(r.stderr || r.stdout).slice(-600)}`); };

console.log('Lo que escribas o pegues en las llaves no se ve en pantalla. Es normal.\n');
const ZERNIO = await pregunta('1. Llave de API de Zernio: ', true); if (!ZERNIO) fin('Falta la llave de Zernio.');
const c = await z('/accounts', ZERNIO); if (!c.ok) fin(c.estado === 401 ? 'Zernio no reconoce esa llave.' : `Zernio respondió ${c.estado}.`);
const todas = c.j.accounts || [], wa = todas.filter((a) => a.platform === 'whatsapp' && a.isActive !== false), id = (a) => a._id || a.accountId || a.id;
if (!wa.length) fin('En Zernio no hay ningún WhatsApp conectado. Conéctalo primero y vuelve a ejecutar esto.');
let cual = wa.find((a) => tiene(a, TIENDA));
if (!cual) { console.log(`   No veo el +${TIENDA} con ese número exacto. WhatsApp conectados:`); wa.forEach((a, n) => console.log(`   ${n + 1}) ${a.displayName || ''} ${a.username || ''}`)); cual = wa[+(await pregunta('   ¿Cuál es el de la tienda? (Enter para cancelar): ')) - 1] || fin('Cancelado. No se cambió nada.'); }
console.log(`   WhatsApp encontrado: ${cual.displayName || ''} ${cual.username || ''}`);

const LLAVE = await pregunta('2. Llave de Crecea (Ajustes → Asistentes → WhatsApp): ', true); if (!/^crc_[\w-]{43}$/.test(LLAVE)) fin('Esa no es una llave de Crecea: empieza por crc_.');
const k = await fetch('https://crecea-conexion.crecea.workers.dev/mcp', { method: 'POST', headers: { authorization: `Bearer ${LLAVE}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'buscar_productos', arguments: {} } }) });
if (k.status === 401) fin('Crecea no reconoce esa llave.'); const kr = await k.json().catch(() => null); if (!kr?.result || kr.result.isError) fin('Crecea no respondió. Inténtalo de nuevo.');
const inv = JSON.parse(kr.result.content[0].text); console.log(`   Negocio: ${inv.negocio}, ${inv.encontrados} productos`);

const duenos = (await pregunta('3. Números que pueden anotar ventas, separados por coma (ej. 0412-1234567): ')).split(',').map((x) => x.replace(/\D/g, '')).filter(Boolean).map((x) => (/^0\d{10}$/.test(x) ? `58${x.slice(1)}` : /^4\d{9}$/.test(x) ? `58${x}` : x));
if (!duenos.length || duenos.some((x) => !/^\d{11,15}$/.test(x))) fin('Revisa los números.'); console.log(`   ${duenos.map((x) => `+${x}`).join(', ')}`);
if (duenos.some((x) => x === TIENDA || tiene(cual, x))) fin('El número del catálogo no puede escribirse a sí mismo: usa otros teléfonos.');
if ((await pregunta('\nEsos números podrán registrar y anular ventas por WhatsApp. ¿Sigo? (s/n): ')).toLowerCase() !== 's') fin('Cancelado. No se cambió nada.');

const ya = await z('/webhooks/settings', ZERNIO); if (!ya.ok) fin(`Zernio no dejó ver sus avisos (${ya.estado}). No se cambió nada.`);
console.log('\nPublicando el bot…'); wrangler(['deploy']);
const FIRMA = randomBytes(32).toString('hex'); wrangler(['secret', 'bulk'], JSON.stringify({ ZERNIO, LLAVE, FIRMA, DUENOS: duenos.join(','), CUENTA: id(cual) }));
const viejo = (ya.j.webhooks || []).find((w) => w.url === URL_BOT), aviso = { name: 'Bot de Crecea', url: URL_BOT, secret: FIRMA, events: ['message.received', 'message.sent'], accountIds: [id(cual)], isActive: true };
const w = viejo ? await z('/webhooks/settings', ZERNIO, 'PUT', { _id: viejo._id, ...aviso }) : await z('/webhooks/settings', ZERNIO, 'POST', aviso);
if (!w.ok) fin(`Zernio no aceptó el aviso (${w.estado}): ${JSON.stringify(w.j).slice(0, 300)}\nEl bot no recibe mensajes hasta que esto termine bien: vuelve a ejecutarlo.`);
console.log('\nListo. Los clientes siguen apagados. Desde uno de esos números escribe «ayuda» al WhatsApp de la tienda.');
process.exit(0);
