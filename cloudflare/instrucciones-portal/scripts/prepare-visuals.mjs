import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createCanvas, DOMMatrix, Image, loadImage, Path2D } from "@napi-rs/canvas";

globalThis.DOMMatrix = DOMMatrix;
globalThis.Image = Image;
globalThis.Path2D = Path2D;
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const standardFontDataUrl = `${path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts").replaceAll("\\", "/")}/`;

const endpoint = process.env.PORTAL_URL || "https://plugin-instrucciones.plugin-robotica.workers.dev";
const password = process.env.PORTAL_ADMIN_PASSWORD;
const sourceRoot = process.env.PLUGIN_INSTRUCTIONS_ROOT ||
  "C:\\Users\\giusto\\OneDrive - Express Telecomunicaciones\\00 - PC Personal\\PLUGIN\\From Drive\\07 - WEDO 2.0";
if (!password) throw new Error("Falta PORTAL_ADMIN_PASSWORD.");

const sources = [
  {
    id: 1,
    path: ["EARLY ROBOTIC", "01- Early Robotic"],
    coverPath: path.join(sourceRoot, "EARLY ROBOTIC", "01- Early Robotic", "portada.jpg"),
  },
  {
    id: 2,
    path: ["CITY BOTS", "04- Civil Bots"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/03_CB.png",
  },
  {
    id: 3,
    path: ["DINO PARK", "02- Dino Park"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/04_DP.png",
  },
  {
    id: 4,
    path: ["SPACE JOURNEY", "03- Space Journey"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/SJ_540_OS_NEW-2.png",
  },
];

const login = await fetch(`${endpoint}/api/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ password }),
});
if (!login.ok) throw new Error(`No se pudo iniciar sesión: ${login.status}`);
const cookie = (login.headers.get("set-cookie") || "").split(";")[0];

async function api(url, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await fetch(`${endpoint}${url}`, { ...options, headers: { ...(options.headers || {}), cookie } });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      lastError = new Error(data.error || `${response.status} ${response.statusText}`);
      if (response.status < 500 && response.status !== 429) throw lastError;
    } catch (error) { lastError = error; }
    if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
  throw lastError;
}

async function upload(kind, id, buffer, fileName) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("id", String(id));
  form.set("file", new Blob([buffer], { type: "image/jpeg" }), fileName);
  await api("/api/admin/asset", { method: "POST", body: form });
}

async function squareCover(buffer) {
  const image = await loadImage(buffer);
  const size = 900;
  const margin = 30;
  const canvas = createCanvas(size, size);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  const scale = Math.min((size - margin * 2) / image.width, (size - margin * 2) / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  return canvas.encode("jpeg", 86);
}

async function pdfThumbnail(filePath) {
  const data = new Uint8Array(await readFile(filePath));
  const loadingTask = pdfjs.getDocument({ data, disableWorker: true, standardFontDataUrl });
  const pdfDocument = await loadingTask.promise;
  const page = await pdfDocument.getPage(1);
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 700 / original.width });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  const result = await canvas.encode("jpeg", 80);
  page.cleanup();
  await loadingTask.destroy();
  return result;
}

const catalog = await api("/api/catalog");

for (const source of sources) {
  const rawCover = source.coverPath
    ? await readFile(source.coverPath)
    : Buffer.from(await (await fetch(source.coverUrl)).arrayBuffer());
  await upload("collection-cover", source.id, await squareCover(rawCover), `collection-${source.id}.jpg`);
  console.log(`Portada de paquete ${source.id} cargada.`);

  const directory = path.join(sourceRoot, ...source.path);
  const names = (await readdir(directory))
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  for (const name of names) {
    const match = name.match(/^(\d+)\s*-\s*(.+)\.pdf$/i);
    const title = match ? match[2].trim() : path.basename(name, path.extname(name));
    const instruction = catalog.instructions.find(
      (item) => item.collection_id === source.id && item.title.localeCompare(title, "es", { sensitivity: "base" }) === 0,
    );
    if (!instruction) throw new Error(`No se encontró en el catálogo: ${name}`);
    const thumbnail = await pdfThumbnail(path.join(directory, name));
    await upload("instruction-thumbnail", instruction.id, thumbnail, `${instruction.id}.jpg`);
    console.log(`  + ${name}`);
  }
}

console.log("Portadas y miniaturas terminadas.");
