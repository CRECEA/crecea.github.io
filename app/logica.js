// Reglas de dinero e inventario de Crecea. Sin pantalla ni base de datos: se prueban con `node --test pruebas/`.
// Los importes son enteros en centavos (o céntimos de Bs). La tasa es un entero: Bs por $ × 10.000.

export const METODOS = [
  { id: 'efectivo_usd', nombre: 'Efectivo $', moneda: 'USD' },
  { id: 'pago_movil', nombre: 'Pago móvil', moneda: 'VES' },
  { id: 'efectivo_bs', nombre: 'Efectivo Bs', moneda: 'VES' },
  { id: 'binance', nombre: 'Binance', moneda: 'USD' },
  { id: 'zinli', nombre: 'Zinli', moneda: 'USD' },
  { id: 'zelle', nombre: 'Zelle', moneda: 'USD' },
  { id: 'paypal', nombre: 'PayPal', moneda: 'USD' },
];
// Solo para ventas traídas de otra app: su nombre original va en `ref`.
const OTRO = { id: 'otro', nombre: 'Otro', moneda: 'USD' };
export const metodo = (id) => (id === 'otro' ? OTRO : METODOS.find((m) => m.id === id));
export const nombrePago = (p) => (p.metodo === 'otro' && p.ref) || metodo(p.metodo)?.nombre || p.metodo;
export const plano = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const TASA = 10000;

// «1.234,56», «1,234.56», «12,5» y «12.5» → número. Un solo separador con tres cifras detrás es de miles
// en un precio («1.500»), pero decimal en una tasa («402.334»).
export function leerNumero(texto, { tasa = false } = {}) {
  let t = String(texto ?? '').replace(/[\s$]|Bs\.?/gi, '');
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(t)) return null;
  const punto = t.lastIndexOf('.'), coma = t.lastIndexOf(',');
  let dec = -1;
  if (punto >= 0 && coma >= 0) dec = Math.max(punto, coma);
  else {
    const p = Math.max(punto, coma);
    const varias = p >= 0 && t.indexOf(t[p]) !== p;
    const miles = !tasa && t.length - p - 1 === 3 && p > 0 && t.slice(0, p) !== '0';
    if (p >= 0 && !varias && !miles) dec = p;
  }
  const limpio = (s) => s.replace(/[.,]/g, ''), entera = dec < 0 ? t : t.slice(0, dec);
  // «1..20» o «12,3,4» son un error al escribir, no miles.
  if (/[.,]/.test(entera) && !/^\d{1,3}([.,]\d{3})+$/.test(entera)) return null;
  const n = Number(dec < 0 ? limpio(t) : `${limpio(t.slice(0, dec)) || 0}.${limpio(t.slice(dec + 1)) || 0}`);
  return Number.isFinite(n) ? n : null;
}
export const leerDinero = (t) => { const n = leerNumero(t); return n === null ? null : Math.round(n * 100 + 1e-6); };
export const leerTasa = (t) => { const n = leerNumero(t, { tasa: true }); return n ? Math.round(n * TASA) : null; };
export const leerEntero = (t) => { const n = leerNumero(t); return n !== null && Number.isInteger(n) ? n : null; };

export const usdABs = (centavos, tasa) => Math.round((centavos * tasa) / TASA);
export const bsAUsd = (centimos, tasa) => Math.round((centimos * TASA) / tasa);

// Dólares que aporta cada pago de un mismo cobro. Los Bs se convierten acumulados: redondear pago a pago
// dejaría saldar una venta con menos dinero si se parte en trozos pequeños.
export function usdDePagos(pagos, tasa) {
  let suma = 0, antes = 0;
  return pagos.map((p) => {
    if (metodo(p.metodo).moneda === 'USD') return p.monto;
    suma += p.monto;
    const hasta = bsAUsd(suma, tasa), este = hasta - antes;
    antes = hasta;
    return este;
  });
}
// Lo que falta por pagar, expresado en la moneda del método `m`.
export function montoFaltante(total, otros, m, tasa) {
  const suma = (mon) => otros.filter((p) => metodo(p.metodo).moneda === mon).reduce((s, p) => s + p.monto, 0);
  const falta = metodo(m).moneda === 'VES' ? usdABs(total - suma('USD'), tasa) - suma('VES') : total - usdDePagos(otros, tasa).reduce((s, x) => s + x, 0);
  return Math.max(0, falta);
}

