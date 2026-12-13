"use client";

import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import Highlight from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import TextAlign from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";

import { hueOf } from "@/components/app/monogram";
import type { SaveState } from "@/components/app/save-indicator";
import { fromBase64 } from "@/lib/base64";
import type { DocData, Player } from "@/lib/model";
import { browserSupabase } from "@/lib/supabase/browser";

import { DocSync, type DocChannelStatus } from "./doc-sync";
import { DocToolbar } from "./doc-toolbar";

export type DocEditorHandle = { retry: () => void };

/**
 * The doc's editor: Tiptap over a Yjs document shared through DocSync, with everyone's cursors. Loaded
 * only in the browser (through `next/dynamic` in doc-view).
 */
export default function DocEditor({
  doc,
  me,
  onStatus,
  onSave,
  handleRef,
}: {
  doc: DocData;
  me: Player;
  onStatus: (status: DocChannelStatus) => void;
  onSave: (state: SaveState) => void;
  handleRef: React.RefObject<DocEditorHandle | null>;
}) {
  // One Yjs document and awareness for the page's life, starting from the state the page loaded with.
  const [shared] = useState(() => {
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, fromBase64(doc.state));
    return { ydoc, awareness: new Awareness(ydoc) };
  });
  const events = useRef({ onStatus, onSave });
  useEffect(() => {
    events.current = { onStatus, onSave };
  });
  const destroyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    clearTimeout(destroyTimer.current);
    const sync = new DocSync(doc.id, shared.ydoc, shared.awareness, browserSupabase(), {
      onStatus: (status) => events.current.onStatus(status),
      onSave: (state) => events.current.onSave(state),
      onError: (message) => toast.error(message, { id: `doc-${doc.id}` }),
    });
    handleRef.current = { retry: () => sync.retry() };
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
      handleRef.current = null;
      void sync.stop();
      // Awareness renews itself on a timer; stop it once the page is really gone (not on a remount).
      destroyTimer.current = setTimeout(() => shared.awareness.destroy(), 1_000);
    };
  }, [doc.id, shared, handleRef]);

  const hue = hueOf(me.username);
  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        // Collaboration brings its own undo history (per person), so StarterKit's is off.
        StarterKit.configure({
          undoRedo: false,
          heading: { levels: [1, 2, 3] },
          link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
        }),
        TextAlign.configure({ types: ["heading", "paragraph"] }),
        Highlight,
        TaskList,
        TaskItem.configure({ nested: true }),
        Placeholder.configure({ placeholder: "Start writing…" }),
        Collaboration.configure({ document: shared.ydoc }),
        CollaborationCaret.configure({
          provider: { awareness: shared.awareness },
          user: { name: me.username, color: `hsl(${hue} 70% 45%)` },
        }),
      ],
      editorProps: {
        attributes: { class: "doc-content", "aria-label": `${doc.title}, document`, spellcheck: "true" },
      },
    },
    [shared, me.username],
  );

  return (
    <div className="flex min-h-full flex-col items-center gap-4 px-2 pt-3 pb-24 sm:px-6">
      <div className="sticky top-3 z-10 flex w-full max-w-[816px] justify-center">
        {editor && <DocToolbar editor={editor} />}
      </div>
      <article
        className="doc-page w-full max-w-[816px] cursor-text rounded-sm bg-card px-6 py-10 shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_-12px_rgb(0_0_0/0.12)] ring-1 ring-foreground/5 sm:min-h-[1056px] sm:px-[72px] sm:py-[64px] md:px-[96px] md:py-[72px]"
        onClick={(event) => {
          // A click in the page's margin puts the caret at the end, as on paper.
          if (event.target === event.currentTarget) editor?.chain().focus("end").run();
        }}
      >
        <EditorContent editor={editor} />
      </article>
    </div>
  );
}
