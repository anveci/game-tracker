import "server-only";

import { cache } from "react";

import { getGame } from "./games";

// Per-request memoisation, so a layout, its page and generateMetadata share one query. The player
// for pages is `requirePlayerPage` (auth.ts), privately cached instead.
export const getGameCached = cache(getGame);
