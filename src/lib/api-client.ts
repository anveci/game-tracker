export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** The rest of the error body, e.g. the current revision on a 409. */
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Browsers cap keepalive request bodies at 64 KB. */
const KEEPALIVE_LIMIT = 60_000;

/** JSON fetch against the app's own API; throws ApiError with the server's message. */
export async function api<T = unknown>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
    /** Lets the request finish while the page unloads. */
    keepalive?: boolean;
  } = {},
): Promise<T> {
  const body = options.body !== undefined ? JSON.stringify(options.body) : undefined;
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body,
      signal: options.signal,
      keepalive: options.keepalive && (body?.length ?? 0) < KEEPALIVE_LIMIT,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Couldn't reach the app server. Is `npm run dev` still running?", 0);
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof data?.error === "string" ? data.error : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status, data ?? {});
  }
  return data as T;
}

/** Sends a file as the raw request body, the way the image endpoints take it. */
export async function upload<T = unknown>(path: string, file: Blob): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new ApiError("Couldn't reach the app server. Is `npm run dev` still running?", 0);
  }
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = typeof data?.error === "string" ? data.error : `Upload failed with status ${response.status}.`;
    throw new ApiError(message, response.status, data ?? {});
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
