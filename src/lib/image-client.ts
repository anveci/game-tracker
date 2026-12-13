/**
 * Getting images ready to store: large photos are scaled down in the browser and re-encoded, so a
 * novel's database stays small and pages load fast. Browser-only.
 */

const ENCODINGS = ["image/webp", "image/jpeg"] as const;

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Scales an image so its longer side is at most `maxSide`, then encodes it as WebP (or JPEG). */
export async function prepareImage(file: Blob, maxSide: number): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't an image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image couldn't be read. Try a PNG, JPEG or WebP file.");
  }
  // Small enough already, and in a format the server keeps as is: send the original (animated GIFs stay animated).
  const keep = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"].includes(file.type);
  if (keep && Math.max(bitmap.width, bitmap.height) <= maxSide && file.size <= 1_500_000) {
    bitmap.close();
    return file;
  }

  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn't resize this image.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const type of ENCODINGS) {
    const blob = await canvasBlob(canvas, type, 0.86);
    // Browsers that can't encode a type fall back to PNG; try the next one instead.
    if (blob && blob.type === type) return blob;
  }
  const png = await canvasBlob(canvas, "image/png", 1);
  if (!png) throw new Error("Your browser couldn't resize this image.");
  return png;
}

/** The first image in a paste or drop, if any. */
export function imageFrom(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const item of data.items) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  }
  return null;
}