const fmt = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
export const usd = (c) => `${c < 0 ? '−' : ''}$${fmt.format(Math.abs(c) / 100)}`;
export const bs = (c) => `${c < 0 ? '−' : ''}Bs ${fmt.format(Math.abs(c) / 100)}`;
export const importe = (c, moneda) => (moneda === 'VES' ? bs(c) : usd(c));
export const paraCampo = (c) => (c / 100).toFixed(2).replace('.', ',');
export const verTasa = (t) => (t / TASA).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export const precioDe = (p, modo) => (modo === 'mayor' && p.mayor ? p.mayor : p.detal);

export function totalDe(lineas, descuento = 0) {
  const subtotal = lineas.reduce((s, l) => s + l.cant * l.precio, 0);
  return { subtotal, descuento, total: subtotal - descuento };
}

export class ErrorVenta extends Error {}
const exigir = (ok, mensaje) => { if (!ok) throw new ErrorVenta(mensaje); };

function crearPago({ metodo: id, monto, tasa, tipo = 'cobro', ref = '' }, { uid, ahora }) {
  const m = metodo(id);
  exigir(m, 'Elige cómo pagó el cliente.');
  exigir(Number.isInteger(monto) && monto > 0, `Escribe el monto de ${m.nombre}.`);
  exigir(m.moneda === 'USD' || tasa > 0, 'Escribe la tasa del día para cobrar en bolívares.');
  const enUsd = m.moneda === 'VES' ? bsAUsd(monto, tasa) : monto;
  return { id: uid(), fecha: ahora, tipo, metodo: id, moneda: m.moneda, monto, tasa: tasa || null, usd: enUsd, ref };
}

export const pagado = (v) => v.pagos.reduce((s, p) => s + p.usd, 0);
export const saldo = (v) => (v.estado === 'anulada' ? 0 : v.total - pagado(v));

// `ctx.fecha`: día de una venta anotada después. La venta y sus cobros llevan ese día; las existencias salen ahora.
// Devuelve la venta, los productos con su existencia nueva y los movimientos. No guarda nada.
export function crearVenta(datos, productos, ctx) {
  const dia = ctx.fecha ?? ctx.ahora; exigir(dia <= ctx.ahora, 'La fecha de la venta no puede ser futura.');
  const { lineas, descuento = 0, pagos = [], vuelto_por, cliente_id = null, credito = false, tasa = null, negocio_id, numero } = datos;
  exigir(lineas.length, 'Añade al menos un producto.');
  const cambiados = new Map();
  const detalle = lineas.map((l) => {
    const p = cambiados.get(l.producto_id) || productos.find((x) => x.id === l.producto_id);
    exigir(p && !p.baja && p.negocio_id === negocio_id, 'Uno de los productos ya no existe.');
    exigir(Number.isInteger(l.cant) && l.cant > 0, `Revisa la cantidad de ${p.nombre}.`);
    exigir(p.stock >= l.cant, `Solo quedan ${p.stock} de ${p.nombre}.`);
    cambiados.set(p.id, { ...p, stock: p.stock - l.cant });
    return { id: ctx.uid(), producto_id: p.id, nombre: p.nombre, cant: l.cant, modo: l.modo, precio: precioDe(p, l.modo), costo: p.costo ?? null };
  });
  const { subtotal, total } = totalDe(detalle, descuento);
  exigir(Number.isInteger(descuento) && descuento >= 0, 'Revisa el descuento.');
  exigir(total >= 0, 'El descuento es mayor que la venta.');
  const cobros = pagos.map((p) => crearPago({ ...p, tasa }, { ...ctx, ahora: dia }));
  usdDePagos(cobros, tasa).forEach((x, i) => (cobros[i].usd = x));
  const recibido = cobros.reduce((s, p) => s + p.usd, 0);
  if (recibido < total) {
    exigir(credito, `Faltan ${usd(total - recibido)} por cobrar.`);
    exigir(cliente_id, 'Para dejar un saldo pendiente, elige el cliente.');
  }
  if (recibido > total) {
    const m = metodo(vuelto_por);
    exigir(m, 'Indica cómo das el vuelto.');
    const sobra = recibido - total;
    exigir(m.moneda === 'USD' || tasa > 0, 'Escribe la tasa del día para dar vuelto en bolívares.');
    cobros.push({ id: ctx.uid(), fecha: dia, tipo: 'vuelto', metodo: m.id, moneda: m.moneda, monto: -(m.moneda === 'VES' ? usdABs(sobra, tasa) : sobra), tasa, usd: -sobra, ref: '' });
  }
  const venta = { id: ctx.uid(), negocio_id, numero, fecha: dia, ...(ctx.fecha && { anotada: ctx.ahora }), actualizado: ctx.ahora, estado: 'vigente', cliente_id, tasa, lineas: detalle, subtotal, descuento, total, pagos: cobros, nota: null };
  const movimientos = detalle.map((l) => mover(negocio_id, l.producto_id, -l.cant, 'venta', venta.id, ctx));
  return { venta, productos: [...cambiados.values()], movimientos };
}

