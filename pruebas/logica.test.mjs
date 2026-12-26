import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../app/logica.js';
let n = 0; const ctx = (ahora = 1000) => ({ uid: () => `id${++n}`, ahora });
const P = () => [{ id: 'a', negocio_id: 'n', nombre: 'Audífonos', costo: 450, detal: 1000, mayor: 700, stock: 5 }, { id: 'b', negocio_id: 'n', nombre: 'Cable', costo: null, detal: 333, stock: 3 }];
const T = L.leerTasa('402,3343');
const base = { negocio_id: 'n', numero: 1, tasa: T };

test('lee números como se escriben en Venezuela', () => {
  for (const [t, c] of [['12,5', 1250], ['12.5', 1250], ['1.234,56', 123456], ['1,234.56', 123456], ['1.500', 150000], ['$ 6', 600], ['0,075', 8], ['1.234.567', 123456700], ['0', 0]]) assert.equal(L.leerDinero(t), c, t);
  for (const t of ['', 'abc', '-5', '5x']) assert.equal(L.leerDinero(t), null, t);
  assert.equal(L.leerTasa('402.334'), 4023340); assert.equal(L.leerTasa('0'), null); assert.equal(L.leerEntero('2,5'), null);
});
test('pagar en Bs el equivalente exacto siempre salda la venta', () => {
  for (const t of [T, 10000, 12345, 9999999]) for (let c = 1; c < 3000; c += 7) assert.equal(L.bsAUsd(L.usdABs(c, t), t), c);
});
test('pago mixto con vuelto', () => {
  const r = L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }], pagos: [{ metodo: 'efectivo_usd', monto: 1500 }, { metodo: 'pago_movil', monto: L.usdABs(700, T) }], vuelto_por: 'pago_movil' }, P(), ctx());
  assert.equal(r.venta.total, 2000); assert.equal(L.saldo(r.venta), 0); assert.equal(r.venta.pagos.at(-1).usd, -200);
  assert.equal(r.venta.pagos.at(-1).monto, -L.usdABs(200, T)); assert.equal(r.productos[0].stock, 3); assert.equal(r.movimientos[0].cant, -2);
});
test('precio al mayor; sin precio al mayor usa detal', () => {
  const r = L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 3, modo: 'mayor' }, { producto_id: 'b', cant: 1, modo: 'mayor' }], descuento: 33, pagos: [{ metodo: 'zinli', monto: 2400 }] }, P(), ctx());
  assert.equal(r.venta.total, 2400);
});
test('no vende de más, ni repartido en dos líneas', () => {
  assert.throws(() => L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 3, modo: 'detal' }, { producto_id: 'a', cant: 3, modo: 'mayor' }], pagos: [] , credito: true, cliente_id: 'c' }, P(), ctx()), /Solo quedan 2/);
});
test('crédito exige cliente; los abonos usan su propia tasa', () => {
  const d = { ...base, lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }], credito: true };
  assert.throws(() => L.crearVenta({ ...d, credito: false }, P(), ctx()), /Faltan/);
  assert.throws(() => L.crearVenta(d, P(), ctx()), /elige el cliente/);
  let { venta } = L.crearVenta({ ...d, cliente_id: 'c' }, P(), ctx());
  const t2 = L.leerTasa('500');
  venta = L.abonar(venta, { metodo: 'pago_movil', monto: 200000, tasa: t2 }, ctx());
  assert.equal(L.saldo(venta), 600);
  assert.throws(() => L.abonar(venta, { metodo: 'zelle', monto: 601 }, ctx()), /supera/);
  assert.equal(L.saldo(L.abonar(venta, { metodo: 'zelle', monto: 600 }, ctx())), 0);
});
test('anular devuelve existencia y dinero, y no se repite', () => {
  const v = L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }], pagos: [{ metodo: 'binance', monto: 2000 }] }, P(), ctx(10));
  const a = L.anularVenta(v.venta, v.productos, ctx(20));
  assert.equal(a.productos[0].stock, 5); assert.equal(L.pagado(a.venta), 0); assert.throws(() => L.anularVenta(a.venta, a.productos, ctx()), /ya estaba/);
  assert.equal(L.resumen([a.venta], 0, 100).vendido, 0); assert.equal(L.resumen([a.venta], 0, 15).cobrado, 2000); assert.equal(L.resumen([a.venta], 0, 100).cobrado, 0);
});
test('ganancia con descuento y productos sin costo', () => {
  const v = L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }, { producto_id: 'b', cant: 1, modo: 'detal' }], descuento: 100, pagos: [{ metodo: 'binance', monto: 2233 }] }, P(), ctx(10));
  const r = L.resumen([v.venta], 0, 100); assert.equal(r.ganancia, 2233 - 900); assert.equal(r.sinCosto, 1);
});
test('Bs exige tasa', () => assert.throws(() => L.crearVenta({ ...base, tasa: null, lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }], pagos: [{ metodo: 'pago_movil', monto: 100 }] }, P(), ctx()), /tasa/));
test('importa CSV con punto y coma, comillas y filas malas', () => {
  const r = L.productosDeTabla(L.leerCSV('\ufeffNombre;Categoría;Cant.;Costo unitario;Precio unitario;Costo inventario\r\n"Reloj; negro";Relojes;4;12,50;25;50\r\nSin precio;X;1;2;;2\r\nMala;X;1,5;2;3;2\r\n'));
  assert.deepEqual(r.productos[0], { nombre: 'Reloj; negro', codigo: '', categoria: 'Relojes', detal: 2500, costo: 1250, mayor: null, stock: 4 });
  assert.equal(r.productos[1].detal, null); assert.deepEqual(r.errores, ['Fila 4: la cantidad no es un número entero']);
  const treinta = L.productosDeTabla([['Tienda'], ['Costo total de inventario:', '3698'], ['Creado', 'Código del producto', 'Nombre', 'Categoría', 'Notas', 'Cant.', 'Costo unitario', 'Precio unitario', 'Costo inventario', 'Precio inventario'], ['1 oct', '', 'Taza', 'Hogar', '', '3', '2.50', '6', '7.50', '18']]);
  assert.deepEqual(treinta.productos, [{ nombre: 'Taza', codigo: '', categoria: 'Hogar', detal: 600, costo: 250, mayor: null, stock: 3 }]);
  assert.equal(L.productosDeTabla([['hola', 'mundo'], ['1', '2']]), null);
});
test('partir los bolívares en pagos pequeños no regala dinero', () => {
  const t = L.leerTasa('100'), p = [{ id: 'x', negocio_id: 'n', nombre: 'X', detal: 2, stock: 9 }], d = { negocio_id: 'n', numero: 1, tasa: t, lineas: [{ producto_id: 'x', cant: 1, modo: 'detal' }] };
  assert.throws(() => L.crearVenta({ ...d, pagos: [{ metodo: 'pago_movil', monto: 50 }, { metodo: 'efectivo_bs', monto: 50 }] }, p, ctx()), /Faltan/);
});
test('completar un pago mixto siempre cuadra', () => {
  for (let i = 0; i < 4000; i++) {
    const total = 1 + ((i * 7919) % 90000), t = 10000 + ((i * 104729) % 9e6), otros = [{ metodo: 'zinli', monto: i % 3 ? 0 : total >> 2 }, { metodo: 'pago_movil', monto: L.usdABs(total >> 2, t) + (i % 50) }];
    for (const m of ['efectivo_bs', 'zelle']) { const monto = L.montoFaltante(total, otros, m, t); if (monto) assert.equal(L.usdDePagos([...otros, { metodo: m, monto }], t).reduce((a, b) => a + b, 0), total); }
  }
});
test('no mezcla productos de otro negocio', () => assert.throws(() => L.crearVenta({ ...base, negocio_id: 'otro', lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }] }, P(), ctx()), /ya no existe/));
test('teléfonos y enlaces', () => {
  assert.equal(L.telefonoWa('0414-123.45.67'), '584141234567'); assert.equal(L.telefonoWa('+58 414 1234567'), '584141234567');
  assert.equal(L.enlaceNegocio({ web: 'tienda.com', telefono: '1' }), 'https://tienda.com'); assert.equal(L.enlaceNegocio({ telefono: '04141234567' }), 'https://wa.me/584141234567');
});
test('página web', () => {
  for (const w of ['', 'mitienda.com', 'https://mitienda.github.io/', 'instagram.com/mi_tienda', 'www.tienda.com.ve/a?b=1']) assert.ok(L.webValida(w), w);
  for (const w of ['no es web', 'mitienda', 'javascript:alert(1)', 'https://', 'yo@correo.com']) assert.ok(!L.webValida(w), w);
});

