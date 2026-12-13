"use client";

import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const NONE = "__none__";

/**
 * A Select over a short list. With `noneLabel`, it offers "none" first and reports it as null.
 */
export function SimpleSelect<V extends string | number>({
  value,
  options,
  onChange,
  noneLabel,
  label,
  size = "sm",
  className,
  disabled,
}: {
  value: V | null;
  options: readonly { value: V; label: string }[];
  onChange: (value: V | null) => void;
  noneLabel?: string;
  /** Accessible name. */
  label: string;
  size?: "sm" | "default";
  className?: string;
  disabled?: boolean;
}) {
  const encoded = value === null ? NONE : String(value);
  return (
    <Select
      value={encoded}
      disabled={disabled}
      onValueChange={(next) => {
        if (next === NONE) return onChange(null);
        const match = options.find((option) => String(option.value) === next);
        if (match) onChange(match.value);
      }}
    >
      <SelectTrigger size={size} aria-label={label} className={cn("max-w-full", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start" className="max-h-80">
        {noneLabel !== undefined && (
          <>
            <SelectItem value={NONE}>{noneLabel}</SelectItem>
            {options.length > 0 && <SelectSeparator />}
          </>
        )}
        {options.map((option) => (
          <SelectItem key={String(option.value)} value={String(option.value)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
