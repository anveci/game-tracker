"use client";

import "@excalidraw/excalidraw/index.css";

import { Excalidraw, MainMenu, THEME } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { browserSupabase } from "@/lib/supabase/browser";
import type { BoardElement, Player } from "@/lib/model";

import { BoardSync, type Person } from "./board-sync";

export type CanvasStatus = "connecting" | "live" | "offline";

/**
 * Excalidraw with live sync. Loaded only in the browser (Excalidraw needs `window`), through
 * `next/dynamic` in board-view.
 */
export default function BoardCanvas({
  boardId,
  me,
  elements,
  dark,
  onPeople,
  onStatus,
}: {
  boardId: number;
  me: Player;
  elements: BoardElement[];
  dark: boolean;
  onPeople: (people: Person[]) => void;
  onStatus: (status: CanvasStatus) => void;
}) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const syncRef = useRef<BoardSync | null>(null);
  // Only the first render's elements seed the scene; later ones arrive through the channel.
  const [initial] = useState(elements);
  const events = useRef({ onPeople, onStatus });
  useEffect(() => {
    events.current = { onPeople, onStatus };
  });

  useEffect(() => {
    if (!api) return;
    const sync = new BoardSync(boardId, me, api, browserSupabase(), {
      onPeople: (people) => events.current.onPeople(people),
      onStatus: (status) => events.current.onStatus(status),
      onError: (message) => toast.error(message, { id: `board-${boardId}` }),
    });
    sync.seed(initial);
    syncRef.current = sync;
    void sync.start();

    const flush = () => void sync.flushSave(true);
    const warn = (event: BeforeUnloadEvent) => {
      if (sync.hasUnsaved) {
        void sync.flushSave(true);
        event.preventDefault();
      }
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", onHide);
      syncRef.current = null;
      void sync.stop();
    };
  }, [api, boardId, me, initial]);

  return (
    <Excalidraw
      excalidrawAPI={setApi}
      theme={dark ? THEME.DARK : THEME.LIGHT}
      isCollaborating
      initialData={{
        elements: initial as never,
        appState: { viewBackgroundColor: dark ? "#1e1c1a" : "#fdfbf7" },
        scrollToContent: true,
      }}
      onChange={(sceneElements, _appState, files) => syncRef.current?.onLocalChange(sceneElements, files)}
      onPointerUpdate={({ pointer, button }) => syncRef.current?.onPointer(pointer, button)}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
    >
      <MainMenu>
        <MainMenu.DefaultItems.Export />
        <MainMenu.DefaultItems.SaveAsImage />
        <MainMenu.DefaultItems.SearchMenu />
        <MainMenu.DefaultItems.Help />
        <MainMenu.Separator />
        <MainMenu.DefaultItems.ChangeCanvasBackground />
      </MainMenu>
    </Excalidraw>
  );
}
