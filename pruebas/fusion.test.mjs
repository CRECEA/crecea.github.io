import test from 'node:test';
import assert from 'node:assert/strict';
import { fusionar, firma, valido, paraNube } from '../app/fusion.js';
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