export const mover = (negocio_id, producto_id, cant, motivo, origen, { uid, ahora }) => ({ id: uid(), negocio_id, producto_id, cant, motivo, origen, fecha: ahora });

export function abonar(venta, pago, ctx) {
  exigir(venta.estado === 'vigente', 'Esta venta está anulada.');
  const p = crearPago({ ...pago, tipo: 'abono' }, ctx);
  exigir(p.usd > 0, 'El monto es demasiado pequeño.');
  exigir(p.usd <= saldo(venta), `El abono supera la deuda de ${usd(saldo(venta))}.`);
  return { ...venta, pagos: [...venta.pagos, p], actualizado: ctx.ahora };
}

// Dólares de un pago al editar: si no se tocó, vale lo que ya valía aunque la tasa de hoy sea otra.
const intacto = (x, o, cambiaTasa) => !!o && o.metodo === x.metodo && o.monto === x.monto && (o.moneda === 'USD' || o.tipo === 'abono' || !cambiaTasa);
const viejo = (venta, x) => venta.pagos.find((p) => p.id === x.id);
const tasaPago = (o, x, tasa) => (o?.tipo === 'abono' && o.moneda === 'VES' && metodo(x.metodo).moneda === 'VES' ? o.tasa : tasa);
// Qué pagos siguen tal cual. Los cobros en Bs se redondearon juntos: si cambia uno, se recalculan todos.
function intactos(venta, pagos, tasa) {
  const r = pagos.map((x) => intacto(x, viejo(venta, x), tasa !== venta.tasa)), enBs = (o) => o?.tipo === 'cobro' && o.moneda === 'VES';
  if (venta.pagos.every((o) => !enBs(o) || pagos.some((x, i) => x.id === o.id && r[i]))) return r;
  return r.map((si, i) => si && !enBs(viejo(venta, pagos[i])));
}
// Como en usdDePagos, los Bs de una misma tasa se convierten acumulados.
export function usdEditados(venta, pagos, tasa) {
  const van = new Map(), igual = intactos(venta, pagos, tasa);
  return pagos.map((x, i) => {
    const o = viejo(venta, x); if (igual[i]) return o.usd; if (metodo(x.metodo).moneda === 'USD') return x.monto || 0;
    const t = tasaPago(o, x, tasa); if (!t) return 0;
    const [bs, us] = van.get(t) || [0, 0], hasta = bsAUsd(bs + (x.monto || 0), t); van.set(t, [bs + (x.monto || 0), hasta]); return hasta - us;
  });
}
// Monto que debe tener el pago `p` para que todos juntos sumen `total`.
export function montoEditado(venta, pagos, p, total, tasa) {
  const sin = pagos.map((x) => (x === p ? { ...p, monto: null } : x)), us = usdEditados(venta, sin, tasa), falta = total - us.reduce((s, x) => s + x, 0);
  if (metodo(p.metodo).moneda === 'USD') return Math.max(0, falta); const t = tasaPago(viejo(venta, p), p, tasa); if (!t) return 0;
  const igual = intactos(venta, sin, tasa), junto = sin.map((x, i) => i).filter((i) => !igual[i] && metodo(sin[i].metodo).moneda === 'VES' && tasaPago(viejo(venta, sin[i]), sin[i], tasa) === t);
  return Math.max(0, usdABs(junto.reduce((s, i) => s + us[i], 0) + falta, t) - junto.reduce((s, i) => s + (sin[i].monto || 0), 0));
}

