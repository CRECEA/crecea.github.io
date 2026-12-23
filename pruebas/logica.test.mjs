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
  const r = L.productosDeCSV('\ufeffNombre;Categoría;Cant.;Costo unitario;Precio unitario;Costo inventario\r\n"Reloj; negro";Relojes;4;12,50;25;50\r\nSin precio;X;1;2;;2\r\n');
  assert.deepEqual(r.productos[0], { nombre: 'Reloj; negro', codigo: '', categoria: 'Relojes', detal: 2500, costo: 1250, mayor: null, stock: 4, minimo: 1 });
  assert.deepEqual(r.errores, ['Fila 3: falta el precio']);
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
