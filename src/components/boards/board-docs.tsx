"use client";

import {
  CaptureUpdateAction,
  FONT_FAMILY,
  Sidebar,
  newElementWith,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";
import type {
  ExcalidrawElement,
  ExcalidrawTextElement,
} from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { FilePlus2Icon, FileTextIcon, LocateFixedIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { RelativeTime } from "@/components/app/relative-time";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { DocSummary } from "@/lib/model";
import {
  cleanTitle,
  highlightIn,
  wordRanges,
  type Highlight,
} from "@/lib/word-anchor";
import { docHref, docIdFromLink } from "@/lib/routes";
import { cn } from "@/lib/utils";

export type { Highlight };

/*
 * Docs on a whiteboard: selecting text (or highlighting part of it while editing) offers "Create doc",
 * which makes a doc headed with that text. Made from a whole element, the element links to it
 * (Excalidraw's element `link`: the board shows the link icon). Made from highlighted words, those words
 * become the link: drawn over in the link colour, showing the doc's title on hover, opening it on click
 * (`findWordLinks` lays them out the way Excalidraw lays out text). The "Docs" sidebar lists them all.
 */

export const DOCS_SIDEBAR = "docs";

/** What "Create doc" / "Open doc" would act on. */
export type DocTarget = {
  /** The element to link: a text element, or the shape holding the text. */
  elementId: string;
  title: string;
  /** From a highlighted part of the text, not the whole of it. */
  fromHighlight: boolean;
  /** The highlighted words, which become the link; null for the whole element. */
  anchor: Highlight | null;
  /** The doc the element already links to, if any. */
  linkedDocId: number | null;
  /** A phone-sized canvas, where Excalidraw's toolbar takes the bottom edge. */
  compact: boolean;
};

/** The highlighted part of the text being edited on the canvas, if any. */
export function highlightedCanvasText(): Highlight | null {
  const active = document.activeElement;
  if (
    !(active instanceof HTMLTextAreaElement) ||
    !active.classList.contains("excalidraw-wysiwyg")
  )
    return null;
  const { selectionStart, selectionEnd, value } = active;
  return highlightIn(value, selectionStart, selectionEnd);
}

/**
 * The text the user has picked: one selected text element (or a shape with text), or the highlighted
 * part of the text being edited. Null while dragging, resizing or nothing suitable is selected.
 */
export function findDocTarget(
  api: ExcalidrawImperativeAPI,
  gameId: number,
  highlighted: Highlight | null,
): DocTarget | null {
  const state = api.getAppState();
  if (
    state.selectedElementsAreBeingDragged ||
    state.isResizing ||
    state.isRotating ||
    state.newElement ||
    state.viewModeEnabled
  ) {
    return null;
  }
  const elements = api.getSceneElements();
  const byId = (id: string) => elements.find((element) => element.id === id);

  let text: ExcalidrawTextElement | undefined;
  if (state.editingTextElement) {
    if (!highlighted) return null;
    const editing =
      byId(state.editingTextElement.id) ?? state.editingTextElement;
    if (editing.type === "text") text = editing;
  } else {
    const ids = Object.keys(state.selectedElementIds);
    if (ids.length !== 1) return null;
    const selected = byId(ids[0]);
    if (!selected) return null;
    if (selected.type === "text") text = selected;
    else {
      const bound = selected.boundElements?.find(
        (item) => item.type === "text",
      );
      const found = bound ? byId(bound.id) : undefined;
      if (found?.type === "text") text = found;
    }
  }
  if (!text) return null;

  const title = cleanTitle(highlighted?.text ?? text.originalText ?? text.text);
  if (!title) return null;
  const anchor: ExcalidrawElement =
    (text.containerId ? byId(text.containerId) : undefined) ?? text;
  return {
    elementId: anchor.id,
    title,
    fromHighlight: highlighted !== null,
    anchor: highlighted,
    linkedDocId: docIdFromLink(gameId, anchor.link),
    // Excalidraw's own breakpoint for its phone layout.
    compact: state.width < 730,
  };
}

/**
 * Points elements at their new docs. An element keeps a link someone set by hand, or one to a doc that
 * still exists; a link to a deleted doc is replaced. Waits while text is being edited, so it doesn't
 * change the element under the text editor: returns false then, and the caller tries again later.
 */
export function applyDocLinks(
  api: ExcalidrawImperativeAPI,
  gameId: number,
  links: Map<string, string>,
  docs: DocSummary[],
): boolean {
  if (links.size === 0) return true;
  if (api.getAppState().editingTextElement) return false;
  const existing = new Set(docs.map((doc) => doc.id));
  let changed = false;
  const elements = api.getSceneElementsIncludingDeleted().map((element) => {
    const link = links.get(element.id);
    if (link === undefined || element.isDeleted) return element;
    const current = element.link ? docIdFromLink(gameId, element.link) : null;
    if (element.link && (current === null || existing.has(current)))
      return element;
    changed = true;
    return newElementWith(element, { link });
  });
  links.clear();
  if (changed)
    api.updateScene({
      elements,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  return true;
}

// ---------------------------------------------------------------------------
// Linked words
// ---------------------------------------------------------------------------

/** One line's worth of a linked word on the board: centre and size in scene units, and the element's angle. */
type WordBox = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
};

/** Linked words of one doc, where they are now. */
export type WordLink = { doc: DocSummary; boxes: WordBox[] };

const FONT_NAMES = new Map<number, string>(
  Object.entries(FONT_FAMILY).map(([name, id]) => [id as number, name]),
);

/** The canvas font Excalidraw draws a text element with (its getFontString). */
function fontOf(element: ExcalidrawTextElement): string {
  const name = FONT_NAMES.get(element.fontFamily) ?? "Excalifont";
  const fallbacks =
    name === "Excalifont" ? ", Xiaolai, Segoe UI Emoji" : ", Segoe UI Emoji";
  return `${element.fontSize}px ${name}${fallbacks}`;
}

let measuring: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  measuring ??= document.createElement("canvas").getContext("2d");
  if (!measuring) return 0;
  measuring.font = font;
  return measuring.measureText(text).width;
}

/**
 * The board's linked words as they're laid out now, following Excalidraw's text rendering: line i at
 * i × fontSize × lineHeight, aligned left, centre or right within the element, all turned by its angle.
 * Skips the text being edited, and words no longer in their element's text.
 */
export function findWordLinks(
  api: ExcalidrawImperativeAPI,
  docs: DocSummary[],
): WordLink[] {
  const state = api.getAppState();
  const byId = new Map(
    api.getSceneElements().map((element) => [element.id, element]),
  );
  const links: WordLink[] = [];
  for (const doc of docs) {
    if (!doc.anchorText || !doc.elementId) continue;
    let element = byId.get(doc.elementId);
    if (element && element.type !== "text") {
      const bound = element.boundElements?.find((item) => item.type === "text");
      element = bound ? byId.get(bound.id) : undefined;
    }
    if (
      !element ||
      element.type !== "text" ||
      state.editingTextElement?.id === element.id
    )
      continue;
    const font = fontOf(element);
    const lineHeight = element.fontSize * element.lineHeight;
    const lines = element.text.replace(/\r\n?/g, "\n").split("\n");
    const cos = Math.cos(element.angle);
    const sin = Math.sin(element.angle);
    const boxes = wordRanges(
      element.text,
      doc.anchorText,
      doc.anchorOccurrence,
    ).map(({ line, start, end }): WordBox => {
      const text = lines[line];
      const lineWidth = textWidth(text, font);
      const lineStart =
        element.textAlign === "center"
          ? (element.width - lineWidth) / 2
          : element.textAlign === "right"
            ? element.width - lineWidth
            : 0;
      const x = lineStart + textWidth(text.slice(0, start), font);
      const width = textWidth(text.slice(start, end), font);
      // From the element's centre, which it turns about.
      const dx = x + width / 2 - element.width / 2;
      const dy = line * lineHeight + lineHeight / 2 - element.height / 2;
      return {
        cx: element.x + element.width / 2 + dx * cos - dy * sin,
        cy: element.y + element.height / 2 + dx * sin + dy * cos,
        width,
        height: lineHeight,
        angle: element.angle,
      };
    });
    if (boxes.length > 0) links.push({ doc, boxes });
  }
  return links;
}

/** The linked word under a pointer (client coordinates), if any. */
export function wordLinkAt(
  api: ExcalidrawImperativeAPI,
  links: WordLink[],
  clientX: number,
  clientY: number,
): WordLink | null {
  if (links.length === 0) return null;
  const { x, y } = viewportCoordsToSceneCoords(
    { clientX, clientY },
    api.getAppState(),
  );
  for (const link of links) {
    for (const box of link.boxes) {
      const cos = Math.cos(-box.angle);
      const sin = Math.sin(-box.angle);
      const dx = (x - box.cx) * cos - (y - box.cy) * sin;
      const dy = (x - box.cx) * sin + (y - box.cy) * cos;
      if (Math.abs(dx) <= box.width / 2 + 2 && Math.abs(dy) <= box.height / 2)
        return link;
    }
  }
  return null;
}

/**
 * The linked words drawn over the canvas: the words recoloured (a blend over the canvas, so the text
 * itself turns the link colour while the background stays), underlined, and the doc's title on hover.
 * The layer must not start a stacking context (no z-index on it): Excalidraw's canvases sit at z-index
 * 1–2 in the page's, and each box blends with them only from that same context, so the boxes carry the
 * z-index themselves.
 */
export function WordLinks({
  api,
  links,
  hovered,
  dark,
}: {
  api: ExcalidrawImperativeAPI;
  links: WordLink[];
  hovered: WordLink | null;
  dark: boolean;
}) {
  const state = api.getAppState();
  const zoom = state.zoom.value;
  const place = (box: WordBox) => {
    const at = sceneCoordsToViewportCoords(
      { sceneX: box.cx, sceneY: box.cy },
      state,
    );
    return {
      x: at.x - state.offsetLeft,
      y: at.y - state.offsetTop,
      width: box.width * zoom,
      height: box.height * zoom,
    };
  };
  const card = hovered ? place(hovered.boxes[0]) : null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {links.flatMap((link) =>
        link.boxes.map((box, index) => {
          const { x, y, width, height } = place(box);
          const turn = `translate(-50%, -50%) rotate(${box.angle}rad)`;
          return (
            <div key={`${link.doc.id}-${index}`}>
              <div
                className={cn(
                  "absolute z-[3] rounded-[2px]",
                  dark ? "mix-blend-multiply" : "mix-blend-screen",
                )}
                style={{
                  left: x,
                  top: y,
                  width,
                  height: height * 0.8,
                  transform: turn,
                  background: dark
                    ? "oklch(0.78 0.11 255)"
                    : "oklch(0.5 0.17 262)",
                }}
              />
              <div
                className={cn(
                  "absolute z-[3] rounded-full",
                  hovered === link ? "opacity-100" : "opacity-70",
                )}
                style={{
                  left: x,
                  top: y,
                  width,
                  height: Math.max(1.5, 2 * Math.min(zoom, 1.5)),
                  transform: `${turn} translateY(${height * 0.4}px)`,
                  background: dark
                    ? "oklch(0.78 0.11 255)"
                    : "oklch(0.5 0.17 262)",
                }}
              />
            </div>
          );
        }),
      )}
      {hovered && card && (
        <div
          className="absolute z-[3] flex max-w-72 items-center gap-1.5 rounded-lg border bg-popover px-2.5 py-1.5 font-sans text-xs text-popover-foreground shadow-md"
          style={{
            left: card.x,
            top: card.y - card.height / 2 - 8,
            transform: "translate(-50%, -100%)",
          }}
        >
          <FileTextIcon className="size-3.5 shrink-0 text-brand" />
          <span className="truncate font-medium">{hovered.doc.title}</span>
          <span className="shrink-0 text-muted-foreground">
            · Click to open
          </span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overlays: recomputed every frame the canvas changes, so they live in a small store their own component
// reads; the canvas component (and Excalidraw under it) doesn't re-render for them.
// ---------------------------------------------------------------------------

export type OverlayState = {
  target: DocTarget | null;
  links: WordLink[];
  hovered: WordLink | null;
};

export class DocOverlayStore {
  private state: OverlayState = { target: null, links: [], hovered: null };
  private listeners = new Set<() => void>();

  get = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(patch: Partial<OverlayState>) {
    const next = { ...this.state, ...patch };
    if (
      next.hovered &&
      !next.links.some((link) => link.doc.id === next.hovered!.doc.id)
    )
      next.hovered = null;
    else if (next.hovered)
      next.hovered =
        next.links.find((link) => link.doc.id === next.hovered!.doc.id) ?? null;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}

/** The "Create doc" button and the linked words, over the canvas. */
export function DocOverlays({
  store,
  api,
  docs,
  gameId,
  dark,
  creating,
  onCreate,
  onOpen,
}: {
  store: DocOverlayStore;
  api: ExcalidrawImperativeAPI;
  docs: DocSummary[];
  gameId: number;
  dark: boolean;
  creating: boolean;
  onCreate: (target: DocTarget) => void;
  onOpen: (href: string) => void;
}) {
  const { target, links, hovered } = useSyncExternalStore(
    store.subscribe,
    store.get,
    store.get,
  );
  return (
    <>
      {links.length > 0 && (
        <WordLinks api={api} links={links} hovered={hovered} dark={dark} />
      )}
      {target && (
        <DocAction
          target={target}
          docs={docs}
          gameId={gameId}
          creating={creating}
          onCreate={onCreate}
          onOpen={onOpen}
        />
      )}
    </>
  );
}

/** The "Create doc" / "Open doc" button for the picked text, at the bottom of the board. */
function DocAction({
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
  const linked =
    target.linkedDocId !== null
      ? docs.find((doc) => doc.id === target.linkedDocId)
      : undefined;
  const open = linked && !target.fromHighlight;
  const label = open ? linked.title : target.title;
  const short = label.length > 48 ? `${label.slice(0, 47).trimEnd()}…` : label;
  // Bottom centre, where Excalidraw has nothing: next to the text it would cover the text and style
  // controls Excalidraw shows there.
  return (
    <div
      className={cn(
        "pointer-events-none absolute left-1/2 z-[5] -translate-x-1/2",
        target.compact ? "bottom-[4.5rem]" : "bottom-4",
      )}
    >
      <div className="pointer-events-auto rounded-full border bg-background/95 p-0.5 shadow-md backdrop-blur">
        <Button
          size="xs"
          variant="ghost"
          className="h-8 max-w-[min(26rem,80vw)] rounded-full px-3 text-[13px] text-foreground"
          disabled={creating}
          // Don't take focus: that would end the text editing and lose the highlight.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            open ? onOpen(docHref(gameId, linked.id)) : onCreate(target)
          }
        >
          {creating ? (
            <Spinner className="size-3" />
          ) : open ? (
            <FileTextIcon className="text-brand" />
          ) : (
            <FilePlus2Icon className="text-brand" />
          )}
          <span className="truncate">
            {open ? "Open doc" : "Create doc"}{" "}
            <span className="text-muted-foreground">“{short}”</span>
          </span>
        </Button>
      </div>
    </div>
  );
}

/** The trigger for the docs sidebar, in Excalidraw's top-right corner. */
export function DocsTrigger({ count }: { count: number }) {
  return (
    <Sidebar.Trigger
      name={DOCS_SIDEBAR}
      icon={<FileTextIcon className="size-4" />}
      title="Docs from this board"
    >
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
            Select some text on the board, or highlight a word while editing it,
            then choose{" "}
            <span className="font-medium text-foreground">Create doc</span>.
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {docs.map((doc) => (
              <li
                key={doc.id}
                className="group relative rounded-xl border bg-card transition-colors hover:border-foreground/15"
              >
                <Link
                  href={docHref(gameId, doc.id)}
                  className="block px-3 py-2.5 pr-10 text-foreground no-underline"
                >
                  <span className="block truncate font-serif text-[15px] font-medium">
                    {doc.title}
                  </span>
                  {doc.excerpt && (
                    <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                      {doc.excerpt}
                    </span>
                  )}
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
                    className={cn(
                      "absolute top-2 right-2 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                    )}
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
