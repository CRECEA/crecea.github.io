// Lo que un asistente puede hacer con un negocio de Crecea. No sabe de dónde viene la orden (MCP hoy, WhatsApp después).
// `nube(funcion, datos)` llama a conexion.sql. Los costos nunca salen de aquí.
import * as L from '../app/logica.js';
import { existencias } from '../app/fusion.js';

const { ErrorVenta: Aviso } = L, falla = (m) => { throw new Aviso(m); }, DIA = 864e5;
const uid = () => crypto.randomUUID();
// Venezuela: UTC−4 todo el año.
const hoy = (ahora = Date.now()) => new Date(ahora - 4 * 36e5).toISOString().slice(0, 10);
function inicio(f) { const t = /^\d{4}-\d{2}-\d{2}$/.test(f) ? Date.parse(`${f}T00:00:00-04:00`) : NaN; return Number.isNaN(t) || hoy(t) !== f ? falla('Escribe la fecha así: 2026-12-31.') : t; }
const dinero = (n, que) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e10 ? Math.round(n * 100 + 1e-6) : falla(`Revisa ${que}: debe ser un número.`));
const tx = (s, max = 120) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const lista = (x, max, que) => (Array.isArray(x) ? (x.length > max ? falla(`Son demasiados ${que}: como máximo ${max} por venta.`) : x) : []);

