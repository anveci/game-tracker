import { z } from "zod";

export const maxCloudBytes = 4_000_000;
export const artProject = z.object({
  version: z.literal(1),
  name: z.string().max(120),
  width: z.number().int().min(128).max(2048),
  height: z.number().int().min(128).max(2048),
  paper: z.boolean(),
  layers: z.array(z.object({
    name: z.string().max(64),
    visible: z.boolean(),
    png: z.union([z.literal(""), z.string().regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)]),
  })).min(1).max(12),
});

export type Art = z.infer<typeof artProject>;
export type Snapshot = { id: number; name: string; author: string; createdAt: string };
export const blankLayer = (number: number) => ({ name: "Layer " + number, visible: true, png: "" });
