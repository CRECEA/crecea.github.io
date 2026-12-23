import { leerDinero, leerTasa, usdABs, bs, usd } from './app/logica.js';
const $ = (id) => document.getElementById(id);

function calcular() {
  const total = leerDinero($('k-total').value), tasa = leerTasa($('k-tasa').value), dio = leerDinero($('k-usd').value || '0');
  const [a, b, c] = $('k-res').children;
  if (total === null || !tasa || dio === null) { a.textContent = 'Revisa los montos'; b.textContent = '—'; c.textContent = 'Escribe solo números, por ejemplo 12,50'; return; }
  const falta = total - dio;
  a.textContent = falta > 0 ? 'Falta por pago móvil' : falta < 0 ? 'Tu vuelto en bolívares' : 'Pago completo';
  b.textContent = bs(usdABs(Math.abs(falta), tasa));
  c.textContent = falta ? `Son ${usd(Math.abs(falta))}` : 'No falta nada';
}
$('calc').addEventListener('input', () => { calcular(); const b = $('k-res').children[1]; b.classList.remove('late'); void b.offsetWidth; b.classList.add('late'); });
$('calc').addEventListener('submit', (e) => e.preventDefault());
calcular();

const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('ver').addEventListener('change', (e) => {
  const poner = () => { document.querySelectorAll('#inv .co span').forEach((x) => { x.dataset.v ??= x.textContent; x.textContent = $('ver').checked ? x.dataset.v : '••••'; }); $('inv').classList.remove('cambia'); };
  if (quieto) return poner();
  $('inv').classList.add('cambia'); setTimeout(poner, 220);
});

const barra = document.querySelector('.barra'), alBajar = () => barra.classList.toggle('baja', scrollY > 40);
addEventListener('scroll', alBajar, { passive: true }); alBajar();

// Parte un título en piezas que entran una a una. El texto sigue siendo el mismo.
function partir(t, porLetra) {
  const ps = porLetra ? [...t.textContent] : t.textContent.split(/\s+/).filter(Boolean);
  t.replaceChildren(...ps.flatMap((p, i) => { const x = document.createElement('span'); x.className = 'pal'; x.textContent = p; x.style.setProperty('--i', i); return i && !porLetra ? [' ', x] : [x]; }));
  t.classList.add('palabras');
}
function contar(e) {
  const texto = e.textContent, fin = leerDinero(texto.replace('$', '')), t0 = performance.now();
  if (!fin) return;
  const paso = (t) => { const x = Math.min(1, Math.max(0, t - t0) / 1200); e.textContent = x < 1 ? usd(Math.round(fin * (1 - (1 - x) ** 4))) : texto; if (x < 1) requestAnimationFrame(paso); };
  requestAnimationFrame(paso);
  setTimeout(() => (e.textContent = texto), 1400); // por si la pestaña se oculta a mitad
}

// Entradas: si algo falla o se prefiere menos movimiento, todo queda visible.
if ('IntersectionObserver' in window && !quieto) {
  document.querySelectorAll('h1, h2').forEach((t) => partir(t));
  partir(document.querySelector('.nombre'), true);
  document.querySelectorAll('.ui-b, tbody, .papel, .tel .ui, .pl ul').forEach((g) => [...g.children].forEach((e, i) => e.style.setProperty('--i', i)));
  const o = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach(({ target: t }, i) => {
    o.unobserve(t); t.style.setProperty('--d', `${Math.min(i, 5) * 90}ms`); t.classList.add('ya');
    t.querySelectorAll('.ui-g, .tt span:last-child').forEach(contar);
    setTimeout(() => { t.classList.remove('entra', 'ya'); t.style.removeProperty('--d'); }, 2600);
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.hero-t > *, .tel, .disco, section:not(.hero) h2, .mx-t p, .par-t p, .sin p, .cab p, .calc > *, .tabla, .papel, .pl article, details, .pie-a, .nombre').forEach((p) => { p.classList.add('entra'); o.observe(p); });

  // El teléfono se inclina hacia el cursor.
  if (matchMedia('(hover: hover) and (min-width: 861px)').matches) {
    const hero = document.querySelector('.hero'), tel = document.querySelector('.tel');
    const girar = (x, y) => { tel.style.setProperty('--ry', `${x * 9}deg`); tel.style.setProperty('--rx', `${y * -7}deg`); };
    hero.addEventListener('pointermove', (e) => { const b = hero.getBoundingClientRect(); girar((e.clientX - b.left) / b.width - 0.5, (e.clientY - b.top) / b.height - 0.5); });
    hero.addEventListener('pointerleave', () => girar(0, 0));
  }
}
