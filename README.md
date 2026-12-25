# Crecea

Inventario y ventas para pequeños negocios de Venezuela, en dólares y bolívares.

- `index.html`, `web.css`, `web.js`: la web pública.
- `app/`: la app instalable. `logica.js` tiene las reglas de dinero e inventario; `db.js`, el almacén local; `app.js`, las pantallas; `sw.js`, el modo sin internet.
- `pruebas/`: `npm test`.

Los datos viven en el dispositivo de cada persona (IndexedDB). No hay servidor.

**Al publicar cambios en `app/`, sube `VERSION` en `app/sw.js`**; si no, los teléfonos seguirán con la versión anterior.
**Si cambia la dirección web** (por ejemplo, de github.io a un dominio propio), los datos no se mudan solos: cada persona debe guardar una copia en la dirección vieja y recuperarla en la nueva.

## Cuentas y sincronización

La app guarda siempre en el dispositivo (IndexedDB) y, si hay sesión, combina esos datos con la cuenta en Supabase (plan gratuito).

- `app/config.js`: dirección y clave publicable del proyecto. Con `url` vacía no hay cuentas.
- `supabase.sql`: tabla, permisos y función de guardado. Se ejecuta una vez en el SQL Editor.
- `app/sincro.js` y `app/fusion.js`: cola de subida y reglas para unir cambios de varios dispositivos. Las existencias no se envían: se calculan sumando los movimientos.
- `app/nube.js`: única pieza que habla con Supabase. `npm run nube` regenera `app/supabase/` tras actualizar la librería.
- `app/importa.js`: lee Excel y CSV con títulos en el dispositivo. Fotos, PDF, Word y tablas sin títulos pasan por el asistente, y siempre se revisan antes de guardar.
- `app/historial.js`: ventas de meses o años pasados desde Excel o CSV. Los identificadores salen del contenido (repetir un archivo no duplica); llevan `importada` con su lote para poder deshacerlo (`baja`) y nunca mueven existencias.
- `app/paginas.js`: separa un PDF en páginas (texto si lo tiene, imagen si es un escaneo). `npm run pdf` regenera `app/pdf/`.
- `lector/`: el asistente, un Worker de Cloudflare con Workers AI (gratis hasta 10.000 neuronas al día). Se publica con `npx wrangler deploy -c lector/wrangler.jsonc`. Máximo 30 páginas por persona y día (`usar_lector` en `supabase.sql`).
- `conexion/`: servidor MCP (Worker de Cloudflare) para Claude, Codex, Antigravity y otros. `tienda.js` tiene lo que pueden hacer, `conexion.sql` se ejecuta una vez en Supabase y `npx wrangler deploy -c conexion/wrangler.jsonc` lo publica. Cada llave abre un negocio, nunca devuelve costos y se quita en Ajustes → Asistentes.
- `whatsapp/`: bot de WhatsApp (Zernio + Workers AI). Contesta a clientes, se aparta cuando alguien de la tienda escribe y anota las ventas que le dictan los dueños. Los datos de la tienda están en su `wrangler.jsonc`; se activa con `node whatsapp/activar.mjs`.
- Si dos dispositivos venden sin internet a la vez, las dos ventas se conservan, pero pueden llevar el mismo número.
- Correos: Supabase envía por Resend (`no-responder@crecea.tecnoding.com`, 100 al día gratis). Las plantillas están en `correos/`; llevan un código de 8 números, no un enlace, para que funcione dentro de la app instalada.
- Supabase pausa los proyectos gratuitos tras 7 días sin uso.
