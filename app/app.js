import * as L from './logica.js';
import * as db from './db.js';
import { hayNube, hayIA, hayCorreos, hayAsistentes, CONFIG } from './config.js';
import { aplicar, cuadrar, vincular, repetidos, heredar, crearSincro } from './sincro.js';
import { valido } from './fusion.js';
import { encoger, leerArchivos, tablasDeArchivo } from './importa.js';
import * as H from './historial.js';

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
// Crear el formato en cada llamada es lento con miles de ventas.
const FF = new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'short', year: 'numeric' }), FH = new Intl.DateTimeFormat('es-VE', { hour: 'numeric', minute: '2-digit' });
const fecha = (t) => FF.format(t);
const hora = (t) => FH.format(t);
const cuando = (v) => (v.anotada ? fecha(v.fecha) : `${fecha(v.fecha)}, ${hora(v.fecha)}`);
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const { plano } = L;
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
const S = { actual: localStorage.crecea_negocio, negocios: [], negocio: null, productos: [], clientes: [], ventas: [], modo: 'detal', carro: new Map(), abierto: false, tab: 'ventas', ver: null, est: 'semana', ref: Date.now(), barra: null, cuenta: null, nube: '', faltan: 0, buscando: false, acceso: 'crear', busca: '', filtro: 'todos', tope: 60 };
const VISTAS = ['inicio', 'vender', 'inventario', 'ventas', 'ajustes'];
const vista = () => (VISTAS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio');
const verCostos = () => !S.negocio.clave || S.abierto;
const tasa = () => S.negocio.tasa?.valor || null;
// La tasa del BCV se consulta sola. Se queda en este dispositivo: no toca el negocio guardado ni viaja a la cuenta.
let oficial = null, vista_ = 0; try { oficial = JSON.parse(localStorage.crecea_bcv || 'null'); } catch {}
const conTasa = (n) => ({ ...n, tasa: L.tasaVigente(n, oficial, inicioDia()) });
async function tasaSola() {
  if (!S.negocio || S.negocio.demo || S.negocio.tasaAuto === false || !navigator.onLine || document.hidden || dlg.open || Date.now() - vista_ < 18e5) return;
  vista_ = Date.now();
  try {
    const x = await L.tasaOficial(ymd(Date.now())); if (!x) return; if (dlg.open) return void (vista_ = 0);
    const igual = oficial?.valor === x.valor && oficial.fecha >= inicioDia(); oficial = { valor: x.valor, fecha: Date.now(), origen: 'oficial' }; try { localStorage.crecea_bcv = JSON.stringify(oficial); } catch {} if (!igual) await repintar();
  } catch { vista_ = Date.now() - 15e5; }
}
const cliente = (id) => S.clientes.find((c) => c.id === id);
const enBs = (c, t = tasa()) => (t ? L.bs(L.usdABs(c, t)) : '');
// Al anotar ventas de otro día valen la fecha y la tasa de ese día.
const tasaV = () => (S.dia ? S.dia.tasa : tasa()), enBsV = (c) => enBs(c, tasaV());
const metodos = () => L.METODOS.filter((m) => S.negocio.metodos.includes(m.id));
const canal = 'BroadcastChannel' in window ? new BroadcastChannel('crecea') : null;

// Las fotos se guardan como texto y se muestran con una dirección corta que solo cambia si cambia la foto.
const fotos = new Map();
function ponFotos(fs) {
  const quedan = new Set();
  for (const f of fs) {
    if (!f.datos) continue;
    quedan.add(f.id); const v = fotos.get(f.id); if (v?.datos === f.datos) continue;
    if (v) URL.revokeObjectURL(v.url);
    const [cab, b] = f.datos.split(','), crudo = atob(b), u = new Uint8Array(crudo.length); for (let i = 0; i < u.length; i++) u[i] = crudo.charCodeAt(i);
    fotos.set(f.id, { datos: f.datos, url: URL.createObjectURL(new Blob([u], { type: cab.slice(5, cab.indexOf(';')) })) });
  }
  for (const [id, v] of fotos) if (!quedan.has(id)) { URL.revokeObjectURL(v.url); fotos.delete(id); }
}
const foto = (p) => { const f = fotos.get(p.id); return f ? h`<img class="fo" src="${f.url}" alt="" decoding="async">` : h`<span class="fo sin" aria-hidden="true">${[...p.nombre.trim()][0]?.toUpperCase()}</span>`; };

async function cargar() {
  S.cuenta = (await db.meta('cuenta')) || null;
  const todos = (await db.leer('negocios')).filter((n) => !n.baja); S.repetidos = todos.length > 1 ? await repetidos(todos, (x) => plano(x).trim()) : {};
  S.negocios = todos.filter((n) => !S.repetidos[n.id]);
  if (S.repetidos[S.actual]) cambiarA(S.repetidos[S.actual]);
  // Cada pestaña conserva su negocio; si desaparece, no hereda carrito ni permisos.
  S.negocio = S.negocios.find((n) => n.id === S.actual) || S.negocios[0] || null;
  if (S.negocio?.id !== S.actual) { S.actual = S.negocio?.id; S.carro.clear(); S.dia = null; S.abierto = false; }
  if (!S.negocio) return;
  S.negocio = conTasa(S.negocio); const id = S.negocio.id;
  let fs; [S.productos, S.clientes, S.ventas, fs] = await Promise.all(['productos', 'clientes', 'ventas', 'fotos'].map((a) => db.leer(a, id)));
  ponFotos(fs);
  S.productos = S.productos.filter((p) => !p.baja).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  S.clientes.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  S.quitadas = new Set(S.ventas.filter((v) => v.baja).map((v) => v.id)); S.ventas = S.ventas.filter((v) => !v.baja).sort((a, b) => b.fecha - a.fecha || b.numero - a.numero);
}
async function refrescar() { await cargar(); pintar(); }
async function guardar(fn) { const r = await db.transaccion(fn); canal?.postMessage('cambio'); sincro?.subir(); await refrescar(); return r; }
// Relee el negocio dentro de la transacción para no pisar numeraciones.
const guardarNegocio = (cambio) => guardar(async (t) => { const n = await t.dame('negocios', S.negocio.id); t.pon('negocios', { ...n, ...cambio, actualizado: Date.now() }); });
const negocioNuevo = (d) => ({ id: uid(), nombre: '', telefono: '', web: '', logo: '', fiscal: null, metodos: L.METODOS.map((m) => m.id), credito: false, clave: null, tasa: null, sigVenta: 1, sigNota: 1, creado: Date.now(), actualizado: Date.now(), ...d });

/* ---------- diálogo ---------- */
// alEnviar(datos, formulario) puede lanzar un error: se muestra y el diálogo sigue abierto.
function dialogo({ titulo, cuerpo, pie, alEnviar, alPintar }) {
  dlg.innerHTML = h`<form class="dc" novalidate><header><h2 id="d-titulo" tabindex="-1" style="outline:0">${titulo}</h2><button type="button" class="x no-imp" data-a="cerrar" aria-label="Cerrar">×</button></header>${cuerpo}<p class="err" role="alert"></p>${pie && h`<footer class="no-imp">${pie}</footer>`}</form>`;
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
  if (!dlg.open) dlg.showModal(); else $('#d-titulo').focus({ preventScroll: true });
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
const logo = (n = S.negocio) => n.logo && h`<img class="logo" src="${n.logo}" alt="">`;
const textoNube = () => (!S.cuenta ? 'Tus datos están en este dispositivo.' : S.nube === 'sesion' ? 'Vuelve a entrar para guardar en tu cuenta.' : !navigator.onLine ? `Sin internet.${S.faltan ? ` ${plural(S.faltan, 'cambio', 'cambios')} por subir.` : ''}` : S.nube === 'bien' ? 'Guardado en tu cuenta.' : S.nube === 'error' ? 'No se pudo guardar en tu cuenta. Se reintentará solo.' : 'Guardando en tu cuenta…');
function pintar(animar) {
  if (!S.negocio) { ultima = ''; return bienvenida(); }
  const v = vista(), clave = `${S.negocio.id}/${v}`, nueva = animar === true || clave !== ultima;
  ultima = clave;
  document.title = `${v[0].toUpperCase()}${v.slice(1)} · Crecea`;
  if (!$('.app')) raiz.innerHTML = h`<div class="app"><aside class="lado"><div class="marca">${LOGO}Crecea</div><div class="neg"></div>
    <nav class="nav" aria-label="Secciones"><i class="luz" aria-hidden="true"></i>${VISTAS.map((x) => h`<a href="#${x}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[x]}"/></svg>${x[0].toUpperCase() + x.slice(1)}</a>`)}</nav>
    <div class="pie"></div></aside><main id="main"></main></div>`;
  $('.neg').innerHTML = h`${logo()}<span>${S.negocio.nombre}</span>${S.cuenta && h`<i class="pt e-${S.nube}" title="${textoNube()}"></i>`}`;
  $('.nav').style.setProperty('--n', VISTAS.indexOf(v));
  document.querySelectorAll('.nav a').forEach((a) => (a.hash === `#${v}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('.pie').innerHTML = h`${S.negocio.clave && h`<button class="txt" data-a="${S.abierto ? 'bloquear' : 'desbloquear'}">${S.abierto ? 'Ocultar costos' : 'Ver costos'}</button>`}<span class="nube e-${S.nube}">${textoNube()}</span>`;
  const m = $('#main');
  m.className = v === 'vender' && S.carro.size ? 'con-carro' : '';
  m.innerHTML = h`${S.negocio.demo && h`<div class="nota-ojo"><span>Estás viendo una tienda de ejemplo.</span><button class="txt" data-a="salir-demo">Empezar con mi negocio</button></div>`}${{ inicio, vender, inventario, ventas, ajustes }[v]()}`;
  if (nueva) entrada(m);
  centraDia();
}

/* ---------- movimiento ---------- */
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
// Solo pone el orden de entrada; el CSS anima. Sin animación, todo queda visible.
function entrada(m) {
  if (quieto.matches || document.hidden) return;
  m.classList.add('entra');
  m.querySelectorAll('h1').forEach(palabras);
  m.querySelectorAll('.cab .sub, .cab .fila, .nota-ojo, .nota-cta, .barra, .chips, .pan, .aj > div:first-child').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9)));
  m.querySelectorAll('.tj').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 11)));
  m.querySelectorAll('.pan').forEach((p) => p.querySelectorAll('.lin, .pv, tbody tr, .chk').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9))));
  m.querySelectorAll('[data-cuenta]').forEach(contar);
}
const animaGraf = () => { if (quieto.matches) return; const g = $('.graf'); g?.classList.add('nace'); if (g) contar($('.gran', g)); };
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

const marco = (dentro) => {
  document.title = 'Crecea';
  raiz.innerHTML = h`<div class="bien"><div class="c1"><div class="marca" style="padding:0">${LOGO}Crecea</div>${dentro}</div><div class="c2">${LOGO}</div></div>`;
  if (!quieto.matches) { const c = $('.c1'); c.classList.add('entra'); palabras($('h1', c)); c.querySelectorAll('.marca, .sub, label, .b, .fila, .gris').forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9))); }
};
// Un formulario suelto (fuera de un diálogo) con los mismos avisos de error.
function formulario(id, alEnviar) {
  const f = $(id); let ocupado = false;
  f.onsubmit = async (e) => {
    e.preventDefault(); if (ocupado) return; ocupado = true; f.classList.add('espera'); $('.err', f).textContent = '';
    try { await alEnviar(Object.fromEntries(new FormData(f)), f); }
    catch (x) { if (!(x instanceof L.ErrorVenta)) console.error(x); if ($('.err', f)) $('.err', f).textContent = x instanceof L.ErrorVenta ? x.message : 'Algo falló. Inténtalo otra vez.'; }
    ocupado = false; f.classList.remove('espera');
  };
  return f;
}
const campoLogo = (actual) => h`<div class="foto-ed"><label class="foto-el"><span data-vista>${actual ? h`<img src="${actual}" alt="">` : h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>`}</span><input type="file" name="archivo" accept="image/*" class="sr"></label><div><b>Logo</b><small class="gris" data-nota>Opcional. Sale en tus notas de entrega.</small><button type="button" class="txt" data-quitar ${!actual && 'hidden'}>Quitar</button></div></div>`;
// Conecta un campo de imagen. Devuelve { valor }: undefined si no se tocó, '' si se quitó.
function usaImagen(f, leer, vacio) {
  const r = { valor: undefined }, v = $('[data-vista]', f), q = $('[data-quitar]', f);
  f.elements.archivo.onchange = async () => {
    const a = f.elements.archivo.files[0]; if (!a) return; $('.err', f).textContent = '';
    try { r.valor = await leer(a); v.innerHTML = h`<img src="${r.valor}" alt="">`; q.hidden = false; } catch (x) { $('.err', f).textContent = x.message; }
    f.elements.archivo.value = '';
  };
  q.onclick = () => { r.valor = ''; v.innerHTML = vacio; q.hidden = true; };
  return r;
}
const MAS = h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>`;
const leerLogo = (a) => encoger(a, 256, { calidad: 0.86 });

function bienvenida() {
  if (S.cuenta && S.nube !== 'sesion' && S.buscando) {
    return marco(h`<h1>Buscando tu negocio</h1><p class="sub">${navigator.onLine ? 'Estamos trayendo tus datos a este dispositivo.' : 'No hay internet. Conéctate para traer tus datos a este dispositivo.'}</p><div class="saltos" aria-hidden="true"><i></i><i></i><i></i></div><div class="fila"><button class="txt" data-a="salir">Usar otra cuenta</button></div>`);
  }
  if (hayNube() && (!S.cuenta || S.nube === 'sesion') && !S.sinCuenta) return pantallaAcceso();
  marco(h`<h1>${S.cuenta ? 'Cuéntanos de tu negocio' : 'Empecemos por tu negocio'}</h1>
    <form id="alta" class="alta" novalidate>${campo('nombre', '¿Cómo se llama tu negocio?', '', { extra: h`maxlength="60"` })}${campoLogo()}${campo('telefono', 'WhatsApp', '', { tipo: 'tel', nota: 'Opcional. Sale en tus notas de entrega.' })}${campo('web', 'Página web', '', { modo: 'url', nota: 'Opcional. Tus clientes la verán en cada nota de entrega.' })}
    <p class="err" role="alert"></p><button class="b p">Crear mi negocio</button></form>
    <div class="fila" style="gap:6px 22px">${S.cuenta ? h`<button class="txt" data-a="salir">Usar otra cuenta</button>` : h`${hayNube() && h`<button class="txt" data-a="con-cuenta">Crear una cuenta</button>`}<button class="txt" data-a="demo">Probar con una tienda de ejemplo</button>`}<button class="txt" data-a="restaurar">Recuperar una copia</button></div>
    <p class="gris">${S.cuenta ? `Entraste como ${S.cuenta.correo}.` : 'Tus datos se guardan solo en este dispositivo. Haz copias de seguridad para no perderlos.'}</p>`);
  const im = usaImagen($('#alta'), leerLogo, MAS);
  formulario('#alta', async (d) => {
    if (!d.nombre.trim()) error('Escribe el nombre de tu negocio.');
    if (!L.webValida(d.web.trim())) error('Revisa la dirección de tu página web.');
    await crearNegocio({ nombre: d.nombre.trim(), telefono: d.telefono.trim(), web: d.web.trim(), logo: im.valor || '' });
  });
}
const camposAcceso = (crear, correo = '') => h`<label class="c">Correo<input name="correo" type="email" value="${correo}" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false"></label><label class="c">Contraseña<input name="clave" type="password" autocomplete="${crear ? 'new-password' : 'current-password'}">${crear && h`<small>Mínimo 8 letras o números.${!hayCorreos() && ' Anótala: por ahora no se puede recuperar.'}</small>`}</label>`;
function pantallaAcceso() {
  const crear = S.acceso === 'crear' && !S.cuenta;
  marco(h`<h1>${crear ? 'Tu negocio, en todos tus dispositivos' : 'Entra a tu cuenta'}</h1><p class="sub">${crear ? 'Crea tu cuenta y vende desde el teléfono o la computadora con el mismo inventario.' : 'Tu inventario y tus ventas aparecerán aquí.'}</p>
    <form id="acceso" class="alta" novalidate>${camposAcceso(crear, S.cuenta?.correo)}<p class="err" role="alert"></p><button class="b p">${crear ? 'Crear mi cuenta' : 'Entrar'}</button></form>
    <div class="fila" style="gap:6px 22px">${crear ? h`<button class="txt" data-a="acceso" data-id="entrar">Ya tengo cuenta</button><button class="txt" data-a="demo">Probar con una tienda de ejemplo</button><button class="txt" data-a="sin-cuenta">Seguir sin cuenta</button>` : h`${!S.cuenta && h`<button class="txt" data-a="acceso" data-id="crear">Crear una cuenta</button>`}${hayCorreos() && h`<button class="txt" data-a="olvido">Olvidé mi contraseña</button>`}`}</div>`);
  formulario('#acceso', (d) => acceder(d, crear));
}
/* cuenta */
let sincro = null, soltar = null, intento = 0, abierta = false;
const usarNube = () => import('./nube.js');
const sinVerificar = Symbol(); // la cuenta existe, pero su correo está sin verificar
async function conNube(fn) { const n = await usarNube().catch(() => error('No hay internet. Conéctate para continuar.')); try { return await fn(n); } catch (x) { if (x instanceof L.ErrorVenta) throw x; if (x?.code === 'email_not_confirmed') return sinVerificar; const m = n.mensaje(x); if (!m) console.error(x); error(m || 'No se pudo conectar con tu cuenta. Inténtalo otra vez.'); } }
async function acceder({ correo, clave }, crear) {
  correo = correo.trim();
  if (!/^\S+@\S+\.\S+$/.test(correo)) error('Revisa el correo.');
  if (crear ? clave.length < 8 : !clave) error(crear ? 'Usa una contraseña de al menos 8 letras o números.' : 'Escribe tu contraseña.');
  await iniciar((n) => (crear ? n.registrar(correo, clave) : n.entrar(correo, clave)), crear, async (u) => {
    if (u === sinVerificar) await conNube((n) => n.reenviar(correo, 'signup')).catch((x) => { if (!/Espera un minuto/.test(x.message)) throw x; });
    dialogoCodigo(correo);
  });
}
// Termina de entrar con el usuario que devuelva `fn`. `falta` se llama si antes hay que verificar el correo.
async function iniciar(fn, nueva, falta) {
  desconectar(); // nada de la sesión anterior puede seguir en marcha con la nueva
  try {
    const u = await conNube(fn);
    if (u === sinVerificar || u.pendiente) { conectar(); return await falta(u); }
    if (S.cuenta && S.cuenta.uid !== u.uid) { await conNube((n) => n.salir()); error(`En este dispositivo hay datos de ${S.cuenta.correo}. Entra con esa cuenta o cierra su sesión primero.`); }
    if (!S.cuenta && !(await vincular(u, nueva))) { canal?.postMessage('cuenta'); location.reload(); return; }
    S.nube = ''; S.buscando = S.recien = !nueva; S.sinCuenta = false;
    canal?.postMessage('cuenta'); if (dlg.open) cerrar(); await refrescar();
  } catch (x) { conectar(); throw x; }
  conectar(); avisar(nueva ? 'Cuenta creada' : 'Entraste a tu cuenta');
}
const campoCodigo = h`<label class="c">Código<input name="codigo" class="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="········"><small>Llega en un minuto. Mira también en correo no deseado.</small></label>`;
const leerCodigo = (t) => { const c = t.replace(/\D/g, ''); return c.length === 8 ? c : error('El código tiene 8 números.'); };
// Botón «Enviar otro código», con espera de un minuto entre envíos.
function usaReenvio(f, correo, tipo) {
  const b = $('[data-reenviar]', f); let quedan = 60, reloj;
  const contarAtras = () => { b.disabled = quedan > 0; b.textContent = quedan > 0 ? `Enviar otro código en ${quedan} s` : 'Enviar otro código'; if (quedan-- <= 0 || !f.isConnected) clearInterval(reloj); };
  const empezar = () => { quedan = 60; clearInterval(reloj); reloj = setInterval(contarAtras, 1000); contarAtras(); };
  b.onclick = async () => { b.disabled = true; $('.err', f).textContent = ''; try { await conNube((n) => n.reenviar(correo, tipo)); avisar('Te enviamos otro código'); } catch (x) { $('.err', f).textContent = x.message; } empezar(); };
  empezar();
}
const dialogoCodigo = (correo) => dialogo({
  titulo: 'Verifica tu correo', cuerpo: h`<p>Escribe el código que enviamos a <b>${correo}</b>.</p>${campoCodigo}<button type="button" class="txt" data-reenviar></button>`, pie: h`<button class="b p" style="flex:1">Verificar</button>`,
  alPintar: (f) => { usaReenvio(f, correo, 'signup'); f.elements.codigo.focus(); },
  alEnviar: async (d) => { const c = leerCodigo(d.codigo); await iniciar((n) => n.verificar(correo, c, 'signup'), true, () => error('No se pudo verificar. Pide otro código.')); },
});
function desconectar() { intento++; abierta = false; sincro?.parar(); sincro = null; soltar?.(); soltar = null; }
// Una sola pestaña sincroniza; las demás se enteran por el canal.
function conectar() {
  if (!S.cuenta || !hayNube() || abierta) return;
  abierta = true; const mio = ++intento, vale = () => mio === intento;
  const abrir = async () => {
    const nube = await usarNube(), u = await nube.sesion();
    if (!S.cuenta || !vale()) return;
    if (u?.uid !== S.cuenta.uid) return alEstado('sesion', 0);
    sincro = crearSincro({ nube, uid: u.uid, alEstado, alGrande: () => avisar('Un registro es demasiado grande y se queda solo en este dispositivo.'), alCambiar: async (primera) => { if (primera) { await elegirNegocio(S.recien); S.buscando = S.recien = false; canal?.postMessage('cambio'); await repintar(); } else repintarPronto(); } });
  };
  const turno = () => new Promise((ok) => { if (!vale()) return ok(); soltar = ok; abrir().catch((x) => { if (!vale()) return; console.error(x); alEstado('error', 0); setTimeout(() => vale() && reconectar(), 45e3); }); });
  if (navigator.locks) navigator.locks.request('crecea-sincro', turno); else turno();
}
// Tras bajar la cuenta se abre el negocio que tiene los datos, no uno vacío que ya estuviera en este equipo.
async function elegirNegocio(recienEntrado) {
  await cargar(); if (Object.keys(S.repetidos).length) await heredar(S.repetidos);
  if (!recienEntrado || S.productos.length || S.ventas.length) return;
  for (const n of S.negocios) if (n.id !== S.actual && ((await db.leer('productos', n.id)).length || (await db.leer('ventas', n.id)).length)) return cambiarA(n.id);
}
const reconectar = () => { desconectar(); conectar(); };
function alEstado(e, faltan) {
  const antes = S.nube; S.nube = e; S.faltan = faltan; canal?.postMessage({ nube: e, faltan });
  verNube(); if (e === 'sesion' && antes !== e && !dlg.open) pintar();
}
function verNube() { const t = textoNube(); for (const x of document.querySelectorAll('.nube, .pt')) { x.className = `${x.classList[0]} e-${S.nube}`; if (x.classList[0] === 'pt') x.title = t; else x.textContent = t; } }
async function salirCuenta() {
  const faltan = await db.porSubir();
  confirmar('¿Cerrar sesión?', faltan ? `Hay ${plural(faltan, 'cambio', 'cambios')} sin subir a tu cuenta. Si cierras sesión ahora, se pierden. Conéctate a internet y espera a que diga «Guardado en tu cuenta».` : 'Tus datos quedan guardados en tu cuenta y se borran de este dispositivo.', faltan ? 'Cerrar y perder cambios' : 'Cerrar sesión', async () => {
    desconectar(); await usarNube().then((n) => n.salir()).catch(console.error);
    await db.transaccion(async (t) => t.vaciaTodo()); delete localStorage.crecea_negocio;
    for (const k of Object.keys(localStorage)) if (k.startsWith('crecea_sesion')) delete localStorage[k]; // aunque el servidor no responda
    canal?.postMessage('cuenta'); location.hash = ''; location.reload();
  });
}
const cambiarClave = () => dialogo({
  titulo: 'Cambiar la contraseña', cuerpo: h`<label class="c">Contraseña nueva<input name="clave" type="password" autocomplete="new-password"><small>Mínimo 8 letras o números.</small></label><label class="c">Repítela<input name="otra" type="password" autocomplete="new-password"></label>`, pie: h`<button class="b p" style="flex:1">Guardar contraseña</button>`,
  alEnviar: async (d) => { if (d.clave.length < 8) error('Usa al menos 8 letras o números.'); if (d.clave !== d.otra) error('Las dos contraseñas no coinciden.'); await conNube((n) => n.cambiarClave(d.clave)); cerrar(); avisar('Contraseña cambiada'); },
});
const olvido = () => dialogo({
  titulo: 'Recuperar tu contraseña', cuerpo: h`<p>Te enviamos un código para crear una nueva.</p><label class="c">Correo<input name="correo" type="email" value="${$('dialog form')?.elements.correo?.value || $('#acceso')?.elements.correo.value || S.cuenta?.correo}" autocomplete="email" inputmode="email" autocapitalize="off"></label>`, pie: h`<button class="b p" style="flex:1">Enviar código</button>`,
  alEnviar: async (d) => { const correo = d.correo.trim(); if (!/^\S+@\S+\.\S+$/.test(correo)) error('Revisa el correo.'); await conNube((n) => n.reenviar(correo, 'recovery')); dialogoNuevaClave(correo); },
});
const dialogoNuevaClave = (correo) => dialogo({
  titulo: 'Crea una contraseña nueva', cuerpo: h`<p>Si hay una cuenta con <b>${correo}</b>, el código ya va en camino.</p>${campoCodigo}<label class="c">Contraseña nueva<input name="clave" type="password" autocomplete="new-password"><small>Mínimo 8 letras o números.</small></label><button type="button" class="txt" data-reenviar></button>`, pie: h`<button class="b p" style="flex:1">Guardar y entrar</button>`,
  alPintar: (f) => { usaReenvio(f, correo, 'recovery'); f.elements.codigo.focus(); },
  alEnviar: async (d) => {
    const c = leerCodigo(d.codigo); if (d.clave.length < 8) error('Usa al menos 8 letras o números.');
    await iniciar((n) => n.cambiarConCodigo(correo, c, d.clave), false, () => error('No se pudo verificar. Pide otro código.'));
    avisar('Contraseña cambiada');
  },
});
const dialogoCuenta = (modo = 'crear') => { const crear = modo === 'crear' && !S.cuenta; dialogo({
  titulo: crear ? 'Crear tu cuenta' : 'Entrar a tu cuenta', cuerpo: h`<p>${S.cuenta ? 'Escribe tu contraseña para seguir guardando en tu cuenta.' : `${S.negocio.demo ? 'La tienda de ejemplo se cerrará.' : `Lo que ya tienes en ${S.negocio.nombre} se añade a tu cuenta.`}`}</p>${camposAcceso(crear, S.cuenta?.correo)}<div class="fila" style="gap:6px 22px">${!S.cuenta && h`<button type="button" class="txt" data-a="cuenta" data-id="${crear ? 'entrar' : 'crear'}">${crear ? 'Ya tengo cuenta' : 'Crear una cuenta'}</button>`}${!crear && hayCorreos() && h`<button type="button" class="txt" data-a="olvido">Olvidé mi contraseña</button>`}</div>`,
  pie: h`<button class="b p" style="flex:1">${crear ? 'Crear mi cuenta' : 'Entrar'}</button>`, alEnviar: (d) => acceder(d, crear),
}); };
// Llegaron cambios de otro dispositivo: no se interrumpe un diálogo ni lo que se está escribiendo.
let pendiente = false, relojPinta;
// Una importación grande llega en muchos lotes: se repinta una vez por tanda, no una por lote.
const repintarPronto = () => { relojPinta ??= setTimeout(async () => { relojPinta = null; canal?.postMessage('cambio'); await repintar(); }, 700); };
async function repintar() {
  if (dlg.open) { if (!pendiente) { pendiente = true; dlg.addEventListener('close', () => { pendiente = false; repintar(); }, { once: true }); } return; }
  const habia = S.negocio?.id; await cargar();
  if (S.negocio && habia === S.negocio.id && $('#main')?.contains(document.activeElement) && document.activeElement.matches('input')) { if ($('#lista')) { $('#lista').innerHTML = listaDe(); centraDia(); } return; }
  if (!S.negocio && $('#alta')) return;
  pintar();
}
async function crearNegocio(d) {
  const n = negocioNuevo(d);
  await db.transaccion(async (t) => t.pon('negocios', n));
  canal?.postMessage('cambio'); sincro?.subir(); cambiarA(n.id); navigator.storage?.persist?.();
  location.hash = 'inicio'; await refrescar();
}
function cambiarA(id) { localStorage.crecea_negocio = S.actual = id; S.cat = ''; S.barra = null; S.carro.clear(); S.dia = null; S.abierto = false; S.busca = ''; }

function inicio() {
  const hoy = L.resumen(S.ventas, inicioDia(), inicioDia(undefined, 1)), ayer = L.resumen(S.ventas, inicioDia(undefined, -1), inicioDia());
  const dias = [...Array(7)].map((_, i) => { const d = i - 6, a = inicioDia(undefined, d); return { a, v: L.resumen(S.ventas, a, inicioDia(undefined, d + 1)).vendido }; });
  const max = Math.max(...dias.map((d) => d.v), 1);
  const ya = new Date(), mes = L.resumen(S.ventas, new Date(ya.getFullYear(), ya.getMonth(), 1).getTime(), Infinity);
  const pocos = S.productos.filter(L.poco).sort((a, b) => a.stock - b.stock), deudas = porCobrar(), top = L.masVendidos(S.ventas, inicioDia(undefined, -29)).slice(0, 5);
  const respaldo = S.negocio.respaldo, toca = !S.negocio.demo && !S.cuenta && S.ventas.length > 0 && (!respaldo || Date.now() - respaldo > 7 * DIA);
  return h`<div class="cab"><div><h1>${S.negocio.nombre}</h1><p class="sub">${new Date().toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><div class="fila">${botonTasa()}<a class="b p" href="#vender">Vender</a></div></div>
  ${S.nube === 'sesion' && h`<div class="nota-ojo"><span>Tu sesión se cerró. Lo que hagas se guarda aquí, pero no llega a tus otros dispositivos.</span><button class="txt" data-a="cuenta" data-id="entrar">Volver a entrar</button></div>`}${hayNube() && !S.cuenta && !S.negocio.demo && h`<div class="nota-cta"><span>Crea tu cuenta y usa este inventario en el teléfono y en la computadora.</span><button class="b p" data-a="cuenta">Crear cuenta</button></div>`}
  ${toca && h`<div class="nota-ojo"><span>${respaldo ? `Tu última copia es del ${fecha(respaldo)}.` : 'Aún no tienes una copia de seguridad.'} Si pierdes el teléfono, pierdes los datos.</span><button class="txt" data-a="respaldar">Guardar copia</button></div>`}
  ${!S.productos.length && h`<section class="pan" style="margin-bottom:16px"><h2>Añade tu primer producto</h2><p class="sub">Con el nombre, el precio y la cantidad ya puedes vender.</p><div class="fila" style="margin-top:16px"><button class="b p" data-a="producto">Añadir producto</button><button class="b" data-a="importar">Subir mi inventario</button></div></section>`}
  <div class="dos"><div><section class="pan hoy"><div><h2>Vendido hoy</h2><p class="gran" data-cuenta="${hoy.vendido}">${L.usd(hoy.vendido)}</p><p>${enBs(hoy.vendido)}</p><p class="gris">${plural(hoy.ventas, 'venta', 'ventas')} · ayer ${L.usd(ayer.vendido)}</p></div>
    <div class="barras" role="img" aria-label="Ventas de los últimos 7 días: ${dias.map((d) => L.usd(d.v)).join(', ')}">${dias.map((d, i) => h`<div class="${i === 6 && 'h'}" title="${fecha(d.a)}: ${L.usd(d.v)}"><i style="height:${Math.round((d.v / max) * 100)}%;--i:${i}"></i>${i === 6 ? 'Hoy' : new Date(d.a).toLocaleDateString('es-VE', { weekday: 'short' }).replace('.', '')}</div>`)}</div></section>
  <section class="pan"><header><h2>Se están acabando</h2>${pocos.length > 5 && h`<button class="txt" data-a="ver-pocos">Ver los ${pocos.length}</button>`}</header>${pocos.length ? pocos.slice(0, 5).map((p) => h`<div class="lin"><span class="con-f">${foto(p)}${p.nombre}</span>${etStock(p)}</div>`) : h`<p class="nada">Nada por reponer.</p>`}</section>
  <section class="pan"><header><h2>Lo más vendido en 30 días</h2></header>${top.length ? top.map(linTop) : h`<p class="nada">Aparecerá cuando registres ventas.</p>`}</section></div>
  <div><section class="pan"><header><h2>Este mes</h2><button class="txt" data-a="estadisticas">Ver estadísticas</button></header><div class="lin"><span>Vendido</span><b>${L.usd(mes.vendido)}</b></div><div class="lin"><span>Ganancia${mes.sinCosto > 0 && h`<small>${plural(mes.sinCosto, 'venta', 'ventas')} con productos sin costo</small>`}</span>${verCostos() ? h`<b>${L.usd(mes.ganancia)}</b>` : h`<button class="txt" data-a="desbloquear">Ver con clave</button>`}</div><div class="lin"><span>Cobrado</span><b>${L.usd(mes.cobrado)}</b></div></section>
  <section class="pan"><header><h2>Cobrado este mes</h2></header>${Object.keys(mes.metodos).length ? Object.entries(mes.metodos).sort((a, b) => b[1].usd - a[1].usd).map(([m, x]) => h`<div class="lin"><span>${L.metodo(m)?.nombre || m}</span><span>${L.importe(x.monto, L.metodo(m)?.moneda)}${L.metodo(m)?.moneda === 'VES' && h`<small>${L.usd(x.usd)}</small>`}</span></div>`) : h`<p class="nada">Aquí verás cuánto entró por cada método de pago.</p>`}</section>
  <section class="pan"><header><h2>Por cobrar</h2><b>${L.usd(deudas.reduce((s, d) => s + d.debe, 0))}</b></header>${deudas.length ? deudas.slice(0, 4).map((d) => h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${d.id}">${d.nombre}</button><b>${L.usd(d.debe)}</b></div>`) : h`<p class="nada">Nadie te debe.</p>`}</section></div></div>`;
}
const linTop = (p) => h`<div class="lin"><span class="con-f">${foto(p)}${p.nombre}</span><span>${plural(p.cant, 'unidad', 'unidades')}</span></div>`;
const etStock = (p) => h`<span class="et ${p.stock <= 0 ? 'malo' : L.poco(p) ? 'ojo' : ''}">${p.stock < 0 ? `Faltan ${-p.stock}` : p.stock === 0 ? 'Agotado' : L.poco(p) ? `Quedan ${p.stock}` : p.stock}</span>`;
const porCliente = (f) => { const m = new Map(); for (const v of S.ventas) if (v.cliente_id) m.set(v.cliente_id, f(m.get(v.cliente_id), v)); return m; };
const porCobrar = () => { const m = porCliente((s = 0, v) => s + L.saldo(v)); return S.clientes.map((c) => ({ ...c, debe: m.get(c.id) || 0 })).filter((c) => c.debe > 0).sort((a, b) => b.debe - a.debe); };

const coincide = (p) => { const q = plano(S.busca).split(/\s+/).filter(Boolean), t = plano(`${p.nombre} ${p.codigo} ${p.categoria}`); return q.every((x) => t.includes(x)); };
const listaDe = () => ({ vender: listaVender, ventas: listaVentas, inventario: listaInv })[vista()]();
const buscador = (que) => h`<input class="busca" type="search" data-busca value="${S.busca}" placeholder="${que}" aria-label="${que}">`;

/* vender */
// Vender al mayor es opcional (Ajustes). Sin elegir, aparece si algún producto ya tiene ese precio.
const alMayor = (lista = []) => S.negocio.mayor ?? (S.productos.some((p) => p.mayor) || lista.some((p) => p.mayor)), modo = () => (alMayor() ? S.modo : 'detal');
const lineasCarro = () => [...S.carro].flatMap(([id, cant]) => { const p = S.productos.find((x) => x.id === id); return p ? [{ p, cant, precio: L.precioDe(p, modo()) }] : []; });
const totalCarro = () => L.totalDe(lineasCarro()).total;
function vender() {
  return h`<div class="cab"><h1>Vender</h1><div class="fila">${!S.dia && h`<button class="b" data-a="dia">Venta de otro día</button>${botonTasa()}`}</div></div>${S.dia && h`<div class="nota-ojo"><span>Estás anotando ventas del <b>${diaLargo(S.dia.fecha)}</b>${S.dia.tasa && `, a ${L.verTasa(S.dia.tasa)} por dólar`}.</span><span class="fila"><button class="txt" data-a="dia">Cambiar</button><button class="txt" data-a="hoy">Volver a hoy</button></span></div>`}<div class="barra">${buscador('Buscar producto')}${alMayor() && h`<div class="seg" role="group" aria-label="Precio">${['detal', 'mayor'].map((m) => h`<button data-a="modo" data-id="${m}" aria-pressed="${m === S.modo}">${m === 'detal' ? 'Detal' : 'Al mayor'}</button>`)}</div>`}</div>${chips()}
  <div class="vender"><section id="lista">${listaVender()}</section><aside class="pan carro" id="carro">${carro()}</aside></div><div id="flota">${flota()}</div>`;
}
const chips = () => { const cs = [...new Set(S.productos.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')); return cs.length > 1 && h`<div class="chips" role="group" aria-label="Categoría">${['', ...cs].map((c) => h`<button data-a="cat" data-id="${c}" aria-pressed="${c === (S.cat || '')}">${c || 'Todo'}</button>`)}</div>`; };
const pasoDe = (p) => { const n = S.carro.get(p.id) || 0; return h`${n > 0 && h`<button data-a="menos" data-id="${p.id}" aria-label="Quitar uno de ${p.nombre}">−</button><span>${n}</span>`}<button data-a="mas" data-id="${p.id}" aria-label="Añadir ${p.nombre}" ${n >= p.stock && 'disabled'}>+</button>`; };
function listaVender() {
  const ps = S.productos.filter((p) => coincide(p) && (!S.cat || p.categoria === S.cat)).sort((a, b) => (a.stock <= 0) - (b.stock <= 0));
  if (!S.productos.length) return h`<div class="pan"><p class="nada">Primero añade lo que vendes.</p><div class="fila"><button class="b p" data-a="producto">Añadir producto</button><button class="b" data-a="importar">Subir mi inventario</button></div></div>`;
  return ps.length ? h`<div class="tjs">${ps.map((p) => h`<article class="tj ${p.stock <= 0 && 'fin'} ${S.carro.has(p.id) && 'va'}" data-p="${p.id}"><button class="tj-f" data-a="mas" data-id="${p.id}" tabindex="-1" aria-hidden="true">${foto(p)}</button><b>${p.nombre}</b><p class="pr">${L.usd(L.precioDe(p, modo()))}</p><p class="gris">${enBsV(L.precioDe(p, modo()))}</p><div class="tj-p"><span class="gris">${p.stock > 0 ? plural(p.stock, 'disponible', 'disponibles') : 'Agotado'}${modo() === 'mayor' && !p.mayor && h`<br>Sin precio al mayor`}</span><div class="paso">${pasoDe(p)}</div></div></article>`)}</div>` : h`<div class="pan"><p class="nada">${S.busca ? `No hay productos con «${S.busca}».` : 'No hay productos en esta categoría.'}</p></div>`;
}
function carro() {
  const ls = lineasCarro();
  return h`<header><h2>Esta venta</h2>${ls.length > 0 && h`<button class="txt" data-a="vaciar">Vaciar</button>`}</header>${ls.length ? h`${ls.map((l) => h`<div class="lin"><span class="con-f">${foto(l.p)}<span>${l.p.nombre}<small>${l.cant} × ${L.usd(l.precio)}</small></span></span><span>${L.usd(l.cant * l.precio)}</span></div>`)}<div class="suma tot"><span>Total</span><span>${L.usd(totalCarro())}</span></div><p class="gris n">${enBsV(totalCarro())}</p><button class="b p" style="width:100%;margin-top:16px" data-a="cobrar">Cobrar</button>` : h`<p class="nada">Toca + en un producto para añadirlo.</p>`}`;
}
function flota() { const n = [...S.carro.values()].reduce((a, b) => a + b, 0); return n > 0 && h`<button class="flota" data-a="cobrar"><span><b>${L.usd(totalCarro())}</b><small>${plural(n, 'producto', 'productos')}${tasaV() && ` · ${enBsV(totalCarro())}`}</small></span><em>Cobrar</em></button>` || ''; }
// Al tocar + o − solo cambia esa tarjeta: las demás fotos no se vuelven a cargar.
function pintarVenta(id) {
  const p = id && S.productos.find((x) => x.id === id), tj = p && $(`[data-p="${id}"]`);
  if (tj) { $('.paso', tj).innerHTML = pasoDe(p); tj.classList.toggle('va', S.carro.has(id)); } else $('#lista').innerHTML = listaVender();
  $('#carro').innerHTML = carro(); $('#flota').innerHTML = flota(); $('#main').classList.toggle('con-carro', S.carro.size > 0); }

const diaLargo = (t) => conF(t, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
// La fecha elegida se mantiene para anotar varias ventas seguidas, hasta tocar «Volver a hoy».
function dialogoDia(despues, propuesto) {
  const hace = (n) => ymd(inicioDia(undefined, -n)), igual = S.dia && (!propuesto || ymd(S.dia.fecha) === propuesto);
  dialogo({
    titulo: 'Venta de otro día', cuerpo: h`<p class="gris">Se cuenta en el día que elijas y descuenta tu inventario.</p><div class="fila"><button type="button" class="b" data-dia="${hace(1)}">Ayer</button><button type="button" class="b" data-dia="${hace(2)}">Anteayer</button>${S.dia && h`<button type="button" class="b" id="d-hoy">Hoy</button>`}</div>
      ${campo('dia', 'Día de la venta', propuesto || (S.dia ? ymd(S.dia.fecha) : hace(1)), { tipo: 'date', extra: h`max="${hace(1)}" min="2000-01-01" required` })}${campo('tasa', 'Tasa de ese día', igual && S.dia.tasa ? L.verTasa(S.dia.tasa) : '', { modo: 'decimal', nota: 'Solo hace falta si te pagaron en bolívares.' })}<button type="button" class="b" id="t-of">Traer la tasa oficial de ese día</button><p class="gris" id="t-res" role="status">Necesita internet. La consulta DolarApi, un servicio externo.</p>`,
    pie: h`<button class="b p" style="flex:1">Continuar</button>`,
    alPintar: (f) => {
      const { dia, tasa: ta } = f.elements; let turno = 0;
      // Una tasa es de un solo día: al cambiar la fecha deja de valer.
      const otro = () => { turno++; ta.value = ''; $('#t-res').textContent = 'Necesita internet. La consulta DolarApi, un servicio externo.'; };
      const vuelve = $('#d-hoy'); if (vuelve) vuelve.onclick = () => { S.dia = null; pintar(); cerrar(); if (typeof despues === 'function') despues(); };
      dia.onchange = otro; ta.oninput = () => turno++;
      f.querySelectorAll('[data-dia]').forEach((b) => (b.onclick = () => { if (dia.value !== b.dataset.dia) { dia.value = b.dataset.dia; otro(); } }));
      $('#t-of').onclick = async () => {
        const r = $('#t-res'), d = dia.value, yo = ++turno; if (!d) return (r.textContent = 'Elige primero el día.');
        r.textContent = 'Consultando…';
        try { const x = L.tasaDelDia(await (await fetch('https://ve.dolarapi.com/v1/historicos/dolares/oficial', { signal: AbortSignal.timeout(12000) })).json(), d); if (yo !== turno) return; if (!x) throw 0; ta.value = L.verTasa(x.valor); r.textContent = `Tasa oficial del ${fecha(new Date(`${x.fecha}T12:00`))}. Revísala antes de usarla.`; }
        catch { if (yo === turno) r.textContent = 'No se pudo consultar. Escríbela a mano.'; }
      };
    },
    alEnviar: async (d) => {
      const [a, m, n] = d.dia.split('-').map(Number), t = new Date(a, m - 1, n, 12).getTime();
      if (!d.dia || a < 2000 || d.dia >= ymd(Date.now())) error('Elige un día anterior a hoy.');
      const v = d.tasa.trim() ? L.leerTasa(d.tasa) : null; if (d.tasa.trim() && (!v || v < 10000)) error('Escribe una tasa válida.');
      if (!v && !metodos().some((x) => x.moneda === 'USD')) error('Escribe la tasa de ese día: tus métodos de pago son en bolívares.');
      S.dia = { fecha: t, tasa: v }; pintar(); cerrar(); if (typeof despues === 'function') despues();
    },
  });
}

// `antes`: lo ya escrito en Cobrar, para no perderlo al cambiar la fecha.
function cobrar(antes) {
  const D = S.dia, enBs = enBsV, ms = metodos().filter((m) => m.moneda === 'USD' || tasaV());
  if (!ms.length) return D ? dialogoDia(() => cobrar(antes)) : dialogoTasa(() => cobrar(antes));
  const C = { pagos: (antes?.pagos || []).filter((p) => ms.some((m) => m.id === p.metodo)), desc: antes?.desc || 0, tasa: tasaV() }, total = () => totalCarro() - C.desc;
  const falta = () => total() - L.usdDePagos(C.pagos, C.tasa).reduce((s, x) => s + x, 0);
  const completar = (p) => (p.monto = L.montoFaltante(total(), C.pagos.filter((x) => x !== p), p.metodo, C.tasa));
  const nuevo = (m) => { const p = { metodo: m, monto: 0 }; C.pagos.push(p); completar(p); };
  if (!C.pagos.length) { nuevo(ms[0].id); if (antes?.d.credito) C.pagos[0].monto = 0; }
  else if (!antes.d.credito) { const p = C.pagos.findLast((x) => !x.tocado); if (p) completar(p); }
  dialogo({
    titulo: 'Cobrar', cuerpo: h`<div class="suma"><span>Fecha: <b>${D ? diaLargo(D.fecha) : 'hoy'}</b></span><button type="button" class="txt" id="c-dia">Cambiar</button></div><div class="res">${lineasCarro().map((l) => h`<div class="suma"><span>${l.cant} × ${l.p.nombre}</span><span>${L.usd(l.cant * l.precio)}</span></div>`)}<div class="suma tot"><span>Total</span><span id="c-total"></span></div><p class="gris n" id="c-bs"></p></div>
      <div id="c-pagos" style="display:grid;gap:10px"></div><button type="button" class="txt" id="c-otro">Añadir otro pago</button><div id="c-res" aria-live="polite"></div>
      <label class="c" id="c-vuelto">El vuelto lo doy en<select name="vuelto">${ms.map((m) => h`<option value="${m.id}">${m.nombre}</option>`)}</select></label>
      ${S.negocio.credito && h`<label class="chk"><input type="checkbox" name="credito">Dejar pendiente lo que falte</label>`}
      <div class="campos"><label class="c">Nombre y apellido<input name="cliente" list="clientes" autocomplete="off" maxlength="120" placeholder="Opcional"><datalist id="clientes">${S.clientes.map((c) => h`<option value="${c.nombre}">`)}</datalist></label>${campo('cedula', 'Cédula', '', { extra: h`maxlength="30" placeholder="Opcional"` })}${campo('desc', 'Descuento en $', '', { modo: 'decimal' })}</div>`,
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
      usaCliente(f, 'cliente'); $('#c-dia').onclick = () => { const x = { pagos: C.pagos, desc: C.desc, d: Object.fromEntries(new FormData(f)) }; dialogoDia(() => cobrar(x)); };
      if (antes) { for (const k of ['cliente', 'cedula', 'desc', 'vuelto']) if (antes.d[k]) f.elements[k].value = antes.d[k]; if (f.elements.credito) f.elements.credito.checked = !!antes.d.credito; }
      if (f.elements.credito) f.elements.credito.onchange = () => { if (f.elements.credito.checked && C.pagos.length === 1 && falta() === 0) { C.pagos[0].monto = 0; filas(); } else resumen(); };
      filas();
    },
    alEnviar: async (d) => {
      if (d.desc.trim() && L.leerDinero(d.desc) === null) error('Revisa el descuento.');
      const v = await guardar(async (t) => {
        const c = { ...ctx(), ...(D && { fecha: D.fecha }) }, n = await t.dame('negocios', S.negocio.id);
        if (!D && (conTasa(n).tasa?.valor || null) !== C.tasa) error('La tasa cambió mientras cobrabas. Cierra y vuelve a tocar Cobrar.');
        const ps = await Promise.all([...S.carro.keys()].map((id) => t.dame('productos', id)));
        const cl = await ponCliente(t, d.cliente, d.cedula, c);
        const r = L.crearVenta({ negocio_id: n.id, numero: n.sigVenta, tasa: C.tasa, lineas: [...S.carro].map(([producto_id, cant]) => ({ producto_id, cant, modo: modo() })), descuento: C.desc, pagos: C.pagos.filter((p) => p.monto > 0), vuelto_por: d.vuelto, credito: !!d.credito, cliente_id: cl?.id || null }, ps.filter(Boolean), c);
        if (r.venta.total !== total()) error('Un precio cambió mientras cobrabas. Cierra y vuelve a tocar Cobrar.');
        t.pon('ventas', r.venta); t.ponLocal('productos', ...r.productos); t.pon('movimientos', ...r.movimientos); t.ponLocal('negocios', { ...n, sigVenta: n.sigVenta + 1 });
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
  return h`<div class="cab"><div><h1>Inventario</h1><p class="sub">${plural(S.productos.length, 'producto', 'productos')}, ${plural(S.productos.reduce((s, p) => s + p.stock, 0), 'unidad', 'unidades')}. ${verCostos() && `Te costó ${L.usd(S.productos.reduce((s, p) => s + p.stock * (p.costo || 0), 0))} y vale ${L.usd(S.productos.reduce((s, p) => s + p.stock * p.detal, 0))} ${alMayor() ? 'al detal' : 'al venderlo'}.`}</p></div><div class="fila"><button class="b" data-a="importar">Importar</button><button class="b p" data-a="producto">Añadir producto</button></div></div>
  <div class="barra">${buscador('Buscar por nombre o código')}<select data-filtro aria-label="Mostrar" style="width:auto"><option value="todos">Todos</option><option value="pocos" ${S.filtro === 'pocos' && 'selected'}>Se están acabando</option>${cats.map((c) => h`<option value="c:${c}" ${S.filtro === `c:${c}` && 'selected'}>${c}</option>`)}</select>${S.negocio.clave && !S.abierto && h`<button class="txt" data-a="desbloquear">Ver costos</button>`}</div><section class="pan" id="lista">${listaInv()}</section>`;
}
function listaInv() {
  const ps = S.productos.filter((p) => coincide(p) && (S.filtro === 'todos' || (S.filtro === 'pocos' ? L.poco(p) : p.categoria === S.filtro.slice(2))));
  if (!ps.length) return h`<p class="nada">${S.productos.length ? 'Ningún producto coincide con la búsqueda.' : 'Todavía no hay productos.'}</p>`;
  const c = verCostos(), my = alMayor();
  return h`<table><thead><tr><th>Producto</th><th class="n">Cantidad</th>${c && h`<th class="n solo-g">Costo</th>`}<th class="n">${my ? 'Detal' : 'Precio'}</th>${my && h`<th class="n solo-g">Al mayor</th>`}</tr></thead><tbody>${ps.map((p) => h`<tr data-a="producto" data-id="${p.id}"><td><div class="con-f">${foto(p)}<div><button class="nom">${p.nombre}</button><small>${[p.categoria, p.codigo].filter(Boolean).join(' · ')}</small></div></div></td><td class="n">${etStock(p)}</td>${c && h`<td class="n solo-g">${p.costo === null ? '—' : L.usd(p.costo)}</td>`}<td class="n">${L.usd(p.detal)}${c && h`<small class="solo-p">${p.costo === null ? 'Sin costo' : `Costo ${L.usd(p.costo)}`}</small>`}</td>${my && h`<td class="n solo-g">${p.mayor ? L.usd(p.mayor) : '—'}</td>`}</tr>`)}</tbody></table>`;
}
const leerFoto = (a) => encoger(a, 400, { fondo: '#ffffff', calidad: 0.8 });
function dialogoProducto(id) {
  const p = S.productos.find((x) => x.id === id), val = (c) => (c == null ? '' : L.paraCampo(c)), costos = verCostos(), my = alMayor(); let im;
  dialogo({
    titulo: p ? 'Editar producto' : 'Añadir producto',
    cuerpo: h`<div class="foto-ed gde"><label class="foto-el"><span data-vista>${fotos.get(id) ? h`<img src="${fotos.get(id).url}" alt="">` : MAS}</span><input type="file" name="archivo" accept="image/*" class="sr"></label><div><b>Foto</b><small class="gris">Tómala o elígela de tu galería.</small><button type="button" class="txt" data-quitar ${!fotos.get(id) && 'hidden'}>Quitar</button></div></div><div class="campos">${campo('nombre', 'Nombre', p?.nombre, { clase: 't', extra: h`maxlength="120"` })}${campo('detal', my ? 'Precio al detal en $' : 'Precio de venta en $', val(p?.detal), { modo: 'decimal' })}${my && campo('mayor', 'Precio al mayor en $', val(p?.mayor), { modo: 'decimal', nota: 'Opcional' })}${campo('stock', 'Cantidad que tienes', p?.stock ?? '', { modo: 'numeric' })}${campo('minimo', 'Avisar cuando queden', p?.minimo ?? 1, { modo: 'numeric' })}${costos ? campo('costo', 'Lo que te costó en $', val(p?.costo), { modo: 'decimal', nota: 'Por unidad. Sirve para ver tu ganancia.' }) : h`<p class="gris" style="align-self:center">El costo está oculto con tu clave.</p>`}${campo('codigo', 'Código', p?.codigo, { nota: 'Opcional' })}<label class="c t">Categoría<input name="categoria" value="${p?.categoria}" list="cats" autocomplete="off"><datalist id="cats">${[...new Set(S.productos.map((x) => x.categoria).filter(Boolean))].map((c) => h`<option value="${c}">`)}</datalist></label></div>`,
    pie: h`${p && h`<button type="button" class="b rojo" data-a="borrar-producto" data-id="${p.id}">Eliminar</button>`}<button class="b p" style="flex:1">Guardar</button>`,
    alPintar: (f) => { im = usaImagen(f, leerFoto, MAS); },
    alEnviar: async (d) => {
      const op = (k, n) => (d[k]?.trim() ? L.leerDinero(d[k]) ?? error(`Revisa ${n}.`) : null);
      if (!d.nombre.trim()) error('Escribe el nombre del producto.');
      const detal = op('detal', 'el precio de venta'); if (!detal) error('Escribe el precio de venta.');
      const stock = d.stock.trim() ? L.leerEntero(d.stock) : 0, minimo = d.minimo.trim() ? L.leerEntero(d.minimo) : 0;
      if (stock === null || minimo === null) error('Las cantidades deben ser números enteros.');
      const cambio = { nombre: d.nombre.trim(), detal, ...(my && { mayor: op('mayor', 'el precio al mayor') || null }), minimo, codigo: d.codigo.trim(), categoria: d.categoria.trim() };
      if (costos) cambio.costo = op('costo', 'el costo');
      await guardar(async (t) => {
        const c = ctx(), antes = p && (await t.dame('productos', p.id)), dif = stock - (p?.stock || 0);
        const q = { id: uid(), negocio_id: S.negocio.id, stock: 0, costo: null, creado: c.ahora, ...antes, ...cambio, actualizado: c.ahora };
        q.stock += dif; if (q.stock < 0) error('La cantidad cambió mientras editabas. Vuelve a abrir el producto.');
        t.pon('productos', q); if (im.valor !== undefined) t.pon('fotos', { id: q.id, negocio_id: q.negocio_id, datos: im.valor, actualizado: c.ahora }); if (dif) t.pon('movimientos', L.mover(q.negocio_id, q.id, dif, p ? 'ajuste' : 'inicial', null, c));
      });
      cerrar(); avisar('Producto guardado');
    },
  });
}
/* asistente: cualquier archivo → lista para revisar → inventario */
function importar() {
  const ia = hayIA() && S.cuenta && S.nube !== 'sesion', costos = verCostos(); let lista = [], my = false;
  const caja = (p, i, k, et, modo = 'decimal') => h`<label>${et}<input data-k="${k}" data-i="${i}" inputmode="${modo}" autocomplete="off" value="${p[k] == null ? '' : k === 'stock' ? p[k] : L.paraCampo(p[k])}"></label>`;
  const fila = (p, i) => h`<div class="rev ${p.ya && 'ya'}"><input type="checkbox" data-ok="${i}" checked aria-label="Incluir ${p.nombre}">${p.foto && h`<img class="fo" src="${p.foto}" alt="">`}<input class="rn" data-k="nombre" data-i="${i}" value="${p.nombre}" maxlength="120" aria-label="Nombre" ${p.ya && 'readonly'}>
    <div class="rc">${caja(p, i, 'stock', 'Cantidad', 'numeric')}${costos && caja(p, i, 'costo', 'Costo $')}${caja(p, i, 'detal', my ? 'Detal $' : 'Precio $')}${my && caja(p, i, 'mayor', 'Mayor $')}</div></div>`;
  dialogo({
    titulo: 'Subir tu inventario',
    cuerpo: h`<div id="i-pide"><p>${ia ? 'Sube una foto de tu lista, un PDF, un Excel o lo que tengas. El asistente lo lee y tú lo revisas antes de guardar.' : 'Sube tu lista en Excel (.xlsx) o CSV. La revisas antes de guardar.'}</p>
      <label class="suelta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14"/></svg><b>Elegir archivos</b><small>${ia ? 'Foto, captura, PDF, Excel, Word o CSV' : 'Excel o CSV'}</small><input type="file" name="archivos" multiple class="sr" ${ia ? '' : h`accept=".xlsx,.xlsm,.csv,.tsv,.txt,.json"`}></label>
      <p class="gris">${ia ? 'Las fotos, los PDF y los Word los lee una inteligencia artificial en Cloudflare, que no los guarda. Los Excel y CSV con títulos se leen aquí mismo, sin enviarse.' : hayIA() ? 'Con tu cuenta, el asistente también lee fotos y PDF.' : 'El archivo se lee en este dispositivo: no se envía a ningún sitio.'} <button type="button" class="txt" data-a="plantilla" style="padding:0">Descargar una plantilla</button></p></div>
      <div id="i-lee" class="lee" hidden role="status"><div class="saltos" aria-hidden="true"><i></i><i></i><i></i></div><p></p></div><div id="i-res"></div>`,
    pie: h`<button type="button" class="b" id="i-otro" hidden>Elegir otro</button><button class="b p" id="i-ok" hidden>Guardar en mi inventario</button>`,
    alPintar: (f) => {
      const ver = (que) => { $('#i-pide').hidden = que !== 'pide'; $('#i-lee').hidden = que !== 'lee'; $('#i-res').hidden = que !== 'res'; $('#i-ok').hidden = $('#i-otro').hidden = que !== 'res'; };
      const leer = async (archivos) => {
        if (!archivos.length) return; $('.err', f).textContent = ''; $('#i-lee p').textContent = 'Leyendo el archivo…'; ver('lee');
        try {
          const r = await leerArchivos(archivos, { tasa: tasa(), avance: (t) => ($('#i-lee p') && ($('#i-lee p').textContent = t)), sinIA: hayIA() ? 'Las fotos, los PDF y los Word los lee el asistente. Crea tu cuenta o entra en ella para usarlo.' : 'Por ahora solo se leen Excel y CSV.', preguntarIA: ia ? async (parte) => { try { return await (await usarNube()).leerProductos(parte); } catch (x) { console.error(x); throw Object.assign(new L.ErrorVenta(x.lector ? x.message : navigator.onLine ? 'El asistente no respondió. Inténtalo otra vez.' : 'No hay internet. El asistente lo necesita para leer fotos y PDF.'), { parar: x.parar || !navigator.onLine }); } } : null });
          if (!f.isConnected) return;
          // Solo se quita lo repetido exacto. Dos productos con el mismo nombre y distinto código son distintos.
          const nom = (p) => plano(p.nombre).trim(), cod = (p) => plano(p.codigo).trim(), vistos = new Set(), usados = new Set();
          const casa = (p) => { const x = S.productos.find((q) => !usados.has(q.id) && cod(p) && cod(q) === cod(p)) || S.productos.find((q) => !usados.has(q.id) && nom(q) === nom(p) && (!cod(p) || !cod(q) || cod(p) === cod(q))) || null; if (x) usados.add(x.id); return x; };
          lista = r.productos.filter((p) => { const k = JSON.stringify([nom(p), cod(p), p.stock, p.costo, p.detal, p.mayor]); return vistos.has(k) ? false : vistos.add(k); }).map((p) => ({ ...p, ya: casa(p) })).sort((a, b) => !!a.ya - !!b.ya);
          my = alMayor(lista); const rep = r.productos.length - lista.length, ya = lista.filter((p) => p.ya).length, sin = lista.filter((p) => !p.detal && !p.ya).length;
          $('#i-res').innerHTML = h`<p><b>${plural(lista.length, 'producto leído', 'productos leídos')}.</b> ${r.conIA ? 'Compara las cantidades y los precios con tu lista antes de guardar.' : 'Revisa y corrige lo que haga falta.'}${sin > 0 && ` ${plural(sin, 'no tiene', 'no tienen')} precio de venta: complétalo o desmárcalo.`}${rep > 0 && ` Se ${rep === 1 ? 'quitó 1 repetido' : `quitaron ${rep} repetidos`}.`}</p>${r.avisos.slice(0, 5).map((a) => h`<p class="err">${a}</p>`)}
            ${ya > 0 && h`<label class="chk"><input type="checkbox" name="actualizar" ${(r.fotos || ya === lista.length) && 'checked'}><span>Actualizar ${ya === 1 ? 'el que ya tienes' : `los ${ya} que ya tienes`}<small class="gris"> Cambia su cantidad y sus precios por los de la lista.</small></span></label>`}<div class="revs">${lista.map(fila)}</div>`;
          const marcar = () => $('#i-res').classList.toggle('omite', ya > 0 && !f.elements.actualizar.checked); if (ya) f.elements.actualizar.onchange = marcar; marcar(); ver('res');
        } catch (x) { if (!f.isConnected) return; if (!(x instanceof L.ErrorVenta)) console.error(x); ver('pide'); $('.err', f).textContent = x instanceof L.ErrorVenta ? x.message : 'No se pudo leer el archivo.'; }
        f.elements.archivos.value = '';
      };
      f.elements.archivos.onchange = () => leer([...f.elements.archivos.files]);
      const z = $('.suelta', f); z.ondragover = (e) => { e.preventDefault(); z.classList.add('en'); }; z.ondragleave = () => z.classList.remove('en'); z.ondrop = (e) => { e.preventDefault(); z.classList.remove('en'); leer([...e.dataTransfer.files]); };
      $('#i-otro').onclick = () => { lista = []; ver('pide'); };
    },
    alEnviar: async (d, f) => {
      if (!lista.length) return;
      const de = (i, k) => $(`[data-i="${i}"][data-k="${k}"]`, f), quiero = [];
      lista.forEach((p, i) => {
        if (!$(`[data-ok="${i}"]`, f).checked || (p.ya && !d.actualizar)) return;
        const nombre = de(i, 'nombre').value.trim(), x = { ...p, nombre }, mal = (k, m) => { de(i, k).focus(); error(m); };
        if (!nombre) mal('nombre', 'A un producto le falta el nombre.');
        for (const k of ['stock', 'costo', 'detal', 'mayor']) { const e = de(i, k); if (!e) continue; const v = e.value.trim(); x[k] = v ? (k === 'stock' ? L.leerEntero(v) : L.leerDinero(v)) ?? mal(k, `Revisa los números de ${nombre}.`) : null; }
        if (!my) x.mayor = null;
        if (!x.detal && !p.ya) mal('detal', `Falta el precio de venta de ${nombre}. Complétalo o desmárcalo.`);
        quiero.push(x);
      });
      if (!quiero.length) error('Marca al menos un producto.');
      await guardar(async (t) => {
        const c = ctx(), neg = S.negocio.id;
        for (const { ya, foto, stock, ...x } of quiero) {
          const antes = ya && (await t.dame('productos', ya.id)), dado = Object.fromEntries(Object.entries(x).filter(([k, v]) => k !== 'nombre' && v !== null && v !== ''));
          const q = antes ? { ...antes, ...dado, actualizado: c.ahora } : { id: uid(), negocio_id: neg, stock: 0, minimo: 1, creado: c.ahora, actualizado: c.ahora, ...x, mayor: x.mayor || null }, dif = stock === null ? 0 : stock - (antes?.stock || 0);
          q.stock += dif; t.pon('productos', q);
          if (dif) t.pon('movimientos', L.mover(neg, q.id, dif, antes ? 'ajuste' : 'inicial', null, c));
          if (foto) t.pon('fotos', { id: q.id, negocio_id: neg, datos: foto, actualizado: c.ahora });
        }
      });
      cerrar(); avisar(`${plural(quiero.length, 'producto guardado', 'productos guardados')}`);
    },
  });
}

/* ventas de meses o años pasados */
const plantillaVentas = () => descargar('plantilla-ventas.csv', csv([['Fecha', 'N.º de venta', 'Cliente', 'Cédula', 'Producto', 'Cantidad', 'Precio unitario', 'Total', 'Método de pago', 'Estado'], ['15/03/2025', 1, 'María Rivas', 'V-12.345.678', 'Café molido 500 g', 2, '7,00', '14,00', 'Pago móvil', 'Pagada'], ['16/03/2025', 2, '', '', 'Taza de peltre', 1, '5,00', '5,00', 'Efectivo', 'Pagada']]), 'text/csv');
function historial() {
  let grupos = [], sueltas = 0, mezcla = false, datos = null, turno = 0; const lotes = H.agrupaLotes(S.ventas), propias = S.ventas.filter((v) => !v.importada && !v.anotada), anotados = new Set(S.ventas.filter((v) => v.anotada).map((v) => ymd(v.fecha))), corte = propias.length ? inicioDia(new Date(Math.min(...propias.map((v) => v.fecha)))) : Infinity;
  const letra = (j) => (j > 25 ? String.fromCharCode(64 + Math.floor(j / 26)) : '') + String.fromCharCode(65 + (j % 26));
  dialogo({
    titulo: 'Importar ventas anteriores',
    cuerpo: h`<div id="i-pide"><p>Trae el historial de Treinta o de otra app: sube el reporte de ventas en Excel o CSV. Lo revisas antes de guardar y tu inventario no cambia.</p>
      <label class="suelta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 19h14"/></svg><b>Elegir archivos</b><small>Excel o CSV, uno o varios</small><input type="file" name="archivos" multiple class="sr" accept=".xlsx,.xlsm,.csv,.tsv,.txt"></label>
      <p class="gris">En Treinta, entra en Balance, elige las fechas y descarga el reporte. El archivo se lee en este dispositivo. <button type="button" class="txt" data-a="plantilla-ventas" style="padding:0">Descargar una plantilla</button></p>
      ${lotes.length > 0 && h`<h3 style="margin-top:18px">Ya importadas</h3>${lotes.map((l) => h`<div class="lin"><span>${plural(l.n, 'venta', 'ventas')}, ${L.usd(l.total)}<small>${l.archivo} · ${fecha(l.fecha)}</small></span><button type="button" class="txt" data-a="deshacer-lote" data-id="${l.id}">Deshacer</button></div>`)}`}</div>
      <div id="i-lee" class="lee" hidden role="status"><div class="saltos" aria-hidden="true"><i></i><i></i><i></i></div><p>Leyendo el archivo…</p></div><div id="i-res" class="hist" hidden><div id="h-op"></div><div id="h-ver" aria-live="polite"></div></div>`,
    pie: h`<button type="button" class="b" id="i-otro" hidden>Elegir otro</button><button class="b p" id="i-ok" hidden>Guardar ventas</button>`,
    alPintar: (f) => {
      const ver = (que) => { $('#i-pide').hidden = que !== 'pide'; $('#i-lee').hidden = que !== 'lee'; $('#i-res').hidden = que !== 'res'; $('#i-ok').hidden = $('#i-otro').hidden = que !== 'res'; };
      const calcular = async () => {
        const yo = ++turno, tb = f.elements.tasa.value.trim() ? L.leerTasa(f.elements.tasa.value) : null; $('.err', f).textContent = ''; datos = null; $('#i-ok').disabled = true;
        const listos = grupos.filter((g) => H.completo(g.mapa)); $('#h-tasa').hidden = $('#h-bs').hidden = !grupos.some((g) => g.bs && !(g.mapa.tasa >= 0));
        if (!listos.length) { $('#h-ver').innerHTML = h`<p>No reconozco las columnas de este archivo. Indica arriba al menos cuál es la <b>fecha</b> y cuál el <b>total</b>.</p>`; return; }
        const conocidos = new Set(S.productos.map((p) => plano(p.nombre).replace(/\s+/g, ' ').trim())), porArchivo = new Map(), fuera = {}; let repetidos = 0;
        for (const g of listos) for (const x of g.tablas) { const r = H.leerVentas(x.filas, { cab: x.cab, mapa: g.mapa, orden: g.orden }, { conocidos, porFila: f.elements.porfila?.value === 'si' }); for (const k in r.fuera) fuera[k] = (fuera[k] || 0) + r.fuera[k]; repetidos += r.repetidos; const k = `${+g.bs}${x.archivo}`, p = porArchivo.get(k) || { nombre: x.archivo, bs: g.bs, ventas: [] }; p.ventas = p.ventas.concat(r.ventas); porArchivo.set(k, p); }
        $('#h-rep').hidden = !repetidos;
        const r = await H.preparar([...porArchivo.values()], { negocio_id: S.negocio.id, quitadas: S.quitadas, tasa: tb, productos: S.productos, clientes: S.clientes, ahora: Date.now(), lote: uid() });
        if (yo !== turno || !f.isConnected) return;
        const ya = new Set(S.ventas.map((v) => v.id)), nuevas = r.ventas.filter((v) => !ya.has(v.id)), choca = (v) => v.fecha >= corte || (anotados.size > 0 && anotados.has(ymd(v.fecha))), tarde = nuevas.filter(choca).length, omitir = tarde > 0 && (f.elements.corte?.checked ?? true), vs = nuevas.filter((v) => !omitir || !choca(v)).sort((a, b) => b.fecha - a.fecha);
        datos = { ventas: vs, clientes: r.clientes }; const debe = vs.reduce((s, v) => s + L.saldo(v), 0), suma = (l) => l.reduce((s, v) => s + v.total, 0), anios = new Map(), rep = r.ventas.length - nuevas.length;
        for (const v of vs) { const d = new Date(v.fecha), k = d.getFullYear() * 12 + d.getMonth(); anios.set(k, [...(anios.get(k) || []), v]); }
        let filas = [...anios].sort((a, b) => b[0] - a[0]).map(([k, l]) => [mayus(conF(new Date(Math.floor(k / 12), k % 12, 1), { month: 'long', year: 'numeric' })), l]);
        if (filas.length > 12) { const m = new Map(); for (const v of vs) { const k = new Date(v.fecha).getFullYear(); m.set(k, [...(m.get(k) || []), v]); } filas = [...m].sort((a, b) => b[0] - a[0]).map(([k, l]) => [`Año ${k}`, l]); }
        const no = [[rep, 'ya estaba cargada', 'ya estaban cargadas'], [r.coinciden, 'venta idéntica en otro de los archivos', 'ventas idénticas en otro de los archivos'], [fuera.gastos, 'gasto o devolución', 'gastos o devoluciones'], [fuera.abonos, 'abono de una deuda', 'abonos de deudas'], [fuera.anuladas, 'venta anulada', 'ventas anuladas'], [fuera.fecha, 'fila sin una fecha clara', 'filas sin una fecha clara'], [fuera.futura, 'fila con fecha futura', 'filas con fecha futura'], [fuera.monto, 'fila sin monto', 'filas sin monto'], [r.sinTasa, 'venta en bolívares sin tasa', 'ventas en bolívares sin tasa'], [sueltas, 'hoja que no es de ventas', 'hojas que no son de ventas']].filter(([n]) => n > 0).map(([n, a, b]) => plural(n, a, b));
        $('#h-ver').innerHTML = h`${vs.length ? h`<div class="pan hoy tot-h"><h3>${plural(vs.length, 'venta', 'ventas')}</h3><p class="gran">${L.usd(suma(vs))}</p><p class="gris">Del ${fecha(vs.at(-1).fecha)} al ${fecha(vs[0].fecha)}</p></div><p>Compara estos totales con los de tu otra app antes de guardar.</p>
          <div>${filas.map(([n, l]) => h`<div class="lin"><span>${n}<small>${plural(l.length, 'venta', 'ventas')}</small></span><b>${L.usd(suma(l))}</b></div>`)}</div>` : h`<p><b>${r.sinTasa ? 'Escribe la tasa para convertir los montos a dólares.' : 'No hay ventas nuevas en este archivo.'}</b></p>`}
          ${tarde > 0 && h`<label class="chk"><input type="checkbox" name="corte" ${omitir && 'checked'}><span>Omitir ${plural(tarde, 'venta', 'ventas')} ${corte === Infinity ? 'de los días que anotaste a mano' : `desde el ${fecha(corte)}${anotados.size ? ' y de los días que anotaste a mano' : ''}`}<small class="gris">Esos días ya los llevas en Crecea. Así no se cuentan dos veces.</small></span></label>`}
          ${debe > 0 && h`<p>Quedan <b>${L.usd(debe)}</b> por cobrar en ${plural(vs.filter((v) => L.saldo(v) > 0).length, 'venta', 'ventas')}.</p>`}
          ${no.length > 0 && h`<p class="gris">No se cargan: ${no.join(', ')}.</p>`}
          ${vs.length > 0 && h`<details><summary>Ver las primeras ventas</summary>${vs.slice(0, 8).map((v) => h`<div class="lin"><span>${v.lineas.map((l) => (l.varios ? l.nombre : `${l.cant} ${l.nombre}`)).join(', ').slice(0, 90)}<small>${[fecha(v.fecha), r.clientes.concat(S.clientes).find((c) => c.id === v.cliente_id)?.nombre, v.pagos[0] && L.nombrePago(v.pagos[0])].filter(Boolean).join(' · ')}</small></span><b>${L.usd(v.total)}</b></div>`)}</details>`}`;
        $('#i-ok').textContent = vs.length ? `Guardar ${plural(vs.length, 'venta', 'ventas')}` : 'Guardar ventas'; $('#i-ok').disabled = !vs.length;
      };
      const opciones = () => {
        mezcla = new Set(grupos.map((g) => g.bs)).size > 1; const dudosas = grupos.some((g) => g.dudoso && g.mapa.fecha >= 0), faltan = !grupos.some((g) => H.completo(g.mapa));
        $('#h-op').innerHTML = h`<div class="campos">${(mezcla ? grupos : grupos.slice(0, 1)).map((g, i) => h`<label class="c">${mezcla ? `Montos de ${g.tablas[0].archivo}` : 'Los montos están en'}<select data-m="${i}"><option value="USD">Dólares</option><option value="VES" ${g.bs && 'selected'}>Bolívares</option></select></label>`)}
          <label class="c" id="h-tasa" hidden>Tasa de ese período<input name="tasa" inputmode="decimal" autocomplete="off"></label>${dudosas && h`<label class="c">Las fechas van<select name="orden"><option value="dmy">Día / mes / año</option><option value="mdy">Mes / día / año</option></select></label>`}</div>
          <p class="gris" id="h-bs" hidden>Se usa una sola tasa para todo el archivo. Si abarca varios meses, súbelos por separado, cada uno con la suya.</p>
          <label class="c" id="h-rep" hidden>Hay ventas con varios productos y el mismo total en todos. Ese total es<select name="porfila"><option value="no">De la venta completa (se cuenta una vez)</option><option value="si">De cada producto (se suman)</option></select></label>
          ${grupos.map((g, i) => h`<details ${faltan && 'open'}><summary>Columnas ${grupos.length > 1 ? `de ${g.tablas[0].archivo}` : 'del archivo'}</summary><div class="campos">${H.CAMPOS.map(([k, n]) => h`<label class="c">${n}<select data-g="${i}" data-k="${k}"><option value="-1">No está</option>${g.titulos.map((t, j) => h`<option value="${j}" ${g.mapa[k] === j && 'selected'}>${t}</option>`)}</select></label>`)}</div></details>`)}`;
      };
      const leer = async (archivos) => {
        if (!archivos.length) return; $('.err', f).textContent = ''; ver('lee');
        try {
          const todas = new Map(); sueltas = 0;
          for (const [n, a] of archivos.entries()) for (const { nombre, filas } of H.deTreinta(await tablasDeArchivo(a))) {
            if (/gasto|egreso|inventario|proveedor/i.test(nombre)) { sueltas++; continue; }
            const d = H.detectar(filas), cab = filas[d.cab] || [], ancho = filas.slice(d.cab, d.cab + 30).reduce((m, x) => Math.max(m, x.length), 0), bs = H.pareceBs(filas, d), firma = JSON.stringify([bs, cab.map((x) => plano(x))]);
            if (!ancho || filas.length < d.cab + 2) continue;
            const g = todas.get(firma) || { ok: d.ok, bs, mapa: { ...d.mapa }, tablas: [], titulos: [...Array(ancho)].map((_, j) => String(cab[j] ?? '').slice(0, 40) || `Columna ${letra(j)}`) };
            g.tablas.push({ archivo: archivos.length > 1 && archivos.some((x, m) => m !== n && x.name === a.name) ? `${a.name} (${n + 1})` : a.name, filas, cab: d.cab }); todas.set(firma, g);
          }
          const tam = (g) => g.tablas.reduce((s, x) => s + x.filas.length, 0), si = [...todas.values()].filter((g) => g.ok); if (!todas.size) error('No encontré ventas en ese archivo.');
          grupos = si.length ? si : [[...todas.values()].sort((a, b) => tam(b) - tam(a))[0]]; sueltas += [...todas.values()].filter((g) => !grupos.includes(g)).reduce((s, g) => s + g.tablas.length, 0);
          grupos.forEach(fechasDe);
          if (!f.isConnected) return; opciones(); await calcular(); ver('res');
        } catch (x) { if (!f.isConnected) return; if (!(x instanceof L.ErrorVenta)) console.error(x); ver('pide'); $('.err', f).textContent = x instanceof L.ErrorVenta ? x.message : 'No se pudo leer el archivo.'; }
        f.elements.archivos.value = '';
      };
      const fechasDe = (g) => Object.assign(g, H.ordenDe(g.tablas.flatMap((x) => x.filas.slice(x.cab + 1).map((y) => y[g.mapa.fecha]))));
      $('#i-res').onchange = async (e) => {
        const { g, k, m } = e.target.dataset;
        if (m) for (const x of mezcla ? [grupos[m]] : grupos) x.bs = e.target.value === 'VES';
        if (k) { grupos[g].mapa[k] = +e.target.value; if (k === 'fecha') fechasDe(grupos[g]); }
        if (e.target.name === 'orden') for (const x of grupos) if (x.dudoso) x.orden = e.target.value;
        await calcular();
      };
      f.elements.archivos.onchange = () => leer([...f.elements.archivos.files]);
      const z = $('.suelta', f); z.ondragover = (e) => { e.preventDefault(); z.classList.add('en'); }; z.ondragleave = () => z.classList.remove('en'); z.ondrop = (e) => { e.preventDefault(); z.classList.remove('en'); leer([...e.dataTransfer.files]); };
      $('#i-otro').onclick = () => { turno++; datos = null; ver('pide'); };
    },
    alEnviar: async () => {
      if (!datos?.ventas.length || $('#i-ok').hidden) return;
      const { ventas: vs, clientes: cs } = datos, usados = new Set(vs.map((v) => v.cliente_id)); $('#i-ok').disabled = true;
      try {
        await guardar(async (t) => {
          for (const c of cs) if (usados.has(c.id)) { const a = await t.dame('clientes', c.id); t.pon('clientes', a ? { ...a, cedula: a.cedula || c.cedula || '', telefono: a.telefono || c.telefono || '', actualizado: Date.now() } : c); }
          for (const v of vs) { const a = await t.dame('ventas', v.id); if (!a) t.pon('ventas', v); }
        });
      } catch (x) { $('#i-ok').disabled = false; throw x; }
      const a = new Date(vs.at(-1).fecha).getFullYear(), b = new Date(vs[0].fecha).getFullYear(); S.tab = 'resumen'; S.barra = null; S.est = a === b ? 'anio' : 'todo'; S.ref = a === b ? vs[0].fecha : Date.now();
      cerrar(); pintar(); animaGraf(); avisar(`${plural(vs.length, 'venta guardada', 'ventas guardadas')}`);
    },
  });
}
const deshacerLote = (id) => { const vs = S.ventas.filter((v) => v.importada?.lote === id); confirmar('¿Deshacer esta importación?', `Se quitan ${plural(vs.length, 'venta importada', 'ventas importadas')} de ${vs[0]?.importada.archivo}, con los abonos y las notas que les hayas añadido. Tu inventario y el resto de tus ventas no cambian.`, 'Quitar ventas', async () => {
  await guardar(async (t) => { const ahora = Date.now(); for (const v of vs) t.pon('ventas', { ...(await t.dame('ventas', v.id)), baja: ahora, actualizado: ahora }); }); avisar('Importación deshecha');
}); };

/* ventas y clientes */
function ventas() {
  return h`<div class="cab"><h1>Ventas</h1><div class="fila"><button class="b" data-a="historial">Importar ventas</button><button class="b" data-a="exportar">Descargar para Excel</button></div></div><div class="barra"><div class="seg" role="group" aria-label="Ver">${[['ventas', 'Por día'], ['resumen', 'Resumen'], ['cobrar', 'Por cobrar'], ['clientes', 'Clientes']].map(([k, n]) => h`<button data-a="tab" data-id="${k}" aria-pressed="${S.tab === k}">${n}</button>`)}</div>
  ${S.tab === 'ventas' && buscador('Buscar por cliente, cédula o producto')}</div>
  ${S.tab === 'resumen' ? pantallaResumen() : S.tab === 'ventas' ? h`<div id="lista">${listaVentas()}</div>` : h`<section class="pan" id="lista">${{ cobrar: listaCobrar, clientes: listaClientes }[S.tab]()}</section>`}`;
}
const ESTS = [['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año'], ['todo', 'Todo']];
const mayus = (t) => t[0].toUpperCase() + t.slice(1), conF = (t, o) => new Date(t).toLocaleDateString('es-VE', o).replace('.', '');
const nombreBarra = (b) => (S.est === 'todo' ? conF(b.desde, { year: 'numeric' }) : S.est === 'anio' ? mayus(conF(b.desde, { month: 'long' })) : mayus(conF(b.desde, { weekday: 'long', day: 'numeric', month: 'long' })));
function pantallaResumen() {
  const ya = Date.now(), e = L.estadistica(S.ventas, S.est, S.ref, ya), max = Math.max(...e.barras.map((b) => b.vendido), 1), b = e.barras[S.barra];
  const titulo = S.est === 'semana' ? `${conF(e.desde, { day: 'numeric', month: 'short' })} – ${conF(e.hasta - 1, { day: 'numeric', month: 'short', year: 'numeric' })}` : S.est === 'mes' ? mayus(conF(e.desde, { month: 'long', year: 'numeric' })) : S.est === 'anio' ? conF(e.desde, { year: 'numeric' }) : 'Todos tus años';
  const corta = (x, i) => (S.est === 'semana' ? conF(x.desde, { weekday: 'short' }) : S.est === 'mes' ? (i === 0 || (i + 1) % 5 === 0 ? i + 1 : '') : S.est === 'anio' ? mayus(conF(x.desde, { month: 'short' }).slice(0, 3)) : conF(x.desde, { year: 'numeric' }));
  const q = e.antes?.vendido, dif = q > 0 ? Math.round(((e.total.vendido - q) / q) * 100) : null, anterior = { semana: 'la semana anterior', mes: 'el mes anterior', anio: 'el año anterior' }[S.est], que = { semana: 'días', mes: 'días', anio: 'meses', todo: 'años' }[S.est];
  const fuerte = e.semana.indexOf(Math.max(...e.semana)), dia = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'][fuerte], v = b || e.total;
  return h`<div class="barra est"><div class="seg" role="group" aria-label="Período">${ESTS.map(([k, n]) => h`<button data-a="est" data-id="${k}" aria-pressed="${S.est === k}">${n}</button>`)}</div><div class="ir">${S.est !== 'todo' && h`<button data-a="ir" data-id="-1" aria-label="Anterior">‹</button>`}<b>${titulo}</b>${S.est !== 'todo' && h`<button data-a="ir" data-id="1" aria-label="Siguiente" ${e.hasta > ya && 'disabled'}>›</button>`}</div></div>
  <section class="pan hoy graf"><div aria-live="polite"><h2>${b ? nombreBarra(b) : 'Vendido'}</h2><p class="gran" ${!b && h`data-cuenta="${v.vendido}"`}>${L.usd(v.vendido)}</p><p class="gris">${plural(v.ventas, 'venta', 'ventas')}${b ? ` · ${Math.round((b.vendido / (e.total.vendido || 1)) * 100)}% del período` : dif !== null ? ` · ${dif === 0 ? 'igual que' : `${Math.abs(dif)}% ${dif > 0 ? 'más' : 'menos'} que`} ${anterior}${e.antes.curso ? ' a esta altura' : ''}` : ''}</p>${b && (S.est === 'anio' || S.est === 'todo') && h`<button class="txt" data-a="entrar-barra">Ver ${S.est === 'anio' ? 'el mes' : 'el año'}</button>`}</div>
    <div class="barras ${S.est}" style="--c:${e.barras.length}">${e.barras.map((x, i) => h`<button class="${x.desde <= ya && ya < x.hasta && 'h'} ${i === S.barra && 'sel'}" data-a="barra" data-id="${i}" aria-label="${nombreBarra(x)}: ${L.usd(x.vendido)}" aria-pressed="${i === S.barra}"><i style="height:${Math.round((x.vendido / max) * 100)}%;--i:${Math.min(i, 14)}"></i><span>${corta(x, i)}</span></button>`)}</div></section>
  <div class="dos iguales"><section class="pan"><header><h2>Tus mejores ${que}</h2></header>${e.mejores.length ? h`${e.mejores.map((x, i) => h`<div class="lin mejor"><span>${nombreBarra(x)}<i style="width:${Math.round((x.vendido / max) * 100)}%"></i></span><span><b>${L.usd(x.vendido)}</b><small>${plural(x.ventas, 'venta', 'ventas')}</small></span></div>`)}${S.est !== 'semana' && e.total.ventas > 4 && h`<p class="gris" style="padding-top:12px">Vendes más los ${dia}.</p>`}` : h`<p class="nada">No hubo ventas en este período.</p>`}</section>
  <div><section class="pan"><header><h2>En este período</h2></header><div class="lin"><span>Ganancia${e.total.sinCosto > 0 && h`<small>${plural(e.total.sinCosto, 'venta', 'ventas')} con productos sin costo</small>`}</span>${verCostos() ? h`<b>${L.usd(e.total.ganancia)}</b>` : h`<button class="txt" data-a="desbloquear">Ver con clave</button>`}</div><div class="lin"><span>Venta promedio</span><b>${L.usd(e.total.ventas ? Math.round(e.total.vendido / e.total.ventas) : 0)}</b></div><div class="lin"><span>Cobrado</span><b>${L.usd(e.total.cobrado)}</b></div></section>
  <section class="pan"><header><h2>Lo más vendido</h2></header>${e.productos.length ? e.productos.slice(0, 5).map(linTop) : h`<p class="nada">Aparecerá cuando registres ventas.</p>`}</section></div></div>`;
}
const etVenta = (v) => (L.porDevolver(v) > 0 ? h`<span class="et ojo">Por devolver ${L.usd(L.porDevolver(v))}</span>` : v.estado === 'anulada' ? h`<span class="et malo">Anulada</span>` : L.saldo(v) > 0 ? h`<span class="et ojo">Debe ${L.usd(L.saldo(v))}</span>` : h`<span class="et ok">Pagada</span>`);
const nVenta = (v) => (v.importada ? `Importada${v.importada.ref ? ` · n.º ${v.importada.ref}` : ''}` : `N.º ${v.numero}`);
const linea = (l) => (l.varios ? l.nombre : `${l.cant} ${l.nombre}`);
// Se busca en todas las ventas, no solo en el día abierto: un cliente puede volver meses después por su nota.
function ventasBuscadas() {
  const q = plano(S.busca).split(/\s+/).filter(Boolean);
  const cs = new Map(S.clientes.map((c) => [c.id, `${c.nombre} ${c.cedula || ''} ${(c.cedula || '').replace(/[.-]/g, '')} ${c.telefono}`]));
  return S.ventas.filter((v) => { const n = v.nota, t = plano(`${nVenta(v)} ${cs.get(v.cliente_id) || ''} ${n ? `${n.cliente} ${n.cedula || ''} ${(n.cedula || '').replace(/[.-]/g, '')} ${String(n.numero).padStart(5, '0')}` : ''} ${v.lineas.map((l) => l.nombre).join(' ')} ${fecha(v.fecha)}`); return q.every((x) => t.includes(x)); });
}
const nombreDia = (k) => { const c = k === inicioDia() ? 'Hoy' : k === inicioDia(undefined, -1) ? 'Ayer' : ''; return c ? `${c}, ${conF(k, { day: 'numeric', month: 'long' })}` : mayus(diaLargo(k)); };
// El día abierto en Ventas: `S.ver` vacío es hoy, y así pasa solo al día siguiente.
const diaVer = () => S.ver ?? inicioDia();
const centraDia = () => { const e = $('.tira [aria-pressed=true]'); if (e) e.parentNode.scrollLeft = e.offsetLeft - (e.parentNode.clientWidth - e.offsetWidth) / 2; };
function verDia(k) { S.ver = k >= inicioDia() ? null : k; S.busca = ''; pintar(); $('.tira [aria-pressed=true]')?.focus({ preventScroll: true }); }
function unDia() {
  const a = diaVer(), hoy = inicioDia(), de = (n) => inicioDia(new Date(a), n), b = de(1), vs = S.ventas.filter((v) => v.fecha >= a && v.fecha < b), r = L.resumen(S.ventas, a, b), ms = Object.entries(r.metodos).filter(([, x]) => x.usd || x.monto).sort((x, y) => y[1].usd - x[1].usd);
  const dias = []; for (let i = -14; i <= 14 && de(i) <= hoy; i++) dias.push(de(i));
  return h`<div class="dia-sel"><div class="tira" role="group" aria-label="Día">${dias.map((k) => h`<button data-a="ver-dia" data-id="${k}" aria-pressed="${k === a}"><small>${k === hoy ? 'hoy' : conF(k, { weekday: 'short' })}</small>${conF(k, { day: 'numeric', month: 'short' })}</button>`)}</div><label class="cal" title="Elegir un día"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16V20H4zM4 10.5h16M8.5 3.5v5M15.5 3.5v5"/></svg><input type="date" data-calendario value="${ymd(a)}" max="${ymd(hoy)}" min="2000-01-01" aria-label="Elegir un día en el calendario"></label></div>
  <section class="pan bal"><h2>${nombreDia(a)}${new Date(a).getFullYear() !== new Date().getFullYear() && !nombreDia(a).includes(String(new Date(a).getFullYear())) && ` de ${new Date(a).getFullYear()}`}</h2><p class="gran">${L.usd(r.vendido)}</p><p class="gris">Vendido en ${plural(r.ventas, 'venta', 'ventas')}</p>
    <div class="bal-2"><div><span>Ganancia</span>${verCostos() ? h`<b>${L.usd(r.ganancia)}</b>${r.sinCosto > 0 && h`<small>${plural(r.sinCosto, 'venta', 'ventas')} sin costo</small>`}` : h`<button class="txt" data-a="desbloquear">Ver con clave</button>`}</div><div><span>Cobrado</span><b>${L.usd(r.cobrado)}</b></div></div>
    ${ms.length > 0 && h`<div>${ms.map(([m, x]) => h`<div class="lin"><span>${L.metodo(m)?.nombre || m}</span><span>${L.importe(x.monto, L.metodo(m)?.moneda)}${L.metodo(m)?.moneda === 'VES' && h`<small>${L.usd(x.usd)}</small>`}</span></div>`)}</div>`}</section>
  <div class="mv-cab"><h2>Ventas del día <small>${vs.length}</small></h2><button class="b p" data-a="vender-dia">Añadir venta</button></div>
  ${vs.length ? h`<div class="mvs">${vs.map((v) => { const l = v.lineas[0]; return h`<button class="mv" data-a="ver-venta" data-id="${v.id}">${foto({ id: l.producto_id || l.prod, nombre: l.nombre })}<span><b>${v.lineas.map(linea).join(', ').slice(0, 90)}</b><small>${[[...new Set(v.pagos.filter((p) => p.tipo === 'cobro' || p.tipo === 'abono').map(L.nombrePago))].join(' y ') || 'Sin cobrar', cliente(v.cliente_id)?.nombre, !v.anotada && hora(v.fecha)].filter(Boolean).join(' · ')}</small></span><span class="n"><b>${L.usd(v.total)}</b>${etVenta(v)}</span></button>`; })}</div>` : h`<p class="nada">No hay ventas este día.</p>`}`;
}
function listaVentas() {
  if (!S.busca.trim()) return unDia();
  return h`<section class="pan">${encontradas()}</section>`;
}
function encontradas() {
  const vs = ventasBuscadas();
  if (!vs.length) return h`<p class="nada">No hay ventas con «${S.busca}».</p>`;
  // Un bloque por día. Los días salen siempre completos: «Ver más» no parte ninguno.
  const dias = new Map(); for (const v of vs) { const k = inicioDia(new Date(v.fecha)); if (!dias.has(k)) dias.set(k, []); dias.get(k).push(v); }
  let van = 0; const ver = [...dias].filter(([, l]) => { const si = van < S.tope; if (si) van += l.length; return si; });
  return h`<table class="dias"><thead class="sr"><tr><th>Venta</th><th class="solo-g">Cliente</th><th>Estado</th><th class="n">Total</th></tr></thead>${ver.map(([k, l]) => { const r = L.resumen(l, -Infinity, Infinity); return h`<tbody><tr class="dia"><th colspan="4" scope="rowgroup"><div><span><b>${nombreDia(k)}</b><small>${plural(r.ventas, 'venta', 'ventas')}</small></span><span class="n"><b>${L.usd(r.vendido)}</b>${verCostos() && r.ventas > 0 && h`<small>${r.sinCosto < r.ventas && `Ganancia ${L.usd(r.ganancia)}`}${r.sinCosto > 0 && r.sinCosto < r.ventas && ' · '}${r.sinCosto > 0 && `${r.sinCosto} sin costo`}</small>`}</span></div></th></tr>${l.map((v) => h`<tr data-a="ver-venta" data-id="${v.id}"><td><button class="nom">${v.lineas.map(linea).join(', ').slice(0, 70)}</button><small>${nVenta(v)}${!v.anotada && ` · ${hora(v.fecha)}`}</small></td><td class="solo-g">${cliente(v.cliente_id)?.nombre || '—'}</td><td>${etVenta(v)}</td><td class="n"><b>${L.usd(v.total)}</b></td></tr>`)}</tbody>`; })}</table>${vs.length > van && h`<button class="txt" data-a="mas-ventas">Ver más días</button>`}`;
}
function listaCobrar() {
  const ds = porCobrar();
  return ds.length ? h`${ds.map((d) => h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${d.id}">${d.nombre}</button><b>${L.usd(d.debe)}</b></div>`)}<div class="suma tot"><span>Total</span><span>${L.usd(ds.reduce((s, d) => s + d.debe, 0))}</span></div>` : h`<p class="nada">Nadie te debe.${!S.negocio.credito && ' Para vender a crédito, actívalo en Ajustes.'}</p>`;
}
const listaClientes = () => { const m = porCliente((x = { n: 0, total: 0 }, v) => (v.estado === 'vigente' ? { n: x.n + 1, total: x.total + v.total } : x)); return S.clientes.length ? S.clientes.map((c) => { const x = m.get(c.id) || { n: 0, total: 0 }; return h`<div class="lin"><button class="txt" data-a="ver-cliente" data-id="${c.id}">${c.nombre}</button><span>${L.usd(x.total)}<small>${plural(x.n, 'compra', 'compras')}</small></span></div>`; }) : h`<p class="nada">Se guardan solos cuando escribes un nombre al cobrar.</p>`; };

function verVenta(id, recien) {
  const v = S.ventas.find((x) => x.id === id); if (!v) return;
  const debe = L.saldo(v), c = cliente(v.cliente_id);
  dialogo({
    titulo: recien ? 'Venta registrada' : v.importada ? 'Venta importada' : `Venta n.º ${v.numero}`,
    cuerpo: h`${recien && h`<svg class="hecho" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32"/><path d="M19 33.5 28.5 43 46 23"/></svg>`}<div class="fila"><span class="gris">${cuando(v)}${c && ` · ${c.nombre}`}${c?.cedula && ` · ${L.verCedula(c.cedula)}`}${v.importada?.ref && ` · n.º ${v.importada.ref}`}</span>${etVenta(v)}</div><div class="res">${v.lineas.map((l) => h`<div class="suma"><span>${l.varios ? l.nombre : `${l.cant} × ${l.nombre}`}</span><span>${L.usd(l.cant * l.precio)}</span></div>`)}${v.descuento > 0 && h`<div class="suma"><span>Descuento</span><span>${L.usd(-v.descuento)}</span></div>`}<div class="suma tot"><span>Total</span><span>${L.usd(v.total)}</span></div>${v.tasa && h`<p class="gris n">${L.bs(L.usdABs(v.total, v.tasa))} a ${L.verTasa(v.tasa)}</p>`}</div>
      ${v.pagos.length > 0 && h`<div>${v.pagos.map((p) => h`<div class="lin"><span>${{ cobro: '', abono: 'Abono · ', vuelto: 'Vuelto · ', devolucion: 'Devuelto · ' }[p.tipo]}${L.nombrePago(p)}<small>${fecha(p.fecha)}</small></span><span>${L.importe(p.monto, p.moneda)}${p.moneda === 'VES' && h`<small>${L.usd(p.usd)}</small>`}</span></div>`)}</div>`}
      ${verCostos() && v.estado === 'vigente' && !recien && !(v.importada && v.lineas.some((l) => l.costo === null)) && h`<p class="gris">Ganancia: ${L.usd(L.resumen([v], v.fecha, v.fecha + 1).ganancia)}${v.lineas.some((l) => l.costo === null) && ' (hay productos sin costo)'}</p>`}`,
    pie: v.estado === 'anulada' ? L.porDevolver(v) > 0 && h`<button type="button" class="b p" data-a="devolver" data-id="${v.id}">Ya devolví ${L.usd(L.porDevolver(v))}</button>` : h`${!recien && h`<button type="button" class="b rojo" data-a="anular" data-id="${v.id}">Anular</button>`}<button type="button" class="b" data-a="editar-venta" data-id="${v.id}">Editar</button>${debe > 0 && h`<button type="button" class="b" data-a="abonar" data-id="${v.id}">Registrar abono</button>`}<button type="button" class="b" data-a="nota" data-id="${v.id}">Nota de entrega</button>${recien && h`<button type="button" class="b p" data-a="cerrar">Listo</button>`}`,
  });
}
// Corregir una venta de cualquier día. Las reglas de dinero y existencias están en L.editarVenta.
function editarVenta(id) {
  const v = S.ventas.find((x) => x.id === id), c = cliente(v.cliente_id), cedula0 = c?.cedula || v.nota?.cedula || '', nombre0 = c?.nombre || v.nota?.cliente || '', hoy = ymd(Date.now()), debia = L.saldo(v) > 0;
  const E = { lineas: v.lineas.map((l) => ({ ...l })), pagos: v.pagos.filter((p) => p.tipo === 'cobro' || p.tipo === 'abono').map((p) => ({ ...p })), desc: v.descuento, tasa: v.tasa }, vuelto0 = v.pagos.find((p) => p.tipo === 'vuelto');
  const usados = new Set([...E.pagos, ...(vuelto0 ? [vuelto0] : [])].map((p) => p.metodo)), ms = [...L.METODOS.filter((m) => S.negocio.metodos.includes(m.id) || usados.has(m.id)), ...(usados.has('otro') ? [{ id: 'otro', nombre: L.nombrePago(E.pagos.find((p) => p.metodo === 'otro')), moneda: 'USD' }] : [])], ves = (m) => L.metodo(m).moneda === 'VES';
  const total = () => L.totalDe(E.lineas, E.desc).total, falta = () => total() - L.usdEditados(v, E.pagos, E.tasa).reduce((s, x) => s + x, 0);
  // Si la venta estaba pagada justa, el último pago que nadie ha escrito a mano sigue al total.
  const completar = (p) => { p.monto = L.montoEditado(v, E.pagos, p, total(), E.tasa); }, sigue = !debia && !vuelto0;
  dialogo({
    titulo: v.importada ? 'Editar venta importada' : `Editar venta n.º ${v.numero}`,
    cuerpo: h`<div class="campos">${campo('fecha', 'Día', ymd(v.fecha), { tipo: 'date', extra: h`max="${hoy}" min="2000-01-01" required` })}${campo('tasa', 'Tasa de ese día', v.tasa ? L.verTasa(v.tasa) : '', { modo: 'decimal', nota: 'Bolívares por dólar' })}</div>
      <div><h3>Productos</h3><div id="e-lineas"></div><label class="c">Añadir un producto<input id="e-mas" list="e-prods" autocomplete="off" placeholder="Escribe su nombre"><datalist id="e-prods">${S.productos.map((p) => h`<option value="${p.nombre}">`)}</datalist></label>${v.importada && h`<p class="gris">Esta venta vino de otra app: corregirla no cambia tu inventario.</p>`}</div>
      <div><h3>Pagos</h3><div id="e-pagos"></div><button type="button" class="txt" id="e-otro">Añadir otro pago</button></div>
      <div class="campos"><label class="c">Nombre y apellido<input name="cliente" list="clientes" autocomplete="off" maxlength="120" placeholder="Opcional" value="${nombre0}"><datalist id="clientes">${S.clientes.map((x) => h`<option value="${x.nombre}">`)}</datalist></label>${campo('cedula', 'Cédula', cedula0, { extra: h`maxlength="30" placeholder="Opcional"` })}${campo('desc', 'Descuento en $', v.descuento ? L.paraCampo(v.descuento) : '', { modo: 'decimal' })}</div>
      <div class="res" aria-live="polite" id="e-res"></div><label class="c" id="e-vuelto">El vuelto lo doy en<select name="vuelto">${ms.filter((m) => m.id !== 'otro').map((m) => h`<option value="${m.id}" ${m.id === vuelto0?.metodo && 'selected'}>${m.nombre}</option>`)}</select></label>
      ${(S.negocio.credito || debia) && h`<label class="chk" id="e-cred"><input type="checkbox" name="credito" ${debia && 'checked'}>Dejar pendiente lo que falte</label>`}`,
    pie: h`<button type="button" class="b" data-a="ver-venta" data-id="${id}">Cancelar</button><button class="b p">Guardar cambios</button>`,
    alPintar: (f) => {
      const resumen = () => {
        const x = falta(), sinT = !E.tasa && E.pagos.some((p) => ves(p.metodo));
        $('#e-res').innerHTML = h`<div class="suma tot"><span>Total</span><span>${L.usd(total())}</span></div>${sinT ? h`<p>Escribe la tasa de ese día para cobrar en bolívares.</p>` : x > 0 ? h`<div class="suma"><b>${f.elements.credito?.checked ? 'Queda debiendo' : 'Falta'}</b><b>${L.usd(x)}</b></div>` : x < 0 ? h`<div class="suma"><b>Vuelto</b><b>${L.usd(-x)}</b></div>` : ''}`;
        $('#e-vuelto').hidden = x >= 0 || sinT;
      };
      const lineas = () => { $('#e-lineas').innerHTML = h`${E.lineas.map((l, i) => h`<div class="ed-l"><b>${l.nombre}</b><label class="c">Cantidad<input data-l="cant" data-i="${i}" inputmode="numeric" autocomplete="off" value="${l.cant ?? ''}"></label><label class="c">Precio $<input data-l="precio" data-i="${i}" inputmode="decimal" autocomplete="off" value="${l.precio == null ? '' : L.paraCampo(l.precio)}"></label><button type="button" data-fuera="${i}" aria-label="Quitar ${l.nombre}">×</button></div>`)}`; };
      const pagos = () => { $('#e-pagos').innerHTML = h`${E.pagos.map((p, i) => h`<div class="pago"><label class="c"><span class="${i && 'sr'}">Pagó con</span><select data-i="${i}">${ms.map((m) => h`<option value="${m.id}" ${m.id === p.metodo && 'selected'}>${m.nombre}</option>`)}</select></label><label class="c"><span class="${i && 'sr'}">${ves(p.metodo) ? 'Monto Bs' : 'Monto $'}</span><input data-i="${i}" inputmode="decimal" autocomplete="off" value="${p.monto === null ? '' : L.paraCampo(p.monto)}"></label><button type="button" data-quitar="${i}" aria-label="Quitar este pago">×</button></div>`)}`; };
      const ajustar = () => { const p = sigue && E.pagos.findLast((x) => !x.tocado && x.tipo !== 'abono'); if (p && falta()) { completar(p); pagos(); } resumen(); };
      $('#e-lineas').oninput = ({ target: t }) => { const l = E.lineas[t.dataset.i]; l[t.dataset.l] = t.dataset.l === 'cant' ? L.leerEntero(t.value) : L.leerDinero(t.value); ajustar(); };
      $('#e-lineas').onclick = (e) => { const i = e.target.dataset.fuera; if (i) { E.lineas.splice(i, 1); lineas(); ajustar(); } };
      const mas = () => { const q = plano($('#e-mas').value).trim(), p = q && S.productos.find((x) => plano(x.nombre).trim() === q); if (!p) return; const ya = E.lineas.find((l) => l.producto_id === p.id || (v.importada && l.prod === p.id)); if (ya && !ya.varios) ya.cant = (ya.cant || 0) + 1; else E.lineas.push({ producto_id: p.id, nombre: p.nombre, cant: 1, precio: p.detal }); $('#e-mas').value = ''; lineas(); ajustar(); };
      // «Cable» puede ser el comienzo de «Cable USB»: al escribir solo se añade si ningún otro empieza igual.
      $('#e-mas').oninput = (e) => { const q = plano(e.target.value).trim(); if (e.inputType === 'insertReplacementText' || !e.inputType || S.productos.filter((x) => plano(x.nombre).startsWith(q)).length === 1) mas(); };
      $('#e-mas').onchange = mas; $('#e-mas').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); mas(); } };
      $('#e-pagos').onchange = ({ target: t }) => { if (t.tagName !== 'SELECT') return; const p = E.pagos[t.dataset.i], vale = total() - falta(); p.metodo = t.value; p.monto = L.montoEditado(v, E.pagos, p, vale, E.tasa); pagos(); resumen(); };
      $('#e-pagos').oninput = ({ target: t }) => { if (t.tagName !== 'INPUT') return; const p = E.pagos[t.dataset.i]; p.monto = L.leerDinero(t.value); p.tocado = true; resumen(); };
      $('#e-pagos').onclick = (e) => { const i = e.target.dataset.quitar; if (i) { E.pagos.splice(i, 1); pagos(); resumen(); } };
      $('#e-otro').onclick = () => { const p = { metodo: ms.find((m) => !E.pagos.some((x) => x.metodo === m.id) && m.id !== 'otro')?.id || ms[0].id, monto: 0 }; E.pagos.push(p); completar(p); pagos(); resumen(); };
      f.elements.desc.oninput = (e) => { E.desc = e.target.value.trim() ? L.leerDinero(e.target.value) ?? 0 : 0; ajustar(); };
      // Con otra tasa, los bolívares que ya entraron valen distinto: se conserva el monto y se ve lo que falta o sobra.
      f.elements.tasa.oninput = (e) => { E.tasa = e.target.value.trim() ? L.leerTasa(e.target.value) : null; for (const p of E.pagos) if (ves(p.metodo) && !p.monto) completar(p); pagos(); resumen(); };
      if (f.elements.credito) f.elements.credito.onchange = resumen;
      usaCliente(f, 'cliente'); lineas(); pagos(); resumen();
    },
    alEnviar: async (d) => {
      if (d.desc.trim() && L.leerDinero(d.desc) === null) error('Revisa el descuento.');
      if (d.tasa.trim() && !(E.tasa >= 10000)) error('Escribe una tasa válida.');
      // Un monto mal escrito no puede borrar un pago: para quitarlo está su botón.
      if (E.pagos.some((p) => p.monto === null || (p.id && !p.monto))) error('Revisa el monto de cada pago. Para quitar uno, toca ×.');
      if (!d.fecha || d.fecha > hoy || d.fecha < '2000-01-01') error('Elige un día que no sea futuro.');
      const [a, m, n] = d.fecha.split('-').map(Number), cambia = d.fecha !== ymd(v.fecha);
      await guardar(async (t) => {
        const k = ctx(), x = await t.dame('ventas', id); if (JSON.stringify(x) !== JSON.stringify(v)) error('Esta venta cambió en otro equipo. Cierra y vuelve a abrirla.');
        const otra = d.cliente.trim() !== nombre0 || L.leerCedula(d.cedula) !== cedula0, cl = otra ? await ponCliente(t, d.cliente, d.cedula, k) : null;
        const ids = new Set([...x.lineas, ...E.lineas].map((l) => l.producto_id).filter(Boolean)), ps = (await Promise.all([...ids].map((i) => t.dame('productos', i)))).filter(Boolean);
        const r = L.editarVenta(x, { lineas: E.lineas, descuento: E.desc, tasa: E.tasa, pagos: E.pagos.filter((p) => p.monto > 0), vuelto_por: d.vuelto, credito: !!d.credito, cliente_id: otra ? cl?.id || null : x.cliente_id, ...(cambia && (d.fecha === hoy ? { fecha: k.ahora, anotada: null } : { fecha: new Date(a, m - 1, n, 12).getTime(), anotada: k.ahora })) }, ps, k);
        if (otra && x.nota) r.venta.nota = { ...x.nota, cliente: d.cliente.trim() || (d.cedula.trim() && cl?.nombre) || '', cedula: L.leerCedula(d.cedula), editada: k.ahora };
        t.pon('ventas', r.venta); t.ponLocal('productos', ...r.productos); t.pon('movimientos', ...r.movimientos);
      });
      if (cambia && vista() === 'ventas') verDia(new Date(a, m - 1, n).getTime());
      verVenta(id); avisar('Venta actualizada');
    },
  });
}
function abonar(id) {
  const v = S.ventas.find((x) => x.id === id), ms = metodos().filter((m) => m.moneda === 'USD' || tasa()), debe = L.saldo(v);
  dialogo({
    titulo: 'Registrar abono', cuerpo: h`<p>${cliente(v.cliente_id)?.nombre} debe <b>${L.usd(debe)}</b>${tasa() && `, hoy ${enBs(debe)}`}.</p><div class="campos"><label class="c">Pagó con<select name="metodo">${ms.map((m) => h`<option value="${m.id}">${m.nombre}</option>`)}</select></label>${campo('monto', 'Monto', '', { modo: 'decimal' })}</div>`, pie: h`<button class="b p" style="flex:1">Guardar abono</button>`,
    alEnviar: async (d) => { await guardar(async (t) => t.pon('ventas', L.abonar(await t.dame('ventas', id), { metodo: d.metodo, monto: L.leerDinero(d.monto), tasa: tasa() }, ctx()))); verVenta(id); avisar('Abono guardado'); },
  });
}
const anular = (id) => confirmar('¿Anular esta venta?', S.ventas.find((v) => v.id === id)?.importada ? 'Deja de contar en tus estadísticas y el dinero cobrado se registra como devuelto. Tu inventario no cambia, porque la venta viene de otra app.' : 'Los productos vuelven al inventario y el dinero cobrado se registra como devuelto. La venta queda en tu historial como anulada.', 'Anular venta', async () => {
  await guardar(async (t) => { const v = await t.dame('ventas', id), ps = (await Promise.all([...new Set(v.lineas.map((l) => l.producto_id).filter(Boolean))].map((x) => t.dame('productos', x)))).filter(Boolean), r = L.anularVenta(v, ps, ctx()); t.pon('ventas', r.venta); t.ponLocal('productos', ...r.productos); t.pon('movimientos', ...r.movimientos); });
  verVenta(id); avisar('Venta anulada');
});
function verCliente(id) {
  const c = cliente(id), vs = S.ventas.filter((v) => v.cliente_id === id), debe = vs.reduce((s, v) => s + L.saldo(v), 0), tel = L.telefonoWa(c.telefono);
  dialogo({
    titulo: c.nombre, cuerpo: h`${debe > 0 && h`<p>Debe <b>${L.usd(debe)}</b>.</p>`}<div class="campos">${campo('nombre', 'Nombre', c.nombre)}${campo('cedula', 'Cédula', c.cedula || '', { extra: h`maxlength="30"` })}${campo('telefono', 'WhatsApp', c.telefono, { tipo: 'tel' })}</div><div>${vs.slice(0, 20).map((v) => h`<div class="lin"><button type="button" class="txt" data-a="ver-venta" data-id="${v.id}">${nVenta(v)} · ${fecha(v.fecha)}</button><span>${L.usd(v.total)} ${etVenta(v)}</span></div>`)}</div>`,
    pie: h`${tel && h`<a class="b" target="_blank" rel="noopener" href="https://wa.me/${tel}">Abrir WhatsApp</a>`}<button class="b p">Guardar</button>`,
    alEnviar: async (d) => { if (!d.nombre.trim()) error('Escribe el nombre.'); await guardar(async (t) => t.pon('clientes', { ...(await t.dame('clientes', id)), nombre: d.nombre.trim(), cedula: L.leerCedula(d.cedula), telefono: d.telefono.trim(), actualizado: Date.now() })); cerrar(); avisar('Cliente guardado'); },
  });
}

// Al elegir un cliente conocido se completa su cédula, y al revés. Lo escrito a mano no se toca.
const mismaPersona = (a, b) => { const x = plano(a).split(/\s+/).filter(Boolean); return plano(b).split(/\s+/).some((p) => p && x.includes(p)); };
function usaCliente(f, campoNombre) {
  const n = f.elements[campoNombre], c = f.elements.cedula, antes = n.value; let puso = c.value;
  n.addEventListener('input', () => { const x = S.clientes.find((y) => plano(y.nombre) === plano(n.value).trim()); if (x && (!c.value || c.value === puso)) c.value = puso = x.cedula || ''; });
  // Si se cambia por otra persona, la cédula anterior no es suya. Corregir una letra del nombre no la borra.
  n.addEventListener('change', () => { if (c.value && c.value === puso && !S.clientes.some((y) => plano(y.nombre) === plano(n.value).trim()) && !mismaPersona(antes, n.value)) c.value = puso = ''; });
  c.addEventListener('change', () => { c.value = L.leerCedula(c.value); const x = c.value && S.clientes.find((y) => y.cedula && L.mismaCedula(y.cedula, c.value)); if (x && !n.value.trim()) n.value = x.nombre; });
}
// Busca o crea el cliente dentro de la transacción. Sin nombre ni cédula, la venta queda sin cliente.
async function ponCliente(t, nombre, cedula, c) {
  nombre = nombre.trim(); cedula = L.leerCedula(cedula); if (!nombre && !cedula) return null;
  const cs = await t.todos('clientes', S.negocio.id), x = L.ubicaCliente(cs, { nombre, cedula });
  if (x) { if (cedula && !x.cedula) t.pon('clientes', { ...x, cedula, actualizado: c.ahora }); return x; }
  if (!nombre) error('Escribe también el nombre y el apellido.');
  const y = { id: uid(), negocio_id: S.negocio.id, nombre, cedula, telefono: '', creado: c.ahora, actualizado: c.ahora }; t.pon('clientes', y); return y;
}

/* nota de entrega: los datos quedan fijos al emitirla; solo el cliente se puede añadir o corregir después */
function clienteNota(id) {
  const { nota: o } = S.ventas.find((x) => x.id === id);
  dialogo({
    titulo: 'Datos del cliente', cuerpo: h`<p>Salen en la nota de entrega. Son opcionales.</p><div class="campos"><label class="c t">Nombre y apellido<input name="nombre" list="clientes" autocomplete="off" maxlength="120" value="${o.cliente}"><datalist id="clientes">${S.clientes.map((c) => h`<option value="${c.nombre}">`)}</datalist></label>${campo('cedula', 'Cédula', o.cedula || '', { clase: 't', extra: h`maxlength="30" placeholder="V-12.345.678"` })}</div>`,
    pie: h`<button type="button" class="b" data-a="nota" data-id="${id}">Volver</button><button class="b p">Guardar</button>`, alPintar: (f) => usaCliente(f, 'nombre'),
    alEnviar: async (d) => {
      await guardar(async (t) => {
        const c = ctx(), x = await t.dame('ventas', id), nombre = d.nombre.trim(), cedula = L.leerCedula(d.cedula); let cl = x.cliente_id && await t.dame('clientes', x.cliente_id);
        // La venta conserva su cliente: una deuda no puede pasar a otra persona por cambiar el nombre de la nota.
        if (!cl) cl = await ponCliente(t, nombre, cedula, c);
        else if (cedula && cedula !== cl.cedula && (!nombre || plano(nombre) === plano(cl.nombre)) && !(await t.todos('clientes', S.negocio.id)).some((y) => y.id !== cl.id && y.cedula && L.mismaCedula(y.cedula, cedula))) t.pon('clientes', { ...cl, cedula, actualizado: c.ahora });
        t.pon('ventas', { ...x, cliente_id: cl?.id || null, nota: { ...x.nota, cliente: nombre || (cedula && cl?.nombre) || '', cedula, editada: c.ahora }, actualizado: c.ahora });
      });
      nota(id); avisar('Nota actualizada');
    },
  });
}
async function nota(id) {
  let v = S.ventas.find((x) => x.id === id);
  if (!v.nota) v = await guardar(async (t) => {
    const n = await t.dame('negocios', S.negocio.id), x = await t.dame('ventas', id); if (x.nota) return x;
    const c = cliente(x.cliente_id), y = { ...x, nota: { numero: n.sigNota, fecha: Date.now(), negocio: { nombre: n.nombre, telefono: n.telefono, web: n.web, fiscal: n.fiscal, pie: n.pie || '' }, cliente: c?.nombre || '', cedula: c?.cedula || '' }, actualizado: Date.now() };
    t.pon('ventas', y); t.ponLocal('negocios', { ...n, sigNota: n.sigNota + 1 }); return y;
  });
  const { nota: o } = v, num = String(o.numero).padStart(5, '0'), f = o.negocio.fiscal, debe = L.saldo(v), cl = cliente(v.cliente_id), tel = !o.cliente || mismaPersona(cl?.nombre, o.cliente) ? L.telefonoWa(cl?.telefono) : '', enl = L.enlaceNegocio(o.negocio);
  const texto = [`*${o.negocio.nombre}*`, `Nota de entrega n.º ${num} · ${fecha(v.fecha)}`, v.editada > o.fecha ? `Corregida el ${fecha(v.editada)}` : null, o.cliente ? `Cliente: ${o.cliente}` : null, o.cedula ? L.verCedula(o.cedula) : null, '', ...v.lineas.map((l) => `${l.varios ? l.nombre : `${l.cant} × ${l.nombre}`}: ${L.usd(l.cant * l.precio)}`), v.descuento ? `Descuento: ${L.usd(-v.descuento)}` : null, `*Total: ${L.usd(v.total)}*`, debe > 0 ? `Pendiente: ${L.usd(debe)}` : null, '', o.negocio.pie || null, '¡Gracias por tu compra!', enl || null, '_Documento no fiscal_'].filter((x) => x !== null).join('\n');
  dialogo({
    titulo: 'Nota de entrega',
    cuerpo: h`<div class="papel"><div class="suma"><div>${logo()}<h3>${f?.razon || o.negocio.nombre}</h3>${f?.rif && h`<p>RIF ${f.rif}</p>`}${f?.direccion && h`<p>${f.direccion}</p>`}<p class="gris">${o.negocio.telefono}</p></div><div class="n"><b>N.º ${num}</b><p class="gris">${fecha(v.fecha)}</p>${v.editada > o.fecha && h`<p class="gris">Corregida el ${fecha(v.editada)}</p>`}</div></div>${(o.cliente || o.cedula) && h`<div>${o.cliente && h`<p>Cliente: ${o.cliente}</p>`}${o.cedula && h`<p>${L.verCedula(o.cedula)}</p>`}</div>`}<table><thead><tr><th>Producto</th><th class="n">Cant.</th><th class="n">Precio</th><th class="n">Total</th></tr></thead><tbody>${v.lineas.map((l) => h`<tr><td>${l.nombre}</td><td class="n">${l.cant}</td><td class="n">${L.usd(l.precio)}</td><td class="n">${L.usd(l.cant * l.precio)}</td></tr>`)}</tbody></table><div>${v.descuento > 0 && h`<div class="suma"><span>Descuento</span><span>${L.usd(-v.descuento)}</span></div>`}<div class="suma tot"><span>Total</span><span>${L.usd(v.total)}</span></div>${debe > 0 && h`<div class="suma"><span>Pendiente</span><b>${L.usd(debe)}</b></div>`}</div>${o.negocio.pie && h`<p id="n-pie"><b>${o.negocio.pie}</b></p>`}<p class="gris">Documento no fiscal. No sustituye a la factura.</p></div><button type="button" class="txt no-imp" data-a="cliente-nota" data-id="${id}">${o.cliente || o.cedula ? 'Cambiar datos del cliente' : 'Añadir nombre y cédula del cliente'}</button>`,
    pie: h`<button type="button" class="b" data-a="imprimir">Imprimir o PDF</button><a class="b p" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">Enviar por WhatsApp</a>`,
  });
}

/* tasa */
function dialogoTasa(despues) {
  let origen = S.negocio.tasa?.origen === 'oficial' ? 'oficial' : 'manual';
  dialogo({
    titulo: 'Tasa del día', cuerpo: h`${campo('tasa', 'Bolívares por dólar', tasa() ? L.verTasa(tasa()) : '', { modo: 'decimal', nota: S.negocio.tasa ? `Guardada el ${fecha(S.negocio.tasa.fecha)}. Cada venta conserva la tasa con la que se hizo.` : 'Cada venta conserva la tasa con la que se hizo.' })}<button type="button" class="b" id="t-of">Traer la tasa del BCV</button><p class="gris" id="t-res" role="status">Necesita internet. La consulta DolarApi, un servicio externo.</p><label class="chk"><input type="checkbox" name="auto" ${S.negocio.tasaAuto !== false && 'checked'}><span>Actualizar sola cada día<small class="gris">Usa la tasa del BCV. Si hoy escribes otra a mano, vale solo por hoy.</small></span></label>`,
    pie: h`<button class="b p" style="flex:1">Usar esta tasa</button>`,
    alPintar: (f) => {
      f.elements.tasa.oninput = () => (origen = 'manual');
      $('#t-of').onclick = async () => {
        const r = $('#t-res'); r.textContent = 'Consultando…';
        try { const x = await L.tasaOficial(ymd(Date.now())); if (!x) throw 0; f.elements.tasa.value = L.verTasa(x.valor); origen = 'oficial'; r.textContent = `Tasa del BCV del ${fecha(new Date(`${x.fecha}T12:00`))}. Revísala antes de usarla.`; }
        catch { r.textContent = 'No se pudo consultar. Escríbela a mano.'; }
      };
    },
    alEnviar: async (d) => { const valor = L.leerTasa(d.tasa); if (!valor || valor < 10000) error('Escribe una tasa válida.'); await guardarNegocio({ tasa: { valor, fecha: Date.now(), origen }, tasaAuto: !!d.auto }); cerrar(); if (typeof despues === 'function') despues(); else avisar('Tasa actualizada'); },
  });
}

/* ajustes */
const PLANES = [
  ['Gratis', '$0', 'Inventario, ventas al detal y al mayor, pagos mixtos y copias de seguridad.'],
  ['Pro', '$10 al mes', 'Notas de entrega, ventas a crédito, costos con clave y ganancias.'],
  ['Premium', '$25 al mes', `Varios negocios, estadísticas${hayNube() ? ' y tu cuenta en varios dispositivos' : ''}${hayIA() ? ', con el asistente que lee fotos y PDF' : ''}.`],
];
const seccion = (t, d, c) => h`<section class="aj"><div><h2>${t}</h2><p class="sub">${d}</p></div><div class="pan">${c}</div></section>`;
function ajustes() {
  const n = S.negocio, f = n.fiscal;
  return h`<div class="cab"><h1>Ajustes</h1></div>
  ${seccion('Tu negocio', 'Aparece en tus notas de entrega. Si no tienes página web, tus clientes verán el enlace a tu WhatsApp.', h`<div class="lista"><div class="lin"><span>Nombre</span><b>${n.nombre}</b></div><div class="lin"><span>Logo</span><span>${n.logo ? logo() : h`<button class="txt" data-a="editar-negocio">Añadir</button>`}</span></div><div class="lin"><span>WhatsApp</span><span>${n.telefono || '—'}</span></div><div class="lin"><span>Página web</span><span>${n.web ? h`<a target="_blank" rel="noopener" href="${L.enlaceNegocio(n)}">${n.web.replace(/^https?:\/\//i, '')}</a>` : h`<button class="txt" data-a="editar-negocio" data-id="web">Añadir</button>`}</span></div><div class="lin"><span>Pie de la nota</span><span>${n.pie || h`<button class="txt" data-a="editar-negocio" data-id="pie">Añadir</button>`}</span></div><div class="lin"><span>Datos fiscales</span><span>${f?.rif || 'Sin registrar'}</span></div></div><button class="b" data-a="editar-negocio">Editar</button>`)}
  ${hayNube() && seccion('Tu cuenta', 'Con tu correo y tu contraseña usas el mismo inventario en cualquier dispositivo. Sin internet la app sigue funcionando y se pone al día al volver.', S.cuenta ? h`<div class="lista"><div class="lin"><span>Correo</span><b>${S.cuenta.correo}</b></div><div class="lin"><span>Estado</span><span class="nube e-${S.nube}">${textoNube()}</span></div></div><div class="fila">${S.nube === 'sesion' && h`<button class="b p" data-a="cuenta" data-id="entrar">Volver a entrar</button>`}<button class="b" data-a="cambiar-clave">Cambiar contraseña</button><button class="b" data-a="salir">Cerrar sesión</button></div>` : h`<div class="fila"><button class="b p" data-a="cuenta">Crear cuenta</button><button class="b" data-a="cuenta" data-id="entrar">Ya tengo cuenta</button></div>`)}
  ${hayAsistentes() && S.cuenta && seccion('Asistentes', 'Conecta Claude, Codex, Antigravity u otro asistente para consultar tu inventario y anotar ventas conversando. Nunca ven tus costos y siempre piden confirmación.', h`<button class="b" data-a="asistentes">Ver y conectar</button>`)}
  ${seccion('Cobros', 'Elige qué métodos aceptas. Las deudas siempre se guardan en dólares.', h`<div class="lista">${L.METODOS.map((m) => h`<label class="chk"><input type="checkbox" data-metodo="${m.id}" ${n.metodos.includes(m.id) && 'checked'}>${m.nombre}</label>`)}</div><label class="chk"><input type="checkbox" data-credito ${n.credito && 'checked'}>Permitir ventas a crédito</label><label class="chk"><input type="checkbox" data-mayor ${alMayor() && 'checked'}><span>Vender también al mayor<small class="gris">Cada producto puede tener un segundo precio y al vender eliges cuál usar.</small></span></label>`)}
  ${seccion('Clave para los costos', 'Oculta costos y ganancias a quien use la app contigo. Protege la pantalla, pero no cifra los datos del dispositivo.', n.clave ? h`<p>Clave activada. ${S.abierto ? 'Ahora se ven los costos.' : 'Los costos están ocultos.'}</p><div class="fila"><button class="b" data-a="${S.abierto ? 'bloquear' : 'desbloquear'}">${S.abierto ? 'Ocultar costos' : 'Ver costos'}</button><button class="b" data-a="quitar-clave">Quitar clave</button></div>` : h`<button class="b" data-a="poner-clave">Crear clave</button>`)}
  ${seccion('Copia de seguridad', S.cuenta ? 'Tus datos ya están en tu cuenta. Una copia te sirve para guardarlos también por tu lado.' : 'Todo vive en este dispositivo. Si se daña o borras los datos del navegador, solo podrás recuperarlo con una copia.', h`<p>${n.respaldo ? `Última copia: ${fecha(n.respaldo)}, ${hora(n.respaldo)}.` : 'Aún no has guardado ninguna.'}</p><div class="fila"><button class="b p" data-a="respaldar">Guardar copia</button><button class="b" data-a="restaurar">Recuperar una copia</button></div><p class="gris">Guárdala fuera del teléfono: en Google Drive o en tu correo. Incluye tus costos.</p>`)}
  ${seccion('Negocios', 'Cada uno tiene su inventario, sus ventas y sus clientes por separado.', h`<div class="lista">${S.negocios.map((x) => h`<div class="lin"><span>${x.nombre}</span>${x.id === n.id ? h`<span class="et ok">Abierto</span>` : h`<span class="fila"><button class="txt" data-a="borrar-negocio" data-id="${x.id}">Eliminar</button><button class="txt" data-a="cambiar" data-id="${x.id}">Abrir</button></span>`}</div>`)}</div><button class="b" data-a="otro-negocio">Añadir otro negocio</button>`)}
  ${seccion('Plan', 'Crecea está en pruebas: todo lo que ya funciona está abierto y no se cobra nada.', h`<div class="plan">${PLANES.map(([a, p, d]) => h`<div><b>${a}</b><p>${p}</p><p class="gris">${d}</p></div>`)}</div>`)}
  ${instalar && seccion('Instalar', 'Ponla en tu pantalla de inicio y ábrela como cualquier otra app.', h`<button class="b" data-a="instalar">Instalar Crecea</button>`)}`;
}
function editarNegocio(foco) {
  const n = S.negocio, f = n.fiscal || {}; let im;
  dialogo({
    titulo: 'Tu negocio', cuerpo: h`${campoLogo(n.logo)}<div class="campos">${campo('nombre', 'Nombre', n.nombre, { clase: 't' })}${campo('telefono', 'WhatsApp', n.telefono, { tipo: 'tel' })}${campo('web', 'Página web', n.web, { nota: 'Opcional', modo: 'url' })}${campo('pie', 'Texto al pie de la nota de entrega', n.pie || '', { clase: 't', nota: 'Opcional. Por ejemplo, tu garantía o tu política de cambios. Sale en las notas nuevas.', extra: h`maxlength="200"` })}</div><h3>Datos fiscales</h3><p class="gris">Déjalos vacíos si aún no tienes registro. Crecea emite notas de entrega, no facturas fiscales.</p><div class="campos">${campo('razon', 'Razón social', f.razon)}${campo('rif', 'RIF', f.rif)}${campo('direccion', 'Dirección fiscal', f.direccion, { clase: 't' })}</div>`, pie: h`<button class="b p" style="flex:1">Guardar</button>`,
    alPintar: (f) => { im = usaImagen(f, leerLogo, MAS); if (foco) f.elements[foco].focus(); },
    alEnviar: async (d) => {
      delete d.archivo; for (const k in d) d[k] = d[k].trim();
      if (!d.nombre) error('Escribe el nombre de tu negocio.');
      if (!L.webValida(d.web)) error('Revisa la dirección de tu página web.');
      await guardarNegocio({ ...(im.valor !== undefined && { logo: im.valor }), nombre: d.nombre, telefono: d.telefono, web: d.web, pie: d.pie, fiscal: d.razon || d.rif || d.direccion ? { razon: d.razon, rif: d.rif, direccion: d.direccion } : null });
      cerrar(); avisar('Datos guardados');
    },
  });
}

/* asistentes: cada conexión tiene su llave y se quita cuando se quiera */
const ASISTENTES = ['Claude', 'Codex', 'Antigravity', 'WhatsApp', 'Otro'];
async function asistentes() {
  const id = S.negocio.id; let cs;
  try { cs = await conNube((n) => n.conexiones(id)); if (!Array.isArray(cs)) error('Vuelve a entrar en tu cuenta.'); } catch (x) { return avisar(x.message); }
  dialogo({
    titulo: 'Asistentes', cuerpo: h`${cs.length ? h`<div class="lista">${cs.map((c) => h`<div class="lin"><span>${c.nombre}<small class="gris">${c.usada ? `Se usó el ${fecha(Date.parse(c.usada))}, ${hora(Date.parse(c.usada))}` : 'Todavía sin usar'}</small></span><button type="button" class="txt" data-a="desconectar" data-id="${c.id}">Quitar</button></div>`)}</div>` : h`<p class="gris">Aún no hay ninguno conectado a ${S.negocio.nombre}.</p>`}<h3>Conectar uno</h3><div class="fila">${ASISTENTES.map((a) => h`<button type="button" class="b" data-a="conectar" data-id="${a}">${a}</button>`)}</div>`,
    pie: h`<button type="button" class="b" data-a="cerrar">Cerrar</button>`,
  });
}
async function conectarAsistente(nombre) {
  const llave = `crc_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')}`, url = CONFIG.conexion;
  try { const h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(llave))); if (await conNube((n) => n.conectar(S.negocio.id, nombre, h)) === sinVerificar) error('Vuelve a entrar en tu cuenta.'); } catch (x) { return avisar(x.message); }
  const win = /win/i.test(navigator.userAgent), orden = nombre === 'Claude' ? `claude mcp add --transport http --scope user crecea ${url} --header "Authorization: Bearer ${llave}"`
    : nombre === 'Codex' ? `${win ? `setx CRECEA_LLAVE "${llave}"; ` : `echo 'export CRECEA_LLAVE="${llave}"' >> ~/.profile; `}codex mcp add crecea --url ${url} --bearer-token-env-var CRECEA_LLAVE` : '';
  const dato = (t, v) => h`<div class="copia"><span>${t}</span><code>${v}</code><button type="button" class="b" data-copia="${v}">Copiar</button></div>`;
  dialogo({
    titulo: `Conectar ${nombre === 'Otro' ? 'un asistente' : nombre}`, cuerpo: h`${orden ? h`<p>Copia esta orden, pégala en ${win ? 'PowerShell' : 'la terminal'} y pulsa Intro. Después cierra ${nombre} y vuelve a abrirlo.</p>${dato('Orden', orden)}`
      : nombre === 'WhatsApp' ? h`<p>Pega esta llave cuando el activador del bot de WhatsApp te la pida.</p>${dato('Llave', llave)}`
      : h`<p>${nombre === 'Antigravity' ? 'En Antigravity abre Plugins, Installed, MCP Servers, pulsa + y después Custom. Pega la dirección y, en Other options, añade una cabecera con este nombre y este valor.' : 'Añade un servidor MCP remoto con esta dirección y esta cabecera.'}</p>${dato('Dirección', url)}${dato('Nombre de la cabecera', 'Authorization')}${dato('Valor de la cabecera', `Bearer ${llave}`)}`}<p class="gris">La llave solo se muestra ahora. Trátala como una contraseña: quien la tenga puede ver y anotar ventas de ${S.negocio.nombre}. Si se pierde, quítala y conecta otra vez.</p>`,
    pie: h`<button type="button" class="b" data-a="asistentes">Listo</button>`,
    alPintar: (f) => { f.addEventListener('click', async (e) => { const b = e.target.closest('[data-copia]'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copia); b.textContent = 'Copiado'; } catch { getSelection().selectAllChildren(b.previousElementSibling); } }); },
  });
}
const quitarAsistente = (id) => confirmar('¿Quitar este asistente?', 'Deja de tener acceso al momento. Las ventas que anotó se conservan.', 'Quitar', async () => { await conNube((n) => n.desconectar(id)); cerrar(); avisar('Asistente quitado'); });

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
  await guardar(async (t) => { for (const n of S.negocios) t.ponLocal('negocios', { ...(await t.dame('negocios', n.id)), respaldo: ahora }); });
  const datos = await db.leerTodo();
  descargar(`copia-crecea-${new Date(ahora - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'crecea', version: 1, fecha: ahora, datos }), 'application/json');
  avisar('Copia descargada');
}
function copiaValida(j) {
  const ent = Number.isInteger, tx = (x) => typeof x === 'string' && x, D = j?.datos;
  if (D && !D.fotos) D.fotos = []; // copias anteriores a las fotos
  if (j?.app !== 'crecea' || j.version !== 1 || !db.ALMACENES.every((a) => Array.isArray(D?.[a]) && D[a].every((x) => tx(x?.id)) && new Set(D[a].map((x) => x.id)).size === D[a].length)) return false;
  const ns = new Set(D.negocios.map((n) => n.id)), de = (x) => ns.has(x.negocio_id);
  const alDia = (n) => D.ventas.every((v) => v.negocio_id !== n.id || (v.numero < n.sigVenta && (!v.nota || v.nota.numero < n.sigNota)));
  return ns.size > 0 && D.negocios.every(alDia) && D.negocios.every((n) => tx(n.nombre) && Array.isArray(n.metodos) && ent(n.sigVenta) && ent(n.sigNota) && (!n.tasa || ent(n.tasa.valor)))
    && D.productos.every((p) => de(p) && tx(p.nombre) && ent(p.detal) && ent(p.stock)) && D.clientes.every((c) => de(c) && tx(c.nombre)) && D.movimientos.every((m) => de(m) && ent(m.cant)) && D.fotos.every((f) => valido('fotos', f) && de(f))
    && D.ventas.every((v) => de(v) && ent(v.total) && ent(v.fecha) && Array.isArray(v.lineas) && ent(v.numero) && v.lineas.every((l) => tx(l.nombre) && ent(l.cant) && ent(l.precio)) && Array.isArray(v.pagos) && v.pagos.every((p) => ent(p.usd) && ent(p.monto) && L.metodo(p.metodo)));
}
const restaurar = () => dialogo({
  titulo: 'Recuperar una copia', cuerpo: h`<p>${S.negocio ? (S.cuenta ? 'La copia se suma a lo que hay en tu cuenta. Si algo está en los dos sitios, queda lo más reciente.' : 'La copia sustituye todo lo que hay ahora en este dispositivo, en todos tus negocios.') : 'Elige el archivo que guardaste desde Crecea.'}</p><label class="c">Archivo de la copia<input type="file" name="archivo" accept=".json,application/json"></label>`, pie: h`<button class="b ${S.negocio && !S.cuenta ? 'rojo' : 'p'}">${S.negocio && !S.cuenta ? 'Sustituir mis datos' : 'Recuperar'}</button>`,
  alEnviar: async (_, f) => {
    const a = f.elements.archivo.files[0]; if (!a) error('Elige el archivo de la copia.');
    let j; try { j = JSON.parse(await a.text()); } catch { error('Ese archivo no es una copia de Crecea.'); }
    if (!copiaValida(j)) error('Ese archivo no es una copia de Crecea o está dañado.');
    j.datos.movimientos.push(...cuadrar(j.datos.productos, j.datos.movimientos, j.datos.ventas));
    if (S.cuenta) { await aplicar(db.ALMACENES.flatMap((a) => j.datos[a].map((d) => ({ a, d }))), { subir: true }); sincro?.subir(); }
    else await db.transaccion(async (t) => { for (const x of db.ALMACENES) { t.vacia(x); t.ponLocal(x, ...j.datos[x]); } });
    cambiarA(j.datos.negocios[0].id); canal?.postMessage('cambio'); cerrar(); location.hash = 'inicio'; await refrescar(); avisar(`Copia del ${fecha(j.fecha)} recuperada`);
  },
});
// Un texto que empiece por = + - @ Excel lo ejecutaría como fórmula.
const celda = (x) => { const s = String(x ?? ''); return `"${(/^[=+\-@\t]/.test(s) && typeof x === 'string' ? `'${s}` : s).replace(/"/g, '""')}"`; };
const csv = (filas) => '\ufeff' + filas.map((f) => f.map(celda).join(';')).join('\r\n');
const exportar = () => descargar('ventas-crecea.csv', csv([['Número', 'Fecha', 'Cliente', 'Cédula', 'Productos', 'Total $', 'Pagado $', 'Debe $', 'Tasa', 'Estado', ...(verCostos() ? ['Ganancia $'] : [])], ...S.ventas.map((v) => [v.importada ? v.importada.ref : v.numero, cuando(v).replace(',', ''), cliente(v.cliente_id)?.nombre || '', cliente(v.cliente_id)?.cedula || '', v.lineas.map((l) => (l.varios ? l.nombre : `${l.cant} x ${l.nombre}`)).join(', '), ...[v.total, L.pagado(v), L.saldo(v)].map((c) => ({ toString: () => L.paraCampo(c) })), v.tasa ? L.verTasa(v.tasa) : '', v.estado, ...(verCostos() ? [v.importada && v.lineas.some((l) => l.costo === null) ? '' : { toString: () => L.paraCampo(L.resumen([v], 0, Infinity).ganancia) }] : [])])]), 'text/csv');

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
  await db.transaccion(async (t) => { t.ponLocal('negocios', n); t.ponLocal('productos', ...prods); t.ponLocal('clientes', ...cl); t.ponLocal('ventas', ...V); });
  cambiarA(n.id); location.hash = 'inicio'; await refrescar();
}
async function salirDemo() {
  await db.transaccion((t) => t.quitaNegocio(S.negocio.id));
  delete localStorage.crecea_negocio; canal?.postMessage('cambio'); location.hash = ''; await refrescar();
}

/* ---------- acciones ---------- */
let instalar = null;
const A = {
  cerrar, tasa: () => dialogoTasa(), cobrar: () => cobrar(), dia: () => dialogoDia(), hoy: () => { S.dia = null; pintar(); avisar('Las próximas ventas serán de hoy'); }, importar, exportar, demo, 'salir-demo': salirDemo, nota, 'cliente-nota': clienteNota, historial, 'deshacer-lote': deshacerLote, 'plantilla-ventas': plantillaVentas, abonar, anular, 'editar-venta': editarVenta, 'ver-dia': (k) => verDia(Number(k)), 'vender-dia': () => { const k = diaVer(), va = () => { location.hash = 'vender'; }; if (S.ver === null) { S.dia = null; return va(); } if (S.dia && inicioDia(new Date(S.dia.fecha)) === k) return va(); dialogoDia(va, ymd(k)); }, 'ver-venta': (id) => verVenta(id), 'ver-cliente': verCliente,
  producto: dialogoProducto, imprimir: () => print(), 'editar-negocio': editarNegocio, 'poner-clave': ponerClave, bloquear,
  desbloquear: () => pedirClave('Ver costos', 'Ver costos', abrirCostos), 'quitar-clave': () => pedirClave('Quitar clave', 'Quitar clave', async () => { S.abierto = false; await guardarNegocio({ clave: null }); avisar('Clave quitada'); }),
  respaldar: () => conPermiso(respaldar), restaurar: () => (S.negocio ? conPermiso(restaurar) : restaurar()),
  devolver: async (id) => { await guardar(async (t) => t.pon('ventas', L.devolver(await t.dame('ventas', id), ctx()))); verVenta(id); avisar('Devolución registrada'); },
  acceso: (m) => { S.acceso = m; bienvenida(); }, 'sin-cuenta': () => { S.sinCuenta = true; bienvenida(); }, 'con-cuenta': () => { S.sinCuenta = false; S.acceso = 'crear'; bienvenida(); }, cuenta: dialogoCuenta, asistentes, conectar: conectarAsistente, desconectar: quitarAsistente, olvido, 'cambiar-clave': cambiarClave, salir: salirCuenta,
  estadisticas: () => { S.tab = 'resumen'; S.est = 'mes'; S.ref = Date.now(); S.barra = null; location.hash = 'ventas'; },
  est: (k) => { S.est = k; S.barra = null; S.ref = Date.now(); pintar(); animaGraf(); }, ir: (n) => { S.ref = L.mueve(S.est, S.ref, +n); S.barra = null; pintar(); animaGraf(); },
  barra: (i) => { S.barra = S.barra === +i ? null : +i; pintar(); $(`[data-a=barra][data-id="${i}"]`)?.focus({ preventScroll: true }); },
  'entrar-barra': () => { const e = L.periodo(S.est, S.ref, S.ventas).barras[S.barra]; S.ref = e.desde; S.est = S.est === 'todo' ? 'anio' : 'mes'; S.barra = null; pintar(); animaGraf(); },
  cat: (c) => { S.cat = c; $('#lista').innerHTML = listaVender(); document.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === c)); },
  'borrar-negocio': (id) => { const n = S.negocios.find((x) => x.id === id); confirmar(`¿Eliminar ${n.nombre}?`, 'Se quitan su inventario, sus ventas y sus clientes. Guarda antes una copia si los vas a necesitar.', 'Eliminar', async () => { await guardar(async (t) => t.pon('negocios', { ...(await t.dame('negocios', id)), baja: Date.now(), actualizado: Date.now() })); avisar('Negocio eliminado'); }); },
  modo: (m) => { S.modo = m; pintar(); }, vaciar: () => { S.carro.clear(); pintarVenta(); },
  mas: (id) => { const p = S.productos.find((x) => x.id === id), n = S.carro.get(id) || 0; if (n < p.stock) S.carro.set(id, n + 1); pintarVenta(id); if (!n && S.carro.size === 1) $('.flota')?.classList.add('llega'); const b = $(`.paso [data-a=mas][data-id="${id}"]`); b?.focus({ preventScroll: true }); b?.previousElementSibling?.classList.add('salta'); },
  menos: (id) => { const n = S.carro.get(id) - 1; n > 0 ? S.carro.set(id, n) : S.carro.delete(id); pintarVenta(id); ($(`[data-a=menos][data-id="${id}"]`) || $(`.paso [data-a=mas][data-id="${id}"]`))?.focus({ preventScroll: true }); },
  tab: (t) => { S.tab = t; S.busca = ''; S.tope = 60; pintar(true); }, 'mas-ventas': () => { S.tope = document.querySelectorAll('#lista tr[data-a]').length + 60; pintar(); }, 'ver-pocos': () => { S.filtro = 'pocos'; S.busca = ''; location.hash = 'inventario'; },
  cambiar: async (id) => { cambiarA(id); location.hash = 'inicio'; await refrescar(); },
  'otro-negocio': () => dialogo({ titulo: 'Añadir otro negocio', cuerpo: campo('nombre', 'Nombre del negocio'), pie: h`<button class="b p" style="flex:1">Crear negocio</button>`, alEnviar: async (d) => { if (!d.nombre.trim()) error('Escribe el nombre.'); if (S.negocios.some((n) => plano(n.nombre).trim() === plano(d.nombre).trim())) error('Ya tienes un negocio con ese nombre.'); await crearNegocio({ nombre: d.nombre.trim() }); cerrar(); } }),
  'borrar-producto': (id) => confirmar('¿Eliminar este producto?', 'Deja de aparecer en tu inventario. Las ventas que ya hiciste con él se conservan.', 'Eliminar', async () => { await guardar(async (t) => t.pon('productos', { ...(await t.dame('productos', id)), baja: Date.now(), actualizado: Date.now() })); S.carro.delete(id); pintar(); avisar('Producto eliminado'); }),
  plantilla: () => descargar('plantilla-crecea.csv', csv([['Nombre', 'Categoría', 'Cantidad', 'Costo', 'Detal', 'Mayor', 'Código', 'Mínimo'], ['Café molido 500 g', 'Alimentos', 24, '4,80', '7,00', '6,20', '', 3]]), 'text/csv'),
  instalar: async () => { instalar?.prompt(); await instalar?.userChoice; instalar = null; pintar(); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; Promise.resolve(A[b.dataset.a](b.dataset.id)).catch((x) => { console.error(x); avisar('Algo falló. No se guardó el cambio.'); }); });
