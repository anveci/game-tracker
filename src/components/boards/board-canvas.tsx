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
  DocOverlayStore,
  DocOverlays,
  DocsSidebar,
  DocsTrigger,
  applyDocLinks,
  findDocTarget,
  findWordLinks,
  highlightedCanvasText,
  wordLinkAt,
  type DocTarget,
  type Highlight,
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

  // Docs: the text picked for "Create doc", linked words, and links waiting for text editing to end.
  const router = useRouter();
  const { announce } = useGameLive();
  const [overlays] = useState(() => new DocOverlayStore());
  const [creating, setCreating] = useState(false);
  const [docked, setDocked] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const highlighted = useRef<Highlight | null>(null);
  const press = useRef<{
    x: number;
    y: number;
    at: number;
    href: string;
  } | null>(null);
  const pendingLinks = useRef(new Map<string, string>());
  const docsRef = useRef(docs);
  useEffect(() => {
    docsRef.current = docs;
  });
  const frame = useRef(0);

  /** Recomputes the doc button and linked words (once per frame at most) and applies waiting links. */
  const refreshDocs = useCallback(() => {
    if (!api) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      overlays.set({
        target: findDocTarget(api, gameId, highlighted.current),
        links: findWordLinks(api, docsRef.current),
      });
      applyDocLinks(api, gameId, pendingLinks.current, docsRef.current);
    });
  }, [api, gameId, overlays]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // New or renamed docs, and fonts finishing loading, move the linked words.
  useEffect(() => {
    refreshDocs();
    void document.fonts?.ready.then(refreshDocs);
  }, [docs, refreshDocs]);

  /** Hovering a linked word shows its doc's title and a pointer. */
  function hoverWord(event: React.PointerEvent) {
    if (!api || event.buttons !== 0) return;
    const editing = api.getAppState().editingTextElement;
    const link = editing
      ? null
      : wordLinkAt(api, overlays.get().links, event.clientX, event.clientY);
    if (link?.doc.id !== overlays.get().hovered?.doc.id)
      overlays.set({ hovered: link });
    if (wrapperRef.current)
      wrapperRef.current.dataset.linkHover = String(!!link);
  }

  /** A click (not a drag) on a linked word opens its doc. */
  function pressWord(event: React.PointerEvent) {
    press.current = null;
    if (
      !api ||
      event.button !== 0 ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    const state = api.getAppState();
    if (
      state.editingTextElement ||
      !["selection", "hand"].includes(state.activeTool.type)
    )
      return;
    const link = wordLinkAt(
      api,
      overlays.get().links,
      event.clientX,
      event.clientY,
    );
    if (link)
      press.current = {
        x: event.clientX,
        y: event.clientY,
        at: Date.now(),
        href: docHref(gameId, link.doc.id),
      };
  }

  function releaseWord(event: React.PointerEvent) {
    const pressed = press.current;
    press.current = null;
    if (!pressed || Date.now() - pressed.at > 600) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 4)
      return;
    router.push(pressed.href);
  }

  // Highlighting inside the text editor doesn't go through Excalidraw's onChange.
  useEffect(() => {
    const check = () => {
      const next = highlightedCanvasText();
      const current = highlighted.current;
      if (
        next?.text !== current?.text ||
        next?.occurrence !== current?.occurrence
      ) {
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
        body: {
          title: picked.title,
          elementId: picked.elementId,
          anchor: picked.anchor,
        },
      });
      const href = docHref(gameId, doc.id);
      // Highlighted words become the link themselves; a whole element carries it as its own link.
      if (!picked.anchor) pendingLinks.current.set(picked.elementId, href);
      refreshDocs();
      announce("docs");
      router.refresh();
      toast.success(`Created “${doc.title}”`, {
        description: picked.anchor
          ? "The words now link to it, and it's listed under Docs."
          : "Linked from the board and listed under Docs.",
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
    <div
      ref={wrapperRef}
      className="board-canvas relative size-full"
      onPointerMoveCapture={hoverWord}
      onPointerDownCapture={pressWord}
      onPointerUpCapture={releaseWord}
      onPointerLeave={() => overlays.set({ hovered: null })}
    >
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
      {api && (
        <DocOverlays
          store={overlays}
          api={api}
          docs={docs}
          gameId={gameId}
          dark={dark}
          creating={creating}
          onCreate={(picked) => void createDoc(picked)}
          onOpen={(href) => router.push(href)}
        />
      )}
    </div>
  );
}
