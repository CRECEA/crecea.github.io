import * as L from './logica.js';
import * as db from './db.js';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const raiz = $('#raiz'), dlg = $('#dialogo'), aviso = $('#aviso');
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const trozo = (x) => (x instanceof Html ? x.s : x === false || x == null ? '' : esc(x));
// Plantilla que escapa todo lo que no sea otra plantilla.
const h = (t, ...v) => new Html(t.reduce((a, s, i) => { const x = v[i - 1]; return a + (Array.isArray(x) ? x.map(trozo).join('') : trozo(x)) + s; }));
const uid = () => crypto.randomUUID();
const ctx = () => ({ uid, ahora: Date.now() });
const DIA = 864e5;
const inicioDia = (d = new Date(), mas = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + mas).getTime();
const fecha = (t) => new Date(t).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });
const hora = (t) => new Date(t).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const plano = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LOGO = h`<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="9" cy="53" r="6"/><circle cx="24" cy="38" r="10"/><circle cx="47" cy="17" r="15"/></svg>`;
const ICO = {
  inicio: 'M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z', vender: 'M4 5h2.2l1.9 10h9.6L20 8H7M9.5 19.5h.01M16.5 19.5h.01', inventario: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  ventas: 'M6 4h12v16l-3-2-3 2-3-2-3 2zM9 9h6M9 13h6', ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
};
let relojAviso;
function avisar(texto, accion, alTocar) {
  clearTimeout(relojAviso);
  aviso.innerHTML = h`${texto}${accion && h`<button>${accion}</button>`}`;
  aviso.className = accion ? 'si fijo' : 'si';
  if (accion) $('button', aviso).onclick = alTocar; else relojAviso = setTimeout(() => (aviso.className = ''), 3200);
}
function descargar(nombre, contenido, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo })); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- estado ---------- */
const S = { actual: localStorage.crecea_negocio, negocios: [], negocio: null, productos: [], clientes: [], ventas: [], modo: 'detal', carro: new Map(), abierto: false, tab: 'ventas', periodo: '7', busca: '', filtro: 'todos', tope: 60 };
const VISTAS = ['inicio', 'vender', 'inventario', 'ventas', 'ajustes'];
const vista = () => (VISTAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio');
const verCostos = () => !S.negocio.clave || S.abierto;
const tasa = () => S.negocio.tasa?.valor || null;
const cliente = (id) => S.clientes.find((c) => c.id === id);
const enBs = (c) => (tasa() ? L.bs(L.usdABs(c, tasa())) : '');
const metodos = () => L.METODOS.filter((m) => S.negocio.metodos.includes(m.id));
const canal = 'BroadcastChannel' in window ? new BroadcastChannel('crecea') : null;

async function cargar() {
  S.negocios = await db.leer('negocios');
  // Cada pestaña conserva su negocio; si desaparece, no hereda carrito ni permisos.
  S.negocio = S.negocios.find((n) => n.id === S.actual) || S.negocios[0] || null;
  if (S.negocio?.id !== S.actual) { S.actual = S.negocio?.id; S.carro.clear(); S.abierto = false; }
  if (!S.negocio) return;
  const id = S.negocio.id;
  [S.productos, S.clientes, S.ventas] = await Promise.all(['productos', 'clientes', 'ventas'].map((a) => db.leer(a, id)));
  S.productos = S.productos.filter((p) => !p.baja).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  S.clientes.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  S.ventas.sort((a, b) => b.fecha - a.fecha || b.numero - a.numero);
}
async function refrescar() { await cargar(); pintar(); }
async function guardar(fn) { const r = await db.transaccion(fn); canal?.postMessage('cambio'); await refrescar(); return r; }
// Relee el negocio dentro de la transacción para no pisar numeraciones.
const guardarNegocio = (cambio) => guardar(async (t) => { const n = await t.dame('negocios', S.negocio.id); t.pon('negocios', { ...n, ...cambio, actualizado: Date.now() }); });
const negocioNuevo = (d) => ({ id: uid(), nombre: '', telefono: '', web: '', fiscal: null, metodos: L.METODOS.map((m) => m.id), credito: false, clave: null, tasa: null, sigVenta: 1, sigNota: 1, creado: Date.now(), actualizado: Date.now(), ...d });

/* ---------- diálogo ---------- */
// alEnviar(datos, formulario) puede lanzar un error: se muestra y el diálogo sigue abierto.
function dialogo({ titulo, cuerpo, pie, alEnviar, alPintar }) {
  dlg.innerHTML = h`<form class="dc" novalidate><header><h2 id="d-titulo">${titulo}</h2><button type="button" class="x no-imp" data-a="cerrar" aria-label="Cerrar">×</button></header>${cuerpo}<p class="err" role="alert"></p>${pie && h`<footer class="no-imp">${pie}</footer>`}</form>`;
  const f = $('form', dlg);
  let ocupado = false;
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (ocupado || !alEnviar) return;
    ocupado = true; $('.err', f).textContent = '';
    try { await alEnviar(Object.fromEntries(new FormData(f)), f); }
    catch (x) { if (!(x instanceof L.ErrorVenta)) console.error(x); $('.err', f).textContent = x instanceof L.ErrorVenta ? x.message : 'No se pudo guardar. Inténtalo otra vez.'; $('.err', f).scrollIntoView({ block: 'nearest' }); }
    ocupado = false;
  };
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  alPintar?.(f);
}
const cerrar = () => dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg && !$('input,select,textarea', dlg)) cerrar(); });
const error = (m) => { throw new L.ErrorVenta(m); };
const campo = (nombre, etiqueta, valor = '', { nota, tipo = 'text', modo, clase, extra = '' } = {}) =>
  h`<label class="c ${clase}">${etiqueta}<input name="${nombre}" type="${tipo}" value="${valor}" ${modo && h`inputmode="${modo}"`} autocomplete="off" ${extra}>${nota && h`<small>${nota}</small>`}</label>`;
const confirmar = (titulo, texto, boton, fn) => dialogo({ titulo, cuerpo: h`<p>${texto}</p>`, pie: h`<button type="button" class="b" data-a="cerrar">Cancelar</button><button class="b rojo">${boton}</button>`, alEnviar: async () => { await fn(); if ($('#d-titulo')?.textContent === titulo) cerrar(); } });

