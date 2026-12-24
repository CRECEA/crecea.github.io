// Cómo se combinan dos versiones del mismo registro hechas en dispositivos distintos.
// El resultado no depende del orden en que lleguen, así todos los dispositivos terminan iguales.

// Lo que cada dispositivo calcula por su cuenta no viaja.
const LOCALES = { productos: ['stock'], negocios: ['sigVenta', 'sigNota', 'respaldo'] };
export function paraNube(a, x) { const y = { ...x }; for (const k of LOCALES[a] || []) delete y[k]; return y; }
const orden = (x) => (Array.isArray(x) ? x.map(orden) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, orden(x[k])])) : x);
export const firma = (a, x) => JSON.stringify(orden(paraNube(a, x)));

const reciente = (a, x, y) => { const p = x.actualizado || 0, q = y.actualizado || 0; return p !== q ? (p > q ? x : y) : firma(a, x) >= firma(a, y) ? x : y; };
const primero = (x, y, f) => (!x ? y : !y ? x : f(x) !== f(y) ? (f(x) < f(y) ? x : y) : JSON.stringify(orden(x)) <= JSON.stringify(orden(y)) ? x : y);

const CONTENIDO = ['fecha', 'anotada', 'tasa', 'cliente_id', 'lineas', 'subtotal', 'descuento', 'total', 'editada', 'edicion', 'ediciones', 'base'];
// Existencias que dejan estos movimientos. De una venta corregida solo cuentan las correcciones que valen; si se anuló, nada salió.
export function existencias(ms, ventaDe) {
  const con = new Set(ms.filter((m) => m.ed).map((m) => m.origen));
  return ms.reduce((s, m) => { const v = con.has(m.origen) && ventaDe(m.origen); return s + (v?.estado === 'anulada' || (m.ed && !v?.ediciones?.includes(m.ed)) ? 0 : m.cant); }, 0);
}
export function fusionar(a, x, y) {
  if (!x || !y) return x || y;
  if (a === 'movimientos') return firma(a, x) <= firma(a, y) ? x : y;
  const m = { ...reciente(a, x, y) };
  // Lo eliminado sigue eliminado aunque otro dispositivo lo editara sin saberlo.
  if (['productos', 'negocios', 'ventas'].includes(a) && (x.baja || y.baja)) m.baja = Math.min(x.baja || Infinity, y.baja || Infinity);
  if (a === 'ventas') {
    // Ningún abono se pierde, una anulación siempre gana y la primera nota emitida es la que vale.
    const ps = new Map();
    for (const p of [...x.pagos, ...y.pagos]) ps.set(p.id, primero(ps.get(p.id), p, (q) => q.fecha));
    // Si se corrigió en dos equipos, vale la última corrección entera, y no la mezcla de las dos.
    const e = x.edicion === y.edicion ? null : (x.editada || 0) !== (y.editada || 0) ? ((x.editada || 0) > (y.editada || 0) ? x : y) : (x.edicion || '') > (y.edicion || '') ? x : y;
    if (e) for (const k of CONTENIDO) { if (k in e) m[k] = e[k]; else delete m[k]; } else m.cliente_id = m.cliente_id || x.cliente_id || y.cliente_id;
    const toca = [...new Set([...(x.toca || []), ...(y.toca || [])])].sort(); if (toca.length) m.toca = toca;
    const qs = new Map(); for (const q of [...(x.quitados || []), ...(y.quitados || [])]) qs.set(`${q.ed} ${q.p.id}`, q);
    if (qs.size) m.quitados = [...qs.keys()].sort().map((k) => qs.get(k));
    // Un pago quitado por la corrección que vale no vuelve desde otro equipo, ni tampoco su devolución. El que quitó una
    // corrección descartada sí se recupera, y los pagos creados por ella desaparecen.
    const base = new Set(m.base), fuera = new Set(); for (const q of qs.values()) { if (m.ediciones?.includes(q.ed)) fuera.add(q.p.id); ps.set(q.p.id, primero(ps.get(q.p.id), q.p, (p) => p.fecha)); }
    for (const [id, p] of ps) { const k = id.replace(/-dev$/, ''); if (!base.has(k) && (p.ed || fuera.has(k))) ps.delete(id); }
    m.pagos = [...ps.values()].sort((p, q) => p.fecha - q.fecha || (p.monto < 0) - (q.monto < 0) || (p.id < q.id ? -1 : 1));
    m.nota = primero(x.nota, y.nota, (n) => n.fecha);
    // La misma nota puede recibir después el nombre y la cédula del cliente: vale lo último que se escribió.
    if (x.nota && y.nota && x.nota.fecha === y.nota.fecha && x.nota.numero === y.nota.numero && (x.nota.editada || 0) !== (y.nota.editada || 0)) m.nota = (x.nota.editada || 0) > (y.nota.editada || 0) ? x.nota : y.nota;
    if (x.estado === 'anulada' || y.estado === 'anulada') { m.estado = 'anulada'; m.anulada = Math.min(x.anulada ?? Infinity, y.anulada ?? Infinity); }
  }
  return m;
}
// Registros que vienen de fuera: se ignora lo que no tenga la forma esperada.
const ent = Number.isInteger, tx = (s) => typeof s === 'string' && s.length > 0;
export function valido(a, d) {
  if (!d || typeof d !== 'object' || !tx(d.id) || (a !== 'negocios' && !tx(d.negocio_id))) return false;
  return !!{
    negocios: () => tx(d.nombre) && Array.isArray(d.metodos) && (!d.tasa || ent(d.tasa.valor)),
    productos: () => tx(d.nombre) && ent(d.detal),
    clientes: () => tx(d.nombre),
    movimientos: () => ent(d.cant) && tx(d.producto_id),
    fotos: () => typeof d.datos === 'string' && /^(data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+)?$/.test(d.datos),
    ventas: () => ent(d.total) && ent(d.fecha) && ent(d.numero) && Array.isArray(d.lineas) && d.lineas.every((l) => tx(l.nombre) && ent(l.cant) && ent(l.precio)) && Array.isArray(d.pagos) && d.pagos.every((p) => tx(p.id) && ent(p.usd) && ent(p.monto)),
  }[a]?.();
}
