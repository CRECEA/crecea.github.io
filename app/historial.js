// Ventas de meses o años pasados: tabla de otra app → ventas de Crecea. Sin pantalla ni base de datos.
// No toca el inventario. Los importes se leen en centavos de la moneda del archivo y se pasan a dólares al final.
import { leerNumero, leerCedula, claveCedula, ubicaCliente, bsAUsd, usdABs, plano } from './logica.js';

const nor = (s) => plano(s).replace(/\s+/g, ' ').trim();
export const CAMPOS = [['fecha', 'Fecha'], ['hora', 'Hora'], ['total', 'Total'], ['producto', 'Producto o concepto'], ['cant', 'Cantidad'], ['precio', 'Precio por unidad'], ['descuento', 'Descuento'], ['cliente', 'Cliente'], ['cedula', 'Cédula'], ['telefono', 'Teléfono'],
  ['metodo', 'Método de pago'], ['estado', 'Estado'], ['pagado', 'Pagado'], ['debe', 'Debe'], ['tipo', 'Tipo de movimiento'], ['numero', 'N.º de venta'], ['costo', 'Costo'], ['ganancia', 'Ganancia'], ['tasa', 'Tasa']];
// Por orden de preferencia: gana la primera regla que encuentre columna.
const REGLAS = {
  fecha: [/^fecha( y hora)?$|^fecha (de |de la )?venta/, /^fecha(?!.*(venc|pago|limite|entrega))/, /^(dia|date)$/], hora: [/^hora/],
  total: [/^(monto |valor |precio )?total( (de )?(la )?venta| neto| pagar| a pagar)?( ?\(?(\$|usd|bs\.?|ves)\)?)?$/, /^(valor|monto|importe|ingresos?|venta)( (de )?(la )?venta| neto)?( ?\(?(\$|usd|bs\.?|ves)\)?)?$/, /^subtotal/],
  producto: [/^(productos?|articulos?|items?)( vendidos?)?$|^nombre (del )?producto/, /^(concepto|descripcion|detalles?)/, /^nombre$/],
  cant: [/^(cant|unidades|qty)/], precio: [/^(precio|valor|p\.?) ?(unit|por unidad|de venta)|^precio( ?\(?(\$|usd|bs\.?)\)?)?$|^pvp/],
  descuento: [/^(descuentos?|desc\.|dcto)/], cliente: [/^(cliente|comprador|contacto)$|^nombre (del )?cliente|^cliente (nombre|y)/], cedula: [/^(cedula|c\.? ?i\.?$|documento( de identidad| (del )?cliente)|identificacion|rif|nit|dni)/, /^documento$/],
  telefono: [/^(telefono|celular|whatsapp)/], metodo: [/^(metodos?|medios?|formas?|tipo|m\.)( de)? pago|^pago con/], estado: [/^(estado|estatus|status)/], tipo: [/^(tipo|movimiento)(?!.*(pago|cambio))/],
  pagado: [/^(total |monto )?(pagado|abonado|cobrado|recibido)/], debe: [/^(debe|deuda|saldo|pendiente|por cobrar|resta)/],
  numero: [/^consecutivo/, /^(n|nro|no|num|numero|#|id|codigo|factura|recibo|comprobante|orden|pedido)\b.*(venta|factura|recibo|orden|transaccion|comprobante|pedido)/, /^(n[°º.o]*|nro\.?|num\.?|numero|#|id|factura|recibo|comprobante)$/],
  costo: [/^costo/], ganancia: [/^(ganancia|utilidad)/], tasa: [/^tasa|^tipo de cambio/],
};
function mapear(fila) {
  const t = fila.map(nor), m = {}, usadas = new Set();
  for (const [k, rs] of Object.entries(REGLAS)) for (const r of rs) { const j = t.findIndex((x, i) => x && !usadas.has(i) && r.test(x)); if (j >= 0) { m[k] = j; usadas.add(j); break; } }
  return m;
}
export const completo = (m) => m.fecha >= 0 && (m.total >= 0 || m.precio >= 0);
// Busca la fila de títulos; puede tener un encabezado encima. Si no la reconoce, propone la primera fila con tres datos.
export function detectar(filas) {
  for (let i = 0; i < Math.min(filas.length, 40); i++) { const mapa = mapear(filas[i]); if (completo(mapa)) return { cab: i, mapa, ok: true }; }
  const cab = Math.max(0, filas.slice(0, 40).findIndex((f) => f.filter((x) => x !== '' && x != null).length >= 3)); return { cab, mapa: mapear(filas[cab] || []), ok: false };
}

// El reporte de Treinta trae las mismas ventas en dos hojas: una por venta (con el método de pago) y otra por producto.
// Se unen por su consecutivo para no contarlas dos veces. Si una venta no cuadra entre hojas, manda la hoja por venta.
export function deTreinta(hojas) {
  const ts = hojas.map((h) => { const cab = h.filas.slice(0, 40).findIndex((f) => { const t = f.map(nor); return t.includes('fecha') && t.includes('consecutivo'); }), t = (h.filas[cab] || []).map(nor); return { h, cab, j: (n) => t.indexOf(n) }; });
  const a = ts.find((x) => x.cab >= 0 && x.j('m. de pago') >= 0 && x.j('valor') >= 0), b = ts.find((x) => x.cab >= 0 && x.j('producto') >= 0 && x.j('total') >= 0); if (!a && !b) return hojas;
  // Exporta con la hora de Colombia: una venta con solo la fecha sale a las 23:00 del día anterior en Venezuela.
  // Se corrige siempre, para que una venta tenga la misma hora en todos los reportes que la incluyan.
  const pon = (x, f) => { const i = x.j('fecha'); return typeof f[i] === 'number' ? f.map((v, k) => (k === i ? Math.round(v * 86400 + 3600) / 86400 : v)) : f; };
  const de = (x) => x.h.filas.slice(x.cab + 1), arma = (x, filas, mas = []) => ({ ...x.h, filas: [[...x.h.filas[x.cab], ...mas], ...filas] }), resto = hojas.filter((h) => h !== a?.h && h !== b?.h);
  if (!a || !b) { const x = a || b; return [arma(x, de(x).map((f) => pon(x, f))), ...resto]; }
  // Los gastos tienen su propia numeración: solo se cruzan ventas con ventas.
  const esVenta = (x, f) => x.j('tipo') < 0 || /^venta/.test(nor(f[x.j('tipo')])), k = (x, f) => (esVenta(x, f) ? String(f[x.j('consecutivo')] ?? '').trim() : ''), suma = new Map(), ventas = new Map();
  for (const f of de(b)) if (k(b, f)) suma.set(k(b, f), (suma.get(k(b, f)) || 0) + (numero(f[b.j('total')]) || 0));
  for (const f of de(a)) if (k(a, f) && Math.abs((suma.get(k(a, f)) ?? NaN) - numero(f[a.j('valor')])) < 0.005) ventas.set(k(a, f), f);
  const cabA = a.h.filas[a.cab], ancho = b.h.filas[b.cab].length, sueltas = de(a).filter((f) => !ventas.has(k(a, f))).map((f) => pon(a, f)), enA = new Set(de(a).map((f) => k(a, f)).filter(Boolean)), visto = new Set();
  // Lo abonado y lo que se debe son de la venta entera: van solo en su primera línea.
  const unaVez = cabA.map((t, i) => i).filter((i) => [...REGLAS.pagado, ...REGLAS.debe].some((r) => r.test(nor(cabA[i]))));
  const lineas = de(b).filter((f) => k(b, f) && (ventas.has(k(b, f)) || !enA.has(k(b, f)))).map((f) => {
    const n = k(b, f), v = ventas.get(n), primera = !visto.has(n), g = pon(b, f); visto.add(n);
    return [...Array.from({ length: ancho }, (_, i) => g[i] ?? ''), v?.[a.j('m. de pago')] ?? '', v?.[a.j('estado')] ?? '', ...unaVez.map((i) => (primera && v?.[i]) ?? '')].map((x) => (x === false ? '' : x));
  });
  return [arma(b, lineas, ['M. de pago', 'Estado', ...unaVez.map((i) => cabA[i])]), ...(sueltas.some((f) => numero(f[a.j('valor')]) > 0) ? [arma(a, sueltas)] : []), ...resto];
}

const MESES = { ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12 };
const NUM = /(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/;
// ¿Día/mes o mes/día? Se decide con toda la columna. Sin ninguna pista, día/mes.
export function ordenDe(valores) {
  let dm = false, md = false, hay = false;
  for (const v of valores) { const x = typeof v === 'string' && !/\d{4}[-/.]\d/.test(v) && v.match(NUM); if (x) { hay = true; dm ||= +x[1] > 12; md ||= +x[2] > 12; } }
  return { orden: md && !dm ? 'mdy' : 'dmy', dudoso: hay && dm === md };
}
export function leerFecha(v, h, orden = 'dmy') {
  const serie = (n) => { const s = Math.round((n % 1) * 86400); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]; };
  let y, m, d, hm = null;
  const crudo = String(v ?? '').trim(), t = nor(crudo), n = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(t) ? +t : null;
  if (n !== null) { if (n < 36526 || n > 80000) return null; const b = new Date(1899, 11, 30 + Math.floor(n)); [y, m, d] = [b.getFullYear(), b.getMonth() + 1, b.getDate()]; if (n % 1) hm = serie(n); }
  else {
    if (/^\d{4}-\d\d-\d\dt.*(z|[+-]\d\d:?\d\d)$/.test(t)) { const x = Date.parse(crudo); return Number.isNaN(x) ? null : x; }
    let x;
    if ((x = t.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
    else if ((x = t.match(NUM))) [d, m, y] = orden === 'mdy' ? [+x[2], +x[1], +x[3]] : [+x[1], +x[2], +x[3]];
    else if ((x = t.match(/(\d{1,2})[\s\-/]*(?:de )?([a-z]{3})[a-z]*\.?[\s\-/,]*(?:del? )?(\d{4}|\d{2}(?![\d:]))/)) && MESES[x[2]]) [d, m, y] = [+x[1], MESES[x[2]], +x[3]];
    else if ((x = t.match(/([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/)) && MESES[x[1]]) [m, d, y] = [MESES[x[1]], +x[2], +x[3]];
    else return null;
    if (y < 100) y += 2000;
  }
  const horaDe = (s) => { const x = nor(s).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?[\d.]*\s*([ap])?/); if (!x) return null; const q = +x[1]; return [x[4] === 'p' && q < 12 ? q + 12 : x[4] === 'a' && q === 12 ? 0 : q, +x[2], +(x[3] || 0)]; };
  hm ??= typeof h === 'number' && h >= 0 ? serie(h) : horaDe(h || '') || (typeof v === 'string' ? horaDe(v) : null) || [12, 0, 0]; // sin hora, a mediodía
  const f = new Date(y, m - 1, d, ...hm); return y >= 2000 && f.getMonth() === m - 1 && f.getDate() === d ? f.getTime() : null;
}
const numero = (v) => { if (typeof v === 'number') return v; const t = String(v ?? '').replace(/us(?=\$)|usd|ves|bs\.?s?\.?|\$|\s/gi, ''), neg = /^[-−(]|-$/.test(t), n = leerNumero(t.replace(/[-−()]/g, '')); return n === null ? null : neg ? -n : n; };
const tasaDe = (v) => { const n = typeof v === 'number' ? v : leerNumero(v, { tasa: true }); return n > 0 && n < 1e9 ? Math.round(n * 1e4) || null : null; };
const dinero = (v) => { const n = numero(v); return n === null || Math.abs(n) > 1e11 ? null : Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-6); };
export const pareceBs = (filas, { cab, mapa: m }) => { const j = m.total ?? m.precio, bs = /\bbs\b|bol[ií]v|\bves\b/i; return bs.test(filas[cab]?.[j] ?? '') || filas.slice(cab + 1, cab + 30).some((f) => bs.test(String(f[j] ?? ''))); };

const SIN_CLIENTE = /^(consumidor final|clientes? (general|casual|ocasional|final|varios)|mostrador|(sin|no) .*|n\/?a|ningun[oa]?|[-–—.]+)$/;
const parte = /^\d+([.,]\d+)?\s*(x|×|\*|und?s?\.?|unidad(es)?)?\s+\S/i;
// Un concepto con varios productos y un solo total no se puede repartir: queda como una línea que no cuenta para «lo más vendido».
const esVarios = (s, conocidos) => { if (conocidos.has(nor(s))) return false; const ps = s.split(/\s*[,;\n+]\s*/).filter(Boolean); return ps.length > 1 && (ps.every((p) => parte.test(p)) || ps.every((p) => conocidos.has(nor(p.replace(/^\d+\s*(x|×|\*)?\s*/i, ''))))); };

export function leerVentas(filas, { cab, mapa, orden }, { conocidos = new Set(), ahora = Date.now(), porFila = false } = {}) {
  const de = (f, k) => (mapa[k] >= 0 ? f[mapa[k]] ?? '' : ''), tx = (f, k, n = 120) => String(de(f, k)).trim().slice(0, n), titulo = (k) => nor(filas[cab]?.[mapa[k]] ?? '');
  const fijo = titulo('numero') === 'consecutivo'; // Treinta: el número y la hora identifican la venta, y cada fila trae su propio total
  const bruto = /^subtotal/.test(titulo('total')); // el descuento aún no está restado
  const costoTotal = /total/.test(titulo('costo')) || !(mapa.cant >= 0), fuera = { fecha: 0, futura: 0, monto: 0, gastos: 0, abonos: 0, anuladas: 0 }, grupos = new Map();
  filas.slice(cab + 1).forEach((f, i) => {
    if (!f.some((x) => x !== '' && x != null) || f.some((x) => /^(sub)?total(es)?\b/.test(typeof x === 'string' ? nor(x) : ''))) return;
    if (mapa.fecha >= 0 && nor(de(f, 'fecha')) === titulo('fecha')) return; // títulos repetidos en cada página
    const tipo = nor(de(f, 'tipo')), estado = nor(de(f, 'estado')), metodo = tx(f, 'metodo', 60);
    if (/gasto|egreso|compra|retiro|salida/.test(tipo)) return fuera.gastos++;
    if (/abono|deuda|cobro/.test(tipo)) return fuera.abonos++;
    if (/anulad|eliminad|devuelt|reembols/.test(estado)) return fuera.anuladas++; // «cancelada» aquí suele querer decir pagada
    const fecha = leerFecha(de(f, 'fecha'), de(f, 'hora'), orden);
    if (fecha === null) return fuera.fecha++; if (fecha > ahora) return fuera.futura++;
    const q = typeof de(f, 'cant') === 'number' ? de(f, 'cant') : leerNumero(de(f, 'cant'), { tasa: true }), precio = dinero(de(f, 'precio')), leido = dinero(de(f, 'total')), tot = bruto && leido >= 0 ? null : leido, d = tx(f, 'descuento', 30);
    const cant = q > 0 && q < 1e6 ? q : 1; let desc = Math.max(0, dinero(d) || 0);
    if (/%/.test(d)) { const p = Math.min(99.99, leerNumero(d.replace('%', '')) || 0); desc = precio !== null ? Math.round((precio * cant * p) / 100) : tot === null && leido !== null ? Math.round((leido * p) / 100) : tot !== null ? Math.round((tot * p) / (100 - p)) : 0; }
    const importe = precio !== null ? Math.round(precio * cant) : tot !== null ? tot + desc : leido, neto = tot ?? (importe === null ? null : importe - desc);
    if (neto < 0 && neto !== null) return fuera.gastos++;
    if (!(neto > 0) && !(importe > 0)) return fuera.monto++;
    let nombre = tx(f, 'producto', 200).replace(/\s+/g, ' '), n = cant, varios = !nombre || esVarios(nombre, conocidos);
    if (varios) { nombre ||= 'Venta importada'; n = 1; }
    else { const x = !(mapa.cant >= 0) && nombre.match(/^(\d{1,4})\s*(?:x|×|\*|und?s?\.?|unidades)\s+(\S.*)$/i); if (x && +x[1] > 0) { n = +x[1]; nombre = x[2]; } }
    if (!Number.isInteger(n)) { nombre = `${String(+n.toFixed(3)).replace('.', ',')} × ${nombre}`; n = 1; }
    const c = dinero(de(f, 'costo')), g = dinero(de(f, 'ganancia')), costo = c !== null ? (costoTotal ? c : Math.round(c * cant)) : g !== null ? neto - g : null;
    const ref = tx(f, 'numero', 40), dia = new Date(fecha).toDateString(), k = ref ? `${ref}|${dia}` : `fila ${i}`, cl = tx(f, 'cliente');
    const debe = /por cobrar|pendiente|credito|deuda|debe|fiad|no pag|sin pag|parcial|impag/.test(estado) || /^(a )?credito$|fiad/.test(nor(metodo));
    if (!grupos.has(k)) grupos.set(k, []);
    // Lo que decía el archivo, sin depender de la zona horaria de este dispositivo.
    const w = new Date(fecha), civil = /\dt.*(z|[+-]\d\d:?\d\d)$/i.test(String(de(f, 'fecha')).trim()) ? fecha : [w.getFullYear(), w.getMonth() + 1, w.getDate(), w.getHours(), w.getMinutes(), w.getSeconds()].join('-');
    grupos.get(k).push({ fecha, civil, ref, cliente: SIN_CLIENTE.test(nor(cl)) ? '' : cl, cedula: leerCedula(de(f, 'cedula')), telefono: tx(f, 'telefono', 30), metodo, debe, neto, precio, tasa: tasaDe(de(f, 'tasa')),
      pagado: dinero(de(f, 'pagado')), falta: dinero(de(f, 'debe')), linea: { nombre, cant: n, importe, costo: costo >= 0 ? costo : null, ...(varios && { varios: true }) } });
  });
  let repetidos = 0;
  const ventas = [...grupos.values()].map((g) => {
    const a = g[0], k = g.length, suma = g.reduce((s, x) => s + x.linea.importe, 0), T = a.neto; let lineas = g.map((x) => ({ ...x.linea })), total = g.reduce((s, x) => s + x.neto, 0);
    // Un producto por fila con el total de la venta repetido en cada una: ese total cuenta una sola vez.
    // Sin precio por unidad no hay forma de saberlo: se avisa y la persona elige (`porFila`).
    const igual = k > 1 && !(fijo && mapa.cant >= 0) && mapa.total >= 0 && g.every((x) => x.neto === T), claro = g.every((x) => x.precio !== null), deVenta = igual && (claro ? Math.abs(suma - T) < Math.abs(suma - k * T) : !porFila);
    if (igual && !claro) repetidos++;
    if (deVenta) { total = T; if (!claro) { lineas = [{ nombre: lineas.map((l) => `${l.cant} x ${l.nombre}`).join(', ').slice(0, 200), cant: 1, importe: T, costo: null, varios: true }]; } }
    const dif = total - lineas.reduce((s, l) => s + l.importe, 0); if (dif > 0) lineas.push({ nombre: 'Otros cargos', cant: 1, importe: dif, costo: 0, varios: true });
    const junta = (c) => (g.some((x) => x[c] !== null) ? (deVenta ? g.find((x) => x[c] !== null)[c] : g.reduce((s, x) => s + (x[c] ?? 0), 0)) : null), p = junta('pagado'), f = junta('falta');
    const uno = (c) => g.find((x) => x[c])?.[c] || '', pagado = Math.min(total, Math.max(0, f !== null ? total - f : p !== null ? p : g.some((x) => x.debe) ? 0 : total));
    return { fecha: a.fecha, civil: a.civil, ref: a.ref, ...(fijo && a.ref && { fijo }), cliente: uno('cliente'), cedula: uno('cedula'), telefono: uno('telefono'), metodo: [...new Set(g.map((x) => x.metodo).filter(Boolean))].join(', '), tasa: uno('tasa') || null, total, pagado, lineas };
  }).filter((v) => v.total > 0 || !fuera.monto++);
  return { ventas, fuera, repetidos };
}

// `bs`: el archivo está en bolívares. Un cobro en Bs sin tasa se guarda como «Otro» con su nombre original.
function pagoDe(texto, usd, crudo, bs, tasa) {
  const t = nor(texto), son = [['zelle', /zelle/], ['binance', /binance|usdt/], ['zinli', /zinli/], ['paypal', /paypal/], ['pago_movil', /pago ?movil/], [/\bbs\b|boliv/.test(t) || (bs && !/\$|usd|dolar|divisa/.test(t)) ? 'efectivo_bs' : 'efectivo_usd', /efectivo|cash/]].filter(([, r]) => r.test(t)).map(([m]) => m);
  const m = son.length === 1 && !/,| y |\+/.test(t) ? son[0] : 'otro', ves = m === 'pago_movil' || m === 'efectivo_bs';
  return ves && tasa ? { metodo: m, moneda: 'VES', monto: bs ? crudo : usdABs(usd, tasa), tasa, ref: '' } : { metodo: ves ? 'otro' : m, moneda: 'USD', monto: usd, tasa: null, ref: ves || m === 'otro' ? texto.trim() : '' };
}
const huella = async (x) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(x))))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
// `producto_id` queda vacío para que nada devuelva existencias; `prod` solo sirve para las estadísticas.
// Los identificadores salen del contenido: cargar dos veces el mismo archivo, aquí o en otro dispositivo, no duplica nada.
export async function preparar(archivos, { negocio_id, tasa = null, productos = [], clientes = [], quitadas = new Set(), ahora, lote }) {
  const porNombre = new Map(productos.map((p) => [nor(p.nombre), p.id])), cls = clientes.map((c) => ({ ...c })), tocados = new Set(), ventas = new Map(); let sinTasa = 0, coinciden = 0;
  const porCl = new Map(), indexa = (c) => { for (const k of new Set([`n${nor(c.nombre)}`, c.cedula && `c${claveCedula(c.cedula)}`])) if (k) porCl.set(k, [...(porCl.get(k) || []), c]); }; cls.forEach(indexa);
  for (const a of archivos) {
    const veces = new Map(), bs = !!a.bs;
    for (const v of a.ventas) {
      const t = v.tasa || (bs ? tasa : null); if (bs && !t) { sinTasa++; continue; }
      const usd = (c) => (bs ? bsAUsd(c, t) : c), total = usd(v.total); if (total <= 0) continue;
      const base = JSON.stringify(v.fijo ? [negocio_id, v.civil, v.ref] : [negocio_id, v.civil, v.ref, nor(v.cliente), claveCedula(v.cedula), v.total, v.lineas.map((l) => [nor(l.nombre), l.cant, l.importe])]), n = veces.get(base) || 0; veces.set(base, n + 1);
      // Una venta quitada no vuelve con el mismo identificador: arrastraría sus abonos, su nota o su anulación.
      const raizId = `imp-${await huella([base, n])}`; let id = raizId; for (let i = 1; quitadas.has(id); i++) id = `${raizId}-${i}`;
      if (ventas.has(id)) { coinciden++; continue; }
      const imp = v.lineas.map((l) => usd(l.importe)), desc = usd(v.lineas.reduce((s, l) => s + l.importe, 0) - v.total), falta = total + desc - imp.reduce((s, x) => s + x, 0); if (falta > 0) imp[imp.length - 1] += falta;
      const lineas = v.lineas.map((l, i) => ({ id: `${id}-${i}`, producto_id: null, prod: porNombre.get(nor(l.nombre)) || null, nombre: l.nombre, cant: l.cant, modo: 'detal', precio: Math.ceil(imp[i] / l.cant), costo: l.costo === null ? null : Math.round(usd(l.costo) / l.cant), ...(l.varios && { varios: true }) }));
      const subtotal = lineas.reduce((s, l) => s + l.cant * l.precio, 0), paga = v.pagado >= v.total ? total : Math.min(total, usd(v.pagado)), nombre = v.cliente || (v.cedula ? `Cliente ${v.cedula}` : paga < total ? 'Cliente sin nombre' : '');
      let cl = nombre ? ubicaCliente([...(porCl.get(v.cedula && `c${claveCedula(v.cedula)}`) || []), ...(porCl.get(`n${nor(nombre)}`) || [])], { nombre, cedula: v.cedula }) : null;
      if (nombre && !cl) { cl = { id: `cli-${await huella([negocio_id, nor(nombre), v.cedula])}`, negocio_id, nombre, telefono: v.telefono, ...(v.cedula && { cedula: v.cedula }), creado: ahora, actualizado: ahora }; indexa(cl); tocados.add(cl); }
      else if (cl) for (const k of ['cedula', 'telefono']) if (!cl[k] && v[k]) { cl[k] = v[k]; if (k === 'cedula') indexa(cl); cl.actualizado = ahora; tocados.add(cl); }
      ventas.set(id, { id, negocio_id, numero: 0, fecha: v.fecha, actualizado: ahora, estado: 'vigente', cliente_id: cl?.id || null, tasa: t, lineas, subtotal, descuento: subtotal - total, total, pagos: paga > 0 ? [{ id: `${id}-p`, fecha: v.fecha, tipo: 'cobro', usd: paga, ...pagoDe(v.metodo, paga, v.pagado, bs, t) }] : [], nota: null, importada: { lote, fecha: ahora, archivo: a.nombre.slice(0, 120), ref: v.ref } });
    }
  }
  return { ventas: [...ventas.values()], clientes: [...tocados], sinTasa, coinciden };
}

export const agrupaLotes = (ventas) => { const m = new Map(); for (const v of ventas) if (v.importada) { const l = m.get(v.importada.lote) || { id: v.importada.lote, fecha: v.importada.fecha, archivo: v.importada.archivo, n: 0, total: 0 }; l.n++; l.total += v.total; m.set(l.id, l); } return [...m.values()].sort((a, b) => b.fecha - a.fecha); };
