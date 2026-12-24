import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../app/historial.js';
import * as L from '../app/logica.js';
import { fusionar, valido } from '../app/fusion.js';
const ahora = new Date(2026, 11, 23, 18).getTime(), dia = (a, m, d, ...h) => new Date(a, m - 1, d, ...(h.length ? h : [12])).getTime();
const lee = (filas, extra = {}) => { const d = H.detectar(filas), o = H.ordenDe(filas.slice(d.cab + 1).map((f) => f[d.mapa.fecha])); return { ...d, ...H.leerVentas(filas, { ...d, orden: o.orden }, { ahora, ...extra }) }; };
const prepara = (ventas, { bs, ...x } = {}) => H.preparar([{ nombre: 'a.xlsx', ventas, bs }], { negocio_id: 'n', ahora, lote: 'l1', ...x });

test('lee fechas en todos los formatos habituales', () => {
  const f = [['10 oct. 2026', dia(2026, 10, 10)], ['22-diciembre-2025', dia(2025, 12, 22)], ['15/03/2025', dia(2025, 3, 15)], ['5-3-25', dia(2025, 3, 5)], ['2025-03-15', dia(2025, 3, 15)], ['2025-03-15 14:30:05', dia(2025, 3, 15, 14, 30, 5)], ['3 de marzo de 2025', dia(2025, 3, 3)], ['lunes, 3 de marzo de 2025 3:40 p.\u00a0m.', dia(2025, 3, 3, 15, 40)], ['Mar 3, 2025', dia(2025, 3, 3)], ['15/03/2025 12:05 am', dia(2025, 3, 15, 0, 5)], [45731, dia(2025, 3, 15)], [45731.5208333333, dia(2025, 3, 15, 12, 30)], ['45731', dia(2025, 3, 15)], ['31/02/2025', null], ['hola', null], ['', null], [12, null]];
  for (const [t, e] of f) assert.equal(H.leerFecha(t), e, String(t));
  assert.equal(H.leerFecha('15/03/2025', '8:15 PM'), dia(2025, 3, 15, 20, 15)); assert.equal(H.leerFecha(45731, 0.5), dia(2025, 3, 15, 12)); assert.equal(H.leerFecha('2025-03-15T16:00:00Z'), Date.UTC(2025, 2, 15, 16));
  assert.deepEqual(H.ordenDe(['03/15/2025', '01/02/2025']), { orden: 'mdy', dudoso: false }); assert.deepEqual(H.ordenDe(['01/02/2025']), { orden: 'dmy', dudoso: true }); assert.equal(H.ordenDe(['2025-03-15']).dudoso, false);
});
test('un reporte con encabezado, gastos y totales deja solo las ventas', async () => {
  const r = lee([['', 'Mi tienda', ''], ['', 'Fecha de reporte', '1 dic 2025'], ['', 'Fecha', 'Concepto', 'Tipo', 'Valor', 'Método de pago', 'Cliente', 'Estado'],
    ['', '10 oct. 2025', '2 x Cable', 'Venta', 15.5, 'Efectivo', 'María Rivas', 'Pagada'], ['', '11 oct. 2025', 'Luz', 'Gasto', 20, 'Efectivo', '', ''], ['', '12 oct. 2025', 'Cargador, 20W', 'Venta', 10, 'Tarjeta', 'Consumidor final', ''],
    ['', '13 oct. 2025', '1 x Cable, 2 x Vaso', 'Venta', 30, 'Zelle', 'Pedro', 'Por cobrar'], ['', '14 oct. 2025', 'Cable', 'Venta', 5, 'Efectivo', '', 'Anulada'], ['', '', 'Total', '', 60.5]]);
  assert.equal(r.ok, true); assert.equal(r.ventas.length, 3); assert.equal(r.fuera.gastos, 1); assert.equal(r.fuera.anuladas, 1); assert.equal(r.fuera.fecha, 0);
  const p = await prepara(r.ventas, { productos: [{ id: 'p1', nombre: 'CABLE' }] }), [a, b, c] = p.ventas;
  assert.equal(a.total, 1550); assert.deepEqual([a.lineas[0].cant, a.lineas[0].nombre, a.lineas[0].producto_id, a.lineas[0].prod, a.lineas[0].precio], [2, 'Cable', null, 'p1', 775]); assert.equal(L.saldo(a), 0); assert.equal(a.pagos[0].metodo, 'efectivo_usd');
  assert.equal(b.cliente_id, null); assert.equal(b.lineas[0].nombre, 'Cargador, 20W'); assert.equal(L.nombrePago(b.pagos[0]), 'Tarjeta');
  assert.equal(L.saldo(c), 3000); assert.ok(c.cliente_id && c.lineas[0].varios); assert.equal(p.clientes.length, 2);
  assert.deepEqual(L.masVendidos(p.ventas, 0).map((x) => x.nombre).sort(), ['Cable', 'Cargador, 20W']);
  assert.ok(p.ventas.every((v) => valido('ventas', v) && v.lineas.reduce((s, l) => s + l.cant * l.precio, 0) - v.descuento === v.total));
});
test('varios productos con el mismo número forman una venta', async () => {
  const cab = ['N.º de venta', 'Fecha', 'Producto', 'Cantidad', 'Precio unitario', 'Total', 'Cédula', 'Cliente'];
  const porLinea = lee([cab, ['7', '15/03/2025', 'Café', '2', '7,00', '14,00', 'v12345678', 'Ana'], ['7', '15/03/2025', 'Taza', '1', '5,00', '5,00', '', ''], ['7', '16/03/2025', 'Taza', '1', '5,00', '5,00', '', '']]).ventas;
  assert.deepEqual(porLinea.map((v) => [v.total, v.lineas.length]), [[1900, 2], [500, 1]]); assert.equal(porLinea[0].cedula, 'V-12.345.678');
  const repetido = lee([cab, ['7', '15/03/2025', 'Café', '2', '7,00', '18,00', '', ''], ['7', '15/03/2025', 'Taza', '1', '5,00', '18,00', '', '']]).ventas; assert.equal(repetido[0].total, 1800);
  const [x] = (await prepara(repetido)).ventas; assert.equal(x.descuento, 100); assert.equal(x.subtotal, 1900);
  const cargo = (await prepara(lee([cab, ['8', '15/03/2025', 'Café', '1', '7,00', '9,00', '', '']]).ventas)).ventas[0]; assert.equal(cargo.total, 900); assert.equal(cargo.descuento, 0);
});
test('cargar otra vez el mismo archivo no duplica, y dos ventas iguales el mismo día se conservan', async () => {
  const f = [['Fecha', 'Producto', 'Total'], ['15/03/2025', 'Café', '7'], ['15/03/2025', 'Café', '7']], v = lee(f).ventas;
  const a = (await prepara(v)).ventas, b = (await prepara(v, { ahora: ahora + 5, lote: 'l2' })).ventas; assert.equal(new Set(a.map((x) => x.id)).size, 2); assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id));
  assert.equal((await H.preparar([{ nombre: 'a', ventas: v }, { nombre: 'b', ventas: v }], { negocio_id: 'n', ahora, lote: 'l' })).ventas.length, 2);
  assert.equal(fusionar('ventas', a[0], b[0]).pagos.length, 1);
  // Deshacer se propaga aunque otro equipo la toque después; volver a importar crea una venta limpia.
  const baja = { ...a[0], baja: ahora + 9, actualizado: ahora + 9 }; assert.ok(fusionar('ventas', a[0], baja).baja); assert.ok(fusionar('ventas', baja, { ...a[0], actualizado: ahora + 20 }).baja);
  const c = (await prepara(v, { quitadas: new Set([a[0].id]) })).ventas; assert.deepEqual([c.length, c[0].id, c[1].id], [2, `${a[0].id}-1`, a[1].id]);
});
test('convierte bolívares con la tasa de cada fila o la del período', async () => {
  const v = lee([['Fecha', 'Producto', 'Cantidad', 'Total Bs', 'Método de pago', 'Tasa'], ['15/03/2025', 'Café', '3', 'Bs 1.000,00', 'Pago móvil', '65,50'], ['16/03/2025', 'Café', '1', '640', 'Zelle', '']]);
  assert.equal(H.pareceBs([['Fecha', 'Total Bs']], { cab: 0, mapa: { total: 1 } }), true);
  const sin = await prepara(v.ventas, { bs: true }); assert.equal(sin.ventas.length, 1); assert.equal(sin.sinTasa, 1);
  const [a, b] = (await prepara(v.ventas, { bs: true, tasa: L.leerTasa('64') })).ventas;
  assert.equal(a.total, 1527); assert.equal(a.lineas[0].precio * 3 - a.descuento, 1527); assert.deepEqual([a.pagos[0].moneda, a.pagos[0].monto, a.pagos[0].usd], ['VES', 100000, 1527]);
  assert.equal(b.total, 1000); assert.deepEqual([b.pagos[0].metodo, b.pagos[0].moneda, b.pagos[0].monto], ['zelle', 'USD', 1000]);
});
test('pagos parciales, descuentos, cantidades con decimales y ganancia', async () => {
  const v = lee([['Fecha', 'Artículo', 'Cant.', 'Precio', 'Descuento', 'Cliente', 'Pagado', 'Ganancia'], ['1/2/2025', 'Queso', '1,5', '4,00', '10%', 'Luis', '2', '1,40'], ['15/2/2025', 'Queso', '2', '4,00', '', '', '', '']]).ventas, [a, b] = (await prepara(v)).ventas;
  assert.equal(a.total, 540); assert.equal(L.saldo(a), 340); assert.deepEqual([a.lineas[0].cant, a.lineas[0].nombre], [1, '1,5 × Queso']); assert.equal(L.saldo(b), 0);
  assert.equal(L.resumen([a, b], 0, Infinity).ganancia, 540 - 400); assert.equal(L.resumen([a, b], 0, Infinity).sinCosto, 1); // la que no trae costo no suma ganancia
  const n = L.anularVenta(b, [], { uid: () => 'x', ahora }); assert.equal(n.movimientos.length, 0); assert.equal(n.venta.estado, 'anulada');
});
test('sin columnas reconocibles pide ayuda y descarta fechas futuras', () => {
  assert.equal(H.detectar([['A', 'B', 'C'], ['1', '2', '3']]).ok, false); assert.equal(H.completo({ fecha: 0, total: -1 }), false);
  const r = lee([['Fecha', 'Total'], ['1/1/2030', '5'], ['sin fecha', '5'], ['1/1/2025', '']]); assert.deepEqual([r.ventas.length, r.fuera.futura, r.fuera.fecha, r.fuera.monto], [0, 1, 1, 1]);
});
test('la cédula se ordena, se compara y distingue a dos personas con el mismo nombre', () => {
  for (const [a, b] of [['v12345678', 'V-12.345.678'], ['12.345.678', '12.345.678'], ['E-84123456', 'E-84.123.456'], ['j-12345678-9', 'J-12345678-9'], ['J123456789', 'J-123456789'], ['ab 1234', 'AB 1234'], ['', '']]) assert.equal(L.leerCedula(a), b);
  assert.ok(L.mismaCedula('12345678', 'V-12.345.678')); assert.ok(!L.mismaCedula('E-12345678', 'V-12.345.678')); assert.ok(!L.mismaCedula('', '')); assert.equal(L.verCedula('J-123456789'), 'RIF J-123456789');
  const cs = [{ id: '1', nombre: 'José Pérez', cedula: 'V-1.234.567' }, { id: '2', nombre: 'Ana' }];
  assert.equal(L.ubicaCliente(cs, { nombre: 'jose perez', cedula: 'V-7.654.321' }), null); assert.equal(L.ubicaCliente(cs, { nombre: 'Otro', cedula: '1234567' }).id, '1'); assert.equal(L.ubicaCliente(cs, { nombre: 'ana', cedula: 'V-9999999' }).id, '2'); assert.equal(L.ubicaCliente(cs, { nombre: '' }), null);
});
test('la nota conserva los últimos datos del cliente en todos los dispositivos', () => {
  const v = { id: 'v', actualizado: 5, pagos: [], estado: 'vigente', nota: { numero: 1, fecha: 5, cliente: '' } }, x = { ...v, actualizado: 9, nota: { ...v.nota, cliente: 'Ana', cedula: 'V-1.234.567', editada: 9 } }, y = { ...v, actualizado: 12, nota: { ...v.nota, cliente: 'Ana R.', editada: 8 } };
  for (const l of [[v, x, y], [y, x, v], [x, v, y]]) assert.equal(l.reduce((a, b) => fusionar('ventas', a, b)).nota.cliente, 'Ana');
});
test('casos que encontró la revisión', async () => {
  const [x] = (await prepara(lee([['Fecha', 'Total Bs', 'Tasa'], ['1/2/2025', '655', '65,500']]).ventas, { bs: true })).ventas; assert.equal(x.total, 1000);
  const f = [['Factura', 'Fecha', 'Producto', 'Total'], ['7', '1/2/2025', 'A', '10'], ['7', '1/2/2025', 'B', '10']]; assert.equal(lee(f).ventas[0].total, 1000); assert.equal(lee(f).repetidos, 1);
  const d = lee(f, { porFila: true }).ventas[0]; assert.equal(d.total, 2000); assert.equal(d.lineas.length, 2);
  const s = lee([['Fecha', 'Subtotal', 'Descuento'], ['1/2/2025', '100', '10'], ['1/2/2025', '100', '20%']]).ventas; assert.deepEqual(s.map((v) => v.total), [9000, 8000]);
  const c = (n) => lee([['Fecha', 'Producto', 'Total', 'Cliente', 'Cédula'], ['1/2/2025', 'A', '10', 'Ana', n]]).ventas;
  const r = await H.preparar([{ nombre: 'a', ventas: c('V-1234567') }, { nombre: 'b', ventas: c('V-7654321') }, { nombre: 'c', ventas: c('1234567') }], { negocio_id: 'n', ahora, lote: 'l' }); assert.deepEqual([r.ventas.length, r.clientes.length, r.coinciden], [2, 2, 1]);
  const m = await H.preparar([{ nombre: 'a', ventas: c('') }, { nombre: 'b', bs: true, ventas: lee([['Fecha', 'Total Bs'], ['1/2/2025', '6500']]).ventas }], { negocio_id: 'n', tasa: L.leerTasa('65'), ahora, lote: 'l' }); assert.equal(m.ventas.reduce((q, v) => q + v.total, 0), 11000);
  const v = Array.from({ length: 10000 }, (_, i) => ({ ...c('')[0], cliente: `Persona ${i}`, cedula: `V-${10000000 + i}` })), t = Date.now(); assert.equal((await prepara(v)).clientes.length, 10000); assert.ok(Date.now() - t < 8000);
});
test('el mismo archivo da los mismos identificadores en otra zona horaria', async () => {
  const { execFileSync } = await import('node:child_process'), url = new URL('../app/historial.js', import.meta.url).href;
  const ids = ['America/Caracas', 'Europe/Madrid'].map((TZ) => execFileSync(process.execPath, ['--input-type=module', '-e', `import * as H from '${url}'; const f=[['Fecha','Total'],['15/03/2025','10']],d=H.detectar(f); console.log((await H.preparar([{nombre:'a',ventas:H.leerVentas(f,{...d,orden:'dmy'}).ventas}],{negocio_id:'n',ahora:1,lote:'l'})).ventas[0].id)`], { env: { ...process.env, TZ } }).toString());
  assert.equal(ids[0], ids[1]);
});
test('el reporte de Treinta: dos hojas con las mismas ventas y hora de Colombia', async () => {
  const c1 = ['', 'Fecha', 'Consecutivo', 'Tipo', 'Vendedor', 'Descripción', 'Categoría de gasto', 'Contacto', 'Estado', 'M. de pago', 'Descuento', 'Valor', 'Costo'], c2 = ['', 'Fecha', 'Consecutivo', 'Tipo', 'Vendedor', 'Contacto', 'Producto', 'Tipo de ítem', 'SKU', 'Cant.', 'Precio unitario', 'Costo', 'Descuento', 'Total'];
  const v = (f, n, d, m, val, cos, e = 'Pagada') => ['', f, n, 'Venta', 'Ana', d, 'No Aplica', '-', e, m, 0, val, cos], p = (f, n, d, q, pr, c) => ['', f, n, 'Venta', 'Ana', '-', d, 'Producto', '', q, pr, c, 0, q * pr];
  const F = 46028.95833333333, G = 46038.5, hojas = [{ nombre: 'Hoja1', filas: [['', 'Mi tienda'], c1, v(F, 1, '1 Vaso', 'Pago móvil', 10, 4), v(G, 2, '2 Vaso, 1 Taza', 'Efectivo', 25, 11), v(G, 3, 'Reparación', 'Binance', 7, 0), ['', G, 4, 'Gasto', 'Ana', 'Luz', 'Servicios', '-', 'Pagada', 'Efectivo', 0, 9, 0]] }, { nombre: 'Hoja2', filas: [['', 'Productos'], c2, p(G, 2, 'Vaso', 2, 10, 4), p(G, 2, 'Taza', 1, 5, 3), p(F, 1, 'Vaso', 1, 10, 4)] }];
  const r = H.deTreinta(hojas).map((h) => lee(h.filas)), vs = (await prepara(r.flatMap((x) => x.ventas))).ventas.sort((a, b) => a.importada.ref - b.importada.ref);
  assert.deepEqual(vs.map((x) => [x.importada.ref, x.total, L.nombrePago(x.pagos[0])]), [['1', 1000, 'Pago móvil'], ['2', 2500, 'Efectivo $'], ['3', 700, 'Binance']]);
  assert.equal(vs[0].fecha, dia(2026, 1, 7)); assert.equal(vs[1].fecha, dia(2026, 1, 16, 13)); assert.equal(L.resumen(vs, 0, Infinity).ganancia, 4200 - 1500); assert.equal(vs[1].lineas.length, 2);
  assert.equal(H.deTreinta([{ nombre: '', filas: [['Fecha', 'Total'], ['1/1/2025', 5]] }])[0].filas.length, 2);
});
test('Treinta: abonos, gastos con el mismo número, ventas sin número y reportes que se solapan', async () => {
  const c1 = ['Fecha', 'Consecutivo', 'Tipo', 'Descripción', 'Estado', 'M. de pago', 'Valor', 'Abonado'], c2 = ['Fecha', 'Consecutivo', 'Tipo', 'Producto', 'Cant.', 'Precio unitario', 'Costo', 'Total'], G = 46038.5;
  const A = [c1, [G, 10, 'Venta', '1 Vaso, 1 Taza', 'Parcial', 'Efectivo', 100, 60], [G, 10, 'Gasto', 'Vasos', 'Pagada', 'Binance', 100, ''], [G, '', 'Venta', 'Suelta', 'Pagada', 'Efectivo', 8, 8]], B = [c2, [G, 10, 'Venta', 'Vaso', 1, 50, 20, 50], [G, 10, 'Venta', 'Taza', 1, '', 20, 50], [G, 10, 'Gasto', 'Vaso', 1, 100, 0, 100]];
  const va = async (hs) => (await prepara(H.deTreinta(hs).flatMap((h) => lee(h.filas).ventas))).ventas.sort((x, y) => y.total - x.total), vs = await va([{ nombre: '', filas: A }, { nombre: '', filas: B }]);
  assert.deepEqual(vs.map((v) => [v.total, L.saldo(v), L.nombrePago(v.pagos[0])]), [[10000, 4000, 'Efectivo $'], [800, 0, 'Efectivo $']]);
  // Solo la hoja por venta: la misma venta conserva su identificador.
  assert.equal((await va([{ nombre: '', filas: A }]))[0].id, vs[0].id);
});
