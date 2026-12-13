import type { SaveStatus } from "./saver";

/** The status to show for several stores at once: the most urgent one. */
export const worstStatus = (statuses: SaveStatus[]): SaveStatus =>
  (["error", "saving", "pending"] as const).find((status) => statuses.includes(status)) ?? "saved";