// Corrige una venta ya hecha: fecha, productos, precios, descuento, tasa, pagos y cliente. Las existencias se mueven solo por
// la diferencia. Un pago cambiado se sustituye por otro y el viejo queda en `quitados`: no vuelve al combinar equipos, salvo que esta corrección no sea la que vale.
// `edicion` identifica esta corrección: si dos equipos corrigen a la vez vale una sola, con sus pagos y sus movimientos (ver fusion.js).
export function editarVenta(venta, datos, productos, ctx) {
  exigir(venta.estado === 'vigente', 'Una venta anulada no se puede editar.');
  const { lineas, descuento = 0, pagos = [], vuelto_por, cliente_id = null, credito = false, tasa = null, fecha = venta.fecha, anotada = venta.anotada } = datos;
  exigir(Number.isInteger(fecha) && fecha <= ctx.ahora, 'La fecha de la venta no puede ser futura.');
  exigir(lineas.length, 'Deja al menos un producto. Si la venta no existió, anúlala.');
  const detalle = lineas.map((l) => {
    const o = venta.lineas.find((y) => y.id === l.id), p = o ? null : productos.find((y) => y.id === l.producto_id);
    exigir(o || (p && !p.baja && p.negocio_id === venta.negocio_id), 'Uno de los productos ya no existe.');
    exigir(Number.isInteger(l.cant) && l.cant > 0, `Revisa la cantidad de ${(o || p).nombre}.`);
    exigir(Number.isInteger(l.precio) && l.precio >= 0, `Revisa el precio de ${(o || p).nombre}.`);
    return o ? { ...o, cant: l.cant, precio: l.precio } : { id: ctx.uid(), producto_id: venta.importada ? null : p.id, ...(venta.importada && { prod: p.id }), nombre: p.nombre, cant: l.cant, modo: 'detal', precio: l.precio, costo: p.costo ?? null };
  });
  const { subtotal, total } = totalDe(detalle, descuento);
  exigir(Number.isInteger(descuento) && descuento >= 0, 'Revisa el descuento.');
  exigir(total >= 0, 'El descuento es mayor que la venta.');

  // Una venta importada nunca salió de este inventario: corregirla tampoco lo toca.
  const salen = new Map(); if (!venta.importada) for (const [ls, k] of [[venta.lineas, -1], [detalle, 1]]) for (const l of ls) salen.set(l.producto_id, (salen.get(l.producto_id) || 0) + k * l.cant);
  const edicion = ctx.uid(), cambiados = [], movimientos = [];
  for (const [id, mas] of salen) {
    const p = mas && productos.find((x) => x.id === id); if (!mas || (!p && mas < 0)) continue;
    exigir(p && (mas < 0 || !p.baja), 'Uno de los productos ya no existe.');
    exigir(mas < 0 || p.stock >= mas, `Solo quedan ${p.stock} de ${p.nombre}.`);
    cambiados.push({ ...p, stock: p.stock - mas }); movimientos.push({ ...mover(venta.negocio_id, id, -mas, 'corrección', venta.id, ctx), ed: edicion });
  }

  const mueve = fecha !== venta.fecha, cambiaTasa = tasa !== venta.tasa, dia = (o) => (!o ? fecha : o.tipo === 'abono' ? Math.max(o.fecha, fecha) : mueve ? fecha : o.fecha);
  const otro = (o, f) => (o.fecha === f ? o : { ...o, id: ctx.uid(), fecha: f, ed: edicion }), us = usdEditados(venta, pagos, tasa), igual = intactos(venta, pagos, tasa);
  const nuevos = pagos.map((x, i) => {
    const o = viejo(venta, x); if (igual[i]) return otro(o, dia(o));
    return { ...crearPago({ metodo: x.metodo, monto: x.monto, tipo: o?.tipo || 'cobro', tasa: tasaPago(o, x, tasa), ref: x.metodo === 'otro' ? o?.ref || '' : '' }, { ...ctx, ahora: dia(o) }), usd: us[i], ed: edicion };
  });
  const sobra = nuevos.reduce((s, p) => s + p.usd, 0) - total;
  if (sobra < 0) {
    exigir(credito, `Faltan ${usd(-sobra)} por cobrar.`);
    exigir(cliente_id, 'Para dejar un saldo pendiente, elige el cliente.');
  }
  if (sobra > 0) {
    const m = metodo(vuelto_por), o = venta.pagos.find((p) => p.tipo === 'vuelto'); exigir(m, 'Indica cómo das el vuelto.');
    if (o && o.usd === -sobra && o.metodo === m.id && (m.moneda === 'USD' || !cambiaTasa)) nuevos.push(otro(o, dia(o)));
    else { exigir(m.moneda === 'USD' || tasa > 0, 'Escribe la tasa de ese día para dar vuelto en bolívares.'); nuevos.push({ id: ctx.uid(), fecha, tipo: 'vuelto', metodo: m.id, moneda: m.moneda, monto: -(m.moneda === 'VES' ? usdABs(sobra, tasa) : sobra), tasa, usd: -sobra, ref: '', ed: edicion }); }
  }
  const quedan = new Set(nuevos.map((p) => p.id)), quitados = [...(venta.quitados || []), ...venta.pagos.filter((p) => !p.ed && !quedan.has(p.id)).map((p) => ({ ed: edicion, p }))];
  const { anotada: _, ...resto } = venta, ahora = Math.max(ctx.ahora, (venta.actualizado || 0) + 1);
  return { venta: { ...resto, fecha, ...(anotada && { anotada }), editada: Math.max(ctx.ahora, (venta.editada || 0) + 1), edicion, ediciones: [...(venta.ediciones || []), edicion], base: [...quedan], toca: [...new Set([...(venta.toca || []), ...movimientos.map((m) => m.producto_id)])], actualizado: ahora, cliente_id, tasa, lineas: detalle, subtotal, descuento, total, pagos: nuevos, ...(quitados.length && { quitados }) }, productos: cambiados, movimientos };
}

