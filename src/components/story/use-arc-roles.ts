"use client";

import { useCallback } from "react";
import { toast } from "sonner";

import { useRecordStore } from "@/components/store/use-record-store";
import { api, errorMessage } from "@/lib/api-client";
import type { ArcRole } from "@/lib/model";

import { keyOfRole, roleKey, roleUrl } from "./arc-role-card";

/** Every character's part in every arc of a game, editable: shared by the Story and Characters pages. */
export function useArcRoles(serverRoles: ArcRole[]) {
  const [store, { items: roles, status }] = useRecordStore<ArcRole>(serverRoles, {
    url: roleUrl,
    key: keyOfRole,
    label: "part in the arc",
    topic: "arc-roles",
  });

  const add = useCallback(
    async (arcId: number, characterId: number) => {
      if (store.find(roleKey(arcId, characterId))) return;
      try {
        store.add(await api<ArcRole>(roleUrl(roleKey(arcId, characterId)), { method: "PATCH", body: { involvement: "supporting" } }));
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
    [store],
  );

  const update = useCallback(
    (arcId: number, characterId: number, patch: Partial<ArcRole>) => store.update(roleKey(arcId, characterId), patch),
    [store],
  );

  const remove = useCallback(
    (arcId: number, characterId: number) =>
      void store.remove(roleKey(arcId, characterId), () => api(roleUrl(roleKey(arcId, characterId)), { method: "DELETE" })),
    [store],
  );

  return { store, roles, status, add, update, remove };
}