const venta = (y, m, d, total, estado = 'vigente') => ({ id: `${y}${m}${d}`, estado, fecha: new Date(y, m, d, 12).getTime(), total, lineas: [{ producto_id: 'a', nombre: 'A', cant: 1, precio: total, costo: 0 }], pagos: [] });
test('las estadísticas reparten las ventas por día, mes y año', () => {
  const vs = [venta(2026, 11, 21, 100), venta(2026, 11, 23, 300), venta(2026, 11, 27, 50), venta(2026, 11, 15, 80), venta(2026, 1, 3, 40), venta(2025, 11, 31, 70), venta(2026, 11, 22, 999, 'anulada')], ref = new Date(2026, 11, 23).getTime(), ya = new Date(2026, 11, 23, 18).getTime();
  const s = L.estadistica(vs, 'semana', ref, ya); // del lunes 21 al domingo 27
  assert.deepEqual(s.barras.map((b) => b.vendido), [100, 0, 300, 0, 0, 0, 50]); assert.equal(s.mejores[0].vendido, 300);
  assert.equal(s.antes.vendido, 80); assert.equal(s.antes.curso, true);
  const m = L.estadistica(vs, 'mes', ref, ya); assert.equal(m.barras.length, 31); assert.equal(m.total.vendido, 530);
  const a = L.estadistica(vs, 'anio', ref, ya); assert.equal(a.barras.length, 12); assert.equal(a.barras[1].vendido, 40); assert.equal(a.total.vendido, 570); assert.equal(a.antes.vendido, 0);
  const t = L.estadistica(vs, 'todo', ref, ya); assert.deepEqual(t.barras.map((b) => b.vendido), [70, 570]);
  assert.equal(new Date(L.mueve('mes', new Date(2026, 2, 31).getTime(), -1)).getMonth(), 1);
  assert.equal(L.periodo('semana', new Date(2026, 11, 27)).desde, new Date(2026, 11, 21).getTime());
});
test('el texto de un PDF se ordena en filas y columnas', async () => {
  const { filasDeTexto } = await import('../app/paginas.js'), t = (str, x, y, width) => ({ str, width, transform: [10, 0, 0, 10, x, y] });
  assert.equal(filasDeTexto([t('5,00', 200, 700, 20), t('Taza', 10, 702, 22), t('azul', 35, 702, 20), t('Vaso', 10, 680, 22), t(' ', 0, 680, 3), t('3', 150, 680, 5)]), 'Taza azul | 5,00\nVaso | 3');
});
test('el lector convierte solo los precios en bolívares y no frena por una página', async () => {
  const { productosDeIA, leerArchivos } = await import('../app/importa.js'), t = L.leerTasa('40'), x = { nombre: 'Cable', codigo: null, categoria: null, cantidad: 3, costo: 80, moneda_costo: 'VES', detal: 3, mayor: null, moneda_venta: 'USD' };
  assert.deepEqual(productosDeIA({ productos: [x] }, t)[0], { nombre: 'Cable', codigo: '', categoria: '', stock: 3, costo: 200, detal: 300, mayor: null });
  assert.equal(productosDeIA({ productos: [{ ...x, moneda_costo: undefined, moneda_venta: 'VES' }] }, t)[0].costo, 200);
  assert.throws(() => productosDeIA({ productos: [x] }, null), /tasa/); assert.equal(productosDeIA({ productos: [{ ...x, costo: null }] }, null)[0].detal, 300);
  const txt = (n) => ({ name: 'lista.txt', size: 9, type: '', arrayBuffer: async () => new TextEncoder().encode(Array.from({ length: n }, (_, i) => `cosa ${i} ${'x'.repeat(3500)}`).join('\n')).buffer }), vistas = [];
  const r = await leerArchivos([txt(6)], { tasa: t, preguntarIA: async (p) => { const k = p.texto.slice(0, 6); vistas.push(k); if (k === 'cosa 1') throw new Error('x'); return { productos: [{ ...x, nombre: k }] }; } });
  assert.deepEqual(r.productos.map((p) => p.nombre), ['cosa 0', 'cosa 2', 'cosa 3', 'cosa 4', 'cosa 5']); assert.equal(vistas.filter((k) => k === 'cosa 1').length, 2); assert.match(r.avisos[0], /página 2/);
  await assert.rejects(leerArchivos([txt(16)], { preguntarIA: async () => ({}) }), /máximo de 15/);
  await assert.rejects(leerArchivos([txt(5)], { preguntarIA: async () => { throw Object.assign(new Error('cupo'), { parar: true }); } }), /cupo/);
});
test('una venta anotada después lleva su día; la existencia baja ahora', () => {
  const d = { ...base, lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }], pagos: [{ metodo: 'efectivo_usd', monto: 1500 }], vuelto_por: 'efectivo_usd' }, r = L.crearVenta(d, P(), { ...ctx(9000), fecha: 500 });
  assert.deepEqual([r.venta.fecha, r.venta.anotada, r.venta.actualizado, r.venta.pagos.map((p) => p.fecha), r.movimientos[0].fecha, r.productos[0].stock], [500, 9000, 9000, [500, 500], 9000, 4]);
  assert.equal(L.resumen([r.venta], 0, 1000).cobrado, 1000); assert.equal(L.resumen([r.venta], 1000, 1e4).vendido, 0);
  assert.throws(() => L.crearVenta(d, P(), { ...ctx(9000), fecha: 9001 }), /futura/); assert.ok(!('anotada' in L.crearVenta(d, P(), ctx()).venta));
});
test('tasa oficial de un día: la última publicada hasta entonces', () => {
  const l = [{ promedio: 948.4638, fecha: '2026-12-22' }, { promedio: 940.1, fecha: '2026-12-18' }, { promedio: 949.2226, fecha: '2026-12-28' }];
  assert.equal(L.tasaDelDia(l, '2026-12-22').valor, 9484638); assert.equal(L.tasaDelDia(l, '2026-12-20').valor, 9401000); assert.equal(L.tasaDelDia(l, '2026-12-17'), null); assert.equal(L.tasaDelDia(l, '2027-03-01'), null);
});
const vende = (mas = {}) => L.crearVenta({ ...base, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }], pagos: [{ metodo: 'pago_movil', monto: L.usdABs(2000, T) }], ...mas }, P(), ctx(5000));
const datos = (v, mas = {}) => ({ lineas: v.lineas, descuento: v.descuento, tasa: v.tasa, cliente_id: v.cliente_id, pagos: v.pagos.filter((p) => p.tipo !== 'vuelto'), ...mas });
test('editar sin cambios no toca dinero ni inventario', () => {
  const { venta: v } = vende(), r = L.editarVenta(v, datos(v), P(), ctx(9000));
  assert.deepEqual(r.venta.base, [v.pagos[0].id]); assert.deepEqual([r.venta.pagos, r.venta.total, r.venta.quitados, r.movimientos, r.productos], [v.pagos, 2000, undefined, [], []]); assert.ok(r.venta.actualizado > v.actualizado);
});
test('editar mueve las existencias solo por la diferencia', () => {
  const { venta: v, productos: [a] } = vende(), ps = [a, P()[1]];
  const r = L.editarVenta(v, datos(v, { lineas: [{ ...v.lineas[0], cant: 1, precio: 900 }, { producto_id: 'b', cant: 3, precio: 100 }], pagos: [{ metodo: 'zelle', monto: 1200 }] }), ps, ctx(9000));
  assert.deepEqual(r.productos.map((p) => [p.id, p.stock]), [['a', 4], ['b', 0]]); assert.deepEqual(r.movimientos.map((m) => m.cant), [1, -3]); assert.deepEqual([r.venta.total, L.saldo(r.venta), r.venta.quitados], [1200, 0, [{ ed: r.venta.edicion, p: v.pagos[0] }]]);
  assert.throws(() => L.editarVenta(v, datos(v, { lineas: [{ ...v.lineas[0], cant: 6 }] }), ps, ctx(9000)), /Solo quedan 3/);
  assert.throws(() => L.editarVenta(v, datos(v, { lineas: [{ ...v.lineas[0], cant: 3 }] }), ps, ctx(9000)), /Faltan/);
  assert.throws(() => L.editarVenta(v, datos(v, { lineas: [] }), ps, ctx(9000)), /al menos/); assert.throws(() => L.editarVenta(v, datos(v, { fecha: 9001 }), ps, ctx(9000)), /futura/);
  const x = L.anularVenta(r.venta, r.productos, ctx(9500)); assert.deepEqual(x.productos.map((p) => p.stock), [5, 3]); assert.equal(L.porDevolver(x.venta), 0); assert.throws(() => L.editarVenta(x.venta, datos(v), ps, ctx(9900)), /anulada/);
});
test('editar cambia el día de la venta y de su cobro, pero no el de un abono posterior', () => {
  const { venta } = vende({ pagos: [{ metodo: 'zelle', monto: 500 }], credito: true, cliente_id: 'c' }), v = L.abonar(venta, { metodo: 'zinli', monto: 1500 }, ctx(8000));
  const r = L.editarVenta(v, datos(v, { fecha: 100, anotada: 9000 }), P(), ctx(9000)).venta; assert.deepEqual([r.fecha, r.anotada, r.pagos.map((p) => p.fecha)], [100, 9000, [100, 8000]]);
  assert.deepEqual(L.editarVenta(v, datos(v, { fecha: 8500 }), P(), ctx(9000)).venta.pagos.map((p) => p.fecha), [8500, 8500]);
});
test('editar el total o la tasa recalcula vuelto y bolívares', () => {
  const { venta: v } = vende({ pagos: [{ metodo: 'efectivo_usd', monto: 2500 }], vuelto_por: 'efectivo_usd' }), igual = L.editarVenta(v, datos(v, { vuelto_por: 'efectivo_usd' }), P(), ctx(9000)).venta; assert.deepEqual(igual.pagos, v.pagos);
  const r = L.editarVenta(v, datos(v, { descuento: 100, vuelto_por: 'pago_movil' }), P(), ctx(9000)).venta; assert.equal(L.saldo(r), 0); assert.equal(r.pagos[1].monto, -L.usdABs(600, T));
  const { venta: w } = vende(), t = T * 2, k = L.usdEditados(w, w.pagos, t); assert.deepEqual(k, [1000]); assert.deepEqual(L.usdEditados(w, w.pagos, T), [2000]);
  const m = L.editarVenta(w, datos(w, { tasa: t, pagos: [{ ...w.pagos[0], monto: L.usdABs(2000, t) }] }), P(), ctx(9000)).venta; assert.deepEqual([m.tasa, m.pagos[0].tasa, L.saldo(m)], [t, t, 0]);
});
test('editar una venta importada no toca el inventario', () => {
  const v = { ...vende().venta, importada: { lote: 'l', ref: '1' }, lineas: [{ id: 'x', producto_id: null, prod: 'a', nombre: 'A', cant: 2, modo: 'detal', precio: 1000, costo: null }] };
  const r = L.editarVenta(v, datos(v, { lineas: [{ ...v.lineas[0], precio: 500 }, { producto_id: 'b', cant: 9, precio: 100 }], pagos: [{ metodo: 'zelle', monto: 1900 }] }), P(), ctx(9000));
  assert.deepEqual([r.productos, r.movimientos, r.venta.lineas[1].producto_id, r.venta.lineas[1].prod, r.venta.total], [[], [], null, 'b', 1900]);
});
test('al editar, los pagos en Bs partidos no regalan céntimos y completar siempre cuadra', () => {
  const v = vende().venta, t = 1000000; assert.equal(L.usdEditados(v, [{ metodo: 'pago_movil', monto: 50250 }, { metodo: 'efectivo_bs', monto: 50250 }], t).reduce((a, b) => a + b, 0), 1005);
  for (let i = 0; i < 1500; i++) {
    const total = 1 + ((i * 7919) % 90000), t = 10000 + ((i * 104729) % 9e6), ps = [{ metodo: 'zinli', monto: i % 3 ? 0 : total >> 2 }, { metodo: 'pago_movil', monto: L.usdABs(total >> 2, t) + (i % 50) }], p = { metodo: i % 2 ? 'efectivo_bs' : 'zelle', monto: 0 }, todos = [...ps, p], suma = () => L.usdEditados(v, todos, t).reduce((a, b) => a + b, 0);
    p.monto = L.montoEditado(v, todos, p, total, t); if (p.monto) assert.equal(suma(), total);
  }
});
test('un abono en Bs conserva su tasa aunque cambie de método', () => {
  const { venta } = vende({ tasa: 2000000, pagos: [], credito: true, cliente_id: 'c' }), v = L.abonar(venta, { metodo: 'pago_movil', monto: 100000, tasa: 1000000 }, ctx(8000)), [a] = v.pagos; assert.equal(a.usd, 1000);
  const x = { ...a, metodo: 'efectivo_bs' }; x.monto = L.montoEditado(v, [x], x, 1000, v.tasa); const r = L.editarVenta(v, datos(v, { pagos: [x], credito: true }), P(), ctx(9000)).venta; assert.deepEqual([r.pagos[0].monto, r.pagos[0].usd, r.pagos[0].tasa, L.saldo(r)], [100000, 1000, 1000000, 1000]);
});
test('números mal escritos se rechazan', () => { for (const t of ['1..20', '12,3,4', '1.23.456', '1,,5']) assert.equal(L.leerDinero(t), null, t); for (const [t, c] of [['12.345,6', 1234560], ['1,234,567', 123456700], ['.5', 50], ['1500', 150000]]) assert.equal(L.leerDinero(t), c, t); });
test('editar pagos en Bs partidos: nunca negativos y el que queda se recalcula', () => {
  const t = 1000000, x = { ...base, tasa: t, lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }], pagos: [{ metodo: 'pago_movil', monto: 50050 }, { metodo: 'efectivo_bs', monto: 49950 }] }, v = L.crearVenta(x, P(), ctx(10)).venta;
  assert.deepEqual(v.pagos.map((p) => p.usd), [501, 499]); assert.deepEqual(L.usdEditados(v, v.pagos, t), [501, 499]); assert.deepEqual(L.usdEditados(v, [v.pagos[1]], t), [500]);
  const r = L.editarVenta(v, datos(v, { pagos: [v.pagos[1], { metodo: 'zelle', monto: 500 }] }), P(), ctx(20)).venta; assert.deepEqual([r.pagos.map((p) => p.usd), L.saldo(r)], [[500, 500], 0]);
  let d = L.crearVenta({ ...x, pagos: [], credito: true, cliente_id: 'c' }, P(), ctx(10)).venta; for (let i = 0; i < 4; i++) d = L.abonar(d, { metodo: 'pago_movil', monto: 10050, tasa: t }, ctx(20)); assert.ok(L.usdEditados(d, [...d.pagos, { metodo: 'pago_movil', monto: 100 }], t).every((u) => u > 0));
});
test('la tasa oficial se pone sola, pero la escrita a mano hoy manda', () => {
  const hoy = 1000, of = { valor: 5, fecha: 1500, origen: 'oficial' }, v = (n) => L.tasaVigente(n, of, hoy)?.valor;
  assert.equal(v({ tasa: null }), 5); assert.equal(v({ tasa: { valor: 3, fecha: 900, origen: 'manual' } }), 5); assert.equal(v({ tasa: { valor: 3, fecha: 1600, origen: 'oficial' } }), 3); assert.equal(v({ tasa: { valor: 3, fecha: 1400, origen: 'oficial' } }), 5); assert.equal(v({ tasa: { valor: 3, fecha: 1100, origen: 'manual' } }), 3);
  assert.equal(v({ tasaAuto: false, tasa: { valor: 3, fecha: 1 } }), 3); assert.equal(v({ demo: true, tasa: { valor: 3, fecha: 1 } }), 3); assert.equal(L.tasaVigente({ tasa: { valor: 3, fecha: 900 } }, { valor: 5, fecha: 800 }, hoy).valor, 3); assert.equal(L.tasaVigente({ tasa: null }, null, hoy), null);
});