/* ---------- pantallas ---------- */
// El armazón se conserva: solo cambia el contenido, y la entrada se anima al llegar a otra pantalla.
let ultima = '';
function pintar(animar) {
  if (!S.negocio) { ultima = ''; return bienvenida(); }
  const v = vista(), clave = `${S.negocio.id}/${v}`, nueva = animar === true || clave !== ultima;
  ultima = clave;
  document.title = `${v[0].toUpperCase()}${v.slice(1)} · Crecea`;
  if (!$('.app')) raiz.innerHTML = h`<div class="app"><aside class="lado"><div class="marca">${LOGO}Crecea</div><p class="neg"></p>
    <nav class="nav" aria-label="Secciones"><i class="luz" aria-hidden="true"></i>${VISTAS.map((x) => h`<a href="#${x}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[x]}"/></svg>${x[0].toUpperCase() + x.slice(1)}</a>`)}</nav>
    <div class="pie"></div></aside><main id="main"></main></div>`;
  $('.neg').textContent = S.negocio.nombre;
  $('.nav').style.setProperty('--n', VISTAS.indexOf(v));
  document.querySelectorAll('.nav a').forEach((a) => (a.hash === `#${v}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('.pie').innerHTML = h`${S.negocio.clave && h`<button class="txt" data-a="${S.abierto ? 'bloquear' : 'desbloquear'}">${S.abierto ? 'Ocultar costos' : 'Ver costos'}</button>`}<span>Tus datos están en este dispositivo.</span>`;
  const m = $('#main');
  m.className = v === 'vender' && S.carro.size ? 'con-carro' : '';
  m.innerHTML = h`${S.negocio.demo && h`<div class="nota-ojo"><span>Estás viendo una tienda de ejemplo.</span><button class="txt" data-a="salir-demo">Empezar con mi negocio</button></div>`}${{ inicio, vender, inventario, ventas, ajustes }[v]()}`;
  if (nueva) entrada(m);
}

/* ---------- movimiento ---------- */
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
// Solo pone el orden de entrada; el CSS anima. Sin animación, todo queda visible.
function entrada(m) {
  if (quieto.matches || document.hidden) return;
  m.classList.add('entra');
  m.querySelectorAll('h1').forEach(palabras);
  m.querySelectorAll('.cab .sub, .cab .fila, .nota-ojo, .barra, .pan, .aj > div:first-child').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9)));
  m.querySelectorAll('.pan').forEach((p) => p.querySelectorAll('.lin, .pv, tbody tr, .chk').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9))));
  m.querySelectorAll('[data-cuenta]').forEach(contar);
}
function palabras(t) {
  const ps = t.textContent.split(/\s+/).filter(Boolean);
  t.replaceChildren(...ps.flatMap((p, i) => { const s = document.createElement('span'); s.className = 'pal'; s.textContent = p; s.style.setProperty('--i', Math.min(i, 9)); return i ? [' ', s] : [s]; }));
}
function contar(e) {
  const fin = +e.dataset.cuenta, texto = e.textContent, t0 = performance.now();
  if (!fin) return;
  const paso = (t) => { const x = Math.min(1, Math.max(0, t - t0) / 800); e.textContent = x < 1 ? L.usd(Math.round(fin * (1 - (1 - x) ** 4))) : texto; if (x < 1 && e.isConnected) requestAnimationFrame(paso); };
  requestAnimationFrame(paso);
  setTimeout(() => (e.textContent = texto), 1000); // por si la pestaña se oculta a mitad
}
const botonTasa = () => { const t = S.negocio.tasa, vieja = !t || t.fecha < inicioDia(); return h`<button class="tasa ${vieja && 'vieja'}" data-a="tasa">${t ? h`$1 = ${L.bs(L.usdABs(100, t.valor))}${vieja && ' · actualizar'}` : 'Poner la tasa del día'}</button>`; };

function bienvenida() {
  document.title = 'Crecea';
  raiz.innerHTML = h`<div class="bien"><div class="c1"><div class="marca" style="padding:0">${LOGO}Crecea</div><h1>Empecemos por tu negocio</h1>
    <form id="alta" style="display:grid;gap:16px" novalidate>${campo('nombre', '¿Cómo se llama tu negocio?', '', { extra: h`maxlength="60"` })}${campo('telefono', 'WhatsApp', '', { tipo: 'tel', nota: 'Opcional. Sale en tus notas de entrega.' })}${campo('web', 'Página web', '', { modo: 'url', nota: 'Opcional. Tus clientes la verán en cada nota de entrega.' })}
    <p class="err" role="alert"></p><button class="b p">Crear mi negocio</button></form>
    <div class="fila" style="gap:6px 22px"><button class="txt" data-a="demo">Probar con una tienda de ejemplo</button><button class="txt" data-a="restaurar">Recuperar una copia</button></div>
    <p class="gris">Tus datos se guardan solo en este dispositivo. Haz copias de seguridad para no perderlos.</p></div><div class="c2">${LOGO}</div></div>`;
  if (!quieto.matches) { const c = $('.c1'); c.classList.add('entra'); palabras($('h1', c)); c.querySelectorAll('.marca, label, .b, .fila, .gris').forEach((e, i) => e.style.setProperty('--i', i)); }
  $('#alta').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (!d.nombre.trim()) return void ($('.err').textContent = 'Escribe el nombre de tu negocio.');
    if (!L.webValida(d.web.trim())) return void ($('.err').textContent = 'Revisa la dirección de tu página web.');
    await crearNegocio({ nombre: d.nombre.trim(), telefono: d.telefono.trim(), web: d.web.trim() });
  };
}
async function crearNegocio(d) {
  const n = negocioNuevo(d);
  await db.transaccion(async (t) => t.pon('negocios', n));
  cambiarA(n.id); navigator.storage?.persist?.();
  location.hash = 'inicio'; await refrescar();
}
function cambiarA(id) { localStorage.crecea_negocio = S.actual = id; S.carro.clear(); S.abierto = false; S.busca = ''; }

function inicio() {
  const hoy = L.resumen(S.ventas, inicioDia(), inicioDia(undefined, 1)), ayer = L.resumen(S.ventas, inicioDia(undefined, -1), inicioDia());
  const dias = [...Array(7)].map((_, i) => { const d = i - 6, a = inicioDia(undefined, d); return { a, v: L.resumen(S.ventas, a, inicioDia(undefined, d + 1)).vendido }; });
  const max = Math.max(...dias.map((d) => d.v), 1);
  const ya = new Date(), mes = L.resumen(S.ventas, new Date(ya.getFullYear(), ya.getMonth(), 1).getTime(), Infinity);
  const pocos = S.productos.filter(L.poco).sort((a, b) => a.stock - b.stock), deudas = porCobrar(), top = L.masVendidos(S.ventas, inicioDia(undefined, -29)).slice(0, 5);
  const respaldo = S.negocio.respaldo, toca = !S.negocio.demo && S.ventas.length > 0 && (!respaldo || Date.now() - respaldo > 7 * DIA);
  return h`<div class="cab"><div><h1>${S.negocio.nombre}</h1><p class="sub">${new Date().toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><div class="fila">${botonTasa()}<a class="b p" href="#vender">Vender</a></div></div>
  ${toca && h`<div class="nota-ojo"><span>${respaldo ? `Tu última copia es del ${fecha(respaldo)}.` : 'Aún no tienes una copia de seguridad.'} Si pierdes el teléfono, pierdes los datos.</span><button class="txt" data-a="respaldar">Guardar copia</button></div>`}
  ${!S.productos.length && h`<section class="pan" style="margin-bottom:16px"><h2>Añade tu primer producto</h2><p class="sub">Con el nombre, el precio y la cantidad ya puedes vender.</p><div class="fila" style="margin-top:16px"><button class="b p" data-a="producto">Añadir producto</button><button class="b" data-a="importar">Traer una lista de Excel</button></div></section>`}
  <div class="dos"><div><section class="pan hoy"><div><h2>Vendido hoy</h2><p class="gran" data-cuenta="${hoy.vendido}">${L.usd(hoy.vendido)}</p><p>${enBs(hoy.vendido)}</p><p class="gris">${plural(hoy.ventas, 'venta', 'ventas')} · ayer ${L.usd(ayer.vendido)}</p></div>
    <div class="barras" role="img" aria-label="Ventas de los últimos 7 días: ${dias.map((d) => L.usd(d.v)).join(', ')}">${dias.map((d, i) => h`<div class="${i === 6 && 'h'}" title="${fecha(d.a)}: ${L.usd(d.v)}"><i style="height:${Math.round((d.v / max) * 100)}%;--i:${i}"></i>${i === 6 ? 'Hoy' : new Date(d.a).toLocaleDateString('es-VE', { weekday: 'short' }).replace('.', '')}</div>`)}</div></section>
  <section class="pan"><header><h2>Se están acabando</h2>${pocos.length > 5 && h`<button class="txt" data-a="ver-pocos">Ver los ${pocos.length}</button>`}</header>${pocos.length ? pocos.slice(0, 5).map((p) => h`<div class="lin"><span>${p.nombre}</span>${etStock(p)}</div>`) : h`<p class="nada">Nada por reponer.</p>`}</section>
  <section class="pan"><header><h2>Lo más vendido en 30 días</h2></header>${top.length ? top.map((p) => h`<div class="lin"><span>${p.nombre}</span><span>${plural(p.cant, 'unidad', 'unidades')}</span></div>`) : h`<p class="nada">Aparecerá cuando registres ventas.</p>`}</section></div>
  <div><section class="pan"><header><h2>Este mes</h2></header><div class="lin"><span>Vendido</span><b>${L.usd(mes.vendido)}</b></div><div class="lin"><span>Ganancia${mes.sinCosto > 0 && h`<small>${plural(mes.sinCosto, 'venta', 'ventas')} con productos sin costo</small>`}</span>${verCostos() ? h`<b>${L.usd(mes.ganancia)}</b>` : h`<button class="txt" data-a="desbloquear">Ver con clave</button>`}</div><div class="lin"><span>Cobrado</span><b>${L.usd(mes.cobrado)}</b></div></section>
  <section class="pan"><header><h2>Cobrado este mes</h2></header>${Object.keys(mes.metodos).length ? Object.entries(mes.metodos).sort((a, b) => b[1].usd - a[1].usd).map(([m, x]) => h`<div class="lin"><span>${L.metodo(m)?.nombre || m}</span><span>${L.importe(x.monto, L.metodo(m)?.moneda)}${L.metodo(m)?.moneda === 'VES' && h`<small>${L.usd(x.usd)}</small>`}</span></div>`) : h`<p class="nada">Aquí verás cuánto entró por cada método de pago.</p>`}</section>
  <section class="pan"><header><h2>Por cobrar</h2><b>${L.usd(deudas.reduce((s, d) => s + d.debe, 0))}</b></header>${deudas.length ? deudas.slice(0, 4).map((d) => h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${d.id}">${d.nombre}</button><b>${L.usd(d.debe)}</b></div>`) : h`<p class="nada">Nadie te debe.</p>`}</section></div></div>`;
}
const etStock = (p) => h`<span class="et ${p.stock <= 0 ? 'malo' : L.poco(p) ? 'ojo' : ''}">${p.stock <= 0 ? 'Agotado' : L.poco(p) ? `Quedan ${p.stock}` : p.stock}</span>`;
const porCobrar = () => S.clientes.map((c) => ({ ...c, debe: S.ventas.filter((v) => v.cliente_id === c.id).reduce((s, v) => s + L.saldo(v), 0) })).filter((c) => c.debe > 0).sort((a, b) => b.debe - a.debe);

const coincide = (p) => { const q = plano(S.busca).split(/\s+/).filter(Boolean), t = plano(`${p.nombre} ${p.codigo} ${p.categoria}`); return q.every((x) => t.includes(x)); };
const buscador = (que) => h`<input class="busca" type="search" data-busca value="${S.busca}" placeholder="${que}" aria-label="${que}">`;

/* vender */
const lineasCarro = () => [...S.carro].flatMap(([id, cant]) => { const p = S.productos.find((x) => x.id === id); return p ? [{ p, cant, precio: L.precioDe(p, S.modo) }] : []; });
const totalCarro = () => L.totalDe(lineasCarro()).total;
function vender() {
  return h`<div class="cab"><h1>Vender</h1><div class="fila">${botonTasa()}</div></div><div class="barra">${buscador('Buscar producto')}<div class="seg" role="group" aria-label="Precio">${['detal', 'mayor'].map((m) => h`<button data-a="modo" data-id="${m}" aria-pressed="${m === S.modo}">${m === 'detal' ? 'Detal' : 'Al mayor'}</button>`)}</div></div>
  <div class="vender"><section class="pan" id="lista">${listaVender()}</section><aside class="pan carro" id="carro">${carro()}</aside></div><div id="flota">${flota()}</div>`;
}
function listaVender() {
  const ps = S.productos.filter(coincide);
  if (!S.productos.length) return h`<p class="nada">Primero añade lo que vendes.</p><button class="b p" data-a="producto">Añadir producto</button>`;
  return ps.length ? h`${ps.map((p) => { const n = S.carro.get(p.id) || 0; return h`<div class="pv"><div><b>${p.nombre}</b><span>${L.usd(L.precioDe(p, S.modo))}</span> <span class="gris">${enBs(L.precioDe(p, S.modo))} · ${p.stock > 0 ? plural(p.stock, 'disponible', 'disponibles') : 'agotado'}${S.modo === 'mayor' && !p.mayor && ' · sin precio al mayor'}</span></div>
    <div class="paso">${n > 0 && h`<button data-a="menos" data-id="${p.id}" aria-label="Quitar uno de ${p.nombre}">−</button><span>${n}</span>`}<button data-a="mas" data-id="${p.id}" aria-label="Añadir ${p.nombre}" ${n >= p.stock && 'disabled'}>+</button></div></div>`; })}` : h`<p class="nada">No hay productos con «${S.busca}».</p>`;
}
function carro() {
  const ls = lineasCarro();
  return h`<header><h2>Esta venta</h2>${ls.length > 0 && h`<button class="txt" data-a="vaciar">Vaciar</button>`}</header>${ls.length ? h`${ls.map((l) => h`<div class="lin"><span>${l.p.nombre}<small>${l.cant} × ${L.usd(l.precio)}</small></span><span>${L.usd(l.cant * l.precio)}</span></div>`)}<div class="suma tot"><span>Total</span><span>${L.usd(totalCarro())}</span></div><p class="gris n">${enBs(totalCarro())}</p><button class="b p" style="width:100%;margin-top:16px" data-a="cobrar">Cobrar</button>` : h`<p class="nada">Toca + en un producto para añadirlo.</p>`}`;
}
function flota() { const n = [...S.carro.values()].reduce((a, b) => a + b, 0); return n > 0 && h`<button class="flota" data-a="cobrar"><span><b>${L.usd(totalCarro())}</b><small>${plural(n, 'producto', 'productos')}${tasa() && ` · ${enBs(totalCarro())}`}</small></span><em>Cobrar</em></button>` || ''; }
function pintarVenta() { $('#lista').innerHTML = listaVender(); $('#carro').innerHTML = carro(); $('#flota').innerHTML = flota(); $('#main').classList.toggle('con-carro', S.carro.size > 0); }

function cobrar() {
  const ms = metodos().filter((m) => m.moneda === 'USD' || tasa());
  if (!ms.length) return dialogoTasa(cobrar);
  const C = { pagos: [], desc: 0, tasa: tasa() }, total = () => totalCarro() - C.desc;
  const falta = () => total() - L.usdDePagos(C.pagos, C.tasa).reduce((s, x) => s + x, 0);
  const completar = (p) => (p.monto = L.montoFaltante(total(), C.pagos.filter((x) => x !== p), p.metodo, C.tasa));
  const nuevo = (m) => { const p = { metodo: m, monto: 0 }; C.pagos.push(p); completar(p); };
  nuevo(ms[0].id);
  dialogo({
    titulo: 'Cobrar', cuerpo: h`<div class="res">${lineasCarro().map((l) => h`<div class="suma"><span>${l.cant} × ${l.p.nombre}</span><span>${L.usd(l.cant * l.precio)}</span></div>`)}<div class="suma tot"><span>Total</span><span id="c-total"></span></div><p class="gris n" id="c-bs"></p></div>
      <div id="c-pagos" style="display:grid;gap:10px"></div><button type="button" class="txt" id="c-otro">Añadir otro pago</button><div id="c-res" aria-live="polite"></div>
      <label class="c" id="c-vuelto">El vuelto lo doy en<select name="vuelto">${ms.map((m) => h`<option value="${m.id}">${m.nombre}</option>`)}</select></label>
      ${S.negocio.credito && h`<label class="chk"><input type="checkbox" name="credito">Dejar pendiente lo que falte</label>`}
      <div class="campos"><label class="c">Cliente<input name="cliente" list="clientes" autocomplete="off" placeholder="Opcional"><datalist id="clientes">${S.clientes.map((c) => h`<option value="${c.nombre}">`)}</datalist></label>${campo('desc', 'Descuento en $', '', { modo: 'decimal' })}</div>`,
    pie: h`<button class="b p" style="flex:1" id="c-ok">Registrar venta</button>`,
    alPintar: (f) => {
      const resumen = () => {
        const x = falta(), cred = f.elements.credito?.checked;
        $('#c-total').textContent = L.usd(total()); $('#c-bs').textContent = enBs(total());
        $('#c-res').innerHTML = x > 0 ? h`<div class="suma"><b>${cred ? 'Queda debiendo' : 'Falta'}</b><span><b>${L.usd(x)}</b> ${enBs(x)}</span></div>` : x < 0 ? h`<div class="suma"><b>Vuelto</b><span><b>${L.usd(-x)}</b> ${enBs(-x)}</span></div>` : '';
        $('#c-vuelto').hidden = x >= 0; $('#c-ok').disabled = total() < 0 || (x > 0 && !cred);
      };
      const filas = () => {
        $('#c-pagos').innerHTML = C.pagos.map((p, i) => h`<div class="pago"><label class="c"><span class="${i && 'sr'}">Pagó con</span><select data-i="${i}">${ms.map((m) => h`<option value="${m.id}" ${m.id === p.metodo && 'selected'}>${m.nombre}</option>`)}</select></label><label class="c"><span class="${i && 'sr'}">Monto</span><input data-i="${i}" inputmode="decimal" autocomplete="off" value="${L.paraCampo(p.monto)}"></label>${C.pagos.length > 1 ? h`<button type="button" data-quitar="${i}" aria-label="Quitar este pago">×</button>` : h`<span></span>`}</div>`).join('');
        resumen();
      };
      $('#c-pagos').onchange = (e) => { if (e.target.tagName !== 'SELECT') return; const p = C.pagos[e.target.dataset.i]; p.metodo = e.target.value; completar(p); filas(); };
      $('#c-pagos').oninput = (e) => { if (e.target.tagName !== 'INPUT') return;
        const p = C.pagos[e.target.dataset.i]; p.monto = L.leerDinero(e.target.value) ?? 0; p.tocado = true;
        // El último pago que nadie ha escrito a mano absorbe lo que falte.
        const resto = C.pagos.findLastIndex((x) => x !== p && !x.tocado);
        if (resto >= 0) { completar(C.pagos[resto]); $(`#c-pagos input[data-i="${resto}"]`).value = L.paraCampo(C.pagos[resto].monto); }
        resumen();
      };
      $('#c-pagos').onclick = (e) => { const i = e.target.dataset.quitar; if (i) { C.pagos.splice(i, 1); filas(); } };
      $('#c-pagos').addEventListener('focusin', (e) => e.target.tagName === 'INPUT' && e.target.select());
      $('#c-otro').onclick = () => { nuevo(ms.find((m) => !C.pagos.some((p) => p.metodo === m.id))?.id || ms[0].id); filas(); };
      f.elements.desc.oninput = () => { C.desc = f.elements.desc.value.trim() ? L.leerDinero(f.elements.desc.value) ?? 0 : 0; if (C.pagos.length === 1) { completar(C.pagos[0]); filas(); } else resumen(); };
      if (f.elements.credito) f.elements.credito.onchange = () => { if (f.elements.credito.checked && C.pagos.length === 1 && falta() === 0) { C.pagos[0].monto = 0; filas(); } else resumen(); };
      filas();
    },
    alEnviar: async (d) => {
      if (d.desc.trim() && L.leerDinero(d.desc) === null) error('Revisa el descuento.');
      const nombre = d.cliente.trim();
      const v = await guardar(async (t) => {
        const c = ctx(), n = await t.dame('negocios', S.negocio.id);
        if ((n.tasa?.valor || null) !== C.tasa) error('La tasa cambió mientras cobrabas. Cierra y vuelve a tocar Cobrar.');
        const ps = await Promise.all([...S.carro.keys()].map((id) => t.dame('productos', id)));
        let cl = nombre && S.clientes.find((x) => plano(x.nombre) === plano(nombre));
        if (nombre && !cl) t.pon('clientes', (cl = { id: uid(), negocio_id: n.id, nombre, telefono: '', creado: c.ahora, actualizado: c.ahora }));
        const r = L.crearVenta({ negocio_id: n.id, numero: n.sigVenta, tasa: n.tasa?.valor || null, lineas: [...S.carro].map(([producto_id, cant]) => ({ producto_id, cant, modo: S.modo })), descuento: C.desc, pagos: C.pagos.filter((p) => p.monto > 0), vuelto_por: d.vuelto, credito: !!d.credito, cliente_id: cl?.id || null }, ps.filter(Boolean), c);
        if (r.venta.total !== total()) error('Un precio cambió mientras cobrabas. Cierra y vuelve a tocar Cobrar.');
        t.pon('ventas', r.venta); t.pon('productos', ...r.productos); t.pon('movimientos', ...r.movimientos); t.pon('negocios', { ...n, sigVenta: n.sigVenta + 1 });
        S.carro.clear();
        return r.venta;
      });
      verVenta(v.id, true);
    },
  });
}

/* inventario */
function inventario() {
  const cats = [...new Set(S.productos.map((p) => p.categoria).filter(Boolean))].sort();
  return h`<div class="cab"><div><h1>Inventario</h1><p class="sub">${plural(S.productos.length, 'producto', 'productos')}, ${plural(S.productos.reduce((s, p) => s + p.stock, 0), 'unidad', 'unidades')}. ${verCostos() && `Te costó ${L.usd(S.productos.reduce((s, p) => s + p.stock * (p.costo || 0), 0))} y vale ${L.usd(S.productos.reduce((s, p) => s + p.stock * p.detal, 0))} al detal.`}</p></div><div class="fila"><button class="b" data-a="importar">Importar</button><button class="b p" data-a="producto">Añadir producto</button></div></div>
  <div class="barra">${buscador('Buscar por nombre o código')}<select data-filtro aria-label="Mostrar" style="width:auto"><option value="todos">Todos</option><option value="pocos" ${S.filtro === 'pocos' && 'selected'}>Se están acabando</option>${cats.map((c) => h`<option value="c:${c}" ${S.filtro === `c:${c}` && 'selected'}>${c}</option>`)}</select>${S.negocio.clave && !S.abierto && h`<button class="txt" data-a="desbloquear">Ver costos</button>`}</div><section class="pan" id="lista">${listaInv()}</section>`;
}
function listaInv() {
  const ps = S.productos.filter((p) => coincide(p) && (S.filtro === 'todos' || (S.filtro === 'pocos' ? L.poco(p) : p.categoria === S.filtro.slice(2))));
  if (!ps.length) return h`<p class="nada">${S.productos.length ? 'Ningún producto coincide con la búsqueda.' : 'Todavía no hay productos.'}</p>`;
  const c = verCostos();
  return h`<table><thead><tr><th>Producto</th><th class="n">Cantidad</th>${c && h`<th class="n solo-g">Costo</th>`}<th class="n">Detal</th><th class="n solo-g">Al mayor</th></tr></thead><tbody>${ps.map((p) => h`<tr data-a="producto" data-id="${p.id}"><td><button class="nom">${p.nombre}</button><small>${[p.categoria, p.codigo].filter(Boolean).join(' · ')}</small></td><td class="n">${etStock(p)}</td>${c && h`<td class="n solo-g">${p.costo === null ? '—' : L.usd(p.costo)}</td>`}<td class="n">${L.usd(p.detal)}</td><td class="n solo-g">${p.mayor ? L.usd(p.mayor) : '—'}</td></tr>`)}</tbody></table>`;
}
function dialogoProducto(id) {
  const p = S.productos.find((x) => x.id === id), val = (c) => (c == null ? '' : L.paraCampo(c)), costos = verCostos();
  dialogo({
    titulo: p ? 'Editar producto' : 'Añadir producto',
    cuerpo: h`<div class="campos">${campo('nombre', 'Nombre', p?.nombre, { clase: 't', extra: h`maxlength="120"` })}${campo('detal', 'Precio al detal en $', val(p?.detal), { modo: 'decimal' })}${campo('mayor', 'Precio al mayor en $', val(p?.mayor), { modo: 'decimal', nota: 'Opcional' })}${campo('stock', 'Cantidad que tienes', p?.stock ?? '', { modo: 'numeric' })}${campo('minimo', 'Avisar cuando queden', p?.minimo ?? 1, { modo: 'numeric' })}${costos ? campo('costo', 'Lo que te costó en $', val(p?.costo), { modo: 'decimal', nota: 'Por unidad. Sirve para ver tu ganancia.' }) : h`<p class="gris" style="align-self:center">El costo está oculto con tu clave.</p>`}${campo('codigo', 'Código', p?.codigo, { nota: 'Opcional' })}<label class="c t">Categoría<input name="categoria" value="${p?.categoria}" list="cats" autocomplete="off"><datalist id="cats">${[...new Set(S.productos.map((x) => x.categoria).filter(Boolean))].map((c) => h`<option value="${c}">`)}</datalist></label></div>`,
    pie: h`${p && h`<button type="button" class="b rojo" data-a="borrar-producto" data-id="${p.id}">Eliminar</button>`}<button class="b p" style="flex:1">Guardar</button>`,
    alEnviar: async (d) => {
      const op = (k, n) => (d[k]?.trim() ? L.leerDinero(d[k]) ?? error(`Revisa ${n}.`) : null);
      if (!d.nombre.trim()) error('Escribe el nombre del producto.');
      const detal = op('detal', 'el precio al detal'); if (!detal) error('Escribe el precio al detal.');
      const stock = d.stock.trim() ? L.leerEntero(d.stock) : 0, minimo = d.minimo.trim() ? L.leerEntero(d.minimo) : 0;
      if (stock === null || minimo === null) error('Las cantidades deben ser números enteros.');
      const cambio = { nombre: d.nombre.trim(), detal, mayor: op('mayor', 'el precio al mayor') || null, minimo, codigo: d.codigo.trim(), categoria: d.categoria.trim() };
      if (costos) cambio.costo = op('costo', 'el costo');
      await guardar(async (t) => {
        const c = ctx(), antes = p && (await t.dame('productos', p.id)), dif = stock - (p?.stock || 0);
        const q = { id: uid(), negocio_id: S.negocio.id, stock: 0, costo: null, creado: c.ahora, ...antes, ...cambio, actualizado: c.ahora };
        q.stock += dif; if (q.stock < 0) error('La cantidad cambió mientras editabas. Vuelve a abrir el producto.');
        t.pon('productos', q); if (dif) t.pon('movimientos', L.mover(q.negocio_id, q.id, dif, p ? 'ajuste' : 'inicial', null, c));
      });
      cerrar(); avisar('Producto guardado');
    },
  });
}
function importar() {
  dialogo({
    titulo: 'Traer una lista de Excel',
    cuerpo: h`<p>En Excel o Google Sheets, guarda tu lista como <b>CSV</b>. La primera fila debe tener los títulos: nombre, categoría, cantidad, costo, detal y mayor. Solo son obligatorios nombre y detal.</p><button type="button" class="txt" data-a="plantilla">Descargar una plantilla</button><label class="c">Archivo CSV<input type="file" name="archivo" accept=".csv,text/csv"></label><div id="i-res"></div>`,
    pie: h`<button class="b p" id="i-ok" disabled>Importar</button>`,
    alPintar: (f) => {
      f.elements.archivo.onchange = async () => {
        const a = f.elements.archivo.files[0]; f.lista = null; $('#i-ok').disabled = true; if (!a) return;
        try {
          const b = await a.arrayBuffer(); let txt = new TextDecoder().decode(b); if (txt.includes('\ufffd')) txt = new TextDecoder('windows-1252').decode(b);
          const r = L.productosDeCSV(txt), ya = new Set(S.productos.map((p) => plano(p.nombre)));
          f.lista = r.productos.filter((p) => { const k = plano(p.nombre); return ya.has(k) ? false : ya.add(k); });
          const rep = r.productos.length - f.lista.length;
          $('#i-res').innerHTML = h`<p><b>${plural(f.lista.length, 'producto listo', 'productos listos')} para importar.</b>${rep > 0 && ` ${plural(rep, 'repetido no se tocará', 'repetidos no se tocarán')}.`}</p>${r.errores.slice(0, 5).map((e) => h`<p class="err">${e}</p>`)}${r.errores.length > 5 && h`<p class="err">y ${r.errores.length - 5} más</p>`}`;
          $('#i-ok').disabled = !f.lista.length;
        } catch (x) { $('#i-res').innerHTML = h`<p class="err">${x instanceof L.ErrorVenta ? x.message : 'No se pudo leer el archivo.'}</p>`; }
      };
    },
    alEnviar: async (_, f) => {
      const n = f.lista.length;
      await guardar(async (t) => { const c = ctx(); for (const x of f.lista) { const p = { id: uid(), negocio_id: S.negocio.id, creado: c.ahora, actualizado: c.ahora, ...x }; t.pon('productos', p); if (p.stock) t.pon('movimientos', L.mover(p.negocio_id, p.id, p.stock, 'inicial', null, c)); } });
      cerrar(); avisar(plural(n, 'producto importado', 'productos importados'));
    },
  });
}

/* ventas y clientes */
function ventas() {
  return h`<div class="cab"><h1>Ventas</h1><div class="fila"><button class="b" data-a="exportar">Descargar para Excel</button></div></div><div class="barra"><div class="seg" role="group" aria-label="Ver">${[['ventas', 'Ventas'], ['cobrar', 'Por cobrar'], ['clientes', 'Clientes']].map(([k, n]) => h`<button data-a="tab" data-id="${k}" aria-pressed="${S.tab === k}">${n}</button>`)}</div>
  ${S.tab === 'ventas' && h`<select data-periodo aria-label="Período" style="width:auto">${[['1', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['0', 'Todas']].map(([k, n]) => h`<option value="${k}" ${S.periodo === k && 'selected'}>${n}</option>`)}</select>`}</div>
  <section class="pan">${{ ventas: listaVentas, cobrar: listaCobrar, clientes: listaClientes }[S.tab]()}</section>`;
}
const etVenta = (v) => (v.estado === 'anulada' ? h`<span class="et malo">Anulada</span>` : L.saldo(v) > 0 ? h`<span class="et ojo">Debe ${L.usd(L.saldo(v))}</span>` : h`<span class="et ok">Pagada</span>`);
const ventasPeriodo = () => (S.periodo === '0' ? S.ventas : S.ventas.filter((v) => v.fecha >= inicioDia(undefined, 1 - S.periodo)));
function listaVentas() {
  const vs = ventasPeriodo();
  if (!vs.length) return h`<p class="nada">No hay ventas en este período.</p>`;
  return h`<table><thead><tr><th>Venta</th><th class="solo-g">Cliente</th><th>Estado</th><th class="n">Total</th></tr></thead><tbody>${vs.slice(0, S.tope).map((v) => h`<tr data-a="ver-venta" data-id="${v.id}"><td><button class="nom">${v.lineas.map((l) => `${l.cant} ${l.nombre}`).join(', ').slice(0, 70)}</button><small>N.º ${v.numero} · ${fecha(v.fecha)}, ${hora(v.fecha)}</small></td><td class="solo-g">${cliente(v.cliente_id)?.nombre || '—'}</td><td>${etVenta(v)}</td><td class="n"><b>${L.usd(v.total)}</b></td></tr>`)}</tbody></table>${vs.length > S.tope && h`<button class="txt" data-a="mas-ventas">Ver más ventas</button>`}`;
}
function listaCobrar() {
  const ds = porCobrar();
  return ds.length ? h`${ds.map((d) => h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${d.id}">${d.nombre}</button><b>${L.usd(d.debe)}</b></div>`)}<div class="suma tot"><span>Total</span><span>${L.usd(ds.reduce((s, d) => s + d.debe, 0))}</span></div>` : h`<p class="nada">Nadie te debe.${!S.negocio.credito && ' Para vender a crédito, actívalo en Ajustes.'}</p>`;
}
const listaClientes = () => (S.clientes.length ? S.clientes.map((c) => { const vs = S.ventas.filter((v) => v.cliente_id === c.id && v.estado === 'vigente'); return h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${c.id}">${c.nombre}</button><span>${L.usd(vs.reduce((s, v) => s + v.total, 0))}<small>${plural(vs.length, 'compra', 'compras')}</small></span></div>`; }) : h`<p class="nada">Se guardan solos cuando escribes un nombre al cobrar.</p>`);

function verVenta(id, recien) {
  const v = S.ventas.find((x) => x.id === id); if (!v) return;
  const debe = L.saldo(v), c = cliente(v.cliente_id);
  dialogo({
    titulo: recien ? 'Venta registrada' : `Venta n.º ${v.numero}`,
    cuerpo: h`${recien && h`<svg class="hecho" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32"/><path d="M19 33.5 28.5 43 46 23"/></svg>`}<div class="fila"><span class="gris">${fecha(v.fecha)}, ${hora(v.fecha)}${c && ` · ${c.nombre}`}</span>${etVenta(v)}</div><div class="res">${v.lineas.map((l) => h`<div class="suma"><span>${l.cant} × ${l.nombre}</span><span>${L.usd(l.cant * l.precio)}</span></div>`)}${v.descuento > 0 && h`<div class="suma"><span>Descuento</span><span>${L.usd(-v.descuento)}</span></div>`}<div class="suma tot"><span>Total</span><span>${L.usd(v.total)}</span></div>${v.tasa && h`<p class="gris n">${L.bs(L.usdABs(v.total, v.tasa))} a ${L.verTasa(v.tasa)}</p>`}</div>
      ${v.pagos.length > 0 && h`<div>${v.pagos.map((p) => h`<div class="lin"><span>${{ cobro: '', abono: 'Abono · ', vuelto: 'Vuelto · ', devolucion: 'Devuelto · ' }[p.tipo]}${L.metodo(p.metodo)?.nombre}<small>${fecha(p.fecha)}</small></span><span>${L.importe(p.monto, p.moneda)}${p.moneda === 'VES' && h`<small>${L.usd(p.usd)}</small>`}</span></div>`)}</div>`}
      ${verCostos() && v.estado === 'vigente' && !recien && h`<p class="gris">Ganancia: ${L.usd(L.resumen([v], v.fecha, v.fecha + 1).ganancia)}${v.lineas.some((l) => l.costo === null) && ' (hay productos sin costo)'}</p>`}`,
    pie: v.estado === 'vigente' && h`${!recien && h`<button type="button" class="b rojo" data-a="anular" data-id="${v.id}">Anular</button>`}${debe > 0 && h`<button type="button" class="b" data-a="abonar" data-id="${v.id}">Registrar abono</button>`}<button type="button" class="b" data-a="nota" data-id="${v.id}">Nota de entrega</button>${recien && h`<button type="button" class="b p" data-a="cerrar">Listo</button>`}`,
  });
}
function abonar(id) {
  const v = S.ventas.find((x) => x.id === id), ms = metodos().filter((m) => m.moneda === 'USD' || tasa()), debe = L.saldo(v);
  dialogo({
    titulo: 'Registrar abono', cuerpo: h`<p>${cliente(v.cliente_id)?.nombre} debe <b>${L.usd(debe)}</b>${tasa() && `, hoy ${enBs(debe)}`}.</p><div class="campos"><label class="c">Pagó con<select name="metodo">${ms.map((m) => h`<option value="${m.id}">${m.nombre}</option>`)}</select></label>${campo('monto', 'Monto', '', { modo: 'decimal' })}</div>`, pie: h`<button class="b p" style="flex:1">Guardar abono</button>`,
    alEnviar: async (d) => { await guardar(async (t) => t.pon('ventas', L.abonar(await t.dame('ventas', id), { metodo: d.metodo, monto: L.leerDinero(d.monto), tasa: tasa() }, ctx()))); verVenta(id); avisar('Abono guardado'); },
  });
}
const anular = (id) => confirmar('¿Anular esta venta?', 'Los productos vuelven al inventario y el dinero cobrado se registra como devuelto. La venta queda en tu historial como anulada.', 'Anular venta', async () => {
  await guardar(async (t) => { const v = await t.dame('ventas', id), ps = (await Promise.all([...new Set(v.lineas.map((l) => l.producto_id))].map((x) => t.dame('productos', x)))).filter(Boolean), r = L.anularVenta(v, ps, ctx()); t.pon('ventas', r.venta); t.pon('productos', ...r.productos); t.pon('movimientos', ...r.movimientos); });
  verVenta(id); avisar('Venta anulada');
});
function verCliente(id) {
  const c = cliente(id), vs = S.ventas.filter((v) => v.cliente_id === id), debe = vs.reduce((s, v) => s + L.saldo(v), 0), tel = L.telefonoWa(c.telefono);
  dialogo({
    titulo: c.nombre, cuerpo: h`${debe > 0 && h`<p>Debe <b>${L.usd(debe)}</b>.</p>`}<div class="campos">${campo('nombre', 'Nombre', c.nombre)}${campo('telefono', 'WhatsApp', c.telefono, { tipo: 'tel' })}</div><div>${vs.slice(0, 20).map((v) => h`<div class="lin"><button type="button" class="txt" data-a="ver-venta" data-id="${v.id}">N.º ${v.numero} · ${fecha(v.fecha)}</button><span>${L.usd(v.total)} ${etVenta(v)}</span></div>`)}</div>`,
    pie: h`${tel && h`<a class="b" target="_blank" rel="noopener" href="https://wa.me/${tel}">Abrir WhatsApp</a>`}<button class="b p">Guardar</button>`,
    alEnviar: async (d) => { if (!d.nombre.trim()) error('Escribe el nombre.'); await guardar(async (t) => t.pon('clientes', { ...(await t.dame('clientes', id)), nombre: d.nombre.trim(), telefono: d.telefono.trim(), actualizado: Date.now() })); cerrar(); avisar('Cliente guardado'); },
  });
}

/* nota de entrega: los datos quedan fijos al emitirla */
async function nota(id) {
  let v = S.ventas.find((x) => x.id === id);
  if (!v.nota) v = await guardar(async (t) => {
    const n = await t.dame('negocios', S.negocio.id), x = await t.dame('ventas', id); if (x.nota) return x;
    const c = cliente(x.cliente_id), y = { ...x, nota: { numero: n.sigNota, fecha: Date.now(), negocio: { nombre: n.nombre, telefono: n.telefono, web: n.web, fiscal: n.fiscal }, cliente: c?.nombre || '' }, actualizado: Date.now() };
    t.pon('ventas', y); t.pon('negocios', { ...n, sigNota: n.sigNota + 1 }); return y;
  });
  const { nota: o } = v, num = String(o.numero).padStart(5, '0'), f = o.negocio.fiscal, debe = L.saldo(v), tel = L.telefonoWa(cliente(v.cliente_id)?.telefono), enl = L.enlaceNegocio(o.negocio);
  const texto = [`*${o.negocio.nombre}*`, `Nota de entrega n.º ${num} · ${fecha(v.fecha)}`, '', ...v.lineas.map((l) => `${l.cant} × ${l.nombre}: ${L.usd(l.cant * l.precio)}`), v.descuento ? `Descuento: ${L.usd(-v.descuento)}` : null, `*Total: ${L.usd(v.total)}*`, debe > 0 ? `Pendiente: ${L.usd(debe)}` : null, '', '¡Gracias por tu compra!', enl || null, '_Documento no fiscal_'].filter((x) => x !== null).join('\n');
  dialogo({
    titulo: 'Nota de entrega',
    cuerpo: h`<div class="papel"><div class="suma"><div><h3>${f?.razon || o.negocio.nombre}</h3>${f?.rif && h`<p>RIF ${f.rif}</p>`}${f?.direccion && h`<p>${f.direccion}</p>`}<p class="gris">${o.negocio.telefono}</p></div><div class="n"><b>N.º ${num}</b><p class="gris">${fecha(v.fecha)}</p></div></div>${o.cliente && h`<p>Cliente: ${o.cliente}</p>`}<table><thead><tr><th>Producto</th><th class="n">Cant.</th><th class="n">Precio</th><th class="n">Total</th></tr></thead><tbody>${v.lineas.map((l) => h`<tr><td>${l.nombre}</td><td class="n">${l.cant}</td><td class="n">${L.usd(l.precio)}</td><td class="n">${L.usd(l.cant * l.precio)}</td></tr>`)}</tbody></table><div>${v.descuento > 0 && h`<div class="suma"><span>Descuento</span><span>${L.usd(-v.descuento)}</span></div>`}<div class="suma tot"><span>Total</span><span>${L.usd(v.total)}</span></div>${debe > 0 && h`<div class="suma"><span>Pendiente</span><b>${L.usd(debe)}</b></div>`}</div><p class="gris">Documento no fiscal. No sustituye a la factura.</p></div>`,
    pie: h`<button type="button" class="b" data-a="imprimir">Imprimir o PDF</button><a class="b p" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">Enviar por WhatsApp</a>`,
  });
}

/* tasa */
function dialogoTasa(despues) {
  let origen = 'manual';
  dialogo({
    titulo: 'Tasa del día', cuerpo: h`${campo('tasa', 'Bolívares por dólar', tasa() ? L.verTasa(tasa()) : '', { modo: 'decimal', nota: S.negocio.tasa ? `Guardada el ${fecha(S.negocio.tasa.fecha)}. Cada venta conserva la tasa con la que se hizo.` : 'Cada venta conserva la tasa con la que se hizo.' })}<button type="button" class="b" id="t-of">Traer la tasa oficial</button><p class="gris" id="t-res" role="status">Necesita internet. La consulta DolarApi, un servicio externo.</p>`,
    pie: h`<button class="b p" style="flex:1">Usar esta tasa</button>`,
    alPintar: (f) => {
      f.elements.tasa.oninput = () => (origen = 'manual');
      $('#t-of').onclick = async () => {
        const r = $('#t-res'); r.textContent = 'Consultando…';
        try { const j = await (await fetch('https://ve.dolarapi.com/v1/dolares/oficial', { signal: AbortSignal.timeout(9000) })).json(); if (!(j.promedio > 0)) throw 0; f.elements.tasa.value = L.verTasa(Math.round(j.promedio * 1e4)); origen = 'oficial'; r.textContent = `Tasa oficial del ${fecha(Date.parse(j.fechaActualizacion))}. Revísala antes de usarla.`; }
        catch { r.textContent = 'No se pudo consultar. Escríbela a mano.'; }
      };
    },
    alEnviar: async (d) => { const valor = L.leerTasa(d.tasa); if (!valor || valor < 10000) error('Escribe una tasa válida.'); await guardarNegocio({ tasa: { valor, fecha: Date.now(), origen } }); cerrar(); if (typeof despues === 'function') despues(); else avisar('Tasa actualizada'); },
  });
}

/* ajustes */
const PLANES = [
  ['Gratis', '$0', 'Inventario, ventas al detal y al mayor, pagos mixtos y copias de seguridad.'],
  ['Pro', '$10 al mes', 'Notas de entrega, ventas a crédito, costos con clave y ganancias.'],
  ['Premium', '$25 al mes', 'Varios negocios. Próximamente: asistente con IA y varios dispositivos.'],
];
const seccion = (t, d, c) => h`<section class="aj"><div><h2>${t}</h2><p class="sub">${d}</p></div><div class="pan">${c}</div></section>`;
function ajustes() {
  const n = S.negocio, f = n.fiscal;
  return h`<div class="cab"><h1>Ajustes</h1></div>
  ${seccion('Tu negocio', 'Aparece en tus notas de entrega. Si no tienes página web, tus clientes verán el enlace a tu WhatsApp.', h`<div class="lista"><div class="lin"><span>Nombre</span><b>${n.nombre}</b></div><div class="lin"><span>WhatsApp</span><span>${n.telefono || '—'}</span></div><div class="lin"><span>Página web</span><span>${n.web ? h`<a target="_blank" rel="noopener" href="${L.enlaceNegocio(n)}">${n.web.replace(/^https?:\/\//i, '')}</a>` : h`<button class="txt" data-a="editar-negocio" data-id="web">Añadir</button>`}</span></div><div class="lin"><span>Datos fiscales</span><span>${f?.rif || 'Sin registrar'}</span></div></div><button class="b" data-a="editar-negocio">Editar</button>`)}
  ${seccion('Cobros', 'Elige qué métodos aceptas. Las deudas siempre se guardan en dólares.', h`<div class="lista">${L.METODOS.map((m) => h`<label class="chk"><input type="checkbox" data-metodo="${m.id}" ${n.metodos.includes(m.id) && 'checked'}>${m.nombre}</label>`)}</div><label class="chk"><input type="checkbox" data-credito ${n.credito && 'checked'}>Permitir ventas a crédito</label>`)}
  ${seccion('Clave para los costos', 'Oculta costos y ganancias a quien use la app contigo. Protege la pantalla, pero no cifra los datos del dispositivo.', n.clave ? h`<p>Clave activada. ${S.abierto ? 'Ahora se ven los costos.' : 'Los costos están ocultos.'}</p><div class="fila"><button class="b" data-a="${S.abierto ? 'bloquear' : 'desbloquear'}">${S.abierto ? 'Ocultar costos' : 'Ver costos'}</button><button class="b" data-a="quitar-clave">Quitar clave</button></div>` : h`<button class="b" data-a="poner-clave">Crear clave</button>`)}
  ${seccion('Copia de seguridad', 'Todo vive en este dispositivo. Si se daña o borras los datos del navegador, solo podrás recuperarlo con una copia.', h`<p>${n.respaldo ? `Última copia: ${fecha(n.respaldo)}, ${hora(n.respaldo)}.` : 'Aún no has guardado ninguna.'}</p><div class="fila"><button class="b p" data-a="respaldar">Guardar copia</button><button class="b" data-a="restaurar">Recuperar una copia</button></div><p class="gris">Guárdala fuera del teléfono: en Google Drive o en tu correo. Incluye tus costos.</p>`)}
  ${seccion('Negocios', 'Cada uno tiene su inventario, sus ventas y sus clientes por separado.', h`<div class="lista">${S.negocios.map((x) => h`<div class="lin"><span>${x.nombre}</span>${x.id === n.id ? h`<span class="et ok">Abierto</span>` : h`<button class="txt" data-a="cambiar" data-id="${x.id}">Abrir</button>`}</div>`)}</div><button class="b" data-a="otro-negocio">Añadir otro negocio</button>`)}
  ${seccion('Plan', 'Crecea está en pruebas: todo lo que ya funciona está abierto y no se cobra nada.', h`<div class="plan">${PLANES.map(([a, p, d]) => h`<div><b>${a}</b><p>${p}</p><p class="gris">${d}</p></div>`)}</div>`)}
  ${instalar && seccion('Instalar', 'Ponla en tu pantalla de inicio y ábrela como cualquier otra app.', h`<button class="b" data-a="instalar">Instalar Crecea</button>`)}`;
}
function editarNegocio(foco) {
  const n = S.negocio, f = n.fiscal || {};
  dialogo({
    titulo: 'Tu negocio', cuerpo: h`<div class="campos">${campo('nombre', 'Nombre', n.nombre, { clase: 't' })}${campo('telefono', 'WhatsApp', n.telefono, { tipo: 'tel' })}${campo('web', 'Página web', n.web, { nota: 'Opcional', modo: 'url' })}</div><h3>Datos fiscales</h3><p class="gris">Déjalos vacíos si aún no tienes registro. Crecea emite notas de entrega, no facturas fiscales.</p><div class="campos">${campo('razon', 'Razón social', f.razon)}${campo('rif', 'RIF', f.rif)}${campo('direccion', 'Dirección fiscal', f.direccion, { clase: 't' })}</div>`, pie: h`<button class="b p" style="flex:1">Guardar</button>`,
    alPintar: (f) => foco && f.elements[foco].focus(),
    alEnviar: async (d) => {
      for (const k in d) d[k] = d[k].trim();
      if (!d.nombre) error('Escribe el nombre de tu negocio.');
      if (!L.webValida(d.web)) error('Revisa la dirección de tu página web.');
      await guardarNegocio({ nombre: d.nombre, telefono: d.telefono, web: d.web, fiscal: d.razon || d.rif || d.direccion ? { razon: d.razon, rif: d.rif, direccion: d.direccion } : null });
      cerrar(); avisar('Datos guardados');
    },
  });
}

/* clave */
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function huella(clave, sal) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 250000 }, k, 256)); }
const pedirClave = (titulo, boton, fn, negocio = S.negocio) => dialogo({
  titulo, cuerpo: campo('clave', 'Tu clave', '', { tipo: 'password', extra: h`autofocus` }), pie: h`<button class="b p" style="flex:1">${boton}</button>`,
  alEnviar: async (d) => { if ((await huella(d.clave, negocio.clave.sal)) !== negocio.clave.huella) error('La clave no es correcta.'); cerrar(); await fn(); },
});
// Lo que muestra o borra costos pasa por aquí.
// Las copias abarcan todos los negocios: hace falta la clave de cada uno que esté protegido.
function conPermiso(fn) {
  const faltan = S.negocios.filter((n) => n.clave && !(n.id === S.negocio.id && S.abierto));
  const seguir = () => { const n = faltan.shift(); return n ? pedirClave(`Clave de ${n.nombre}`, 'Continuar', seguir, n) : fn(); };
  return seguir();
}
let relojClave;
function bloquear() { clearTimeout(relojClave); S.abierto = false; pintar(); }
function abrirCostos() { S.abierto = true; clearTimeout(relojClave); relojClave = setTimeout(() => { if (dlg.open) cerrar(); bloquear(); }, 5 * 60e3); pintar(); }
const ponerClave = () => dialogo({
  titulo: 'Crear clave', cuerpo: h`${campo('clave', 'Clave nueva', '', { tipo: 'password', nota: 'Mínimo 4 números o letras.' })}${campo('otra', 'Repítela', '', { tipo: 'password' })}<p class="gris">Anótala en un lugar seguro: no hay forma de recuperarla.</p>`, pie: h`<button class="b p" style="flex:1">Activar clave</button>`,
  alEnviar: async (d) => { if (d.clave.length < 4) error('Usa al menos 4 números o letras.'); if (d.clave !== d.otra) error('Las dos claves no coinciden.'); const sal = uid(); await guardarNegocio({ clave: { sal, huella: await huella(d.clave, sal) } }); cerrar(); bloquear(); avisar('Clave activada'); },
});

