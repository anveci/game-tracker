/** URLs used by both server and client components. */

export const gameHref = (gameId: number) => `/games/${gameId}`;
export const storyHref = (gameId: number) => `/games/${gameId}/story`;
export const questsHref = (gameId: number) => `/games/${gameId}/quests`;
export const charactersHref = (gameId: number) => `/games/${gameId}/characters`;
export const mapsHref = (gameId: number) => `/games/${gameId}/maps`;
export const boardsHref = (gameId: number) => `/games/${gameId}/boards`;
export const designsHref = (gameId: number) => `/games/${gameId}/designs`;
export const studioHref = (gameId: number) => `/games/${gameId}/studio`;
export const mapHref = (gameId: number, mapId: number) => `/games/${gameId}/maps/${mapId}`;
export const boardHref = (gameId: number, boardId: number) => `/games/${gameId}/boards/${boardId}`;
export const docHref = (gameId: number, docId: number) => `/games/${gameId}/docs/${docId}`;
/** The doc id in a whiteboard element's link, if it links to a doc of this game. */
export function docIdFromLink(gameId: number, link: string | null | undefined): number | null {
  const match = link ? /^\/games\/(\d+)\/docs\/(\d+)$/.exec(link.trim()) : null;
  return match && Number(match[1]) === gameId ? Number(match[2]) : null;
}

/** Versioned, so the browser keeps an image until it changes. */
export const portraitUrl = (characterId: number, version: number) => `/api/characters/${characterId}/portrait?v=${version}`;
/** Versioned by revision, so the browser can keep a thumbnail until the map changes. */
export const mapThumbnailUrl = (mapId: number, revision: number) => `/api/maps/${mapId}/thumbnail?v=${revision}`;
