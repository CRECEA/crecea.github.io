import test from 'node:test';
import assert from 'node:assert/strict';
import { fusionar, firma, valido, paraNube, existencias } from '../app/fusion.js';
import * as L from '../app/logica.js';
let n = 0; const ctx = (ahora) => ({ uid: () => `id${++n}`, ahora });
const p = { id: 'a', negocio_id: 'n', nombre: 'A', detal: 1000, costo: 1, stock: 5, actualizado: 1 };
const v = () => L.crearVenta({ negocio_id: 'n', numero: 1, tasa: null, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }], pagos: [{ metodo: 'zelle', monto: 500 }], credito: true, cliente_id: 'c' }, [p], ctx(10)).venta;
const iguales = (a, xs) => { // el orden de llegada no importa
  const perm = (l) => (l.length < 2 ? [l] : l.flatMap((x, i) => perm([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r])));
  const fs = new Set(perm(xs).map((l) => firma(a, l.reduce((x, y) => fusionar(a, x, y))))); assert.equal(fs.size, 1); const r = xs.reduce((x, y) => fusionar(a, x, y)); assert.equal(firma(a, fusionar(a, r, r)), firma(a, r)); return r;
};
test('dos abonos hechos en dispositivos distintos se conservan', () => {
  const o = v(), x = L.abonar(o, { metodo: 'zinli', monto: 300 }, ctx(20)), y = L.abonar(o, { metodo: 'binance', monto: 400 }, ctx(30));
  const r = iguales('ventas', [o, x, y]); assert.equal(r.pagos.length, 3); assert.equal(L.saldo(r), 800);
});
test('anular la misma venta dos veces devuelve una sola vez', () => {
  const o = v(), x = L.anularVenta(o, [p], ctx(20)), y = L.anularVenta(o, [p], ctx(30)), z = L.abonar(o, { metodo: 'zinli', monto: 100 }, ctx(40));
  const r = iguales('ventas', [x.venta, y.venta, z]); assert.equal(r.estado, 'anulada'); assert.equal(r.anulada, 20); assert.equal(r.pagos.filter((q) => q.tipo === 'devolucion').length, 1);
  assert.deepEqual(x.movimientos.map((m) => m.id), y.movimientos.map((m) => m.id));
  assert.equal(iguales('movimientos', [x.movimientos[0], y.movimientos[0]]).cant, 2);
});
test('la primera nota de entrega emitida es la que vale', () => {
  const o = v(); const r = iguales('ventas', [o, { ...o, nota: { numero: 4, fecha: 50 }, actualizado: 50 }, { ...o, nota: { numero: 9, fecha: 40 }, actualizado: 90 }]); assert.equal(r.nota.numero, 9);
});
test('gana la edición más reciente y una venta no pisa un precio', () => {
  const caro = { ...p, detal: 1500, actualizado: 50 }, vendido = L.crearVenta({ negocio_id: 'n', numero: 1, lineas: [{ producto_id: 'a', cant: 2, modo: 'detal' }], pagos: [{ metodo: 'zelle', monto: 2000 }] }, [p], ctx(99)).productos[0];
  assert.equal(iguales('productos', [caro, vendido, p]).detal, 1500); assert.equal(paraNube('productos', p).stock, undefined);
});
test('lo que llega con forma extraña se descarta', () => {
  assert.ok(valido('productos', p)); assert.ok(valido('ventas', v()));
  for (const [a, d] of [['productos', { ...p, detal: '1' }], ['productos', { ...p, negocio_id: '' }], ['movimientos', { id: 'x', negocio_id: 'n', cant: 1.5, producto_id: 'a' }], ['fotos', { id: 'a', negocio_id: 'n', datos: 'javascript:alert(1)' }], ['otros', p], ['ventas', null]]) assert.equal(valido(a, d), false);
  assert.ok(valido('fotos', { id: 'a', negocio_id: 'n', datos: '' }));
});
test('un abono que llega tarde a una venta anulada queda por devolver', () => {
  const o = v(), x = L.anularVenta(o, [p], ctx(20)).venta, y = L.abonar(o, { metodo: 'zinli', monto: 700 }, ctx(30)), r = iguales('ventas', [x, y]);
  assert.equal(L.porDevolver(r), 700); assert.equal(L.porDevolver(x), 0); const d = L.devolver(r, ctx(40)); assert.equal(L.porDevolver(d), 0); assert.equal(L.pagado(d), 0);
  const m = iguales('ventas', [L.abonar(o, { metodo: 'zinli', monto: 1000 }, ctx(30)), L.abonar(o, { metodo: 'zinli', monto: 1000 }, ctx(31))]); assert.equal(L.porDevolver(m), 500);
});
test('un producto eliminado no revive por una edición posterior', () => { assert.equal(iguales('productos', [{ ...p, baja: 5, actualizado: 5 }, { ...p, detal: 9, actualizado: 80 }]).baja, 5); });
test('el total de la fila no se toma como precio', () => {
  const r = L.productosDeTabla([['Producto', 'Cantidad', 'Venta total', 'Precio unitario'], ['Harina', '10', '50', '5']]); assert.equal(r.productos[0].detal, 500);
  for (const t of ['Precio', 'PVP', 'Detal', 'Precio al detal', 'Precio ($)', 'Venta', 'Precio de venta']) assert.equal(L.productosDeTabla([['Nombre', t], ['A', '5']])?.productos[0].detal, 500, t);
});
test('un pago cambiado al editar no vuelve desde otro equipo', () => {
  const o = v(), e = L.editarVenta(o, { lineas: o.lineas, pagos: [{ metodo: 'zinli', monto: 2000 }], cliente_id: 'c', fecha: 5 }, [p], ctx(30)).venta, ab = L.abonar(o, { metodo: 'zinli', monto: 100 }, ctx(20));
  const m = iguales('ventas', [o, e]); assert.deepEqual([m.pagos.length, L.saldo(m), m.fecha], [1, 0, 5]); assert.equal(iguales('ventas', [o, e, ab]).pagos.length, 2);
  const x = iguales('ventas', [e, L.anularVenta(o, [p], ctx(40)).venta, o]); assert.equal(x.estado, 'anulada'); assert.equal(L.porDevolver(x), 2000);
  const s2 = L.editarVenta(e, { lineas: e.lineas, pagos: [{ metodo: 'zelle', monto: 2000 }], cliente_id: 'c' }, [p], ctx(50)).venta; assert.equal(iguales('ventas', [o, e, s2]).pagos.length, 1);
});
test('dos correcciones a la vez: vale una entera, con sus pagos y existencias', () => {
  const r = L.crearVenta({ negocio_id: 'n', numero: 1, lineas: [{ producto_id: 'a', cant: 1, modo: 'detal' }], pagos: [{ metodo: 'zelle', monto: 1000 }] }, [p], ctx(10)), o = r.venta, q = r.productos;
  const dos = (cuando, cant = 2, m = 'zinli') => L.editarVenta(o, { lineas: [{ ...o.lineas[0], cant }], pagos: [{ metodo: m, monto: cant * 1000 }] }, q, ctx(cuando)), A = dos(30), B = dos(31, 3), stock = (v, ...ms) => existencias([{ cant: 5 }, ...r.movimientos, ...ms.flatMap((x) => x.movimientos)], () => v);
  const m = iguales('ventas', [o, A.venta, B.venta]); assert.deepEqual([m.total, L.pagado(m), m.lineas[0].cant, stock(m, A, B)], [3000, 3000, 3, 2]);
  const x = L.anularVenta(o, q, ctx(40)), z = iguales('ventas', [o, A.venta, x.venta]); assert.deepEqual([z.estado, stock(z, A, x)], ['anulada', 5]);
  const C = L.editarVenta(m, { lineas: [{ ...m.lineas[0], cant: 1 }], pagos: [{ metodo: 'zelle', monto: 1000 }] }, [{ ...p, stock: 2 }], ctx(50)); const f = iguales('ventas', [A.venta, B.venta, C.venta, o]); assert.deepEqual([f.total, L.saldo(f), stock(f, A, B, C)], [1000, 0, 4]);
  // Un abono desde un equipo atrasado se suma, pero no deshace la corrección aunque sea posterior.
  const deuda = L.editarVenta(o, { lineas: o.lineas, pagos: [{ metodo: 'zelle', monto: 400 }], credito: true, cliente_id: 'c' }, q, ctx(60)).venta, viejo = { ...o, pagos: [...o.pagos, { id: 'ab', fecha: 70, tipo: 'abono', metodo: 'zinli', moneda: 'USD', monto: 100, usd: 100, tasa: null, ref: '' }], actualizado: 70 };
  assert.equal(L.saldo(iguales('ventas', [o, deuda, viejo])), 500);
});
test('un abono que cambió la corrección descartada no se pierde', () => {
  const o = v(), a = L.abonar(o, { metodo: 'zinli', monto: 500 }, ctx(20)), d = (x, mas) => ({ lineas: x.lineas, pagos: x.pagos, cliente_id: 'c', credito: true, ...mas });
  const A = L.editarVenta(a, d(a, { pagos: [a.pagos[0], { ...a.pagos[1], monto: 400 }] }), [p], ctx(30)).venta, B = L.editarVenta(o, d(o, { descuento: 100 }), [p], ctx(31)).venta;
  assert.equal(L.pagado(A), 900); for (const l of [[A, B], [o, A, B], [o, a, A, B]]) { const m = iguales('ventas', l); assert.deepEqual([m.total, L.pagado(m), m.pagos.length], [1900, 1000, 2]); }
});
