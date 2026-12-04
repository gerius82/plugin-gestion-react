const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
}

async function signingKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function createSession(role, secret) {
  const payload = base64url(encoder.encode(JSON.stringify({ role, exp: Date.now() + 12 * 60 * 60 * 1000 })));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function readSession(request, env) {
  const cookie = request.headers.get("cookie") || "";
  const token = cookie.match(/(?:^|;\s*)plugin_instructions=([^;]+)/)?.[1];
  if (!token || !env.SESSION_SECRET) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await signingKey(env.SESSION_SECRET),
      Uint8Array.from(decodeBase64url(signature), (char) => char.charCodeAt(0)),
      encoder.encode(payload),
    );
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(decodeBase64url(payload), (char) => char.charCodeAt(0))));
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function sessionCookie(token) {
  return `plugin_instructions=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`;
}

function slugify(value) {
  return String(value || "instruccion")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "instruccion";
}

function safeFileName(value) {
  const name = String(value || "instruccion.pdf").replace(/[\\/]/g, "-").trim();
  return name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`;
}

async function requireRole(request, env, role = "viewer") {
  const session = await readSession(request, env);
  if (!session) return { error: json({ error: "Sesión vencida" }, 401) };
  if (role === "admin" && session.role !== "admin") return { error: json({ error: "Sin permisos" }, 403) };
  return { session };
}

async function handleLogin(request, env) {
  const { password = "" } = await request.json().catch(() => ({}));
  let role = null;
  if (env.ADMIN_PASSWORD && password === env.ADMIN_PASSWORD) role = "admin";
  else if (env.VIEWER_PASSWORD && password === env.VIEWER_PASSWORD) role = "viewer";
  if (!role) return json({ error: "Clave incorrecta" }, 401);
  const token = await createSession(role, env.SESSION_SECRET);
  return json({ role }, 200, { "set-cookie": sessionCookie(token) });
}

async function handleCatalog(request, env) {
  const auth = await requireRole(request, env);
  if (auth.error) return auth.error;
  const collections = await env.DB.prepare(
    `SELECT id, slug, name, description, sort_order,
            CASE WHEN cover_key <> '' THEN 1 ELSE 0 END AS has_cover
     FROM collections WHERE active = 1 ORDER BY sort_order, name`,
  ).all();
  const instructions = await env.DB.prepare(
    `SELECT id, collection_id, slug, title, description, file_name, file_size,
            sort_order, version, updated_at,
            CASE WHEN thumbnail_key <> '' THEN 1 ELSE 0 END AS has_thumbnail
     FROM instructions WHERE published = 1 ORDER BY sort_order, title`,
  ).all();
  return json({ role: auth.session.role, collections: collections.results, instructions: instructions.results });
}

async function handleImage(request, env, table, column, id) {
  const auth = await requireRole(request, env);
  if (auth.error) return auth.error;
  const row = await env.DB.prepare(`SELECT ${column} AS object_key FROM ${table} WHERE id = ?`).bind(id).first();
  if (!row?.object_key) return json({ error: "Imagen no encontrada" }, 404);
  const object = await env.INSTRUCTIONS_BUCKET.get(row.object_key);
  if (!object) return json({ error: "Imagen no encontrada" }, 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("cache-control", "private, max-age=3600");
  headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

async function handleAssetUpload(request, env) {
  const auth = await requireRole(request, env, "admin");
  if (auth.error) return auth.error;
  const form = await request.formData();
  const file = form.get("file");
  const kind = String(form.get("kind") || "");
  const id = Number(form.get("id"));
  const target = kind === "collection-cover"
    ? { table: "collections", column: "cover_key", prefix: "covers" }
    : kind === "instruction-thumbnail"
      ? { table: "instructions", column: "thumbnail_key", prefix: "thumbnails" }
      : null;
  if (!target || !id || !(file instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return json({ error: "Imagen o destino inválido" }, 400);
  }
  if (file.size > 8 * 1024 * 1024) return json({ error: "La imagen supera los 8 MB" }, 400);
  const current = await env.DB.prepare(`SELECT ${target.column} AS object_key FROM ${target.table} WHERE id = ?`).bind(id).first();
  if (!current) return json({ error: "Registro inexistente" }, 404);
  const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const key = `${target.prefix}/${id}-${Date.now()}.${extension}`;
  await env.INSTRUCTIONS_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: file.type, contentDisposition: "inline" },
  });
  await env.DB.prepare(`UPDATE ${target.table} SET ${target.column} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(key, id).run();
  if (current.object_key && current.object_key !== key) await env.INSTRUCTIONS_BUCKET.delete(current.object_key);
  return json({ ok: true });
}

