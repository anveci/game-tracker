"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SortableList } from "@/components/app/sortable-list";
import { Button } from "@/components/ui/button";
import {
  LIMITS,
  STAT_SUGGESTIONS,
  newId,
  type CharacterItem,
  type CharacterSkill,
  type CharacterStat,
} from "@/lib/model";

const plainInput =
  "h-9 rounded-lg border border-transparent bg-transparent px-2.5 text-sm outline-none hover:border-input focus:border-ring focus:ring-3 focus:ring-ring/50";
const boxedInput =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30";
const boxedArea =
  "min-w-0 flex-1 rounded-lg border border-input px-2.5 py-[0.4375rem] text-sm leading-[1.4rem] transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30";

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      className="mt-0.5 text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
      onClick={onClick}
    >
      <XIcon />
    </Button>
  );
}

/** Stats as label, value and optional maximum, with a bar when both are numbers. */
export function StatsEditor({ value, onChange }: { value: CharacterStat[]; onChange: (stats: CharacterStat[]) => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const used = new Set(value.map((stat) => stat.label.trim().toLowerCase()));
  const suggestions = STAT_SUGGESTIONS.filter((label) => !used.has(label.toLowerCase()));

  function add(label = "") {
    if (value.length >= LIMITS.stats) return;
    const stat = { id: newId(), label, value: "", max: "" };
    onChange([...value, stat]);
    setFocusId(stat.id);
  }
  const update = (id: string, patch: Partial<CharacterStat>) =>
    onChange(value.map((stat) => (stat.id === id ? { ...stat, ...patch } : stat)));

  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-1"
          renderRow={(stat, grip) => {
            const current = Number(stat.value);
            const max = Number(stat.max);
            const bar = stat.max.trim() !== "" && Number.isFinite(current) && Number.isFinite(max) && max > 0;
            return (
              <div className="flex items-center gap-1">
                <span>{grip}</span>
                <input
                  aria-label="Stat name"
                  autoFocus={focusId === stat.id && !stat.label}
                  value={stat.label}
                  maxLength={LIMITS.name}
                  placeholder="Stat"
                  onChange={(event) => update(stat.id, { label: event.target.value })}
                  className={`${plainInput} w-28 shrink-0 text-muted-foreground focus:text-foreground sm:w-36`}
                />
                <input
                  aria-label={`${stat.label || "Stat"} value`}
                  autoFocus={focusId === stat.id && Boolean(stat.label)}
                  value={stat.value}
                  maxLength={LIMITS.name}
                  placeholder="Value"
                  onChange={(event) => update(stat.id, { value: event.target.value })}
                  className={`${boxedInput} w-20 tabular-nums`}
                />
                <span className="px-0.5 text-sm text-muted-foreground">/</span>
                <input
                  aria-label={`${stat.label || "Stat"} maximum`}
                  value={stat.max}
                  maxLength={LIMITS.name}
                  placeholder="Max"
                  onChange={(event) => update(stat.id, { max: event.target.value })}
                  className={`${boxedInput} w-20 tabular-nums`}
                />
                <span className="hidden min-w-0 flex-1 px-2 sm:block">
                  {bar && (
                    <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(0, Math.min(100, (current / max) * 100))}%` }}
                      />
                    </span>
                  )}
                </span>
                <RemoveButton
                  label={`Remove ${stat.label || "stat"}`}
                  onClick={() => onChange(value.filter((item) => item.id !== stat.id))}
                />
              </div>
            );
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => add()}>
          <PlusIcon />
          Add a stat
        </Button>
        {suggestions.slice(0, 6).map((label) => (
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

/** Skills and abilities as the game has them: a name and what it does. */
export function SkillsEditor({ value, onChange }: { value: CharacterSkill[]; onChange: (skills: CharacterSkill[]) => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const update = (id: string, patch: Partial<CharacterSkill>) =>
    onChange(value.map((skill) => (skill.id === id ? { ...skill, ...patch } : skill)));

  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-1"
          renderRow={(skill, grip) => (
            <div className="flex items-start gap-1">
              <span className="pt-1">{grip}</span>
              <input
                aria-label="Skill name"
                autoFocus={focusId === skill.id}
                value={skill.name}
                maxLength={LIMITS.name}
                placeholder="Skill"
                onChange={(event) => update(skill.id, { name: event.target.value })}
                className={`${boxedInput} w-36 shrink-0 font-medium sm:w-44`}
              />
              <AutoTextarea
                aria-label={`What ${skill.name || "the skill"} does`}
                value={skill.description}
                placeholder="What it does, cost, cooldown…"
                onChange={(event) => update(skill.id, { description: event.target.value })}
                className={boxedArea}
              />
              <RemoveButton
                label={`Remove ${skill.name || "skill"}`}
                onClick={() => onChange(value.filter((item) => item.id !== skill.id))}
              />
            </div>
          )}
        />
      )}
      <Button
        variant="ghost"
        size="sm"
        className="w-fit text-muted-foreground"
        onClick={() => {
          if (value.length >= LIMITS.skills) return;
          const skill = { id: newId(), name: "", description: "" };
          onChange([...value, skill]);
          setFocusId(skill.id);
        }}
      >
        <PlusIcon />
        Add a skill
      </Button>
    </div>
  );
}

export const SLOT_SUGGESTIONS = ["Weapon", "Off-hand", "Head", "Body", "Hands", "Feet", "Accessory", "Bag"];

/** What they carry or wear. */
export function EquipmentEditor({ value, onChange }: { value: CharacterItem[]; onChange: (items: CharacterItem[]) => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const update = (id: string, patch: Partial<CharacterItem>) =>
    onChange(value.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-1"
          renderRow={(item, grip) => (
            <div className="flex items-start gap-1">
              <span className="pt-1">{grip}</span>
              <input
                aria-label="Slot"
                list="equipment-slot-suggestions"
                value={item.slot}
                maxLength={LIMITS.name}
                placeholder="Slot"
                onChange={(event) => update(item.id, { slot: event.target.value })}
                className={`${plainInput} w-24 shrink-0 text-muted-foreground focus:text-foreground sm:w-28`}
              />
              <input
                aria-label="Item name"
                autoFocus={focusId === item.id}
                value={item.name}
                maxLength={LIMITS.name}
                placeholder="Item"
                onChange={(event) => update(item.id, { name: event.target.value })}
                className={`${boxedInput} w-36 shrink-0 font-medium sm:w-44`}
              />
              <AutoTextarea
                aria-label={`About ${item.name || "the item"}`}
                value={item.description}
                placeholder="Effects, where it came from…"
                onChange={(event) => update(item.id, { description: event.target.value })}
                className={boxedArea}
              />
              <RemoveButton
                label={`Remove ${item.name || "item"}`}
                onClick={() => onChange(value.filter((other) => other.id !== item.id))}
              />
            </div>
          )}
        />
      )}
      <datalist id="equipment-slot-suggestions">
        {SLOT_SUGGESTIONS.map((slot) => (
          <option key={slot} value={slot} />
        ))}
      </datalist>
      <Button
        variant="ghost"
        size="sm"
        className="w-fit text-muted-foreground"
        onClick={() => {
          if (value.length >= LIMITS.items) return;
          const item = { id: newId(), name: "", slot: "", description: "" };
          onChange([...value, item]);
          setFocusId(item.id);
        }}
      >
        <PlusIcon />
        Add an item
      </Button>
    </div>
  );
}
