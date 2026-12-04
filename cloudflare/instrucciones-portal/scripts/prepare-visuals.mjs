import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const endpoint = process.env.PORTAL_URL || "https://plugin-instrucciones.plugin-robotica.workers.dev";
const password = process.env.PORTAL_ADMIN_PASSWORD;
const previewDirectory = process.env.VISUALS_PREVIEW_DIR || "";
const sourceRoot = process.env.PLUGIN_INSTRUCTIONS_ROOT ||
  "C:\\Users\\giusto\\OneDrive - Express Telecomunicaciones\\00 - PC Personal\\PLUGIN\\From Drive\\07 - WEDO 2.0";
if (!password && !previewDirectory) throw new Error("Falta PORTAL_ADMIN_PASSWORD.");

const sources = [
  {
    id: 1,
    path: ["EARLY ROBOTIC", "01- Early Robotic"],
    coverPath: path.join(sourceRoot, "EARLY ROBOTIC", "01- Early Robotic", "portada.jpg"),
    panelBounds: [0.20, 0.80],
  },
  {
    id: 2,
    path: ["CITY BOTS", "04- Civil Bots"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/03_CB.png",
    panelBounds: [0.23, 0.77],
  },
  {
    id: 3,
    path: ["DINO PARK", "02- Dino Park"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/04_DP.png",
    panelBounds: [0.20, 0.80],
  },
  {
    id: 4,
    path: ["SPACE JOURNEY", "03- Space Journey"],
    coverUrl: "https://roboriseit.com/wp-content/uploads/2020/01/SJ_540_OS_NEW-2.png",
    panelBounds: [0.23, 0.77],
  },
];

let cookie = "";
if (!previewDirectory) {
  const login = await fetch(`${endpoint}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!login.ok) throw new Error(`No se pudo iniciar sesión: ${login.status}`);
  cookie = (login.headers.get("set-cookie") || "").split(";")[0];
} else {
  await mkdir(previewDirectory, { recursive: true });
}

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

function isImage(name) {
  return /\.(png|jpe?g|webp)$/i.test(name);
}

async function findModelImage(source, lessonNumber) {
  const packageDirectory = path.join(sourceRoot, source.path[0]);
  const outputDirectoryName = source.path.at(-1).toLocaleLowerCase("es");
  const entries = await readdir(packageDirectory, { withFileTypes: true });
  const lessonPrefix = `${lessonNumber}-`;
  const lessonDirectory = entries.find((entry) =>
    entry.isDirectory()
    && entry.name.toLocaleLowerCase("es") !== outputDirectoryName
    && entry.name.startsWith(lessonPrefix),
  );
  if (!lessonDirectory) throw new Error(`No se encontró la carpeta fuente ${source.path[0]} ${lessonNumber}.`);

  let imageDirectory = path.join(packageDirectory, lessonDirectory.name);
  let imageEntries = await readdir(imageDirectory, { withFileTypes: true });
  const nestedImages = imageEntries.find((entry) => entry.isDirectory() && /^imgs?$/i.test(entry.name));
  if (nestedImages) {
    imageDirectory = path.join(imageDirectory, nestedImages.name);
    imageEntries = await readdir(imageDirectory, { withFileTypes: true });
  }
  const imageNames = imageEntries
    .filter((entry) => entry.isFile() && isImage(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  if (!imageNames.length) throw new Error(`No hay imágenes en ${imageDirectory}.`);
  const selected = source.id === 4 && lessonNumber === "01"
    ? imageNames.find((name) => /^11\./i.test(name)) || imageNames[0]
    : imageNames[0];
  return path.join(imageDirectory, selected);
}

function findBlueComponents(imageData, imageWidth, panel) {
  const width = panel.x1 - panel.x0;
  const height = panel.y1 - panel.y0;
  const mask = new Uint8Array(width * height);
  for (let y = Math.floor(height * 0.68); y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = ((panel.y0 + y) * imageWidth + panel.x0 + x) * 4;
      const red = imageData[index];
      const green = imageData[index + 1];
      const blue = imageData[index + 2];
      if (blue > 120 && green > 70 && blue > red + 35 && green > red + 15) mask[y * width + x] = 1;
    }
  }

  const seen = new Uint8Array(mask.length);
  const components = [];
  for (let startY = Math.floor(height * 0.68); startY < height; startY += 1) {
    for (let startX = 0; startX < width; startX += 1) {
      const start = startY * width + startX;
      if (!mask[start] || seen[start]) continue;
      const queue = [start];
      let head = 0;
      let area = 0;
      let minX = startX;
      let maxX = startX;
      let minY = startY;
      let maxY = startY;
      seen[start] = 1;
      while (head < queue.length) {
        const point = queue[head++];
        const y = Math.floor(point / width);
        const x = point - y * width;
        area += 1;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        for (let nextY = Math.max(0, y - 1); nextY <= Math.min(height - 1, y + 1); nextY += 1) {
          for (let nextX = Math.max(0, x - 1); nextX <= Math.min(width - 1, x + 1); nextX += 1) {
            const next = nextY * width + nextX;
            if (mask[next] && !seen[next]) {
              seen[next] = 1;
              queue.push(next);
            }
          }
        }
      }
      if (area > 5) components.push({ area, minX, maxX, minY, maxY });
    }
  }
  return components;
}

async function robotThumbnail(filePath, panelBounds) {
  const image = await loadImage(await readFile(filePath));
  const source = createCanvas(image.width, image.height);
  const sourceContext = source.getContext("2d");
  sourceContext.drawImage(image, 0, 0);
  const panel = {
    x0: Math.floor(image.width * panelBounds[0]),
    x1: Math.ceil(image.width * panelBounds[1]),
    y0: Math.floor(image.height * 0.18),
    y1: Math.ceil(image.height * 0.98),
  };
  let pixels = sourceContext.getImageData(0, 0, image.width, image.height);
  const panelWidth = panel.x1 - panel.x0;
  const panelHeight = panel.y1 - panel.y0;
  const blueComponents = findBlueComponents(pixels.data, image.width, panel)
    .filter((component) => component.minY > panelHeight * 0.80 && component.maxY - component.minY < panelHeight * 0.14);
  const sides = [
    blueComponents.filter((component) => component.maxX < panelWidth * 0.55),
    blueComponents.filter((component) => component.minX > panelWidth * 0.45),
  ];
  const label = sides
    .filter((side) => side.length >= 2)
    .sort((a, b) => {
      const averageY = (side) => side.reduce((sum, item) => sum + item.minY, 0) / side.length;
      return averageY(b) - averageY(a)
        || b.length - a.length
        || b.reduce((sum, item) => sum + item.area, 0) - a.reduce((sum, item) => sum + item.area, 0);
    })[0];
  if (label) {
    const padding = 12;
    const minX = Math.max(panel.x0, panel.x0 + Math.min(...label.map((item) => item.minX)) - padding);
    const maxX = Math.min(panel.x1, panel.x0 + Math.max(...label.map((item) => item.maxX)) + padding);
    const minY = Math.max(panel.y0, panel.y0 + Math.min(...label.map((item) => item.minY)) - padding);
    const maxY = Math.min(panel.y1, panel.y0 + Math.max(...label.map((item) => item.maxY)) + padding);
    sourceContext.fillStyle = "#ffffff";
    sourceContext.fillRect(minX, minY, maxX - minX, maxY - minY);
    pixels = sourceContext.getImageData(0, 0, image.width, image.height);
  }

  let minX = panel.x1;
  let maxX = panel.x0;
  let minY = panel.y1;
  let maxY = panel.y0;
  for (let y = panel.y0; y < panel.y1; y += 1) {
    for (let x = panel.x0; x < panel.x1; x += 1) {
      const index = (y * image.width + x) * 4;
      if (pixels.data[index] < 235 || pixels.data[index + 1] < 235 || pixels.data[index + 2] < 235) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (minX > maxX || minY > maxY) throw new Error(`No se pudo detectar el modelo en ${filePath}.`);
  const padding = Math.round(Math.max(maxX - minX, maxY - minY) * 0.10);
  minX = Math.max(panel.x0, minX - padding);
  maxX = Math.min(panel.x1, maxX + padding);
  minY = Math.max(panel.y0, minY - padding);
  maxY = Math.min(panel.y1, maxY + padding);

  const output = createCanvas(900, 900);
  const outputContext = output.getContext("2d");
  outputContext.fillStyle = "#ffffff";
  outputContext.fillRect(0, 0, output.width, output.height);
  const width = maxX - minX;
  const height = maxY - minY;
  const scale = Math.min(820 / width, 820 / height);
  const renderedWidth = width * scale;
  const renderedHeight = height * scale;
  outputContext.drawImage(
    source,
    minX,
    minY,
    width,
    height,
    (output.width - renderedWidth) / 2,
    (output.height - renderedHeight) / 2,
    renderedWidth,
    renderedHeight,
  );
  return output.encode("jpeg", 88);
}

const catalog = previewDirectory ? null : await api("/api/catalog");

for (const source of sources) {
  if (!previewDirectory) {
    const rawCover = source.coverPath
      ? await readFile(source.coverPath)
      : Buffer.from(await (await fetch(source.coverUrl)).arrayBuffer());
    await upload("collection-cover", source.id, await squareCover(rawCover), `collection-${source.id}.jpg`);
    console.log(`Portada de paquete ${source.id} cargada.`);
  }

  const directory = path.join(sourceRoot, ...source.path);
  const names = (await readdir(directory))
    .filter((name) => name.toLowerCase().endsWith(".pdf"))
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  for (const name of names) {
    const match = name.match(/^(\d+)\s*-\s*(.+)\.pdf$/i);
    const title = match ? match[2].trim() : path.basename(name, path.extname(name));
    const lessonNumber = match?.[1] || name.slice(0, 2);
    const modelImage = await findModelImage(source, lessonNumber);
    const thumbnail = await robotThumbnail(modelImage, source.panelBounds);
    if (previewDirectory) {
      await writeFile(path.join(previewDirectory, `${source.id}-${lessonNumber}-${title}.jpg`), thumbnail);
    } else {
      const instruction = catalog.instructions.find(
        (item) => item.collection_id === source.id && item.title.localeCompare(title, "es", { sensitivity: "base" }) === 0,
      );
      if (!instruction) throw new Error(`No se encontró en el catálogo: ${name}`);
      await upload("instruction-thumbnail", instruction.id, thumbnail, `${instruction.id}.jpg`);
    }
    console.log(`  + ${name}`);
  }
}

console.log(previewDirectory ? `Vista previa creada en ${previewDirectory}.` : "Portadas y miniaturas terminadas.");