/* copias */
async function respaldar() {
  const ahora = Date.now();
  await guardar(async (t) => { for (const n of S.negocios) t.pon('negocios', { ...(await t.dame('negocios', n.id)), respaldo: ahora }); });
  const datos = await db.leerTodo();
  descargar(`copia-crecea-${new Date(ahora - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'crecea', version: 1, fecha: ahora, datos }), 'application/json');
  avisar('Copia descargada');
}
function copiaValida(j) {
  const ent = Number.isInteger, tx = (x) => typeof x === 'string' && x, D = j?.datos;
  if (j?.app !== 'crecea' || j.version !== 1 || !db.ALMACENES.every((a) => Array.isArray(D?.[a]) && D[a].every((x) => tx(x?.id)) && new Set(D[a].map((x) => x.id)).size === D[a].length)) return false;
  const ns = new Set(D.negocios.map((n) => n.id)), de = (x) => ns.has(x.negocio_id);
  const alDia = (n) => D.ventas.every((v) => v.negocio_id !== n.id || (v.numero < n.sigVenta && (!v.nota || v.nota.numero < n.sigNota)));
  return ns.size > 0 && D.negocios.every(alDia) && D.negocios.every((n) => tx(n.nombre) && Array.isArray(n.metodos) && ent(n.sigVenta) && ent(n.sigNota) && (!n.tasa || ent(n.tasa.valor)))
    && D.productos.every((p) => de(p) && tx(p.nombre) && ent(p.detal) && ent(p.stock)) && D.clientes.every((c) => de(c) && tx(c.nombre)) && D.movimientos.every((m) => de(m) && ent(m.cant))
    && D.ventas.every((v) => de(v) && ent(v.total) && ent(v.fecha) && Array.isArray(v.lineas) && ent(v.numero) && v.lineas.every((l) => tx(l.nombre) && ent(l.cant) && ent(l.precio)) && Array.isArray(v.pagos) && v.pagos.every((p) => ent(p.usd) && ent(p.monto) && L.metodo(p.metodo)));
}
const restaurar = () => dialogo({
  titulo: 'Recuperar una copia', cuerpo: h`<p>${S.negocio ? 'La copia sustituye todo lo que hay ahora en este dispositivo, en todos tus negocios.' : 'Elige el archivo que guardaste desde Crecea.'}</p><label class="c">Archivo de la copia<input type="file" name="archivo" accept=".json,application/json"></label>`, pie: h`<button class="b ${S.negocio ? 'rojo' : 'p'}">${S.negocio ? 'Sustituir mis datos' : 'Recuperar'}</button>`,
  alEnviar: async (_, f) => {
    const a = f.elements.archivo.files[0]; if (!a) error('Elige el archivo de la copia.');
    let j; try { j = JSON.parse(await a.text()); } catch { error('Ese archivo no es una copia de Crecea.'); }
    if (!copiaValida(j)) error('Ese archivo no es una copia de Crecea o está dañado.');
    await db.transaccion(async (t) => { for (const x of db.ALMACENES) { t.vacia(x); t.pon(x, ...j.datos[x]); } });
    cambiarA(j.datos.negocios[0].id); canal?.postMessage('cambio'); cerrar(); location.hash = 'inicio'; await refrescar(); avisar(`Copia del ${fecha(j.fecha)} recuperada`);
  },
});
// Un texto que empiece por = + - @ Excel lo ejecutaría como fórmula.
const celda = (x) => { const s = String(x ?? ''); return `"${(/^[=+\-@\t]/.test(s) && typeof x === 'string' ? `'${s}` : s).replace(/"/g, '""')}"`; };
const csv = (filas) => '\ufeff' + filas.map((f) => f.map(celda).join(';')).join('\r\n');
const exportar = () => descargar('ventas-crecea.csv', csv([['Número', 'Fecha', 'Cliente', 'Productos', 'Total $', 'Pagado $', 'Debe $', 'Tasa', 'Estado', ...(verCostos() ? ['Ganancia $'] : [])], ...S.ventas.map((v) => [v.numero, `${fecha(v.fecha)} ${hora(v.fecha)}`, cliente(v.cliente_id)?.nombre || '', v.lineas.map((l) => `${l.cant} x ${l.nombre}`).join(', '), ...[v.total, L.pagado(v), L.saldo(v)].map((c) => ({ toString: () => L.paraCampo(c) })), v.tasa ? L.verTasa(v.tasa) : '', v.estado, ...(verCostos() ? [{ toString: () => L.paraCampo(L.resumen([v], 0, Infinity).ganancia) }] : [])])]), 'text/csv');