// Anular no borra: devuelve la existencia y registra la salida del dinero cobrado.
// Los identificadores son fijos: si dos dispositivos anulan la misma venta, cuenta una sola vez.
export function anularVenta(venta, productos, ctx) {
  exigir(venta.estado === 'vigente', 'Esta venta ya estaba anulada.');
  const cambiados = new Map();
  // Una venta importada nunca salió de este inventario, así que tampoco vuelve a él.
  const lineas = venta.importada ? [] : venta.lineas;
  for (const l of lineas) {
    const p = cambiados.get(l.producto_id) || productos.find((x) => x.id === l.producto_id);
    if (p) cambiados.set(p.id, { ...p, stock: p.stock + l.cant });
  }
  const devueltos = venta.pagos.map((p) => ({ ...p, id: `${p.id}-dev`, fecha: ctx.ahora, tipo: 'devolucion', monto: -p.monto, usd: -p.usd }));
  return {
    venta: { ...venta, estado: 'anulada', anulada: ctx.ahora, actualizado: ctx.ahora, pagos: [...venta.pagos, ...devueltos] },
    productos: [...cambiados.values()],
    movimientos: lineas.map((l) => mover(venta.negocio_id, l.producto_id, l.cant, 'anulación', venta.id, { ...ctx, uid: () => `${l.id}-dev` })),
  };
}

