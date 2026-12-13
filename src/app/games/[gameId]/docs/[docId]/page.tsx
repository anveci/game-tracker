import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DocView } from "@/components/docs/doc-view";
import { Spinner } from "@/components/ui/spinner";
import { requirePlayerPage } from "@/server/auth";
import { getDoc } from "@/server/docs";
import { toId } from "@/server/http";

export const metadata: Metadata = { title: "Doc" };

export default function DocPage({ params }: PageProps<"/games/[gameId]/docs/[docId]">) {
  return (
    <Suspense
      fallback={
        <div className="grid h-full place-items-center text-muted-foreground">
          <Spinner />
        </div>
      }
    >
      <Doc params={params} />
    </Suspense>
  );
}

async function Doc({ params }: { params: Promise<{ gameId: string; docId: string }> }) {
  await requirePlayerPage();
  const { gameId, docId } = await params;
  const id = toId(docId);
  const doc = id ? await getDoc(id) : null;
  if (!doc || doc.gameId !== toId(gameId)) notFound();
  // Keyed by doc so moving between docs starts a fresh editor and channel.
  return <DocView key={doc.id} doc={doc} />;
}
