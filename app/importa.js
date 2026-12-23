// Convierte cualquier archivo en productos. Excel y CSV se leen aquí mismo; fotos y PDF pasan por el asistente.
import { leerCSV, productosDeTabla, ErrorVenta } from './logica.js';

const fallo = (m) => { throw new ErrorVenta(m); };
const u16 = (v, p) => v.getUint16(p, true), u32 = (v, p) => v.getUint32(p, true);
async function descomprimir(datos) {
  const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw')), lector = flujo.getReader(), trozos = []; let n = 0;
  for (let r; !(r = await lector.read()).done;) { n += r.value.length; if (n > 60e6) { lector.cancel(); fallo('El archivo es demasiado grande.'); } trozos.push(r.value); }
  return new TextDecoder().decode(await new Blob(trozos).arrayBuffer());
}
// Excel (.xlsx) y Word (.docx) son archivos zip con XML dentro.
export async function abrirZip(buf) {
  const v = new DataView(buf), mapa = new Map(); let fin = buf.byteLength - 22;
  while (fin >= 0 && u32(v, fin) !== 0x06054b50) fin--;
  if (fin < 0) fallo('El archivo está dañado o protegido con contraseña.');
  for (let i = 0, p = u32(v, fin + 16); i < u16(v, fin + 10); i++) {
    const nombre = new TextDecoder().decode(new Uint8Array(buf, p + 46, u16(v, p + 28)));
    mapa.set(nombre, { metodo: u16(v, p + 10), largo: u32(v, p + 20), en: u32(v, p + 42) });
    p += 46 + u16(v, p + 28) + u16(v, p + 30) + u16(v, p + 32);
  }
  return { nombres: [...mapa.keys()], async leer(nombre) {
    const e = mapa.get(nombre); if (!e) return null;
    const datos = new Uint8Array(buf, e.en + 30 + u16(v, e.en + 26) + u16(v, e.en + 28), e.largo);
    return e.metodo === 0 ? new TextDecoder().decode(datos) : descomprimir(datos);
  } };
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const limpio = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (t, x, d, n) => (x ? String.fromCodePoint(parseInt(x, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? t));
const textos = (xml, et) => [...xml.matchAll(new RegExp(`<${et}(?:\\s[^>]*)?>([\\s\\S]*?)</${et}>`, 'g'))].map((m) => limpio(m[1])).join('');
// Un número de Excel llega con punto decimal y a veces con ruido (3.3333): se deja en dos decimales.
const numero = (s) => { const n = Number(s); return s === '' || !Number.isFinite(n) ? s : Number.isInteger(n) ? String(n) : n.toFixed(2); };
// Con `crudo` los números llegan como números, sin redondear: las fechas de Excel lo son.
export async function hojasDeExcel(buf, crudo = false) {
  const z = await abrirZip(buf), hojas = z.nombres.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/) - b.match(/\d+/));
  const atr = (s, a) => limpio(s.match(new RegExp(`\\b${a}="([^"]*)"`))?.[1] || ''), donde = new Map([...((await z.leer('xl/_rels/workbook.xml.rels')) || '').matchAll(/<Relationship\b[^>]*>/g)].map(([r]) => [atr(r, 'Id'), atr(r, 'Target').replace(/^\/?(xl\/)?/, 'xl/')]));
  const nombres = new Map([...((await z.leer('xl/workbook.xml')) || '').matchAll(/<sheet\b[^>]*>/g)].map(([s]) => [donde.get(atr(s, 'r:id')), atr(s, 'name')]));
  const comunes = [...((await z.leer('xl/sharedStrings.xml')) || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't'));
  const salida = [];
  for (const nombre of hojas) {
    const filas = [];
    for (const [, fila] of ((await z.leer(nombre)) || '').matchAll(/<row\b[^>]*?(?<!\/)>([\s\S]*?)<\/row>/g)) {
      const celdas = [];
      for (const [, attr, dentro = ''] of fila.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letras = attr.match(/\br="([A-Z]+)\d+"/)?.[1], tipo = attr.match(/\bt="(\w+)"/)?.[1], v = textos(dentro, 'v');
        const col = letras ? [...letras].reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1 : celdas.length;
        if (col > 200) continue;
        celdas[col] = (tipo === 's' ? comunes[v] ?? '' : tipo === 'inlineStr' ? textos(dentro, 't') : tipo === 'str' ? v : crudo && v !== '' && Number.isFinite(+v) ? +v : numero(v));
        if (typeof celdas[col] === 'string') celdas[col] = celdas[col].replace(/\s+/g, ' ').trim();
      }
      if (celdas.some(Boolean)) filas.push(Array.from(celdas, (c) => c ?? ''));
    }
    if (filas.length) salida.push({ nombre: nombres.get(nombre) || '', filas });
  }
  return salida;
}
export const tablasDeExcel = async (buf) => (await hojasDeExcel(buf)).map((h) => h.filas);
// Tablas de un Excel o CSV de ventas, con el nombre de su hoja.
export async function tablasDeArchivo(a) {
  const n = a.name.toLowerCase(); if (a.size > 20e6) fallo(`${a.name} pesa demasiado. El máximo es 20 MB.`);
  if (/\.xls$/.test(n)) fallo('Ese Excel es del formato antiguo (.xls). Ábrelo y guárdalo como .xlsx.');
  if (!/\.(xlsx|xlsm|csv|tsv|txt)$/.test(n)) fallo(`${a.name} no es un Excel ni un CSV. Descarga el reporte de ventas en Excel y sube ese archivo.`);
  const buf = await a.arrayBuffer(); return /\.xls[xm]$/.test(n) ? hojasDeExcel(buf, true) : [{ nombre: '', filas: leerCSV(enTexto(buf)) }];
}
async function textoDeWord(buf) {
  const xml = (await (await abrirZip(buf)).leer('word/document.xml')) || '';
  return xml.split(/<\/w:(?:p|tr)>/).map((p) => textos(p.replace(/<\/w:tc>/g, '<w:t> | </w:t>'), 'w:t')).filter((x) => x.trim()).join('\n');
}
const enTexto = (buf) => { const t = new TextDecoder().decode(buf); return t.includes('\ufffd') ? new TextDecoder('windows-1252').decode(buf) : t; };

