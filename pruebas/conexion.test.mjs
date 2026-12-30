// La conexión con asistentes contra un Postgres de verdad (PGlite) con supabase.sql y conexion.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import * as L from '../app/logica.js';
import { tasaOficial } from '../app/logica.js';
import { existencias, valido } from '../app/fusion.js';
import servidor from '../conexion/index.js';

const db = new PGlite(), U = '00000000-0000-4000-8000-000000000001', X = '00000000-0000-4000-8000-000000000002', leer = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key); insert into auth.users values ('${U}'), ('${X}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.yo', true), '')::uuid $$; grant usage on schema auth, public to anon, authenticated; create publication supabase_realtime;`);
await db.exec(leer('../supabase.sql')); 
const como = (rol, yo, fn) => db.transaction(async (t) => { await t.exec(`set local role ${rol}; set local app.yo = '${yo}'`); return fn(t); });
const hash = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
await db.exec(leer('../conexion/conexion.sql').replace(/= '[0-9a-f]{64}'/, `= '${await hash('pase')}'`)); const LL = `crc_${'a'.repeat(43)}`, LX = `crc_${'b'.repeat(43)}`;
let espia = null;
let bcv = null;
globalThis.fetch = async (url, { body, headers }) => {
  if (url.includes('dolarapi')) return bcv ? Response.json(bcv) : new Response('no', { status: 500 });
  assert.equal(headers.apikey, 'pub'); const f = url.split('/').at(-1), d = JSON.parse(body), ks = Object.keys(d); await espia?.(f);
  try { const r = await como('anon', '', (t) => t.query(`select public.${f}(${ks.map((k, i) => `${k} => $${i + 1}`)}) r`, ks.map((k) => (d[k] && typeof d[k] === 'object' ? JSON.stringify(d[k]) : d[k])))); return Response.json(r.rows[0].r); }
  catch (e) { return new Response(e.message, { status: 400 }); }
};
const pide = (m, llave = LL, h = {}) => servidor.fetch(new Request('https://x/mcp', { method: 'POST', headers: { authorization: `Bearer ${llave}`, ...h }, body: JSON.stringify(m) }), { SUPABASE_URL: 'https://s', SUPABASE_CLAVE: 'pub', PASE: 'pase' });
const usa = async (name, a = {}, llave) => { const r = await pide({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } }, llave), j = await r.json(); if (r.status !== 200) return { estado: r.status }; const t = j.result.content[0].text; return j.result.isError ? { error: t } : JSON.parse(t); };
const sube = (yo, regs) => como('authenticated', yo, async (t) => (await t.query('select public.subir($1, $2) r', [yo, JSON.stringify(regs.map(([a, d, s = 0]) => ({ a, d, s, k: `${a}_${d.id}` })))])).rows[0].r);
const todo = async (a, yo = U) => (await db.query('select d, s from public.registros where usuario = $1 and a = $2 order by s', [yo, a])).rows;
const P = (id, nombre, detal, mas) => ({ id, negocio_id: 'neg', nombre, detal, costo: 777, mayor: null, codigo: '', categoria: '', ...mas }), M = (id, producto_id, cant) => ({ id, negocio_id: 'neg', producto_id, cant, motivo: 'inicial', origen: null, fecha: 1 });
const ahora = Date.now(), neg = { id: 'neg', nombre: 'Tienda', metodos: ['efectivo_usd', 'pago_movil', 'zinli'], credito: true, tasa: { valor: 4000000, fecha: ahora, origen: 'manual' }, logo: 'data:logo', clave: { huella: 'secreta' }, actualizado: 1 };
await sube(U, [['negocios', neg], ['productos', P('p1', 'Audífonos S88', 1500)], ['productos', P('p2', 'Audífonos S99', 2000)], ['productos', P('p3', 'Cable', 300)], ['movimientos', M('m1', 'p1', 5)], ['movimientos', M('m2', 'p2', 1)], ['movimientos', M('m3', 'p3', 9)], ['productos', { ...P('otro', 'Ajeno', 100), negocio_id: 'neg2' }]]);
await sube(X, [['negocios', { ...neg, id: 'negx', nombre: 'Otra' }]]);
for (const [yo, n, ll] of [[U, 'neg', LL], [X, 'negx', LX]]) { const h = await hash(ll); await como('authenticated', yo, (t) => t.query('insert into public.conexiones (negocio, nombre, huella) values ($1, $2, $3)', [n, 'Claude', h])); }
const stock = async (id) => { const vs = new Map((await todo('ventas')).map((r) => [r.d.id, r.d])); return existencias((await todo('movimientos')).map((r) => r.d).filter((m) => m.producto_id === id), (v) => vs.get(v)); };

test('protocolo: presentación, lista, llave y versiones', async () => {
  const j = async (r) => (await r).json(), i = await j(pide({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } })); assert.equal(i.result.protocolVersion, '2025-06-18');
  assert.equal((await pide({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.deepEqual((await j(pide({ jsonrpc: '2.0', id: 1, method: 'tools/list' }))).result.tools.map((t) => t.name), ['buscar_productos', 'ver_ventas', 'preparar_venta', 'preparar_anulacion', 'confirmar']);
  assert.equal((await pide({ jsonrpc: '2.0', id: 1, method: 'server/discover' }, LL, { 'mcp-protocol-version': '2026-07-28' })).status, 400);
  assert.equal((await pide({ jsonrpc: '2.0', id: 1, method: 'ping' }, LL, { origin: 'https://malo.example' })).status, 403); assert.equal((await pide({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'mala')).status, 401); assert.deepEqual(await usa('ver_ventas', {}, `crc_${'z'.repeat(43)}`), { estado: 401 });
});
test('buscar no enseña costos, clave ni otros negocios', async () => {
  const r = await usa('buscar_productos'), t = JSON.stringify(r); assert.deepEqual(r.productos.map((p) => [p.nombre, p.precio, p.quedan]), [['Audífonos S88', '$15,00', 5], ['Audífonos S99', '$20,00', 1], ['Cable', '$3,00', 9]]);
  assert.ok(!/777|7,77|secreta|Ajeno|logo|costo/.test(t)); assert.equal((await usa('buscar_productos', {}, LX)).encontrados, 0);
});
test('la foto de un producto: solo del negocio de la llave', async () => {
  const f = (id, neg) => ({ id, negocio_id: neg, datos: 'data:image/webp;base64,AAEC' }); await sube(U, [['fotos', f('p1', 'neg')], ['fotos', f('otro', 'neg2')]]);
  const ve = async (producto, ll) => (await usa('foto_producto', { producto }, ll)).foto; assert.deepEqual([await ve('p1'), await ve('p2'), await ve('otro'), await ve('p1', LX)], ['data:image/webp;base64,AAEC', null, null, null]);
});
test('usa la tasa del BCV de hoy aunque nadie abra la app, salvo la escrita hoy a mano', async () => {
  const pon = async (mas) => sube(U, [['negocios', { ...neg, actualizado: Date.now(), ...mas }, (await todo('negocios')).find((r) => r.d.id === 'neg').s]]), dia = (n) => new Date(Date.now() - 4 * 36e5 - n * 864e5).toISOString().slice(0, 10), que = async () => (await usa('buscar_productos')).tasa_de_hoy;
  const vieja = { valor: 3000000, fecha: Date.now() - 3 * 864e5, origen: 'manual' }; await pon({ tasa: vieja }); assert.equal(await que(), undefined);
  bcv = [{ fecha: dia(1), promedio: 948.9664 }, { fecha: dia(-3), promedio: 999 }]; assert.equal(await que(), 948.9664);
  assert.equal((await usa('preparar_venta', { productos: [{ producto: 'p3', cantidad: 1 }], pagos: [{ metodo: 'pago_movil' }] })).tasa, 'Bs 948,9664 por $'); assert.equal(await tasaOficial(dia(-9)), null);
  await pon({ tasa: { ...vieja, fecha: Date.now() } }); assert.equal(await que(), 300); await pon({ tasa: vieja, tasaAuto: false }); assert.equal(await que(), undefined); await pon({}); bcv = null;
});
test('vender: propone, confirma una sola vez y guarda registros válidos para la app', async () => {
  assert.match((await usa('preparar_venta', { productos: [{ producto: 'audifonos', cantidad: 1 }], pagos: [] })).error, /puede ser: Audífonos S88.*S99/);
  const q = await usa('preparar_venta', { productos: [{ producto: 'audifonos s88', cantidad: 2 }], pagos: [{ metodo: 'pago_movil' }], cliente: 'Ana Pérez', cedula: '12345678' });
  assert.deepEqual([q.total, q.pagos, q.tasa], ['$30,00', ['Pago móvil Bs 12.000,00'], 'Bs 400,00 por $']); assert.equal((await todo('ventas')).length, 0);
  const [a, b] = await Promise.all([usa('confirmar', { codigo: q.codigo }), usa('confirmar', { codigo: q.codigo })]); assert.equal(a.resultado, b.resultado); assert.match(a.resultado, /n\.º 1 registrada.*Quedan: 3 de/);
  const vs = await todo('ventas'); assert.equal(vs.length, 1); assert.ok(valido('ventas', vs[0].d)); assert.deepEqual([vs[0].d.lineas[0].costo, L.saldo(vs[0].d), await stock('p1')], [777, 0, 3]);
  const c = (await todo('clientes')).map((r) => r.d); assert.deepEqual([c.length, c[0].cedula, vs[0].d.cliente_id === c[0].id], [1, '12.345.678', true]);
  assert.match((await usa('confirmar', { codigo: q.codigo }, LX)).error, /no existe/);
});
test('si la app guarda entre medias, se recalcula: ni número ni unidad repetidos', async () => {
  const q = await usa('preparar_venta', { productos: [{ producto: 'Audífonos S99', cantidad: 1 }], pagos: [{ metodo: 'zinli' }] }), w = await usa('preparar_venta', { productos: [{ producto: 'cable', cantidad: 1, precio: 2.5 }], pagos: [{ metodo: 'zinli' }] });
  assert.match(w.avisos[0], /\$2,50; su precio en Crecea es \$3,00/);
  const n = await todo('productos'), ps = n.map((r) => ({ ...r.d, stock: 1 })), v = L.crearVenta({ negocio_id: 'neg', numero: 2, lineas: [{ producto_id: 'p2', cant: 1, modo: 'detal' }], pagos: [{ metodo: 'zinli', monto: 2000 }] }, ps, { uid: () => crypto.randomUUID(), ahora: Date.now() });
  let una = true; espia = async (f) => { if (f === 'asistente_guardar' && una) { una = false; await sube(U, [['ventas', v.venta], ['movimientos', v.movimientos[0]]]); } };
  assert.match((await usa('confirmar', { codigo: q.codigo })).error, /Solo quedan 0 de Audífonos S99/); espia = null; assert.equal(await stock('p2'), 0);
  assert.match((await usa('confirmar', { codigo: w.codigo })).resultado, /n\.º 3 .*\$2,50/);
});
test('ventas de otro día, crédito y datos que faltan', async () => {
  const c = { producto: 'cable', cantidad: 1 }, pv = (x) => usa('preparar_venta', { productos: [c], pagos: [], ...x });
  assert.match((await pv({})).error, /cómo pagó/); assert.match((await pv({ pagos: [{ metodo: 'zelle' }] })).error, /Métodos de pago/); assert.match((await pv({ fecha: '2026-02-30', pagos: [{ metodo: 'zinli' }] })).error, /fecha así/);
  assert.match((await pv({ fecha: '2026-01-05', pagos: [{ metodo: 'pago_movil' }] })).error, /tasa de ese día/); assert.match((await pv({ fecha: '2099-01-05', pagos: [{ metodo: 'zinli' }] })).error, /futura/); assert.match((await pv({ credito: true })).error, /elige el cliente/);
  assert.match((await pv({ productos: [c, c], pagos: [{ metodo: 'zinli' }] })).error, /repetido/); assert.match((await pv({ productos: [{ producto: 'cable', cantidad: 1.5 }], pagos: [{ metodo: 'zinli' }] })).error, /cantidad/); assert.match((await pv({ productos: [{ producto: 'cable', cantidad: 50 }], pagos: [{ metodo: 'zinli' }] })).error, /Solo quedan/);
  const q = await pv({ fecha: '2026-01-05', tasa: 300, credito: true, cliente: 'ana perez', pagos: [{ metodo: 'pago_movil', monto: 300 }] }); assert.deepEqual([q.queda_debiendo, q.cliente, q.fecha], ['$2,00', 'Ana Pérez (ya registrado)', '5 de enero de 2026']); await usa('confirmar', { codigo: q.codigo });
  const r = await usa('ver_ventas', { desde: '2026-01-05' }); assert.deepEqual([r.ventas, r.total_vendido, r.pendiente_por_cobrar, r.lista[0].cliente], [1, '$3,00', '$2,00', 'Ana Pérez']); assert.ok(!/777|7,77/.test(JSON.stringify(r)));
  assert.equal((await usa('ver_ventas')).ventas, 3); assert.equal((await todo('clientes')).length, 1);
});
test('anular devuelve lo vendido, también si la venta se corrigió en la app', async () => {
  const [{ d: o, s }] = await todo('ventas'), ps = (await todo('productos')).map((r) => ({ ...r.d, stock: 3 })), e = L.editarVenta(o, { lineas: [{ ...o.lineas[0], cant: 3 }], pagos: [{ metodo: 'zinli', monto: 4500 }], cliente_id: o.cliente_id }, ps, { uid: () => crypto.randomUUID(), ahora: Date.now() });
  assert.deepEqual(await sube(U, [['ventas', e.venta, s], ['movimientos', e.movimientos[0]]]), []); const quedan = async () => (await usa('buscar_productos', { texto: 's88' })).productos[0].quedan; assert.equal(await quedan(), 2); assert.equal(await stock('p1'), 2);
  const q = await usa('preparar_anulacion', { numero: 1 }); assert.match(q.efecto, /vuelven al inventario.*\$45,00/); assert.match((await usa('confirmar', { codigo: q.codigo })).resultado, /anulada/); assert.equal(await quedan(), 5); assert.equal(await stock('p1'), 5);
  assert.match((await usa('preparar_anulacion', { numero: 1 })).error, /ya estaba anulada/); assert.match((await usa('preparar_anulacion', { numero: 99 })).error, /No existe/);
});
test('la llave sin el pase no abre nada; ni con él se tocan otros negocios o se salta la versión', async () => {
  const rpc = (f, xs) => como('anon', '', async (t) => (await t.query(`select public.${f} r`, xs)).rows[0].r); for (const p of ['', 'otro', null]) assert.equal(await rpc('asistente_leer($1, $2)', [LL, p]), null);
  assert.equal(await rpc("asistente_proponer($1, 'mal', 'cccccc', '{}')", [LL]), false); assert.equal(await rpc("asistente_guardar($1, 'mal', 'cccccc', 0, '[]', 'x')", [LL]), null);
  await rpc("asistente_proponer($1, 'pase', 'cccccc', '{}')", [LL]); const regs = (d) => JSON.stringify([{ a: 'ventas', d }]), ajena = { id: 'vz', negocio_id: 'neg2', total: 1 }; await sube(U, [['ventas', ajena]]);
  const base = (await db.query('select max(s) m from public.registros where usuario = $1', [U])).rows[0].m, g = (b, d) => rpc("asistente_guardar($1, 'pase', 'cccccc', $2, $3, 'x')", [LL, b, regs(d)]);
  assert.deepEqual(await g(null, { id: 'n1', negocio_id: 'neg' }), { error: 'cambio' }); await assert.rejects(g(base, ajena), /no válido/); await assert.rejects(g(base, { ...ajena, negocio_id: 'neg' }), /otro negocio/); assert.equal((await todo('ventas')).find((r) => r.d.id === 'vz').d.negocio_id, 'neg2');
});
test('no confirma una anulación si la venta cambió, ni elige entre clientes con el mismo nombre', async () => {
  const c = { producto: 'cable', cantidad: 1 }, x = await usa('confirmar', { codigo: (await usa('preparar_venta', { productos: [c], pagos: [{ metodo: 'zinli' }] })).codigo }), num = +/n\.º (\d+)/.exec(x.resultado)[1], q = await usa('preparar_anulacion', { numero: num });
  const r = (await todo('ventas')).find((v) => v.d.numero === num && v.d.negocio_id === 'neg'); await sube(U, [['ventas', { ...r.d, actualizado: r.d.actualizado + 5 }, r.s]]); assert.match((await usa('confirmar', { codigo: q.codigo })).error, /cambió después/);
  await sube(U, [['clientes', { id: 'c9', negocio_id: 'neg', nombre: 'ANA PEREZ', cedula: '9.999.999' }]]); assert.match((await usa('preparar_venta', { productos: [c], pagos: [{ metodo: 'zinli' }], cliente: 'Ana Pérez' })).error, /Hay 2 clientes.*9\.999\.999/);
  assert.match((await usa('preparar_venta', { productos: Array(61).fill(c), pagos: [{ metodo: 'zinli' }] })).error, /como máximo 60/);
});
test('una venta preparada antes de medianoche conserva su día', async () => {
  const real = Date.now; try { Date.now = () => Date.parse('2026-12-20T23:59:00-04:00'); const q = await usa('preparar_venta', { productos: [{ producto: 'cable', cantidad: 1 }], pagos: [{ metodo: 'zinli' }] }); Date.now = () => Date.parse('2026-12-21T00:01:00-04:00'); await usa('confirmar', { codigo: q.codigo }); } finally { Date.now = real; }
  assert.deepEqual([(await usa('ver_ventas', { desde: '2026-12-20' })).ventas, (await usa('ver_ventas', { desde: '2026-12-21' })).ventas], [1, 0]);
});
test('permisos: cada quien ve y quita solo sus conexiones; la huella no se lee; quitarla corta el acceso', async () => {
  const no = (p) => assert.rejects(p, /permission denied/), ver = (yo) => como('authenticated', yo, async (t) => (await t.query('select id, nombre from public.conexiones')).rows);
  assert.equal((await ver(U)).length, 1); await no(como('authenticated', U, (t) => t.query('select huella from public.conexiones'))); await no(como('anon', '', (t) => t.query('select id from public.conexiones'))); await no(como('authenticated', U, (t) => t.query('select * from public.propuestas')));
  await no(como('anon', '', (t) => t.query("select public.conexion_de('x', 'y')"))); await no(como('anon', '', (t) => t.query('select * from public.registros')));
  await assert.rejects(como('authenticated', U, (t) => t.query('insert into public.conexiones (negocio, nombre, huella, usuario) values ($1, $2, $3, $4)', ['negx', 'x', 'c'.repeat(64), X])), /permission denied|row-level/);
  await como('authenticated', X, (t) => t.query('delete from public.conexiones')); assert.equal((await ver(U)).length, 1);
  await como('authenticated', U, (t) => t.query('delete from public.conexiones')); assert.deepEqual(await usa('ver_ventas'), { estado: 401 });
});
