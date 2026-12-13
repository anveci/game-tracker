"use client";

import {
  CaptureUpdateAction,
  Sidebar,
  getCommonBounds,
  newElementWith,
  sceneCoordsToViewportCoords,
} from "@excalidraw/excalidraw";
import type { ExcalidrawElement, ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { FilePlus2Icon, FileTextIcon, LocateFixedIcon } from "lucide-react";
import Link from "next/link";

import { RelativeTime } from "@/components/app/relative-time";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { DocSummary } from "@/lib/model";
import { docHref, docIdFromLink } from "@/lib/routes";
import { cn } from "@/lib/utils";

/*
 * Docs on a whiteboard: selecting text (or highlighting part of it while editing) offers "Create doc",
 * which makes a doc headed with that text and links the element to it (Excalidraw's element `link`, so
 * the board shows the link icon and opening it goes to the doc). The "Docs" sidebar lists the board's docs.
 */

export const DOCS_SIDEBAR = "docs";

/** What "Create doc" / "Open doc" would act on, and where to show the button (px in the canvas). */
export type DocTarget = {
  /** The element to link: a text element, or the shape holding the text. */
  elementId: string;
  title: string;
  /** From a highlighted part of the text, not the whole of it. */
  fromHighlight: boolean;
  /** The doc the element already links to, if any. */
  linkedDocId: number | null;
  x: number;
  y: number;
  /** The canvas width, to keep the button on screen. */
  width: number;
};

const TITLE_LENGTH = 200;

function cleanTitle(text: string): string {
  const title = text.replace(/\s+/g, " ").trim();
  return title.length > TITLE_LENGTH ? title.slice(0, TITLE_LENGTH).trimEnd() : title;
}

/** The highlighted part of the text being edited on the canvas, if any. */
export function highlightedCanvasText(): string | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLTextAreaElement) || !active.classList.contains("excalidraw-wysiwyg")) return null;
  const { selectionStart, selectionEnd, value } = active;
  const text = selectionEnd > selectionStart ? value.slice(selectionStart, selectionEnd) : "";
  return text.trim() ? text : null;
}

/**
 * The text the user has picked: one selected text element (or a shape with text), or the highlighted
 * part of the text being edited. Null while dragging, resizing or nothing suitable is selected.
 */
export function findDocTarget(api: ExcalidrawImperativeAPI, gameId: number, highlighted: string | null): DocTarget | null {
  const state = api.getAppState();
  if (state.selectedElementsAreBeingDragged || state.isResizing || state.isRotating || state.newElement || state.viewModeEnabled) {
    return null;
  }
  const elements = api.getSceneElements();
  const byId = (id: string) => elements.find((element) => element.id === id);

  let text: ExcalidrawTextElement | undefined;
  if (state.editingTextElement) {
    if (!highlighted) return null;
    const editing = byId(state.editingTextElement.id) ?? state.editingTextElement;
    if (editing.type === "text") text = editing;
  } else {
    const ids = Object.keys(state.selectedElementIds);
    if (ids.length !== 1) return null;
    const selected = byId(ids[0]);
    if (!selected) return null;
    if (selected.type === "text") text = selected;
    else {
      const bound = selected.boundElements?.find((item) => item.type === "text");
      const found = bound ? byId(bound.id) : undefined;
      if (found?.type === "text") text = found;
    }
  }
  if (!text) return null;

  const title = cleanTitle(highlighted ?? text.originalText ?? text.text);
  if (!title) return null;
  const anchor: ExcalidrawElement = (text.containerId ? byId(text.containerId) : undefined) ?? text;
  const [x1, y1, x2] = getCommonBounds([anchor]);
  const at = sceneCoordsToViewportCoords({ sceneX: (x1 + x2) / 2, sceneY: y1 }, state);
  return {
    elementId: anchor.id,
    title,
    fromHighlight: highlighted !== null,
    linkedDocId: docIdFromLink(gameId, anchor.link),
    x: at.x - state.offsetLeft,
    y: at.y - state.offsetTop,
    width: state.width,
  };
}

/**
 * Points elements at their new docs. An element keeps a link someone set by hand, or one to a doc that
 * still exists; a link to a deleted doc is replaced. Waits while text is being edited, so it doesn't
 * change the element under the text editor: returns false then, and the caller tries again later.
 */
