"use client";

import { TriangleAlertIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <TriangleAlertIcon className="mx-auto size-8 text-destructive" />
        <h1 className="mt-4 font-serif text-2xl font-medium">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {process.env.NODE_ENV === "development" && error.message
            ? error.message
            : "The page couldn't load. If this keeps happening, check that PostgreSQL is running, that DATABASE_URL in .env is right, and that you've run npm run db:migrate."}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/">Your games</Link>
          </Button>
          <Button onClick={() => retry()}>Try again</Button>
        </div>
      </div>
    </div>
  );
}
