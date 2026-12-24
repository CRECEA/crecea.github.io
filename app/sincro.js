// Mantiene el almacén local igual que la cuenta. `nube` solo sabe escuchar y subir registros (ver nube.js).
import * as db from './db.js';
import { fusionar, firma, paraNube, valido, existencias } from './fusion.js';
import { mover } from './logica.js';

// Las existencias viajan como movimientos. Si a un producto le falta alguno (datos antiguos), se añade el que cuadra.
export function cuadrar(productos, movimientos, ventas) {
  const de = new Map(), vs = new Map(ventas.map((v) => [v.id, v])); for (const m of movimientos) { if (!de.has(m.producto_id)) de.set(m.producto_id, []); de.get(m.producto_id).push(m); }
  return productos.flatMap((p) => { const falta = (p.stock || 0) - existencias(de.get(p.id) || [], (id) => vs.get(id)); return falta ? [mover(p.negocio_id, p.id, falta, 'cuadre', null, { uid: () => `${p.id}-cuadre-${p.actualizado || 0}`, ahora: p.creado || p.actualizado || 0 })] : []; });
}

// Combina registros llegados de la cuenta (o de una copia) con lo que hay aquí. Devuelve si algo cambió.
export function aplicar(regs, { cursor, uid, subir = false } = {}) {
  return db.transaccion(async (t) => {
    if (uid && (await t.dame('meta', 'cuenta'))?.uid !== uid) return false; // la sesión cambió en otra pestaña
    const tocados = new Set(), negocios = new Set(); let cambio = false;
    for (const { a, d } of regs) {
      if (!db.ALMACENES.includes(a) || !valido(a, d)) continue;
      const aqui = await t.dame(a, d.id), m = fusionar(a, aqui, d);
      if (!aqui || firma(a, m) !== firma(a, aqui)) {
        const local = a === 'productos' ? { stock: aqui?.stock ?? 0 } : a === 'negocios' ? { sigVenta: aqui?.sigVenta ?? 1, sigNota: aqui?.sigNota ?? 1, respaldo: aqui?.respaldo ?? null } : {};
        t.ponLocal(a, { ...m, ...local }); cambio = true;
        if (a === 'movimientos') tocados.add(m.producto_id);
        if (a === 'productos' && !aqui) tocados.add(m.id);
        if (a === 'ventas') for (const id of m.toca || []) tocados.add(id);
        if (a === 'ventas' || (a === 'negocios' && !aqui)) negocios.add(m.negocio_id || m.id);
      }
      if (subir || firma(a, m) !== firma(a, d)) t.encolar(a, m.id);
    }
    for (const id of tocados) {
      const p = await t.dame('productos', id); if (!p) continue;
      const ms = await t.movsDe(id), vs = new Map(); for (const m of ms) if (m.ed && !vs.has(m.origen)) vs.set(m.origen, await t.dame('ventas', m.origen));
      const stock = existencias(ms, (v) => vs.get(v)); if (p.stock !== stock) t.ponLocal('productos', { ...p, stock });
    }
    for (const id of negocios) {
      const n = await t.dame('negocios', id); if (!n) continue;
      const vs = await t.todos('ventas', id), mayor = (f, x) => vs.reduce((s, v) => Math.max(s, (f(v) || 0) + 1), x || 1);
      t.ponLocal('negocios', { ...n, sigVenta: mayor((v) => v.numero, n.sigVenta), sigNota: mayor((v) => v.nota?.numero, n.sigNota) });
    }
    if (cursor) { const c = await t.dame('meta', 'cuenta'); if (c && cursor > (c.cursor || 0)) t.meta({ ...c, cursor }); }
    return cambio;
  });
}

// Une este dispositivo a una cuenta. Lo que ya había aquí se sube a ella; se descartan el ejemplo y,
// al entrar en una cuenta que ya existe, los negocios sin estrenar. Devuelve false si el dispositivo ya es de otra cuenta.
export const vincular = (cuenta, nueva) => db.transaccion(async (t) => {
  const ya = await t.dame('meta', 'cuenta'); if (ya) return ya.uid === cuenta.uid;
  t.vacia('cola'); t.meta({ id: 'cuenta', cursor: 0, ...cuenta });
  for (const n of await t.todos('negocios')) {
    const ps = await t.todos('productos', n.id), vs = await t.todos('ventas', n.id);
    if (n.demo || (!nueva && !ps.length && !vs.length && !n.logo && !n.fiscal && !n.telefono && !n.web && !n.pie)) { await t.quitaNegocio(n.id); continue; }
    const ms = await t.todos('movimientos', n.id); t.ponLocal('movimientos', ...cuadrar(ps, ms, vs));
    t.encolar('negocios', n.id);
    for (const a of db.ALMACENES.slice(1)) for (const x of await t.todos(a, n.id)) t.encolar(a, x.id);
  }
  return true;
});

