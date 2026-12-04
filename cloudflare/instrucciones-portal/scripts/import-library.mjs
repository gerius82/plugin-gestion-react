import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const endpoint = process.env.PORTAL_URL || "https://plugin-instrucciones.plugin-robotica.workers.dev";
const password = process.env.PORTAL_ADMIN_PASSWORD;
const sourceRoot = process.env.PLUGIN_INSTRUCTIONS_ROOT ||
  "C:\\Users\\giusto\\OneDrive - Express Telecomunicaciones\\00 - PC Personal\\PLUGIN\\From Drive\\07 - WEDO 2.0";

if (!password) throw new Error("Falta PORTAL_ADMIN_PASSWORD.");

const sources = [
  { id: 1, path: ["EARLY ROBOTIC", "01- Early Robotic"], label: "Early Robotic" },
  { id: 2, path: ["CITY BOTS", "04- Civil Bots"], label: "Civil Bots" },
  { id: 3, path: ["DINO PARK", "02- Dino Park"], label: "Dino Park" },
  { id: 4, path: ["SPACE JOURNEY", "03- Space Journey"], label: "Space Journey" },
];

const login = await fetch(`${endpoint}/api/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password }),
});
if (!login.ok) throw new Error(`No se pudo iniciar sesión: ${login.status}`);
const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
if (!cookie) throw new Error("Cloudflare no devolvió la sesión.");

async function request(url, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await fetch(`${endpoint}${url}`, {
        ...options,
        headers: { ...(options.headers || {}), cookie },
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      lastError = new Error(data.error || `${response.status} ${response.statusText}`);
      if (![408, 429, 500, 502, 503, 504, 522, 524].includes(response.status)) throw lastError;
    } catch (error) {
      lastError = error;
    }
    if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
  throw lastError;
}

let catalog = await request("/api/catalog");
let uploaded = 0;
let skipped = 0;

for (const source of sources) {
  const directory = path.join(sourceRoot, ...source.path);
  const names = (await readdir(directory))
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

  console.log(`\n${source.label}: ${names.length} PDF`);
  for (const name of names) {
    const fullPath = path.join(directory, name);
    const fileStat = await stat(fullPath);
    const match = name.match(/^(\d+)\s*-\s*(.+)\.pdf$/i);
    const order = match ? Number(match[1]) * 10 : 0;
    const title = match ? match[2].trim() : path.basename(name, path.extname(name));
    const existing = catalog.instructions.find(
      (item) => item.collection_id === source.id && item.title.localeCompare(title, "es", { sensitivity: "base" }) === 0,
    );

    if (existing && Number(existing.file_size) === fileStat.size) {
      console.log(`  = ${name}`);
      skipped += 1;
      continue;
    }

    const buffer = await readFile(fullPath);
    const form = new FormData();
    form.set("collection_id", String(source.id));
    form.set("title", title);
    form.set("description", "Instrucciones de construcción paso a paso.");
    form.set("sort_order", String(order));
    if (existing) form.set("instruction_id", String(existing.id));
    form.set("file", new Blob([buffer], { type: "application/pdf" }), name);
    await request("/api/admin/upload", { method: "POST", body: form });
    console.log(`  + ${name}`);
    uploaded += 1;
    catalog = await request("/api/catalog");
  }
}

catalog = await request("/api/catalog");
console.log(`\nImportación terminada: ${uploaded} cargados, ${skipped} ya existentes, ${catalog.instructions.length} publicados.`);