/* tienda de ejemplo */
async function demo() {
  const n = negocioNuevo({ nombre: 'Bodega La Ceiba', telefono: '', demo: true, credito: true, tasa: { valor: 9484638, fecha: Date.now(), origen: 'ejemplo' } });
  const prods = [['Café molido 500 g', 'Alimentos', 24, 480, 700, 620], ['Harina de maíz 1 kg', 'Alimentos', 60, 95, 140, 120], ['Chocolate de taza', 'Alimentos', 3, 210, 350, 300], ['Jabón de avena', 'Cuidado', 18, 120, 250, 190], ['Vela aromática', 'Hogar', 2, 300, 600, 480], ['Taza de peltre', 'Hogar', 14, 260, 500, 400], ['Bolso de tela', 'Accesorios', 0, 380, 800, 650], ['Miel de abeja 350 g', 'Alimentos', 11, 400, 650, 550]]
    .map(([nombre, categoria, stock, costo, detal, mayor]) => ({ id: uid(), negocio_id: n.id, nombre, categoria, codigo: '', stock, costo, detal, mayor, minimo: 3, creado: Date.now(), actualizado: Date.now() }));
  const cl = ['María Rivas', 'José Contreras'].map((nombre) => ({ id: uid(), negocio_id: n.id, nombre, telefono: '', creado: Date.now(), actualizado: Date.now() }));
  const V = []; let bolsa = prods.map((p) => ({ ...p, stock: 999 }));
  [[-6, [[0, 2], [1, 4]], 'pago_movil'], [-5, [[3, 3]], 'binance'], [-4, [[0, 1], [5, 2]], 'pago_movil'], [-4, [[7, 2]], 'efectivo_usd'], [-3, [[1, 10]], 'zinli'], [-2, [[4, 2], [3, 1]], 'pago_movil'], [-1, [[6, 1], [0, 2]], 'zelle', 0], [-1, [[2, 2]], 'efectivo_usd'], [0, [[0, 1], [7, 1]], 'pago_movil'], [0, [[5, 1], [1, 3]], 'binance', 1]].forEach(([d, ls, m, c], i) => {
    const t = d ? inicioDia(undefined, d) + (10 + (i % 7)) * 36e5 : Math.max(inicioDia(), Date.now() - (12 - i) * 6e5), lineas = ls.map(([k, cant]) => ({ producto_id: prods[k].id, cant, modo: 'detal' })), tot = ls.reduce((s, [k, q]) => s + prods[k].detal * q, 0), debe = i === 6 ? 800 : 0;
    const r = L.crearVenta({ negocio_id: n.id, numero: n.sigVenta++, tasa: n.tasa.valor, lineas, pagos: [{ metodo: m, monto: L.metodo(m).moneda === 'VES' ? L.usdABs(tot, n.tasa.valor) : tot - debe }], credito: !!debe, cliente_id: cl[c]?.id || null }, bolsa, { uid, ahora: t });
    V.push(r.venta); bolsa = bolsa.map((p) => r.productos.find((q) => q.id === p.id) || p);
  });
  await db.transaccion(async (t) => { t.pon('negocios', n); t.pon('productos', ...prods); t.pon('clientes', ...cl); t.pon('ventas', ...V); });
  cambiarA(n.id); location.hash = 'inicio'; await refrescar();
}
async function salirDemo() {
  await db.transaccion((t) => t.quitaNegocio(S.negocio.id));
  delete localStorage.crecea_negocio; canal?.postMessage('cambio'); location.hash = ''; await refrescar();
}

