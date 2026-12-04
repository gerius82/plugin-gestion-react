import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { loadImage } from "@napi-rs/canvas";

const [sourceDirectory, outputFile, documentTitle = "Instrucciones"] = process.argv.slice(2);
if (!sourceDirectory || !outputFile) {
  throw new Error("Uso: npm run pdf:images -- <carpeta> <salida.pdf> [título]");
}

const imageNames = (await readdir(sourceDirectory))
  .filter((name) => /^uim\d+\.jpe?g$/i.test(name))
  .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
if (!imageNames.length) throw new Error("No se encontraron imágenes uimN.jpg.");

const expectedNumbers = Array.from({ length: imageNames.length }, (_, index) => index + 1);
const actualNumbers = imageNames.map((name) => Number(name.match(/\d+/)?.[0]));
if (actualNumbers.some((value, index) => value !== expectedNumbers[index])) {
  throw new Error(`La secuencia de imágenes no es continua: ${actualNumbers.join(", ")}`);
}

const pdf = await PDFDocument.create();
pdf.setTitle(documentTitle);
pdf.setAuthor("Plugin Robótica");
pdf.setCreator("Portal de instrucciones Plugin Robótica");

let expectedSize = null;
for (const [index, imageName] of imageNames.entries()) {
  const imageBytes = await readFile(path.join(sourceDirectory, imageName));
  const imageInfo = await loadImage(imageBytes);
  const size = `${imageInfo.width}x${imageInfo.height}`;
  if (!expectedSize) expectedSize = size;
  if (size !== expectedSize) {
    throw new Error(`${imageName} mide ${size}; se esperaba ${expectedSize}.`);
  }
  const embedded = await pdf.embedJpg(imageBytes);
  const page = pdf.addPage([imageInfo.width, imageInfo.height]);
  page.drawImage(embedded, { x: 0, y: 0, width: imageInfo.width, height: imageInfo.height });
  if ((index + 1) % 20 === 0 || index === imageNames.length - 1) {
    console.log(`Procesadas ${index + 1}/${imageNames.length} páginas.`);
  }
}

await writeFile(outputFile, await pdf.save({ useObjectStreams: true }));
console.log(`PDF creado: ${outputFile}`);
console.log(`${imageNames.length} páginas · ${expectedSize} · orden ${imageNames[0]} a ${imageNames.at(-1)}`);
