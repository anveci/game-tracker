"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SortableList } from "@/components/app/sortable-list";
import { Button } from "@/components/ui/button";
import { newId, type CharacterPoint } from "@/lib/model";

/**
 * Free-form bullet points. Enter starts a new point below, Shift+Enter breaks the line, and
 * Backspace in an empty point removes it.
 */
export function PointsEditor({
  value,
  onChange,
  placeholder = "Something worth remembering…",
}: {
  value: CharacterPoint[];
  onChange: (points: CharacterPoint[]) => void;
  placeholder?: string;
}) {
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  const [focus, setFocus] = useState<{ id: string; at: "start" | "end" } | null>(null);

  useEffect(() => {
    if (!focus) return;
    const field = fields.current.get(focus.id);
    if (!field) return;
    field.focus();
    const at = focus.at === "end" ? field.value.length : 0;
    field.setSelectionRange(at, at);
    setFocus(null);
  }, [focus, value]);

  function insertAfter(index: number, text = "") {
    const point = { id: newId(), text };
    onChange([...value.slice(0, index + 1), point, ...value.slice(index + 1)]);
    setFocus({ id: point.id, at: "start" });
  }

  function keyDown(event: React.KeyboardEvent<HTMLTextAreaElement>, index: number) {
    const field = event.currentTarget;
    const point = value[index];
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      // Split at the caret: the text after it moves to the new point.
      const caret = field.selectionStart;
      const before = point.text.slice(0, caret);
      const after = point.text.slice(field.selectionEnd);
      const next = { id: newId(), text: after };
      onChange([...value.slice(0, index), { ...point, text: before }, next, ...value.slice(index + 1)]);
      setFocus({ id: next.id, at: "start" });
    } else if (event.key === "Backspace" && point.text === "" && value.length > 0) {
      event.preventDefault();
      onChange(value.filter((item) => item.id !== point.id));
      const previous = value[index - 1] ?? value[index + 1];
      if (previous) setFocus({ id: previous.id, at: "end" });
    }
  }

  return (
    <div className="grid gap-1.5">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-0.5"
          renderRow={(point, grip) => {
            const index = value.findIndex((item) => item.id === point.id);
            return (
              <div className="flex items-start gap-1">
                <span className="pt-0.5">{grip}</span>
                <span aria-hidden className="mt-[0.7rem] size-1.5 shrink-0 rounded-full bg-foreground/50" />
                <AutoTextarea
                  ref={(element) => {
                    if (element) fields.current.set(point.id, element);
                    else fields.current.delete(point.id);
                  }}
                  aria-label={`Point ${index + 1}`}
                  value={point.text}
                  placeholder={placeholder}
                  onChange={(event) =>
                    onChange(value.map((item) => (item.id === point.id ? { ...item, text: event.target.value } : item)))
                  }
                  onKeyDown={(event) => keyDown(event, index)}
                  className="min-w-0 flex-1 rounded-md px-2 py-1 text-[15px] leading-relaxed hover:bg-muted/40 focus-within:bg-muted/60"
                />
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Remove point"
                  className="mt-1 text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                  onClick={() => onChange(value.filter((item) => item.id !== point.id))}
                >
                  <XIcon />
                </Button>
              </div>
            );
          }}
        />
      )}
      <Button variant="ghost" size="sm" className="w-fit text-muted-foreground" onClick={() => insertAfter(value.length - 1)}>
        <PlusIcon />
        Add a point
      </Button>
    </div>
  );
}
