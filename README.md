# Crecea

Inventario y ventas para pequeños negocios de Venezuela, en dólares y bolívares.

- `index.html`, `web.css`, `web.js`: la web pública.
- `app/`: la app instalable. `logica.js` tiene las reglas de dinero e inventario; `db.js`, el almacén local; `app.js`, las pantallas; `sw.js`, el modo sin internet.
- `pruebas/`: `npm test`.

Los datos viven en el dispositivo de cada persona (IndexedDB). No hay servidor.

**Al publicar cambios en `app/`, sube `VERSION` en `app/sw.js`**; si no, los teléfonos seguirán con la versión anterior.
**Si cambia la dirección web** (por ejemplo, de github.io a un dominio propio), los datos no se mudan solos: cada persona debe guardar una copia en la dirección vieja y recuperarla en la nueva.

## Cuentas, sincronización y asistente

La app guarda siempre en el dispositivo (IndexedDB) y, si hay sesión, combina esos datos con la cuenta en Firestore (plan gratuito Spark).

- `app/config.js`: datos públicos del proyecto de Firebase. Con `firebase: null` no hay cuentas; con `recaptcha: ''` no hay lector de fotos y PDF.
- `app/sincro.js` y `app/fusion.js`: cola de subida y reglas para unir cambios de varios dispositivos. Las existencias no se envían: se calculan sumando los movimientos.
- `app/nube.js`: única pieza que habla con Firebase. `npm run nube` regenera `app/firebase/` tras actualizar el SDK.
- `firestore.rules`: hay que pegarlas en Firebase → Firestore → Reglas antes de activar las cuentas.
- `app/importa.js`: lee Excel, CSV y Word en el dispositivo; las fotos y los PDF van a Gemini.
- Si dos dispositivos venden sin internet a la vez, las dos ventas se conservan, pero pueden llevar el mismo número.