// Encoge una imagen. `fondo` la centra en un cuadrado de ese color; sin él conserva proporción y transparencia.
export async function encoger(blob, lado, { fondo, fondoSolido, calidad = 0.82 } = {}) {
  let im; try { im = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { fallo('No se pudo abrir la imagen. Prueba con JPG o PNG.'); }
  const k = Math.min(1, lado / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = fondo ? lado : w; c.height = fondo ? lado : h; x.imageSmoothingQuality = 'high';
  if (fondo) { x.fillStyle = fondo; x.fillRect(0, 0, lado, lado); const r = Math.max(lado / im.width, lado / im.height) <= 1.6 * Math.min(lado / im.width, lado / im.height) ? Math.max(lado / im.width, lado / im.height) : Math.min(lado / im.width, lado / im.height); x.drawImage(im, (lado - im.width * r) / 2, (lado - im.height * r) / 2, im.width * r, im.height * r); }
  else { if (fondoSolido) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); } x.drawImage(im, 0, 0, w, h); }
  if (fondoSolido) { im.close(); return c.toDataURL('image/jpeg', 0.88); }
  im.close();
  const u = c.toDataURL('image/webp', calidad);
  return u.startsWith('data:image/webp') ? u : c.toDataURL(fondo ? 'image/jpeg' : 'image/png', calidad); // Safari no escribe WebP
}

const centavos = (n) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e8 ? Math.round(n * 100 + 1e-6) : null);
export function productosDeIA(r, tasa) {
  if (!Array.isArray(r?.productos)) fallo('El asistente no pudo leer el archivo. Prueba con una foto más nítida.');
  // Ante la duda, bolívares: si falta la moneda de un precio, vale la del otro; tomar Bs por dólares sería el error caro.
  r = { productos: r.productos.map((p) => ({ ...p, moneda_costo: p.moneda_costo ?? p.moneda_venta, moneda_venta: p.moneda_venta ?? p.moneda_costo })) };
  const hayBs = r.productos.some((p) => (p.costo != null && p.moneda_costo === 'VES') || ((p.detal ?? p.mayor) != null && p.moneda_venta === 'VES'));
  if (hayBs && !tasa) fallo('Hay precios en bolívares. Pon la tasa del día y vuelve a intentarlo.');
  const precio = (n, moneda) => { const c = centavos(n); return c === null ? null : moneda === 'VES' ? Math.round((c * 1e4) / tasa) : c; }, tx = (s, m) => String(s ?? '').trim().slice(0, m);
  return r.productos.map((p) => ({ nombre: tx(p.nombre, 120), codigo: tx(p.codigo, 60), categoria: tx(p.categoria, 60), stock: Number.isInteger(p.cantidad) && p.cantidad >= 0 && p.cantidad < 1e7 ? p.cantidad : null, costo: precio(p.costo, p.moneda_costo), detal: precio(p.detal, p.moneda_venta) || null, mayor: precio(p.mayor, p.moneda_venta) || null })).filter((p) => p.nombre);
}

