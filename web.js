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
$('calc').addEventListener('input', calcular);
$('calc').addEventListener('submit', (e) => e.preventDefault());
calcular();

$('ver').addEventListener('change', (e) => {
  document.querySelectorAll('#inv .co span').forEach((s) => { s.dataset.v ??= s.textContent; s.textContent = e.target.checked ? s.dataset.v : '••••'; });
});

// Entradas: si algo falla o se prefiere menos movimiento, todo queda visible.
const partes = document.querySelectorAll('.hero-t > *, .tel, .disco, section:not(.hero) h2, section:not(.hero) p, .calc > *, .tabla, .papel, .pl article, details, .pie-a, .nombre');
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const o = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e, i) => { e.target.style.transitionDelay = `${Math.min(i, 5) * 70}ms`; e.target.classList.add('ya'); o.unobserve(e.target); }), { rootMargin: '0px 0px -6% 0px' });
  partes.forEach((p) => { p.classList.add('entra'); o.observe(p); });
}
