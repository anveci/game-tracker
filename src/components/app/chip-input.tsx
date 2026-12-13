"use client";

import { XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

const split = (text: string) =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim().replace(/\s+/g, " "))
    .filter(Boolean);

const unique = (items: string[]) => [...new Set(items)];

/**
 * Short phrases as chips. Enter, comma or Tab adds what's typed; pasting a list splits it;
 * Backspace on an empty field pulls the last chip back for editing; double-click edits a chip.
 */
export function ChipInput({
  id,
  value,
  onChange,
  placeholder,
  maxLength = 200,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  maxLength?: number;
  className?: string;
  "aria-label"?: string;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function add(text: string) {
    const items = split(text);
    if (items.length > 0) onChange(unique([...value, ...items]));
  }

  function commitDraft() {
    if (draft.trim()) add(draft);
    setDraft("");
  }

  function keyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commitDraft();
    } else if (event.key === "Tab" && draft.trim()) {
      commitDraft(); // focus still moves on
    } else if (event.key === "Backspace" && draft === "" && value.length > 0) {
      event.preventDefault();
      setDraft(value[value.length - 1]);
      onChange(value.slice(0, -1));
    } else if (event.key === "Escape" && draft) {
      event.preventDefault();
      event.stopPropagation();
      setDraft("");
    }
  }

  function paste(event: React.ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    if (!/[,\n]/.test(text)) return;
    event.preventDefault();
    add(draft + text);
    setDraft("");
  }

  function saveEdit() {
    if (!editing) return;
    const replacement = split(editing.text);
    onChange(unique([...value.slice(0, editing.index), ...replacement, ...value.slice(editing.index + 1)]));
    setEditing(null);
  }

  return (
    <div
      className={cn(
        "flex min-h-9 w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent px-1.5 py-1.5 transition-colors",
        "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        className,
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          inputRef.current?.focus();
        }
      }}
    >
      {value.map((item, index) =>
        editing?.index === index ? (
          <input
            key={`edit-${index}`}
            autoFocus
            value={editing.text}
            aria-label="Edit"
            maxLength={maxLength}
            onChange={(event) => setEditing({ index, text: event.target.value })}
            onBlur={saveEdit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                saveEdit();
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setEditing(null);
              }
            }}
            size={Math.max(4, editing.text.length + 1)}
            className="h-6 rounded-md bg-background px-1.5 text-[13px] ring-2 ring-ring/50 outline-none"
          />
        ) : (
          <span
            key={item}
            onDoubleClick={() => setEditing({ index, text: item })}
            className="inline-flex h-6 max-w-full items-center gap-0.5 rounded-md bg-secondary pr-0.5 pl-2 text-[13px] text-secondary-foreground select-none"
          >
            <span className="truncate">{item}</span>
            <button
              type="button"
              aria-label={`Remove ${item}`}
              onClick={() => onChange(value.filter((_, i) => i !== index))}
              className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground opacity-60 transition hover:bg-foreground/10 hover:text-foreground hover:opacity-100"
            >
              <XIcon className="size-3" />
            </button>
          </span>
        ),
      )}
      <input
        ref={inputRef}
        id={id}
        value={draft}
        aria-label={ariaLabel}
        maxLength={maxLength}
        placeholder={value.length === 0 ? placeholder : ""}
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={keyDown}
        onPaste={paste}
        onBlur={commitDraft}
        className="h-6 min-w-[10ch] flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}
