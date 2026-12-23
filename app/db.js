// Almacén local (IndexedDB). Cada registro lleva UUID y negocio_id para poder sincronizarlo más adelante.
export const ALMACENES = ['negocios', 'productos', 'clientes', 'ventas', 'movimientos'];
let base;
const pedir = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });

export async function abrir() {
  const r = indexedDB.open('crecea', 1);
  r.onupgradeneeded = () => {
    for (const a of ALMACENES) {
      const s = r.result.createObjectStore(a, { keyPath: 'id' });
      if (a !== 'negocios') s.createIndex('negocio', 'negocio_id');
    }
  };
  base = await pedir(r);
  base.onversionchange = () => base.close();
}
export const leer = (a, negocio) => {
  const s = base.transaction(a).objectStore(a);
  return pedir(negocio ? s.index('negocio').getAll(negocio) : s.getAll());
};
// Foto coherente de todo: una sola transacción de lectura.
export async function leerTodo() {
  const tx = base.transaction(ALMACENES), rs = await Promise.all(ALMACENES.map((a) => pedir(tx.objectStore(a).getAll())));
  return Object.fromEntries(ALMACENES.map((a, i) => [a, rs[i]]));
}
// Todo lo que hace `fn` se guarda junto o no se guarda nada.
export async function transaccion(fn) {
  const tx = base.transaction(ALMACENES, 'readwrite');
  const fin = new Promise((ok, mal) => { tx.oncomplete = ok; tx.onabort = () => mal(tx.error || new Error('No se pudo guardar.')); });
  fin.catch(() => {});
  try {
    const v = await fn({
      dame: (a, id) => pedir(tx.objectStore(a).get(id)),
      pon: (a, ...xs) => { for (const x of xs) tx.objectStore(a).put(x); },
      quitaNegocio: async (id) => {
        for (const a of ALMACENES) {
          const s = tx.objectStore(a);
          if (a === 'negocios') s.delete(id); else for (const k of await pedir(s.index('negocio').getAllKeys(id))) s.delete(k);
        }
      },
      vacia: (a) => tx.objectStore(a).clear(),
    });
    await fin;
    return v;
  } catch (e) { try { tx.abort(); } catch {} throw e; }
}