async function leer(nube, mas = {}) {
  const n = await nube('asistente_leer', mas); if (!n) throw new Error('llave');
  if (!n.negocio) falla('Este negocio ya no existe en Crecea. Crea otra conexión desde Ajustes.');
  // La tasa del BCV de hoy, aunque nadie haya abierto la app. Si no responde, queda la guardada.
  const t = nube.tasa && n.negocio.tasaAuto !== false ? await nube.tasa(hoy()).catch((x) => void console.error(x?.message)) : null;
  n.negocio.tasa = L.tasaVigente(n.negocio, t && { valor: t.valor, fecha: Date.now(), origen: 'oficial' }, inicio(hoy()));
  const ms = new Map(), vs = new Map(n.corregidas.map((v) => [v.id, v]));
  for (const m of n.movimientos) ms.set(m.producto_id, [...(ms.get(m.producto_id) || []), m]);
  n.productos = n.productos.map((p) => ({ ...p, stock: existencias(ms.get(p.id) || [], (id) => vs.get(id)) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return n;
}
const parecidos = (ps, texto) => { const ws = L.plano(texto).split(/\s+/).filter(Boolean); return ps.filter((p) => { const t = L.plano(`${p.nombre} ${p.codigo || ''} ${p.categoria || ''}`); return ws.every((w) => t.includes(w)); }); };
function ubica(ps, texto) {
  const t = L.plano(tx(texto)); if (!t) falla('Indica el nombre de cada producto.');
  const igual = ps.filter((p) => p.id === tx(texto) || L.plano(p.nombre).trim() === t || (p.codigo && L.plano(p.codigo) === t)), r = igual.length ? igual : parecidos(ps, t);
  if (!r.length) falla(`No hay ningún producto que se llame «${tx(texto)}». Usa buscar_productos para ver los nombres.`);
  if (r.length > 1) falla(`«${tx(texto)}» puede ser: ${r.slice(0, 12).map((p) => `${p.nombre} (${L.usd(p.detal)}, quedan ${p.stock}, id ${p.id})`).join('; ')}. Pregunta cuál es y usa su id.`);
  return r[0];
}
const cuando = (f) => new Date(f).toLocaleDateString('es-VE', { timeZone: 'America/Caracas', day: 'numeric', month: 'long', year: 'numeric' });
const pago = (p) => `${L.nombrePago(p)} ${L.importe(p.monto, p.moneda)}`;
const items = (v) => v.lineas.map((l) => `${l.cant} × ${l.nombre} a ${L.usd(l.precio)}`).join(', ');

async function buscar(nube, { texto }) {
  const n = await leer(nube), r = tx(texto) ? parecidos(n.productos, tx(texto)) : n.productos, t = n.negocio.tasa;
  return { negocio: n.negocio.nombre, tasa_guardada: t ? `Bs ${L.verTasa(t.valor)} por $, del ${cuando(t.fecha)}` : 'ninguna', ...(t && hoy(t.fecha) === hoy() && { tasa_de_hoy: t.valor / 1e4 }), metodos_de_pago: n.negocio.metodos, encontrados: r.length,
    productos: r.slice(0, 200).map((p) => ({ id: p.id, nombre: p.nombre, ...(p.categoria && { categoria: p.categoria }), precio: L.usd(p.detal), ...(n.negocio.mayor && p.mayor && { precio_mayor: L.usd(p.mayor) }), quedan: p.stock })) };
}

async function ventas(nube, { desde, hasta }) {
  const a = desde || hoy(), b = hasta || a, x = inicio(a), y = inicio(b) + DIA;
  if (y <= x) falla('La fecha final es anterior a la inicial.'); if (y - x > 366 * DIA) falla('Consulta como máximo un año cada vez.');
  const n = await leer(nube, { desde: x, hasta: y }), cl = new Map(n.clientes.map((c) => [c.id, c.nombre])), vs = n.ventas.sort((p, q) => q.fecha - p.fecha || q.numero - p.numero), vivas = vs.filter((v) => v.estado === 'vigente');
  return { desde: a, hasta: b, ventas: vivas.length, total_vendido: L.usd(vivas.reduce((s, v) => s + v.total, 0)), pendiente_por_cobrar: L.usd(vivas.reduce((s, v) => s + L.saldo(v), 0)), ...(vs.length > 60 && { nota: 'Se listan las 60 más recientes; los totales incluyen todas.' }),
    lista: vs.slice(0, 60).map((v) => ({ numero: v.numero, fecha: cuando(v.fecha), productos: items(v), total: L.usd(v.total), pagos: v.pagos.filter((p) => p.tipo !== 'devolucion').map(pago), ...(L.saldo(v) > 0 && { debe: L.usd(L.saldo(v)) }), ...(cl.has(v.cliente_id) && { cliente: cl.get(v.cliente_id) }), ...(v.estado !== 'vigente' && { estado: 'anulada' }) })) };
}

async function proponer(nube, d, resumen) {
  const codigo = uid().slice(0, 8); if (!(await nube('asistente_proponer', { codigo, d }))) throw new Error('llave');
  return { ...resumen, codigo, siguiente_paso: 'Todavía no se guardó nada. Muestra este resumen a la persona y llama a confirmar con el código solo si responde que sí. Vence en 30 minutos.' };
}

// Rehace la venta con los datos de este momento. Día, precios y tasa quedan fijados en la propuesta.
function arma(n, d, ctx) {
  const fijos = new Map(d.lineas.map((l) => [l.producto_id, l.precio]));
  const ps = n.productos.map((p) => (fijos.has(p.id) ? { ...p, detal: fijos.get(p.id), mayor: null } : p));
  let cl = d.cliente && L.ubicaCliente(n.clientes, d.cliente), nuevo = null;
  if (d.cliente && !cl) nuevo = cl = { id: ctx.uid(), negocio_id: n.negocio.id, ...d.cliente, telefono: '', creado: ctx.ahora, actualizado: ctx.ahora };
  else if (cl && d.cliente.cedula && !cl.cedula) nuevo = cl = { ...cl, cedula: d.cliente.cedula, actualizado: ctx.ahora };
  const r = L.crearVenta({ ...d, lineas: d.lineas.map((l) => ({ ...l, modo: d.modo })), negocio_id: n.negocio.id, numero: Math.max(n.numero + 1, 1), cliente_id: cl?.id || null }, ps, { ...ctx, ...(d.dia !== hoy(ctx.ahora) && { fecha: inicio(d.dia) + DIA / 2 }) });
  return { ...r, cliente: cl, nuevo };
}

async function prepararVenta(nube, x) {
  const n = await leer(nube), g = n.negocio, ahora = Date.now(), avisos = [], modo = x.al_mayor ? 'mayor' : 'detal';
  if (x.al_mayor && !g.mayor) falla('Este negocio no vende al mayor.');
  const vistos = new Set(), lineas = lista(x.productos, 60, 'productos').map((l) => {
    const p = ubica(n.productos, l?.producto); if (vistos.has(p.id)) falla(`${p.nombre} está repetido: ponlo una sola vez con la cantidad total.`); vistos.add(p.id);
    const normal = L.precioDe(p, modo), precio = l.precio == null ? normal : dinero(l.precio, `el precio de ${p.nombre}`);
    if (precio !== normal) avisos.push(`${p.nombre} va a ${L.usd(precio)}; su precio en Crecea es ${L.usd(normal)}.`);
    return { producto_id: p.id, cant: l.cantidad, precio };
  });
  const dia = x.fecha && x.fecha !== hoy(ahora) ? tx(x.fecha) : null; if (dia && inicio(dia) > ahora) falla('La fecha de la venta no puede ser futura.');
  const pagos = lista(x.pagos, 10, 'pagos').map((p) => {
    const m = L.METODOS.find((k) => k.id === p?.metodo && g.metodos.includes(k.id)); if (!m) falla(`Métodos de pago de este negocio: ${g.metodos.join(', ')}.`);
    return { metodo: m.id, monto: p.monto == null ? null : dinero(p.monto, `el monto de ${m.nombre}`) };
  });
  const enBs = [...pagos.map((p) => p.metodo), ...(x.vuelto_por ? [x.vuelto_por] : [])].some((m) => L.metodo(m)?.moneda === 'VES');
  let tasa = null;
  if (x.tasa != null) { tasa = typeof x.tasa === 'number' && x.tasa >= 1 && x.tasa < 1e8 ? Math.round(x.tasa * 1e4) : falla('Revisa la tasa: son los bolívares por dólar.'); }
  else if (enBs) {
    if (dia) falla(`Para cobrar en bolívares una venta del ${cuando(inicio(dia))}, pregunta la tasa de ese día.`);
    if (!g.tasa) falla('Falta la tasa del día: pregúntala.');
    tasa = g.tasa.valor; if (hoy(g.tasa.fecha) !== hoy(ahora)) avisos.push(`La tasa es la guardada el ${cuando(g.tasa.fecha)}. Pregunta si sigue siendo esa.`);
  }
  const descuento = x.descuento == null ? 0 : dinero(x.descuento, 'el descuento'), credito = x.credito === true, total = L.totalDe(lineas.map((l) => ({ ...l, cant: Number.isInteger(l.cant) ? l.cant : 0 })), descuento).total;
  if (credito && !g.credito) falla('Este negocio no tiene activadas las ventas a crédito. Se activan en Crecea → Ajustes → Cobros.');
  const sin = pagos.filter((p) => p.monto === null); if (sin.length > 1) falla('Indica cuánto se pagó con cada método.');
  if (sin.length) sin[0].monto = L.montoFaltante(total, pagos.filter((p) => p !== sin[0]), sin[0].metodo, tasa);
  if (!pagos.length && !credito && total > 0) falla(`Pregunta cómo pagó el cliente. Métodos: ${g.metodos.join(', ')}.`);
  const nombre = tx(x.cliente), cedula = L.leerCedula(tx(x.cedula, 30)), quien = nombre || cedula ? { nombre, cedula } : null;
  if (quien && !nombre && !L.ubicaCliente(n.clientes, quien)) falla('Escribe también el nombre del cliente.');
  if (nombre && !cedula) { const k = (c) => L.plano(c).replace(/\s+/g, ' ').trim(), r = n.clientes.filter((c) => k(c.nombre) === k(nombre)); if (r.length > 1) falla(`Hay ${r.length} clientes que se llaman ${nombre}. Pregunta la cédula: ${r.map((c) => c.cedula || 'sin cédula').join(', ')}.`); }
  if (x.vuelto_por && !g.metodos.includes(x.vuelto_por)) falla(`Métodos de pago de este negocio: ${g.metodos.join(', ')}.`);
  const d = { tipo: 'venta', modo, lineas, descuento, pagos: pagos.filter((p) => p.monto > 0), vuelto_por: x.vuelto_por, credito, tasa, dia: dia || hoy(ahora), cliente: quien };
  const { venta: v, cliente, nuevo } = arma(n, d, { uid, ahora });
  return proponer(nube, d, { propuesta: 'Registrar esta venta', fecha: cuando(v.fecha), productos: v.lineas.map((l) => `${l.cant} × ${l.nombre} a ${L.usd(l.precio)} = ${L.usd(l.cant * l.precio)}`), ...(descuento && { descuento: L.usd(descuento) }), total: L.usd(v.total),
    pagos: v.pagos.map((p) => (p.tipo === 'vuelto' ? `Vuelto: ${L.nombrePago(p)} ${L.importe(-p.monto, p.moneda)}` : pago(p))), ...(tasa && enBs && { tasa: `Bs ${L.verTasa(tasa)} por $` }), ...(L.saldo(v) > 0 && { queda_debiendo: L.usd(L.saldo(v)) }), ...(cliente && { cliente: `${cliente.nombre}${nuevo ? '' : ' (ya registrado)'}` }), ...(avisos.length && { avisos }) });
}

function unica(n, numero) {
  const r = n.ventas.filter((v) => v.numero === numero && v.negocio_id === n.negocio.id);
  return r.length === 1 ? r[0] : falla(r.length ? `Hay ${r.length} ventas con el número ${numero}. Anúlala desde Crecea.` : `No existe la venta n.º ${numero}.`);
}
async function prepararAnulacion(nube, { numero }) {
  if (!Number.isInteger(numero)) falla('Indica el número de la venta.');
  const n = await leer(nube, { num: numero }), v = unica(n, numero); L.anularVenta(v, n.productos, { uid, ahora: Date.now() });
  return proponer(nube, { tipo: 'anular', numero, id: v.id, version: v.actualizado ?? null }, { propuesta: `Anular la venta n.º ${numero}`, fecha: cuando(v.fecha), productos: items(v), total: L.usd(v.total), efecto: `${v.importada ? 'El inventario no cambia: vino de otra app.' : 'Los productos vuelven al inventario.'}${L.pagado(v) > 0 ? ` Se marcan como devueltos los ${L.usd(L.pagado(v))} cobrados.` : ''} No se puede deshacer.` });
}

async function confirmar(nube, { codigo }) {
  codigo = tx(codigo, 40); if (codigo.length < 6) falla('Falta el código de la propuesta.');
  for (let i = 0; i < 5; i++) {
    let n = await leer(nube, { codigo }), q = n.propuesta;
    if (q?.hecho) return { resultado: q.hecho, nota: 'Ya estaba guardado: no se repitió.' };
    if (!q || q.vencida) falla('Esa propuesta no existe o ya venció. Prepárala otra vez.');
    const ctx = { uid, ahora: Date.now() }, regs = []; let hecho;
    if (q.d.tipo === 'venta') {
      const r = arma(n, q.d, ctx); regs.push(['ventas', r.venta], ...r.movimientos.map((m) => ['movimientos', m]), ...(r.nuevo ? [['clientes', r.nuevo]] : []));
      hecho = `Venta n.º ${r.venta.numero} registrada: ${items(r.venta)}. Total ${L.usd(r.venta.total)}. Quedan: ${r.productos.map((p) => `${p.stock} de ${p.nombre}`).join(', ')}.`;
    } else {
      const base = n.base; n = await leer(nube, { num: q.d.numero }); if (n.base !== base) continue;
      const v = n.ventas.find((x) => x.id === q.d.id) || falla('Esa venta ya no existe.'); if ((v.actualizado ?? null) !== q.d.version) falla('Esa venta cambió después de preparar la anulación. Prepárala otra vez para ver cómo quedó.');
      const r = L.anularVenta(v, n.productos, ctx);
      regs.push(['ventas', r.venta], ...r.movimientos.map((m) => ['movimientos', m])); hecho = `Venta n.º ${v.numero} anulada (${L.usd(v.total)}).`;
    }
    const g = await nube('asistente_guardar', { codigo, base: n.base, regs: regs.map(([a, d]) => ({ a, d })), hecho }); if (!g) throw new Error('llave');
    if (g.hecho) return { resultado: g.hecho };
    if (g.error === 'vencida') falla('Esa propuesta ya venció. Prepárala otra vez.');
  }
  falla('Crecea está guardando otros cambios. Inténtalo de nuevo en un momento con el mismo código.');
}

const s = (description, mas) => ({ type: 'string', description, ...mas }), num = (description) => ({ type: 'number', description });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false }), METODO = { enum: L.METODOS.map((m) => m.id) };
export const HERRAMIENTAS = [
  // La pide el servidor de la tienda para su web; no se anuncia a los asistentes.
  { name: 'foto_producto', interna: true, hacer: async (nube, { producto }) => ({ foto: (await nube('asistente_foto', { producto: tx(producto) })) || null }) },
  { name: 'buscar_productos', title: 'Buscar productos', description: 'Busca en el inventario: nombre, precio y cuántos quedan. También da la tasa guardada y los métodos de pago. Sin texto, devuelve todo.', inputSchema: obj({ texto: s('Palabras del nombre, el código o la categoría') }), annotations: { readOnlyHint: true }, hacer: buscar },
  { name: 'ver_ventas', title: 'Ver ventas', description: 'Ventas y totales de un día o de un período. Sin fechas, las de hoy (hora de Venezuela).', inputSchema: obj({ desde: s('AAAA-MM-DD'), hasta: s('AAAA-MM-DD, incluida') }), annotations: { readOnlyHint: true }, hacer: ventas },
  { name: 'preparar_venta', title: 'Preparar venta', description: 'Prepara una venta y devuelve su resumen con un código. No guarda nada. No inventes la forma de pago ni la cantidad: si faltan, pregúntalas.', inputSchema: obj({
    productos: { type: 'array', minItems: 1, items: obj({ producto: s('Nombre o id del producto'), cantidad: { type: 'integer', minimum: 1 }, precio: num('Dólares por unidad. Solo si la persona dijo un precio; si no, se usa el de Crecea') }, ['producto', 'cantidad']) },
    pagos: { type: 'array', description: 'Vacío si queda todo a crédito', items: obj({ metodo: s('Cómo pagó', METODO), monto: num('En la moneda del método (bolívares en pago_movil y efectivo_bs). Si se omite, cubre todo lo que falta') }, ['metodo']) },
    descuento: num('Dólares'), cliente: s('Nombre y apellido'), cedula: s('Cédula del cliente'), credito: { type: 'boolean', description: 'true si queda debiendo' }, vuelto_por: s('Método con el que se da el vuelto, si pagó de más', METODO),
    fecha: s('AAAA-MM-DD, solo si la venta fue otro día'), tasa: num('Bolívares por dólar; si se omite, la guardada en Crecea'), al_mayor: { type: 'boolean' } }, ['productos', 'pagos']), annotations: { readOnlyHint: false, destructiveHint: false }, hacer: prepararVenta },
  { name: 'preparar_anulacion', title: 'Preparar anulación', description: 'Prepara la anulación de una venta por su número y devuelve un código. No anula nada todavía.', inputSchema: obj({ numero: { type: 'integer' } }, ['numero']), annotations: { readOnlyHint: false, destructiveHint: false }, hacer: prepararAnulacion },
  { name: 'confirmar', title: 'Confirmar', description: 'Guarda en Crecea la venta o la anulación preparada. Llámala solo después de que la persona haya visto el resumen y dicho que sí.', inputSchema: obj({ codigo: s('Código que devolvió la preparación') }, ['codigo']), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }, hacer: confirmar },
];