// `preguntarIA(partes)` es null si el asistente no está disponible.
// Un texto largo se lee por partes, sin cortar filas.
const trozos = (t) => t.split('\n').reduce((ps, l) => { const u = ps.at(-1); if (u && u.texto.length + l.length < 3000) u.texto += `\n${l}`; else ps.push({ texto: l }); return ps; }, []);
export async function leerArchivos(archivos, { preguntarIA, sinIA, tasa, avance = () => {} }) {
  const productos = [], partes = [], avisos = []; let fotos = false;
  for (const a of archivos) {
    const n = a.name.toLowerCase();
    if (a.size > 20e6) fallo(`${a.name} pesa demasiado. El máximo es 20 MB.`);
    if (/\.(xlsx|xlsm|csv|tsv|txt)$/.test(n)) {
      const buf = await a.arrayBuffer(), tablas = /\.xls[xm]$/.test(n) ? await tablasDeExcel(buf) : [leerCSV(enTexto(buf))]; let leido = false;
      for (const t of tablas) { const r = productosDeTabla(t); if (r?.productos.length) { productos.push(...r.productos); avisos.push(...r.errores); leido = true; } }
      if (leido) continue;
      const texto = tablas.map((t) => t.map((f) => f.join(' | ')).join('\n')).join('\n\n');
      if (!texto.trim()) fallo(`${a.name} está vacío.`);
      if (texto.length > 60e3) fallo(`${a.name} es muy largo y no reconozco sus columnas. Ponle títulos: nombre, cantidad, costo, detal y mayor.`);
      partes.push(...trozos(texto));
    } else if (n.endsWith('.json')) {
      let j; try { j = JSON.parse(await a.text()); } catch {}
      if (j?.app === 'crecea') fallo('Eso es una copia de seguridad. Recupérala en Ajustes.');
      if (j?.app !== 'crecea-productos' || !Array.isArray(j.productos)) fallo('Ese archivo no es una lista de productos de Crecea.');
      const ent = Number.isInteger, op = (x) => (ent(x) && x >= 0 ? x : null);
      for (const p of j.productos) if (typeof p.nombre === 'string' && p.nombre.trim()) productos.push({ nombre: p.nombre.trim().slice(0, 120), codigo: String(p.codigo || ''), categoria: String(p.categoria || ''), stock: op(p.stock), costo: op(p.costo), detal: op(p.detal) || null, mayor: op(p.mayor) || null, foto: /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p.foto) && p.foto.length < 3e5 ? p.foto : '' });
      fotos = true;
    } else if (n.endsWith('.docx')) partes.push(...trozos(await textoDeWord(await a.arrayBuffer())));
    else if (n.endsWith('.pdf') || a.type === 'application/pdf') {
      if (!preguntarIA) fallo(sinIA);
      const r = await (await import('./paginas.js')).paginasDePDF(await a.arrayBuffer()); partes.push(...r.paginas);
      if (r.total > r.paginas.length) avisos.push(`${a.name} tiene ${r.total} páginas y se leyeron las primeras ${r.paginas.length}.`);
    } else if (a.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(n)) {
      const heic = /\.hei[cf]$/.test(n) || /hei[cf]/.test(a.type);
      // Se abre cuando le toca, para no tener todas las fotos en memoria a la vez.
      partes.push({ abrir: async () => { try { return { imagen: await encoger(a, 1800, { fondoSolido: true }) }; } catch (x) { if (heic) fallo('Este navegador no abre fotos HEIC de iPhone. Haz una captura de pantalla de la foto y sube esa.'); throw x; } } });
    } else if (/\.xls$/.test(n)) fallo('Ese Excel es del formato antiguo (.xls). Ábrelo y guárdalo como .xlsx.');
    else fallo(`No puedo leer ${a.name}. Usa una foto, PDF, Excel, Word o CSV.`);
  }
  if (partes.length) {
    if (!preguntarIA) fallo(sinIA);
    if (partes.some((p) => p.texto?.length > 20000 && !p.imagen)) fallo('El texto viene todo en una sola línea y es muy largo. Pon un producto por línea.');
    if (partes.length > 15) fallo('Son demasiadas páginas a la vez. Sube un máximo de 15.');
    // Hasta tres páginas a la vez; el resultado conserva el orden de la lista.
    const leidas = [], n = partes.length; let siguiente = 0, hechas = 0, falla = null;
    const decir = () => avance(n > 1 ? `El asistente está leyendo tu lista: ${hechas} de ${n} páginas…` : 'El asistente está leyendo tu lista…'); decir();
    // Una página que falla se reintenta una vez y no frena a las demás; sin sesión o sin cupo se para todo.
    const leer = async (i) => { const p = partes[i].abrir ? await partes[i].abrir() : partes[i]; try { return await preguntarIA(p); } catch (x) { if (x.parar) throw x; return preguntarIA(p); } };
    let parar = false;
    await Promise.all([0, 1, 2].map(async () => {
      while (siguiente < n && !parar) { const i = siguiente++; try { leidas[i] = await leer(i); hechas++; decir(); } catch (x) { falla ??= x; parar ||= !!x.parar; } }
    }));
    if (!hechas && !productos.length) throw falla;
    const faltan = [];
    for (let i = 0; i < n; i++) {
      if (!leidas[i]) { faltan.push(i + 1); continue; }
      productos.push(...productosDeIA(leidas[i], tasa)); if (leidas[i].cortado) avisos.push(`La página ${i + 1} es muy larga y puede estar incompleta.`);
    }
    if (faltan.length) avisos.unshift(`${faltan.length === 1 ? `No se leyó la página ${faltan[0]}` : `No se leyeron las páginas ${faltan.join(', ')}`}. ${falla.message} Guarda lo leído y sube después lo que falta.`);
  }
  if (!productos.length) fallo('No encontré productos en ese archivo.');
  return { productos, avisos, conIA: partes.length > 0, fotos };
}
