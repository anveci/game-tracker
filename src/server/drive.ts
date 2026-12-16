import "server-only";

import { randomUUID } from "node:crypto";
import { HttpError } from "./http";
import { checkImage, type StoredImage } from "./images";

const files = "https://www.googleapis.com/drive/v3/files/";
const unavailable = () => new HttpError(502, "Google Drive is unavailable. Check the Drive connection and storage quota.");

function config() {
  const { client_id, client_secret, refresh_token, folder } = JSON.parse(process.env.GOOGLE_DRIVE_CONFIG || "{}");
  if (!client_id || !client_secret || !refresh_token || !folder) throw unavailable();
  return { client_id, client_secret, refresh_token, folder };
}

let cached: { token: string; until: number } | undefined;
let pending: Promise<string> | undefined;

async function refresh() {
  const { client_id, client_secret, refresh_token } = config();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: "refresh_token" }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw unavailable();
  const { access_token, expires_in } = await response.json();
  if (!access_token) throw unavailable();
  cached = { token: access_token, until: Date.now() + (expires_in - 60) * 1000 };
  return cached.token;
}

async function request(url: string, init: RequestInit = {}) {
  if (!cached || cached.until <= Date.now()) {
    pending ??= refresh().finally(() => { pending = undefined; });
    await pending;
  }
  const response = await fetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${cached?.token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (response.status === 401) cached = undefined;
  if (!response.ok) throw unavailable();
  return response;
}

export async function storeImage(image: StoredImage) {
  if (process.env.GOOGLE_DRIVE_CONFIG === undefined) return { data: image.data, driveId: null };
  const boundary = randomUUID();
  const metadata = JSON.stringify({
    name: `${randomUUID()}.${image.type.slice(6)}`,
    parents: [config().folder],
    mimeType: image.type,
  });
  const response = await request("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: ${image.type}\r\n\r\n`,
      new Uint8Array(image.data),
      `\r\n--${boundary}--\r\n`,
    ]),
  });
  const { id } = await response.json();
  if (typeof id !== "string" || !id) throw unavailable();
  return { data: null, driveId: id };
}

export async function loadImage(data: Buffer | null, driveId: string | null, type: string) {
  if (data) return data;
  if (!driveId) throw unavailable();
  const response = await request(files + encodeURIComponent(driveId) + "?alt=media");
  const image = checkImage(Buffer.from(await response.arrayBuffer()));
  if (image.type !== type) throw unavailable();
  return image.data;
}

// A failed cleanup must not undo a successful database change.
export async function trashImage(id: string | null) {
  if (!id) return;
  try {
    await request(files + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trashed: true }),
    });
  } catch {
    console.warn("Could not move an unused Drive image to trash", id);
  }
}
