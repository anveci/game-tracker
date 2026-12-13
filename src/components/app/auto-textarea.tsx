"use client";

import { cn } from "@/lib/utils";

/**
 * A textarea that grows with its text in every browser (no `field-sizing` needed): a hidden copy of
 * the text sits in the same grid cell and sets the height. Style the box with `className`; the
 * textarea itself stays bare so both measure the same.
 */
export function AutoTextarea({
  value,
  className,
  textareaClassName,
  ref,
  ...props
}: Omit<React.ComponentProps<"textarea">, "value"> & { value: string; textareaClassName?: string }) {
  return (
    <div className={cn("grow-field", className)} data-value={value}>
      <textarea
        ref={ref}
        value={value}
        rows={1}
        className={cn("w-full bg-transparent outline-none placeholder:text-muted-foreground/60", textareaClassName)}
        {...props}
      />
    </div>
  );
}
