import type { Art } from "@/lib/art";

export function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function decode(art: Art) {
  return Promise.all(art.layers.map(async layer => {
    const canvas = surface(art.width, art.height);
    if (layer.png) {
      const header = atob(layer.png.split(",")[1].slice(0, 32));
      const view = new DataView(Uint8Array.from(header, c => c.charCodeAt(0)).buffer);
      if (view.getUint32(16) !== art.width || view.getUint32(20) !== art.height) throw new Error("Invalid layer dimensions.");
      const image = new Image();
      image.src = layer.png;
      await image.decode();
      canvas.getContext("2d")!.drawImage(image, 0, 0);
    }
    return canvas;
  }));
}

export function render(canvas: HTMLCanvasElement, layers: HTMLCanvasElement[], art: Art) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (art.paper) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  layers.forEach((layer, i) => {
    if (art.layers[i].visible) ctx.drawImage(layer, 0, 0);
  });
}

export function thumbnail(canvas: HTMLCanvasElement) {
  const scale = 280 / Math.max(canvas.width, canvas.height);
  const small = surface(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/webp");
}

export type Point = { x: number; y: number; pressure: number };
export type Box = { x: number; y: number; w: number; h: number };

export function fill(ctx: CanvasRenderingContext2D, point: Point, box: Box) {
  const { w, h } = box;
  const x = Math.floor(point.x) - box.x;
  const y = Math.floor(point.y) - box.y;
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const image = ctx.getImageData(box.x, box.y, w, h);
  const pixels = new Uint32Array(image.data.buffer);
  const sample = surface(1, 1).getContext("2d")!;
  sample.fillStyle = ctx.fillStyle;
  sample.globalAlpha = ctx.globalAlpha;
  sample.fillRect(0, 0, 1, 1);
  const color = new Uint32Array(sample.getImageData(0, 0, 1, 1).data.buffer)[0];
  const original = pixels[y * w + x];
  if (original === color) return;
  const stack = new Uint32Array(w * h);
  let length = 0;
  function visit(i: number) {
    if (pixels[i] !== original) return;
    pixels[i] = color;
    stack[length++] = i;
  }
  visit(y * w + x);
  while (length) {
    const i = stack[--length];
    if (i % w) visit(i - 1);
    if (i % w < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < pixels.length) visit(i + w);
  }
  ctx.putImageData(image, box.x, box.y);
}

export function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
