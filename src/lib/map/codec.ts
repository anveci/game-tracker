/**
 * Terrain encoding in the browser: `packTerrain` bytes, deflate-raw compressed, base64. The server reads
 * and writes the same format with node:zlib (src/server/maps.ts).
 */

import { base64ToBytes, bytesToBase64, packTerrain, unpackTerrain, type Terrain } from "./terrain";

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const source = new Blob([bytes.slice().buffer]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(source).arrayBuffer());
}

export async function encodeTerrain(terrain: Terrain): Promise<string> {
  return bytesToBase64(await transform(packTerrain(terrain), new CompressionStream("deflate-raw")));
}

export async function decodeTerrain(encoded: string, width: number, height: number): Promise<Terrain> {
  return unpackTerrain(await transform(base64ToBytes(encoded), new DecompressionStream("deflate-raw")), width, height);
}
