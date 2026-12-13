"use client";

import "@excalidraw/excalidraw/index.css";

import { Excalidraw, MainMenu, THEME } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useGameLive } from "@/components/live/game-live";
import { api as request, errorMessage } from "@/lib/api-client";
import {
  BOARD_BACKGROUND,
  type BoardElement,
  type DocSummary,
  type Player,
} from "@/lib/model";
import { docHref } from "@/lib/routes";
import { browserSupabase } from "@/lib/supabase/browser";

import {
  DocAction,
  DocsSidebar,
  DocsTrigger,
  applyDocLinks,
  findDocTarget,
  highlightedCanvasText,
  type DocTarget,
} from "./board-docs";
import { BoardSync, type Person } from "./board-sync";

export type CanvasStatus = "connecting" | "live" | "offline";

/**
 * Excalidraw with live sync. Loaded only in the browser (Excalidraw needs `window`), through
 * `next/dynamic` in board-view.
 */
export default function BoardCanvas({
  boardId,
  gameId,
  me,
  elements,
  docs,
  background,
  dark,
  onPeople,
  onStatus,
}: {
  boardId: number;
  gameId: number;
  me: Player;
  elements: BoardElement[];
  /** The board's docs; follows the server as they're made, renamed and deleted. */
  docs: DocSummary[];
  /** The board's saved canvas colour, null for the default. */
  background: string | null;
  dark: boolean;
  onPeople: (people: Person[]) => void;
  onStatus: (status: CanvasStatus) => void;
}) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const syncRef = useRef<BoardSync | null>(null);
  // Only the first render's elements seed the scene; later ones arrive through the channel.
  const [initial] = useState(elements);
  const [initialBackground] = useState(background ?? BOARD_BACKGROUND);
  const events = useRef({ onPeople, onStatus });
  useEffect(() => {
    events.current = { onPeople, onStatus };
  });

  // Docs: the text picked for "Create doc", and links waiting for text editing to end.
  const router = useRouter();
  const { announce } = useGameLive();
  const [target, setTarget] = useState<DocTarget | null>(null);
  const [creating, setCreating] = useState(false);
  const [docked, setDocked] = useState(false);
  const highlighted = useRef<string | null>(null);
  const pendingLinks = useRef(new Map<string, string>());
  const docsRef = useRef(docs);
  useEffect(() => {
    docsRef.current = docs;
  });
  const frame = useRef(0);

  /** Recomputes the doc button (once per frame at most) and applies waiting links. */
  const refreshDocs = useCallback(() => {
    if (!api) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      setTarget(findDocTarget(api, gameId, highlighted.current));
      applyDocLinks(api, gameId, pendingLinks.current, docsRef.current);
    });
  }, [api, gameId]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Highlighting inside the text editor doesn't go through Excalidraw's onChange.
  useEffect(() => {
    const check = () => {
      const next = highlightedCanvasText();
      if (next !== highlighted.current) {
        highlighted.current = next;
        refreshDocs();
      }
    };
    document.addEventListener("selectionchange", check);
    document.addEventListener("mouseup", check);
    document.addEventListener("keyup", check);
    return () => {
      document.removeEventListener("selectionchange", check);
      document.removeEventListener("mouseup", check);
      document.removeEventListener("keyup", check);
    };
  }, [refreshDocs]);

  async function createDoc(picked: DocTarget) {
    setCreating(true);
    try {
      const doc = await request<DocSummary>(`/api/boards/${boardId}/docs`, {
        method: "POST",
        body: { title: picked.title, elementId: picked.elementId },
      });
      const href = docHref(gameId, doc.id);
      pendingLinks.current.set(picked.elementId, href);
      refreshDocs();
      announce("docs");
      router.refresh();
      toast.success(`Created “${doc.title}”`, {
        description: "Linked from the board and listed under Docs.",
        action: { label: "Open", onClick: () => router.push(href) },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  function locateDoc(doc: DocSummary) {
    const element = doc.elementId
      ? api?.getSceneElements().find((item) => item.id === doc.elementId)
      : undefined;
    if (!api || !element) return;
    api.updateScene({
      appState: { selectedElementIds: { [element.id]: true } },
    });
    api.scrollToContent(element, { animate: true, fitToViewport: false });
  }

  useEffect(() => {
    if (!api) return;
    const sync = new BoardSync(boardId, me, api, browserSupabase(), {
      onPeople: (people) => events.current.onPeople(people),
      onStatus: (status) => events.current.onStatus(status),
      onError: (message) => toast.error(message, { id: `board-${boardId}` }),
    });
    sync.seed(initial, initialBackground);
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
  }, [api, boardId, me, initial, initialBackground]);

  return (
    <div className="relative size-full">
      <Excalidraw
        excalidrawAPI={setApi}
        theme={dark ? THEME.DARK : THEME.LIGHT}
        isCollaborating
        initialData={{
          elements: initial as never,
          // Not per theme: the dark theme inverts the canvas itself.
          appState: { viewBackgroundColor: initialBackground },
          scrollToContent: true,
        }}
        onChange={(sceneElements, appState, files) => {
          syncRef.current?.onLocalChange(
            sceneElements,
            appState.viewBackgroundColor,
            files,
          );
          refreshDocs();
        }}
        onPointerUpdate={({ pointer, button }) =>
          syncRef.current?.onPointer(pointer, button)
        }
        onLinkOpen={(element, event) => {
          // Links within the app (docs) open here, without reloading the page.
          if (element.link?.startsWith("/")) {
            event.preventDefault();
            router.push(element.link);
          }
        }}
        renderTopRightUI={() => <DocsTrigger count={docs.length} />}
        UIOptions={{
          canvasActions: { loadScene: false, saveToActiveFile: false },
        }}
      >
        <DocsSidebar
          docs={docs}
          gameId={gameId}
          docked={docked}
          onDock={setDocked}
          onLocate={locateDoc}
          locatable={(doc) =>
            !!doc.elementId &&
            !!api?.getSceneElements().some((item) => item.id === doc.elementId)
          }
        />
        <MainMenu>
          <MainMenu.DefaultItems.Export />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
      {target && (
        <DocAction
          target={target}
          docs={docs}
          gameId={gameId}
          creating={creating}
          onCreate={(picked) => void createDoc(picked)}
          onOpen={(href) => router.push(href)}
        />
      )}
    </div>
  );
}