/* ---------- acciones ---------- */
let instalar = null;
const A = {
  cerrar, tasa: () => dialogoTasa(), cobrar, importar, exportar, demo, 'salir-demo': salirDemo, nota, abonar, anular, 'ver-venta': (id) => verVenta(id), 'ver-cliente': verCliente,
  producto: dialogoProducto, imprimir: () => print(), 'editar-negocio': editarNegocio, 'poner-clave': ponerClave, bloquear,
  desbloquear: () => pedirClave('Ver costos', 'Ver costos', abrirCostos), 'quitar-clave': () => pedirClave('Quitar clave', 'Quitar clave', async () => { S.abierto = false; await guardarNegocio({ clave: null }); avisar('Clave quitada'); }),
  respaldar: () => conPermiso(respaldar), restaurar: () => (S.negocio ? conPermiso(restaurar) : restaurar()),
  modo: (m) => { S.modo = m; pintar(); }, vaciar: () => { S.carro.clear(); pintarVenta(); },
  mas: (id) => { const p = S.productos.find((x) => x.id === id), n = S.carro.get(id) || 0; if (n < p.stock) S.carro.set(id, n + 1); pintarVenta(); if (!n && S.carro.size === 1) $('.flota')?.classList.add('llega'); const b = $(`[data-a=mas][data-id="${id}"]`); b?.focus({ preventScroll: true }); b?.previousElementSibling?.classList.add('salta'); },
  menos: (id) => { const n = S.carro.get(id) - 1; n > 0 ? S.carro.set(id, n) : S.carro.delete(id); pintarVenta(); ($(`[data-a=menos][data-id="${id}"]`) || $(`[data-a=mas][data-id="${id}"]`))?.focus({ preventScroll: true }); },
  tab: (t) => { S.tab = t; pintar(true); }, 'mas-ventas': () => { S.tope += 60; pintar(); }, 'ver-pocos': () => { S.filtro = 'pocos'; S.busca = ''; location.hash = 'inventario'; },
  cambiar: async (id) => { cambiarA(id); location.hash = 'inicio'; await refrescar(); },
  'otro-negocio': () => dialogo({ titulo: 'Añadir otro negocio', cuerpo: campo('nombre', 'Nombre del negocio'), pie: h`<button class="b p" style="flex:1">Crear negocio</button>`, alEnviar: async (d) => { if (!d.nombre.trim()) error('Escribe el nombre.'); await crearNegocio({ nombre: d.nombre.trim() }); cerrar(); } }),
  'borrar-producto': (id) => confirmar('¿Eliminar este producto?', 'Deja de aparecer en tu inventario. Las ventas que ya hiciste con él se conservan.', 'Eliminar', async () => { await guardar(async (t) => t.pon('productos', { ...(await t.dame('productos', id)), baja: Date.now(), actualizado: Date.now() })); S.carro.delete(id); pintar(); avisar('Producto eliminado'); }),
  plantilla: () => descargar('plantilla-crecea.csv', csv([['Nombre', 'Categoría', 'Cantidad', 'Costo', 'Detal', 'Mayor', 'Código', 'Mínimo'], ['Café molido 500 g', 'Alimentos', 24, '4,80', '7,00', '6,20', '', 3]]), 'text/csv'),
  instalar: async () => { instalar?.prompt(); await instalar?.userChoice; instalar = null; pintar(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; Promise.resolve(A[b.dataset.a](b.dataset.id)).catch((x) => { console.error(x); avisar('Algo falló. No se guardó el cambio.'); }); });
document.addEventListener('input', (e) => { if (e.target.matches('[data-busca]')) { S.busca = e.target.value; $('#lista').innerHTML = vista() === 'vender' ? listaVender() : listaInv(); } });
document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if ('filtro' in d) { S.filtro = e.target.value; $('#lista').innerHTML = listaInv(); }
  if ('periodo' in d) { S.periodo = e.target.value; S.tope = 60; pintar(); }
  if ('credito' in d) guardarNegocio({ credito: e.target.checked });
  if ('metodo' in d) { const m = new Set(S.negocio.metodos); e.target.checked ? m.add(d.metodo) : m.delete(d.metodo); if (!m.size) { e.target.checked = true; return avisar('Deja al menos un método de pago.'); } guardarNegocio({ metodos: [...m] }); }
});
addEventListener('hashchange', () => { S.busca = ''; if (vista() !== 'inventario') S.filtro = 'todos'; if (dlg.open) cerrar(); pintar(); scrollTo(0, 0); });
canal?.addEventListener('message', () => { if (!dlg.open) refrescar(); else dlg.addEventListener('close', refrescar, { once: true }); });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar = e; if (S.negocio && vista() === 'ajustes') pintar(); });

if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => {
    const ofrecer = (w) => w && habia && avisar('Hay una versión nueva', 'Actualizar', () => w.postMessage('actualizar'));
    ofrecer(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => w.state === 'installed' && ofrecer(w)); });
  }).catch(console.error);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!habia) return; if (S.carro.size || dlg.open) avisar('Crecea se actualizó', 'Recargar', () => location.reload()); else location.reload(); });
}
try { await db.abrir(); await refrescar(); } catch (x) { console.error(x); raiz.innerHTML = h`<main><h1>No se pudieron abrir tus datos</h1><p class="sub">Cierra las otras pestañas de Crecea y vuelve a intentarlo. En modo incógnito la app puede no funcionar.</p></main>`; }