// Un abono hecho en otro dispositivo pudo llegar después de anular: ese dinero también hay que devolverlo.
export const porDevolver = (v) => (v.estado === 'anulada' ? pagado(v) : Math.max(0, pagado(v) - v.total));
export function devolver(venta, ctx) {
  exigir(venta.estado === 'anulada' && pagado(venta) > 0, 'No hay dinero por devolver.');
  const ya = new Set(venta.pagos.map((p) => p.id)), faltan = venta.pagos.filter((p) => p.tipo !== 'devolucion' && !ya.has(`${p.id}-dev`));
  return { ...venta, actualizado: ctx.ahora, pagos: [...venta.pagos, ...faltan.map((p) => ({ ...p, id: `${p.id}-dev`, fecha: ctx.ahora, tipo: 'devolucion', monto: -p.monto, usd: -p.usd }))] };
}

// Tasa oficial que regía un día («2026-12-21»): la última publicada hasta esa fecha. Los fines de semana sigue la del viernes.
export function tasaDelDia(lista, dia) {
  const x = lista.filter((y) => y.fecha <= dia && y.promedio > 0).reduce((a, b) => (!a || b.fecha > a.fecha ? b : a), null);
  return x && Date.parse(dia) - Date.parse(x.fecha) <= 10 * 864e5 ? { valor: Math.round(x.promedio * 1e4), fecha: x.fecha } : null;
}

