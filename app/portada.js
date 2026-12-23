// Se ejecuta antes de pintar: la portada solo sale al abrir la app, no en cada recarga.
try { if (!sessionStorage.crecea_abierta && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('abre'); sessionStorage.crecea_abierta = 1; } catch {}
