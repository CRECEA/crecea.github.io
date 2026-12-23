// Mantiene el almacén local igual que la cuenta. `nube` solo sabe escuchar y subir registros (ver nube.js).
import * as db from './db.js';
import { fusionar, firma, paraNube, valido } from './fusion.js';
import { mover } from './logica.js';

const suma = (ms) => ms.reduce((s, m) => s + m.cant, 0);
// Las existencias viajan como movimientos. Si a un producto le falta alguno (datos antiguos), se añade el que cuadra.
export async function cuadrar(t, productos, movimientos) {
  const total = new Map();
  for (const m of movimientos) total.set(m.producto_id, (total.get(m.producto_id) || 0) + m.cant);
  return productos.flatMap((p) => { const falta = (p.stock || 0) - (total.get(p.id) || 0); return falta ? [mover(p.negocio_id, p.id, falta, 'cuadre', null, { uid: () => `${p.id}-cuadre-${p.actualizado || 0}`, ahora: p.creado || p.actualizado || 0 })] : []; });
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
        if (a === 'ventas' || (a === 'negocios' && !aqui)) negocios.add(m.negocio_id || m.id);
      }
      if (subir || firma(a, m) !== firma(a, d)) t.encolar(a, m.id);
    }
    for (const id of tocados) { const p = await t.dame('productos', id), stock = suma(await t.movsDe(id)); if (p && p.stock !== stock) t.ponLocal('productos', { ...p, stock }); }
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
    if (n.demo || (!nueva && !ps.length && !vs.length && !n.logo && !n.fiscal && !n.telefono && !n.web)) { await t.quitaNegocio(n.id); continue; }
    const ms = await t.todos('movimientos', n.id); t.ponLocal('movimientos', ...(await cuadrar(t, ps, ms)));
    t.encolar('negocios', n.id);
    for (const a of db.ALMACENES.slice(1)) for (const x of await t.todos(a, n.id)) t.encolar(a, x.id);
  }
  return true;
});

const TOPE = 650e3; // las reglas de la cuenta rechazan registros mayores, y uno solo frenaría a los demás
// Quien creó su negocio en dos equipos antes de tener cuenta acaba con uno vacío repetido. Si hay otro con el mismo nombre
// y con datos, el vacío se retira y el bueno hereda lo que le falte. Devuelve { vacío: bueno }.
export const unirVacios = (igual) => db.transaccion(async (t) => {
  const vivos = (await t.todos('negocios')).filter((n) => !n.baja && !n.demo), usado = new Map(), cambio = {};
  for (const n of vivos) { let u = 0; for (const a of ['productos', 'ventas', 'clientes']) u += (await t.todos(a, n.id)).length; usado.set(n.id, u); }
  for (const v of vivos) {
    if (usado.get(v.id)) continue;
    const b = vivos.find((n) => usado.get(n.id) && igual(n.nombre) === igual(v.nombre)); if (!b) continue;
    const ahora = Date.now(), faltan = Object.fromEntries(['telefono', 'web', 'logo', 'fiscal'].filter((k) => !b[k] && v[k]).map((k) => [k, v[k]]));
    if (Object.keys(faltan).length) t.pon('negocios', Object.assign(b, faltan, { actualizado: ahora }));
    t.pon('negocios', { ...v, baja: ahora, actualizado: ahora }); cambio[v.id] = b.id;
  }
  return cambio;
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
