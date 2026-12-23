// Convierte un PDF en páginas para el asistente: la imagen muestra la tabla y el texto, si lo hay, da las cifras exactas.
import { ErrorVenta } from './logica.js';
export const MAX_PAGINAS = 15;
// Une los trozos de texto en filas por su altura y separa columnas donde hay un hueco.
export function filasDeTexto(items) {
  const fs = [];
  for (const i of items) {
    if (!i.str?.trim()) continue;
    const [, , , alto, x, y] = i.transform, h = Math.abs(alto) || i.height || 8;
    let f = fs.find((q) => Math.abs(q.y - y) < h * 0.5); if (!f) fs.push((f = { y, t: [] }));
    f.t.push({ x, fin: x + i.width, s: i.str.trim(), h });
  }
  return fs.sort((a, b) => b.y - a.y).map((f) => f.t.sort((a, b) => a.x - b.x).reduce((s, q, k, l) => s + (k ? (q.x - l[k - 1].fin > q.h * 0.9 ? ' | ' : ' ') : '') + q.s, '')).join('\n');
}
export async function paginasDePDF(buf) {
  const pdf = await import('./pdf/pdf.js'); pdf.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.js', import.meta.url).href;
  let doc; try { doc = await pdf.getDocument({ data: buf, isEvalSupported: false }).promise; } catch (x) { throw new ErrorVenta(x?.name === 'PasswordException' ? 'Ese PDF tiene contraseña. Guárdalo sin ella e inténtalo otra vez.' : 'No se pudo abrir el PDF. Puede estar dañado.'); }
  const salida = [], total = doc.numPages;
  for (let n = 1; n <= Math.min(total, MAX_PAGINAS); n++) {
    const p = await doc.getPage(n), texto = filasDeTexto((await p.getTextContent()).items);
    const v = p.getViewport({ scale: 1 }), vista = p.getViewport({ scale: 1800 / Math.max(v.width, v.height) }), c = document.createElement('canvas'); c.width = vista.width; c.height = vista.height;
    await p.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: vista, background: '#fff' }).promise; salida.push({ imagen: c.toDataURL('image/jpeg', 0.86), ...(texto.trim() && { texto }) });
  }
  await doc.destroy?.(); return { paginas: salida, total };
}
