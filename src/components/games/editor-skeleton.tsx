import { Skeleton } from "@/components/ui/skeleton";

/** A list on the left and a document on the right, while an editor's data loads. */
export function EditorSkeleton() {
  return (
    <div className="flex h-full min-h-0">
      <div className="hidden w-80 shrink-0 flex-col gap-3 border-r p-4 lg:flex">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-8" />
        {Array.from({ length: 7 }, (_, index) => (
          <Skeleton key={index} className="h-12 rounded-xl" />
        ))}
      </div>
      <div className="mx-auto grid w-full max-w-3xl content-start gap-4 px-5 pt-14 sm:px-10">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-6 h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
