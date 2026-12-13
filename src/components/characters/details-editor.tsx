"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SortableList } from "@/components/app/sortable-list";
import { Button } from "@/components/ui/button";
import { DETAIL_SUGGESTIONS, LIMITS, newId, type CharacterDetail } from "@/lib/model";

/** Custom "label: value" rows, for whatever a character sheet needs beyond its sections. */
export function DetailsEditor({
  value,
  onChange,
}: {
  value: CharacterDetail[];
  onChange: (details: CharacterDetail[]) => void;
}) {
  const [focus, setFocus] = useState<{ id: string; field: "label" | "value" } | null>(null);
  const used = new Set(value.map((detail) => detail.label.trim().toLowerCase()));
  const suggestions = DETAIL_SUGGESTIONS.filter((label) => !used.has(label.toLowerCase())).slice(0, 6);

  function add(label = "") {
    const detail = { id: newId(), label, value: "" };
    onChange([...value, detail]);
    setFocus({ id: detail.id, field: label ? "value" : "label" });
  }

  function update(id: string, patch: Partial<CharacterDetail>) {
    onChange(value.map((detail) => (detail.id === id ? { ...detail, ...patch } : detail)));
  }

  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-1"
          renderRow={(detail, grip) => (
            <div className="flex items-start gap-1">
              <span className="pt-1">{grip}</span>
              <input
                aria-label="Detail name"
                autoFocus={focus?.id === detail.id && focus.field === "label"}
                value={detail.label}
                maxLength={LIMITS.name}
                placeholder="Label"
                onChange={(event) => update(detail.id, { label: event.target.value })}
                className="h-9 w-32 shrink-0 rounded-lg border border-transparent bg-transparent px-2.5 text-sm text-muted-foreground outline-none hover:border-input focus:border-ring focus:text-foreground focus:ring-3 focus:ring-ring/50 sm:w-40"
              />
              <AutoTextarea
                aria-label={detail.label || "Detail"}
                autoFocus={focus?.id === detail.id && focus.field === "value"}
                value={detail.value}
                placeholder="…"
                onChange={(event) => update(detail.id, { value: event.target.value })}
                className="min-w-0 flex-1 rounded-lg border border-input px-2.5 py-[0.4375rem] text-sm leading-[1.4rem] transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${detail.label || "detail"}`}
                className="mt-1 text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                onClick={() => onChange(value.filter((item) => item.id !== detail.id))}
              >
                <XIcon />
              </Button>
            </div>
          )}
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => add()}>
          <PlusIcon />
          Add a detail
        </Button>
        {suggestions.map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => add(label)}
            className="h-6 rounded-full border border-dashed px-2.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
