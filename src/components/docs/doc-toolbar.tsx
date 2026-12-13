"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  ChevronDownIcon,
  CodeXmlIcon,
  HighlighterIcon,
  ItalicIcon,
  LinkIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  QuoteIcon,
  Redo2Icon,
  RemoveFormattingIcon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
  UnlinkIcon,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const STYLES = [
  { value: 0, label: "Normal text", className: "text-sm" },
  { value: 1, label: "Heading 1", className: "font-serif text-xl font-medium" },
  { value: 2, label: "Heading 2", className: "font-serif text-lg font-medium" },
  { value: 3, label: "Heading 3", className: "text-base font-semibold" },
] as const;

const ALIGNS: { value: string; label: string; icon: LucideIcon; keys: string }[] = [
  { value: "left", label: "Align left", icon: AlignLeftIcon, keys: "Ctrl+Shift+L" },
  { value: "center", label: "Centre", icon: AlignCenterIcon, keys: "Ctrl+Shift+E" },
  { value: "right", label: "Align right", icon: AlignRightIcon, keys: "Ctrl+Shift+R" },
  { value: "justify", label: "Justify", icon: AlignJustifyIcon, keys: "Ctrl+Shift+J" },
];

/** The formatting bar above a doc, Google Docs style. */
export function DocToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
      level: ([1, 2, 3] as const).find((level) => editor.isActive("heading", { level })) ?? 0,
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      highlight: editor.isActive("highlight"),
      link: editor.isActive("link"),
      href: (editor.getAttributes("link").href as string | undefined) ?? "",
      align: ALIGNS.find((align) => editor.isActive({ textAlign: align.value }))?.value ?? "left",
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      taskList: editor.isActive("taskList"),
      blockquote: editor.isActive("blockquote"),
      codeBlock: editor.isActive("codeBlock"),
    }),
  });
  const chain = () => editor.chain().focus();
  const style = STYLES.find((item) => item.value === state.level) ?? STYLES[0];
  const align = ALIGNS.find((item) => item.value === state.align) ?? ALIGNS[0];

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-0.5 rounded-2xl border bg-background/95 px-1.5 py-1 shadow-xs backdrop-blur"
    >
      <Tool label="Undo" keys="Ctrl+Z" icon={Undo2Icon} disabled={!state.canUndo} onClick={() => chain().undo().run()} />
      <Tool label="Redo" keys="Ctrl+Shift+Z" icon={Redo2Icon} disabled={!state.canRedo} onClick={() => chain().redo().run()} />
      <Divider />

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="w-32 justify-between px-2 font-normal" aria-label="Text style">
            {style.label}
            <ChevronDownIcon className="opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48" onCloseAutoFocus={(event) => event.preventDefault()}>
          {STYLES.map((item) => (
            <DropdownMenuItem
              key={item.value}
              className={cn(item.className, item.value === state.level && "bg-accent")}
              onSelect={() =>
                item.value === 0 ? chain().setParagraph().run() : chain().setHeading({ level: item.value }).run()
              }
            >
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Divider />

      <Tool label="Bold" keys="Ctrl+B" icon={BoldIcon} active={state.bold} onClick={() => chain().toggleBold().run()} />
      <Tool label="Italic" keys="Ctrl+I" icon={ItalicIcon} active={state.italic} onClick={() => chain().toggleItalic().run()} />
      <Tool label="Underline" keys="Ctrl+U" icon={UnderlineIcon} active={state.underline} onClick={() => chain().toggleUnderline().run()} />
      <Tool label="Strikethrough" keys="Ctrl+Shift+S" icon={StrikethroughIcon} active={state.strike} onClick={() => chain().toggleStrike().run()} />
      <Tool label="Highlight" keys="Ctrl+Shift+H" icon={HighlighterIcon} active={state.highlight} onClick={() => chain().toggleHighlight().run()} />
      <LinkTool editor={editor} active={state.link} href={state.href} />
      <Divider />

      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-0.5 px-1.5" aria-label="Alignment">
                <align.icon />
                <ChevronDownIcon className="size-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Alignment</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start" className="w-52" onCloseAutoFocus={(event) => event.preventDefault()}>
          {ALIGNS.map((item) => (
            <DropdownMenuItem key={item.value} onSelect={() => chain().setTextAlign(item.value).run()}>
              <item.icon />
              {item.label}
              <span className="ml-auto text-xs text-muted-foreground">{item.keys}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Tool label="Bulleted list" keys="Ctrl+Shift+8" icon={ListIcon} active={state.bulletList} onClick={() => chain().toggleBulletList().run()} />
      <Tool label="Numbered list" keys="Ctrl+Shift+7" icon={ListOrderedIcon} active={state.orderedList} onClick={() => chain().toggleOrderedList().run()} />
      <Tool label="Checklist" keys="Ctrl+Shift+9" icon={ListChecksIcon} active={state.taskList} onClick={() => chain().toggleTaskList().run()} />
      <Divider />

      <Tool label="Quote" keys="Ctrl+Shift+B" icon={QuoteIcon} active={state.blockquote} onClick={() => chain().toggleBlockquote().run()} />
      <Tool label="Code block" keys="Ctrl+Alt+C" icon={CodeXmlIcon} active={state.codeBlock} onClick={() => chain().toggleCodeBlock().run()} />
      <Tool label="Divider line" icon={MinusIcon} onClick={() => chain().setHorizontalRule().run()} />
      <Tool label="Clear formatting" icon={RemoveFormattingIcon} onClick={() => chain().unsetAllMarks().clearNodes().run()} />
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px bg-border" />;
}

function Tool({
  label,
  keys,
  icon: Icon,
  active = false,
  disabled = false,
  onClick,
}: {
  label: string;
  keys?: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={active}
          disabled={disabled}
          // Keep the editor's selection: the button shouldn't take focus from the text.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClick}
          className={cn(active && "bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand")}
        >
          <Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <TooltipLabel label={label} keys={keys} />
      </TooltipContent>
    </Tooltip>
  );
}

function TooltipLabel({ label, keys }: { label: string; keys?: string }): ReactNode {
  return (
    <>
      {label}
      {keys && <Kbd className="ml-1.5">{keys}</Kbd>}
    </>
  );
}

/** Web addresses without a scheme get https; in-app paths and anchors stay as they are. */
function normaliseHref(raw: string): string {
  const href = raw.trim();
  if (!href || /^(https?:|mailto:|tel:|\/|#)/i.test(href)) return href;
  return `https://${href}`;
}

function LinkTool({ editor, active, href }: { editor: Editor; active: boolean; href: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");

  function apply() {
    const next = normaliseHref(value);
    if (next) editor.chain().focus().extendMarkRange("link").setLink({ href: next }).run();
    else editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setValue(href);
        setOpen(next);
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Link"
              aria-pressed={active}
              onMouseDown={(event) => event.preventDefault()}
              className={cn(active && "bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand")}
            >
              <LinkIcon />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Link</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-80 p-2" onCloseAutoFocus={(event) => event.preventDefault()}>
        <form
          className="flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <Input autoFocus value={value} onChange={(event) => setValue(event.target.value)} placeholder="Paste or type a link" className="h-8" />
          <Button type="submit" size="sm">
            Apply
          </Button>
          {active && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Remove link"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setOpen(false);
              }}
            >
              <UnlinkIcon />
            </Button>
          )}
        </form>
      </PopoverContent>
    </Popover>
  );
}
