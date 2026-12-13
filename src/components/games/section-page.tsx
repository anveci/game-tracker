import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** The header every section of a game starts with. */
export function SectionHeader({ title, description, actions }: { title: string; description: string; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b px-5 py-5 sm:px-8">
      <div className="min-w-0">
        <h1 className="font-serif text-2xl font-medium tracking-tight sm:text-3xl">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </header>
  );
}

/** Placeholder for a section that's planned but not built yet. */
export function NotBuiltYet({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8">
      <Empty className="rounded-2xl border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">{icon}</EmptyMedia>
          <EmptyTitle className="font-serif text-xl font-medium">{title}</EmptyTitle>
          <EmptyDescription className="max-w-md">{children}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  );
}
