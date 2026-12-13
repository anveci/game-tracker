"use client";

import { CheckIcon, InfoIcon } from "lucide-react";
import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function HelpTip({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          aria-label={text}
          className="text-muted-foreground/60 transition-colors hover:text-foreground"
        >
          <InfoIcon className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  );
}

export function FieldLabel({
  htmlFor,
  label,
  help,
  children,
  className,
}: {
  htmlFor?: string;
  label: string;
  help?: string;
  /** Controls placed at the right end of the label row. */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-5 items-center gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {help && <HelpTip text={help} />}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  help,
  htmlFor,
  extra,
  className,
  children,
}: {
  label: string;
  help?: string;
  htmlFor?: string;
  extra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <FieldLabel htmlFor={htmlFor} label={label} help={help}>
        {extra}
      </FieldLabel>
      {children}
    </div>
  );
}

/**
 * Integer input that may be empty (null). Typing only commits valid in-range values; blur clamps
 * whatever is left. Arrow keys step by 1 (10 with Shift).
 */
export function NumberInput({
  id,
  value,
  onChange,
  min,
  max,
  nullable = false,
  placeholder,
  suffix,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  nullable?: boolean;
  placeholder?: string;
  suffix?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === null ? "" : String(value));
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)));

  function change(text: string) {
    setDraft(text);
    if (text.trim() === "") {
      if (nullable) onChange(null);
      return;
    }
    const number = Number(text);
    if (Number.isInteger(number) && number >= min && number <= max) onChange(number);
  }

  function blur() {
    if (draft !== null && draft.trim() !== "") {
      const number = Number(draft);
      if (Number.isFinite(number) && clamp(number) !== value) onChange(clamp(number));
    }
    setDraft(null);
  }

  function keyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = (event.shiftKey ? 10 : 1) * (event.key === "ArrowUp" ? 1 : -1);
    const next = clamp((value ?? (min > 0 ? min - step : 0)) + step);
    setDraft(null);
    onChange(next);
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        disabled={disabled}
        value={shown}
        placeholder={placeholder}
        onChange={(event) => change(event.target.value)}
        onBlur={blur}
        onKeyDown={keyDown}
        className={cn("tabular-nums", suffix && "pr-7")}
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          {suffix}
        </span>
      )}
    </div>
  );
}

/** A segmented control: a muted track with the selected option raised. */
export function Segmented({
  value,
  onValueChange,
  children,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      spacing={0.5}
      aria-label={ariaLabel}
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next);
      }}
      className={cn("rounded-lg bg-muted p-0.5 dark:bg-input/40", className)}
    >
      {children}
    </ToggleGroup>
  );
}

export function SegmentedItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupItem>) {
  return (
    <ToggleGroupItem
      className={cn(
        "h-7 rounded-md px-3 text-[13px] font-normal text-muted-foreground hover:bg-transparent hover:text-foreground",
        // Keyed off aria-checked, not data-state: a TooltipTrigger wrapping the item overwrites data-state.
        "aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm dark:aria-checked:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

/** A pill that toggles one boolean, for sets of independent options. */
export function ToggleChip({
  pressed,
  onPressedChange,
  children,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        pressed
          ? "border-brand/50 bg-brand-soft text-foreground"
          : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
      )}
    >
      {pressed && <CheckIcon className="-ml-0.5 size-3.5 text-brand" />}
      {children}
    </button>
  );
}

/** A labelled switch row: the label and hint on the left, the switch on the right. */
export function SwitchRow({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg py-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <Label htmlFor={id} className="text-sm font-normal">
          {label}
        </Label>
        {help && <HelpTip text={help} />}
      </div>
      {children}
    </div>
  );
}
