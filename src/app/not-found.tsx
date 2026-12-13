import { BookDashedIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-sm text-center">
        <BookDashedIcon className="mx-auto size-8 text-muted-foreground" />
        <h1 className="mt-4 font-serif text-2xl font-medium">Nothing here</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This game or page doesn&apos;t exist, or someone deleted it.
        </p>
        <Button asChild className="mt-6">
          <Link href="/">Back to your games</Link>
        </Button>
      </div>
    </div>
  );
}
