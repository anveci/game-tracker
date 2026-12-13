import { generateMap, type GeneratedMap } from "@/lib/map/generate";
import type { GeneratorSettings } from "@/lib/map/model";

let worker: Worker | null = null;
let current: { id: number; resolve: (map: GeneratedMap) => void; reject: (error: Error) => void } | null = null;
let nextId = 0;

function startWorker(): Worker | null {
  try {
    const created = new Worker(new URL("./generate-worker.ts", import.meta.url), { type: "module" });
    created.onmessage = (event: MessageEvent<{ id: number; error?: string } & Partial<GeneratedMap>>) => {
      const job = current;
      if (!job || job.id !== event.data.id) return;
      current = null;
      if (event.data.error || !event.data.terrain) job.reject(new Error(event.data.error ?? "Generation failed."));
      else job.resolve({ terrain: event.data.terrain, rivers: event.data.rivers ?? [] });
    };
    return created;
  } catch {
    return null;
  }
}

/**
 * Generates a map in a web worker. A new request cancels the one in progress (its promise never settles),
 * which keeps previews snappy while settings change.
 */
export function generateInBackground(seed: string, settings: GeneratorSettings): Promise<GeneratedMap> {
  if (current) {
    // Abandon the running job: restarting the worker is the only way to stop it mid-way.
    worker?.terminate();
    worker = null;
    current = null;
  }
  worker ??= startWorker();
  if (!worker) return Promise.resolve(generateMap(seed, settings));
  const id = ++nextId;
  const running = worker;
  return new Promise((resolve, reject) => {
    current = { id, resolve, reject };
    running.postMessage({ id, seed, settings });
  });
}
