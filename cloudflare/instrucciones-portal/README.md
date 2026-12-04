# Portal de instrucciones de Plugin

Portal privado para profesores. Usa:

- Cloudflare Workers para la aplicación y la autenticación.
- Cloudflare R2 para guardar los PDF sin hacerlos públicos.
- Cloudflare D1 para colecciones, títulos, orden y versiones.

## Preparación

1. Crear el bucket `plugin-instrucciones`.
2. Crear la base D1 `plugin-instrucciones-db` y colocar su ID en `wrangler.jsonc`.
3. Ejecutar `npm install` y `npm run db:remote`.
4. Cargar los secretos con `wrangler secret put`:
   - `SESSION_SECRET`
   - `VIEWER_PASSWORD`
   - `ADMIN_PASSWORD`
5. Ejecutar `npm run deploy`.

No se deben guardar contraseñas ni tokens en este directorio.