// Consulta la tasa del BCV que rige ese día. DolarApi la publica con su fecha valor.
export async function tasaOficial(dia) {
  const r = await fetch('https://ve.dolarapi.com/v1/historicos/dolares/oficial', { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error(`DolarApi ${r.status}`);
  const x = tasaDelDia(await r.json(), dia);
  // Ni el puente más largo pasa de cinco días: si es más vieja, la fuente está parada y no se da por buena.
  return x && Date.parse(dia) - Date.parse(x.fecha) <= 5 * 864e5 ? x : null;
}
// La tasa que vale ahora: la escrita a mano hoy manda; si no, la oficial, salvo que el negocio la lleve a mano.
export function tasaVigente(n, oficial, hoy) {
  const t = n.tasa || null; if (n.demo || n.tasaAuto === false || !oficial || (t?.origen === 'manual' && t.fecha >= hoy) || (t?.origen === 'oficial' && t.fecha >= hoy && t.fecha > oficial.fecha)) return t;
  return oficial.fecha >= hoy || oficial.fecha > (t?.fecha || 0) ? oficial : t;
}

// Vendido y ganancia van por fecha de venta; lo cobrado, por fecha de cada pago.
export function resumen(ventas, desde, hasta) {
  const dentro = (f) => f >= desde && f < hasta;
  const r = { ventas: 0, vendido: 0, ganancia: 0, sinCosto: 0, cobrado: 0, metodos: {} };
  for (const v of ventas) {
    if (v.estado === 'vigente' && dentro(v.fecha)) {
      r.ventas++;
      r.vendido += v.total;
      const sin = v.lineas.some((l) => l.costo === null); if (sin) r.sinCosto++;
      // Un historial sin costos contaría todo lo vendido como ganancia.
      if (!(sin && v.importada)) r.ganancia += v.total - v.lineas.reduce((s, l) => s + (l.costo ?? 0) * l.cant, 0);
    }
    for (const p of v.pagos) {
      if (!dentro(p.fecha)) continue;
      r.cobrado += p.usd;
      const m = (r.metodos[p.metodo] ??= { monto: 0, usd: 0 });
      m.monto += p.monto; m.usd += p.usd;
    }
  }
  return r;
}

export function masVendidos(ventas, desde) {
  const t = new Map();
  for (const v of ventas) if (v.estado === 'vigente' && v.fecha >= desde)
    for (const l of v.lineas) if (!l.varios) { const id = l.producto_id || l.prod || `sin ${plano(l.nombre)}`; t.set(id, { id, nombre: l.nombre, cant: (t.get(id)?.cant || 0) + l.cant }); }
  return [...t.values()].sort((a, b) => b.cant - a.cant);
}

export const poco = (p) => p.stock <= (p.minimo ?? 0);

// «v12345678» → «V-12.345.678», «J123456789» → «J-123456789». Lo que no se reconoce (un pasaporte) se deja como está.
export function leerCedula(t) {
  const x = String(t ?? '').trim().toUpperCase(), m = x.replace(/[\s.]/g, '').match(/^([VEJGCP])?-?(\d{5,10})(-\d)?$/); if (!m) return x.slice(0, 30);
  return `${m[1] ? `${m[1]}-` : ''}${'JGCP'.includes(m[1] || '-') || m[3] ? m[2] : m[2].replace(/\B(?=(\d{3})+$)/g, '.')}${m[3] || ''}`;
}
export const verCedula = (c) => `${/^[JGC]-/.test(c) ? 'RIF' : 'C.I.'} ${c}`;
const partesCedula = (c) => { const x = leerCedula(c).replace(/[\s.-]/g, ''), l = /^[A-Z]\d+$/.test(x) ? x[0] : ''; return [l, l ? x.slice(1) : x]; };
export const claveCedula = (c) => partesCedula(c)[1];
export function mismaCedula(a, b) {
  const [p, m] = partesCedula(a), [q, n] = partesCedula(b); return !!m && m === n && (!p || !q || p === q);
}
// La cédula manda sobre el nombre: dos personas pueden llamarse igual.
export function ubicaCliente(clientes, { nombre = '', cedula = '' }) {
  const n = plano(nombre).replace(/\s+/g, ' ').trim(), igual = (c) => n && plano(c.nombre).replace(/\s+/g, ' ').trim() === n;
  return (cedula && clientes.find((c) => c.cedula && mismaCedula(c.cedula, cedula))) || clientes.find((c) => igual(c) && (!cedula || !c.cedula)) || null;
}

// 0414-123.45.67 → 584141234567
export function telefonoWa(t) {
  const d = String(t || '').replace(/\D/g, '').replace(/^00/, '');
  return d.startsWith('0') ? `58${d.slice(1)}` : d.length === 10 && d.startsWith('4') ? `58${d}` : d;
}
export const webValida = (w) => !w || (/^(https?:\/\/)?[^\s/@:]+\.[^\s/@:.]{2,}([/?#:]\S*)?$/i.test(w) && URL.canParse(enlaceNegocio({ web: w })));
export function enlaceNegocio(n) {
  if (n.web) return /^https?:\/\//i.test(n.web) ? n.web : `https://${n.web}`;
  return n.telefono ? `https://wa.me/${telefonoWa(n.telefono)}` : '';
}

export function leerCSV(texto) {
  const t = texto.replace(/^\ufeff/, ''), primera = t.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
  const filas = [[]]; let c = '', q = false;
  const cerrar = () => { filas.at(-1).push(c.trim()); c = ''; };
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"' && t[i + 1] === '"') { c += '"'; i++; } else if (x === '"') q = false; else c += x; }
    else if (x === '"' && !c) q = true;
    else if (x === sep) cerrar();
    else if (x === '\n') { cerrar(); filas.push([]); }
    else if (x !== '\r') c += x;
  }
  cerrar();
  return filas.filter((f) => f.some(Boolean));
}

const COLUMNAS = {
  nombre: /^(nombre|producto|descripci)/, codigo: /^(c[oó]digo|sku|ref)/, categoria: /^categor/,
  stock: /^(cant|stock|existenc|unidades)/, costo: /^costo(?! (total|inv))|^precio (de )?costo/,
  detal: /^(detal|precio( unitario|( al| de)? detal| de venta| venta)?( \(?(\$|usd)\)?)?$|pvp|venta( unitaria)?$)/, mayor: /^(mayor|precio (al |por )?mayor)/, minimo: /^m[ií]nimo/,
};
// Busca la fila de títulos (puede haber un encabezado encima, como en las listas de Treinta). null si no la hay.
export function productosDeTabla(filas) {
  let col, desde = -1;
  for (let i = 0; i < Math.min(filas.length, 40) && desde < 0; i++) {
    col = {};
    filas[i].forEach((h, j) => { for (const k in COLUMNAS) if (!(k in col) && COLUMNAS[k].test(String(h).trim().toLowerCase())) { col[k] = j; break; } });
    if ('nombre' in col && 'detal' in col) desde = i + 1;
  }
  if (desde < 0) return null;
  const errores = [], productos = [];
  filas.slice(desde).forEach((f, i) => {
    const de = (k) => (k in col ? f[col[k]] ?? '' : '');
    if (!f.some(Boolean)) return;
    const p = { nombre: de('nombre').slice(0, 120), codigo: de('codigo'), categoria: de('categoria'), detal: leerDinero(de('detal')) || null,
      costo: de('costo') ? leerDinero(de('costo')) : null, mayor: de('mayor') ? leerDinero(de('mayor')) || null : null,
      stock: de('stock') ? leerEntero(de('stock')) : null };
    if (de('minimo')) p.minimo = leerEntero(de('minimo')) ?? 1;
    const malo = !p.nombre ? 'falta el nombre' : de('stock') && p.stock === null ? 'la cantidad no es un número entero'
      : (de('costo') && p.costo === null) || (de('detal') && leerDinero(de('detal')) === null) ? 'hay un número que no se entiende' : '';
    malo ? errores.push(`Fila ${desde + i + 1}: ${malo}`) : productos.push(p);
  });
  return { productos, errores };
}

/* períodos para las estadísticas */
export function periodo(vista, ref, ventas = []) {
  const d = new Date(ref), a = d.getFullYear(), m = d.getMonth(), dia = d.getDate(), t = (...x) => new Date(...x).getTime();
  let cortes;
  if (vista === 'semana') { const l = dia - ((d.getDay() + 6) % 7); cortes = [...Array(8)].map((_, i) => t(a, m, l + i)); }
  else if (vista === 'mes') cortes = [...Array(new Date(a, m + 1, 0).getDate() + 1)].map((_, i) => t(a, m, 1 + i));
  else if (vista === 'anio') cortes = [...Array(13)].map((_, i) => t(a, i, 1));
  else { const p = ventas.reduce((x, v) => Math.min(x, new Date(v.fecha).getFullYear()), a); cortes = [...Array(a - p + 2)].map((_, i) => t(p + i, 0, 1)); }
  return { desde: cortes[0], hasta: cortes.at(-1), barras: cortes.slice(0, -1).map((x, i) => ({ desde: x, hasta: cortes[i + 1] })) };
}
export const mueve = (vista, ref, n) => { const d = new Date(ref); return (vista === 'semana' ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n) : vista === 'mes' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : new Date(d.getFullYear() + n, 0, 1)).getTime(); };
// Compara con el período anterior; si el actual no ha terminado, con el mismo tramo del anterior.
export function estadistica(ventas, vista, ref, ahora) {
  const p = periodo(vista, ref, ventas), barras = p.barras.map((b) => ({ ...b, ...resumen(ventas, b.desde, b.hasta) })), total = resumen(ventas, p.desde, p.hasta);
  let antes = null;
  if (vista !== 'todo') { const q = periodo(vista, mueve(vista, ref, -1)), curso = ahora < p.hasta; 
    const n = new Date(ahora), a = new Date(p.desde), b = new Date(q.desde), dias = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - a) / 864e5);
    const corte = new Date(b.getFullYear(), b.getMonth(), b.getDate() + dias, n.getHours(), n.getMinutes(), n.getSeconds()).getTime();
    antes = { curso, ...resumen(ventas, q.desde, curso ? Math.min(q.hasta, corte) : q.hasta) }; }
  const semana = Array(7).fill(0), vivas = ventas.filter((v) => v.estado === 'vigente' && v.fecha >= p.desde && v.fecha < p.hasta);
  for (const v of vivas) semana[new Date(v.fecha).getDay()] += v.total;
  return { ...p, barras, total, antes, semana, mejores: barras.filter((b) => b.vendido > 0).sort((x, y) => y.vendido - x.vendido).slice(0, 5), productos: masVendidos(vivas, p.desde) };
}