document.addEventListener('input', (e) => { if (e.target.matches('[data-busca]')) { S.busca = e.target.value; $('#lista').innerHTML = listaDe(); centraDia(); } });
// En el ordenador el calendario solo se abre pulsando su icono: aquí todo el botón lo abre.
document.addEventListener('click', (e) => { if (e.target.matches('[data-calendario]')) try { e.target.showPicker(); } catch {} });
document.addEventListener('change', async (e) => {
  const d = e.target.dataset;
  if ('filtro' in d) { S.filtro = e.target.value; $('#lista').innerHTML = listaInv(); }
  if ('calendario' in d && e.target.value) { const [a, m, n] = e.target.value.split('-').map(Number); if (a >= 2000) verDia(new Date(a, m - 1, n).getTime()); }
  if ('credito' in d) guardarNegocio({ credito: e.target.checked });
  if ('mayor' in d) guardarNegocio({ mayor: e.target.checked });
  if ('metodo' in d) { const m = new Set(S.negocio.metodos); e.target.checked ? m.add(d.metodo) : m.delete(d.metodo); if (!m.size) { e.target.checked = true; return avisar('Deja al menos un método de pago.'); } guardarNegocio({ metodos: [...m] }); }
});
addEventListener('hashchange', () => { S.busca = ''; if (vista() !== 'inventario') S.filtro = 'todos'; if (dlg.open) cerrar(); pintar(); scrollTo(0, 0); });
canal?.addEventListener('message', ({ data: m }) => {
  if (m === 'cuenta') return location.reload();
  if (m === 'hola') return sincro && canal.postMessage({ nube: S.nube, faltan: S.faltan });
  if (m?.nube !== undefined) { S.nube = m.nube; S.faltan = m.faltan; return verNube(); }
  sincro?.subir(); repintar();
});
for (const x of ['online', 'offline']) addEventListener(x, () => { verNube(); if (x === 'online') { if (sincro && S.nube !== 'sesion') sincro.subir(); else if (soltar) reconectar(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sincro?.subir(); tasaSola(); } });
setInterval(tasaSola, 6e5); addEventListener('online', tasaSola);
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
// La portada tapa la primera pantalla: el contenido entra cuando termina.
const portada = $('#portada');
if (document.documentElement.classList.contains('abre')) {
  let fuera = false; const quitar = () => { if (fuera) return; fuera = true; portada.remove(); document.documentElement.classList.remove('abre'); if (S.negocio) pintar(true); else if ($('.bien')) bienvenida(); };
  portada.onclick = quitar; portada.addEventListener('animationend', (e) => e.target === portada && quitar()); setTimeout(quitar, 3200);
} else portada?.remove();
try { await db.abrir(); S.cuenta = await db.meta('cuenta'); S.buscando = !!S.cuenta; await refrescar(); canal?.postMessage('hola'); conectar(); tasaSola(); } catch (x) { console.error(x); raiz.innerHTML = h`<main><h1>No se pudieron abrir tus datos</h1><p class="sub">Cierra las otras pestañas de Crecea y vuelve a intentarlo. En modo incógnito la app puede no funcionar.</p></main>`; }
