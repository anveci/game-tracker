import "server-only";

import { LIMITS } from "@/lib/model";

import { HttpError } from "./http";

export type StoredImage = { data: Buffer; type: string };

const ascii = (bytes: Buffer, start: number, end: number) => bytes.subarray(start, end).toString("latin1");

/** The image type, read from the file's first bytes rather than trusted from the request. */
export function sniffImageType(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return "image/gif";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(bytes, 8, 12))) return "image/avif";
  return null;
}

/** Checks image bytes from an upload or a backup. */
export function checkImage(data: Buffer): StoredImage {
  if (data.length === 0) throw new HttpError(400, "The image is empty.");
  if (data.length > LIMITS.imageBytes) throw new HttpError(413, "Images can be up to 8 MB.");
  const type = sniffImageType(data);
  if (!type) throw new HttpError(415, "Use a PNG, JPEG, WebP, GIF or AVIF image.");
  return { data, type };
}

/** Reads an image sent as the raw request body. */
export async function readImage(request: Request): Promise<StoredImage> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > LIMITS.imageBytes) throw new HttpError(413, "Images can be up to 8 MB.");
  return checkImage(Buffer.from(await request.arrayBuffer()));
}

/** Serves a stored image. Its URL carries a version, so the browser may keep it for good. */
export function imageResponse(image: StoredImage): Response {
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.type,
      "Content-Length": String(image.data.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
