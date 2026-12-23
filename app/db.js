// Almacén local (IndexedDB). La app siempre lee y escribe aquí; sincro.js lo combina con la cuenta.
export const ALMACENES = ['negocios', 'productos', 'clientes', 'ventas', 'movimientos', 'fotos'];
const TODOS = [...ALMACENES, 'cola', 'meta'];
let base, conCuenta = false;
const pedir = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });

export async function abrir() {
  const r = indexedDB.open('crecea', 2);
  r.onupgradeneeded = () => {
    const b = r.result, hay = (a) => b.objectStoreNames.contains(a);
    for (const a of ALMACENES) if (!hay(a)) {
      const s = b.createObjectStore(a, { keyPath: 'id' });
      if (a !== 'negocios') s.createIndex('negocio', 'negocio_id');
    }
    const m = r.transaction.objectStore('movimientos');
    if (!m.indexNames.contains('producto')) m.createIndex('producto', 'producto_id');
    if (!hay('cola')) b.createObjectStore('cola', { keyPath: 'k' }); // lo que falta por subir a la cuenta
    if (!hay('meta')) b.createObjectStore('meta', { keyPath: 'id' });
  };
  base = await pedir(r);
  base.onversionchange = () => { base.close(); location.reload(); };
  conCuenta = !!(await meta('cuenta'));
}
const almacen = (a) => base.transaction(a).objectStore(a);
export const leer = (a, negocio) => pedir(negocio ? almacen(a).index('negocio').getAll(negocio) : almacen(a).getAll());
export const meta = (id) => pedir(almacen('meta').get(id));
export const enCola = (cuantos) => pedir(almacen('cola').getAll(null, cuantos));
export const porSubir = () => pedir(almacen('cola').count());
export const uno = (a, id) => pedir(almacen(a).get(id));
// Foto coherente de todo: una sola transacción de lectura.
export async function leerTodo() {
  const tx = base.transaction(ALMACENES), rs = await Promise.all(ALMACENES.map((a) => pedir(tx.objectStore(a).getAll())));
  return Object.fromEntries(ALMACENES.map((a, i) => [a, rs[i]]));
}
// Todo lo que hace `fn` se guarda junto o no se guarda nada.
export async function transaccion(fn) {
  const tx = base.transaction(TODOS, 'readwrite'), de = (a) => tx.objectStore(a);
  const fin = new Promise((ok, mal) => { tx.oncomplete = ok; tx.onabort = () => mal(tx.error || new Error('No se pudo guardar.')); });
  fin.catch(() => {});
  let cuenta = conCuenta;
  const t = {
    dame: (a, id) => pedir(de(a).get(id)),
    todos: (a, negocio) => pedir(negocio ? de(a).index('negocio').getAll(negocio) : de(a).getAll()),
    movsDe: (producto) => pedir(de('movimientos').index('producto').getAll(producto)),
    // Guarda y deja anotado para subir a la cuenta.
    pon: (a, ...xs) => { for (const x of xs) { de(a).put(x); t.encolar(a, x.id); } },
    // Solo en este dispositivo: existencias y numeraciones, que se calculan de los movimientos y las ventas.
    ponLocal: (a, ...xs) => { for (const x of xs) de(a).put(x); },
    encolar: (a, id) => { if (cuenta) de('cola').put({ k: `${a}_${id}`, a, id, v: crypto.randomUUID() }); },
    // Si el registro cambió mientras subía, se queda en la cola.
    subido: async (e) => { if ((await pedir(de('cola').get(e.k)))?.v === e.v) de('cola').delete(e.k); },
    meta: (x) => { de('meta').put(x); if (x.id === 'cuenta') cuenta = true; },
    quitaNegocio: async (id) => {
      for (const a of ALMACENES) {
        const s = de(a);
        if (a === 'negocios') s.delete(id); else for (const k of await pedir(s.index('negocio').getAllKeys(id))) s.delete(k);
      }
    },
    vacia: (a) => de(a).clear(),
    vaciaTodo: () => { for (const a of TODOS) de(a).clear(); cuenta = false; },
  };
  try { const v = await fn(t); await fin; conCuenta = cuenta; return v; }
  catch (e) { try { tx.abort(); } catch {} throw e; }
}