async function handlePdf(request, env, id) {
  const auth = await requireRole(request, env);
  if (auth.error) return auth.error;
  const row = await env.DB.prepare(
    "SELECT pdf_key, file_name FROM instructions WHERE id = ? AND published = 1",
  ).bind(id).first();
  if (!row) return json({ error: "Instrucción no encontrada" }, 404);

  const range = request.headers.get("range");
  const object = await env.INSTRUCTIONS_BUCKET.get(row.pdf_key, range ? { range: request.headers } : undefined);
  if (!object) return json({ error: "Archivo no encontrado" }, 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("content-type", "application/pdf");
  headers.set("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(row.file_name)}`);
  headers.set("cache-control", "private, max-age=300");
  headers.set("etag", object.httpEtag);
  if (object.range) {
    const offset = object.range.offset || 0;
    const length = object.range.length || object.size;
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}

async function handleUpload(request, env) {
  const auth = await requireRole(request, env, "admin");
  if (auth.error) return auth.error;
  const form = await request.formData();
  const file = form.get("file");
  const collectionId = Number(form.get("collection_id"));
  const title = String(form.get("title") || "").trim();
  const description = String(form.get("description") || "").trim();
  const sortOrder = Number(form.get("sort_order") || 0);
  const instructionId = Number(form.get("instruction_id") || 0);
  const hasFile = file instanceof File && file.size > 0;
  if (!collectionId || !title || (!instructionId && !hasFile) || (hasFile && file.type !== "application/pdf")) {
    return json({ error: "Faltan la colección, el título o el PDF de una instrucción nueva" }, 400);
  }
  const collection = await env.DB.prepare("SELECT slug FROM collections WHERE id = ? AND active = 1").bind(collectionId).first();
  if (!collection) return json({ error: "Colección inválida" }, 400);

  if (instructionId) {
    const current = await env.DB.prepare(
      "SELECT id, version, pdf_key, file_name, file_size FROM instructions WHERE id = ?",
    ).bind(instructionId).first();
    if (!current) return json({ error: "Instrucción inexistente" }, 404);
    if (!hasFile) {
      await env.DB.prepare(
        `UPDATE instructions SET collection_id = ?, title = ?, description = ?, sort_order = ?,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      ).bind(collectionId, title, description, sortOrder, instructionId).run();
      return json({ ok: true, id: instructionId, replaced: false });
    }
    const fileName = safeFileName(file.name);
    const key = `${collection.slug}/${Date.now()}-${slugify(fileName)}`;
    await env.INSTRUCTIONS_BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: "application/pdf", contentDisposition: "inline" },
      customMetadata: { title },
    });
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO instruction_versions (instruction_id, version, pdf_key, file_name, file_size)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(current.id, current.version, current.pdf_key, current.file_name, current.file_size),
      env.DB.prepare(
        `UPDATE instructions SET collection_id = ?, title = ?, description = ?, pdf_key = ?,
         file_name = ?, file_size = ?, sort_order = ?, version = version + 1,
         updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      ).bind(collectionId, title, description, key, fileName, file.size, sortOrder, instructionId),
    ]);
    return json({ ok: true, id: instructionId, replaced: true });
  }

  const fileName = safeFileName(file.name);
  const key = `${collection.slug}/${Date.now()}-${slugify(fileName)}`;
  await env.INSTRUCTIONS_BUCKET.put(key, file.stream(), {
    httpMetadata: { contentType: "application/pdf", contentDisposition: "inline" },
    customMetadata: { title },
  });
  let slug = slugify(title);
  const duplicate = await env.DB.prepare(
    "SELECT id FROM instructions WHERE collection_id = ? AND slug = ?",
  ).bind(collectionId, slug).first();
  if (duplicate) slug = `${slug}-${Date.now()}`;
  const result = await env.DB.prepare(
    `INSERT INTO instructions
     (collection_id, slug, title, description, pdf_key, file_name, file_size, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(collectionId, slug, title, description, key, fileName, file.size, sortOrder).run();
  return json({ ok: true, id: result.meta.last_row_id }, 201);
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/api/login" && request.method === "POST") return handleLogin(request, env);
  if (url.pathname === "/api/logout" && request.method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": "plugin_instructions=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
  }
  if (url.pathname === "/api/me" && request.method === "GET") {
    const auth = await requireRole(request, env);
    return auth.error || json({ role: auth.session.role });
  }
  if (url.pathname === "/api/catalog" && request.method === "GET") return handleCatalog(request, env);
  const pdfMatch = url.pathname.match(/^\/api\/instructions\/(\d+)\/pdf$/);
  if (pdfMatch && request.method === "GET") return handlePdf(request, env, Number(pdfMatch[1]));
  const coverMatch = url.pathname.match(/^\/api\/collections\/(\d+)\/cover$/);
  if (coverMatch && request.method === "GET") return handleImage(request, env, "collections", "cover_key", Number(coverMatch[1]));
  const thumbnailMatch = url.pathname.match(/^\/api\/instructions\/(\d+)\/thumbnail$/);
  if (thumbnailMatch && request.method === "GET") return handleImage(request, env, "instructions", "thumbnail_key", Number(thumbnailMatch[1]));
  if (url.pathname === "/api/admin/upload" && request.method === "POST") return handleUpload(request, env);
  if (url.pathname === "/api/admin/asset" && request.method === "POST") return handleAssetUpload(request, env);
  return json({ error: "Ruta no encontrada" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
