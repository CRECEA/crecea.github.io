# Crecea

Inventario y ventas para pequeños negocios de Venezuela, en dólares y bolívares.

- `index.html`, `web.css`, `web.js`: la web pública.
- `app/`: la app instalable. `logica.js` tiene las reglas de dinero e inventario; `db.js`, el almacén local; `app.js`, las pantallas; `sw.js`, el modo sin internet.
- `pruebas/`: `npm test`.

Los datos viven en el dispositivo de cada persona (IndexedDB). No hay servidor.

**Al publicar cambios en `app/`, sube `VERSION` en `app/sw.js`**; si no, los teléfonos seguirán con la versión anterior.
**Si cambia la dirección web** (por ejemplo, de github.io a un dominio propio), los datos no se mudan solos: cada persona debe guardar una copia en la dirección vieja y recuperarla en la nueva.
