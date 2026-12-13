// Runs map generation off the main thread, so the generator dialog stays responsive.
import { generateMap } from "@/lib/map/generate";
import type { GeneratorSettings } from "@/lib/map/model";

type Request = { id: number; seed: string; settings: GeneratorSettings };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = (event) => {
  const { id, seed, settings } = event.data;
  try {
    const { terrain, rivers } = generateMap(seed, settings);
    scope.postMessage({ id, terrain, rivers }, [terrain.elevation.buffer, terrain.biome.buffer]);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
