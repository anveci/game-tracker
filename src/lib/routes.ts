/** URLs used by both server and client components. */

export const gameHref = (gameId: number) => `/games/${gameId}`;
export const storyHref = (gameId: number) => `/games/${gameId}/story`;
export const questsHref = (gameId: number) => `/games/${gameId}/quests`;
export const charactersHref = (gameId: number) => `/games/${gameId}/characters`;
export const mapsHref = (gameId: number) => `/games/${gameId}/maps`;
export const boardsHref = (gameId: number) => `/games/${gameId}/boards`;
export const mapHref = (gameId: number, mapId: number) => `/games/${gameId}/maps/${mapId}`;
export const boardHref = (gameId: number, boardId: number) => `/games/${gameId}/boards/${boardId}`;

/** Versioned, so the browser keeps an image until it changes. */
export const portraitUrl = (characterId: number, version: number) => `/api/characters/${characterId}/portrait?v=${version}`;
/** Versioned by revision, so the browser can keep a thumbnail until the map changes. */
export const mapThumbnailUrl = (mapId: number, revision: number) => `/api/maps/${mapId}/thumbnail?v=${revision}`;