export function applyDocLinks(api: ExcalidrawImperativeAPI, gameId: number, links: Map<string, string>, docs: DocSummary[]): boolean {
  if (links.size === 0) return true;
  if (api.getAppState().editingTextElement) return false;
  const existing = new Set(docs.map((doc) => doc.id));
  let changed = false;
  const elements = api.getSceneElementsIncludingDeleted().map((element) => {
    const link = links.get(element.id);
    if (link === undefined || element.isDeleted) return element;
    const current = element.link ? docIdFromLink(gameId, element.link) : null;
    if (element.link && (current === null || existing.has(current))) return element;
    changed = true;
    return newElementWith(element, { link });
  });
  links.clear();
  if (changed) api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return true;
}

/** The floating "Create doc" / "Open doc" button over the picked text. */
export function DocAction({
  target,
  docs,
  gameId,
  creating,
  onCreate,
  onOpen,
}: {
  target: DocTarget;
  docs: DocSummary[];
  gameId: number;
  creating: boolean;
  onCreate: (target: DocTarget) => void;
  onOpen: (href: string) => void;
}) {
  const linked = target.linkedDocId !== null ? docs.find((doc) => doc.id === target.linkedDocId) : undefined;
  const open = linked && !target.fromHighlight;
  const label = open ? linked.title : target.title;
  const short = label.length > 32 ? `${label.slice(0, 31).trimEnd()}…` : label;
  const half = 130;
  const x = Math.min(Math.max(target.x, half + 8), Math.max(half + 8, target.width - half - 8));
  const y = Math.max(56, target.y - 12);
  return (
    <div className="pointer-events-none absolute z-[5]" style={{ left: x, top: y, transform: "translate(-50%, -100%)" }}>
      <div className="pointer-events-auto rounded-full border bg-background/95 p-0.5 shadow-md backdrop-blur">
        <Button
          size="xs"
          variant="ghost"
          className="max-w-[260px] rounded-full text-foreground"
          disabled={creating}
          // Don't take focus: that would end the text editing and lose the highlight.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (open ? onOpen(docHref(gameId, linked.id)) : onCreate(target))}
        >
          {creating ? <Spinner className="size-3" /> : open ? <FileTextIcon className="text-brand" /> : <FilePlus2Icon className="text-brand" />}
          <span className="truncate">
            {open ? "Open doc" : "Create doc"} <span className="text-muted-foreground">“{short}”</span>
          </span>
        </Button>
      </div>
    </div>
  );
}

/** The trigger for the docs sidebar, in Excalidraw's top-right corner. */
export function DocsTrigger({ count }: { count: number }) {
  return (
    <Sidebar.Trigger name={DOCS_SIDEBAR} icon={<FileTextIcon className="size-4" />} title="Docs from this board">
      {count > 0 ? `Docs · ${count}` : "Docs"}
    </Sidebar.Trigger>
  );
}

/** The board's docs, in Excalidraw's sidebar: open one, or find what it was made from on the board. */
export function DocsSidebar({
  docs,
  gameId,
  docked,
  onDock,
  onLocate,
  locatable,
}: {
  docs: DocSummary[];
  gameId: number;
  docked: boolean;
  onDock: (docked: boolean) => void;
  onLocate: (doc: DocSummary) => void;
  /** Whether a doc's element is still on the board. */
  locatable: (doc: DocSummary) => boolean;
}) {
  return (
    <Sidebar name={DOCS_SIDEBAR} docked={docked} onDock={onDock}>
      <Sidebar.Header>
        <span className="flex items-center gap-2 font-sans text-sm font-semibold text-foreground">
          <FileTextIcon className="size-4 text-brand" />
          Docs from this board
        </span>
      </Sidebar.Header>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-3 pb-4 font-sans">
        {docs.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            <FilePlus2Icon className="mx-auto mb-3 size-5 text-brand" />
            Select some text on the board, or highlight a word while editing it, then choose{" "}
            <span className="font-medium text-foreground">Create doc</span>.
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {docs.map((doc) => (
              <li key={doc.id} className="group relative rounded-xl border bg-card transition-colors hover:border-foreground/15">
                <Link href={docHref(gameId, doc.id)} className="block px-3 py-2.5 pr-10 text-foreground no-underline">
                  <span className="block truncate font-serif text-[15px] font-medium">{doc.title}</span>
                  {doc.excerpt && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{doc.excerpt}</span>}
                  <span className="mt-1 block text-[11px] text-muted-foreground/80">
                    Edited <RelativeTime date={doc.updatedAt} />
                    {doc.updatedBy && <> by {doc.updatedBy}</>}
                  </span>
                </Link>
                {locatable(doc) && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Show where “${doc.title}” is on the board`}
                    title="Show on the board"
                    onClick={() => onLocate(doc)}
                    className={cn("absolute top-2 right-2 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100")}
                  >
                    <LocateFixedIcon />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sidebar>
  );
}