const TOPE = 650e3; // las reglas de la cuenta rechazan registros mayores, y uno solo frenaría a los demás
// Quien creó su negocio en dos equipos antes de tener cuenta acaba con uno vacío repetido. No se borra nada: el vacío solo
// se esconde mientras siga vacío, por si otro equipo todavía tiene ventas suyas sin subir. Devuelve { vacío: bueno }.
export async function repetidos(negocios, igual) {
  const grupos = new Map(), r = {}; for (const n of negocios) { const k = igual(n.nombre); grupos.set(k, [...(grupos.get(k) || []), n]); }
  for (const g of grupos.values()) {
    if (g.length < 2) continue;
    const usa = await Promise.all(g.map(async (n) => (await Promise.all(['productos', 'ventas', 'clientes'].map((a) => db.leer(a, n.id)))).some((l) => l.length))), bueno = g[usa.indexOf(true)];
    if (bueno) g.forEach((n, i) => { if (!usa[i]) r[n.id] = bueno.id; });
  }
  return r;
}
// El bueno hereda los datos que solo estaban en el vacío.
export const heredar = (pares) => db.transaccion(async (t) => {
  for (const [v, b] of Object.entries(pares)) {
    const de = await t.dame('negocios', v), a = await t.dame('negocios', b), n = { ...a }; let cambio = false;
    for (const k of ['telefono', 'web', 'logo', 'pie']) if (!n[k] && de[k]) { n[k] = de[k]; cambio = true; }
    for (const k in de.fiscal || {}) if (!n.fiscal?.[k] && de.fiscal[k]) { n.fiscal = { razon: '', rif: '', direccion: '', ...n.fiscal, [k]: de.fiscal[k] }; cambio = true; }
    if (cambio) t.pon('negocios', { ...n, actualizado: Date.now() });
  }
});

export function crearSincro({ nube, uid, alCambiar, alEstado, alGrande }) {
  let parar = null, listo = false, subiendo = false, otra = false, vivo = true, reloj, cadena = Promise.resolve();
  const estado = async (e) => vivo && alEstado(e, await db.porSubir());
  const reintentar = (x) => { console.error(x); clearTimeout(reloj); if (!vivo) return; estado('error'); reloj = setTimeout(async () => {
    try { if ((await nube.sesion())?.uid !== uid) return estado('sesion'); } catch { /* sin internet: se sigue intentando */ }
    if (vivo) { if (parar) subir(); else escuchar(); }
  }, 45e3); };
  async function subir() {
    if (!vivo || !listo) return estado(listo ? 'bien' : 'conectando');
    if (subiendo) { otra = true; return; }
    subiendo = true;
    try {
      do {
        otra = false;
        for (let es; vivo && (es = await db.enCola(120)).length;) {
          estado('subiendo');
          const lote = []; let peso = 0;
          for (const e of es) {
            const x = await db.uno(e.a, e.id), d = x && JSON.stringify(paraNube(e.a, x));
            if (lote.length && peso + (d?.length || 0) > 3e6) break;
            peso += d?.length || 0; lote.push({ e, d });
          }
          if (lote.some((l) => l.d?.length > TOPE)) alGrande?.();
          const regs = lote.filter((l) => l.d && l.d.length <= TOPE).map((l) => ({ k: l.e.k, a: l.e.a, d: l.d }));
          if (regs.length) await nube.subir(uid, regs);
          await db.transaccion(async (t) => { for (const l of lote) await t.subido(l.e); });
        }
      } while (otra);
      estado('bien');
    } catch (x) { reintentar(x); }
    subiendo = false;
  }
  function escuchar() {
    estado('conectando');
    // Los avisos se aplican de uno en uno y en orden.
    cadena = cadena.then(async () => {
      const c = await db.meta('cuenta'); if (!vivo || !c) return;
      parar = nube.escuchar(uid, c.cursor || 0, (regs, cursor, alDia) => {
        const paso = cadena.then(async () => {
          if (!vivo) return;
          if (regs.length && await aplicar(regs, { cursor, uid })) await alCambiar();
          // Primero se baja y se combina; solo entonces se sube.
          if (alDia) { const era = listo; listo = true; if (!era) await alCambiar(true); subir(); }
        });
        cadena = paso.catch(() => {}); return paso; // si falla, nube.js para y se vuelve a empezar desde lo guardado
      }, (x) => { parar = null; listo = false; reintentar(x); });
    }).catch(reintentar);
  }
  escuchar();
  return { subir, parar: () => { vivo = false; clearTimeout(reloj); parar?.(); } };
}
