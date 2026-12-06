/*
 * The desktop app's window, as the server's side of the app can reach it: one function that
 * brings it forward on a page. The process that started the app puts it there (server/window.ts,
 * Node's own business); on a host or in a plain `pnpm start` there is none. It is kept on
 * `globalThis` because the built app and the program around it are two bundles.
 */

/** Brings the window to the front of the person's screen, on this page of the app. */
export type ShowWindow = (page: string) => Promise<void>;

const KEY = Symbol.for('tiles.show-window');
const place = globalThis as { [KEY]?: ShowWindow };

export const showWindow = (): ShowWindow | undefined => place[KEY];

export function setShowWindow(show: ShowWindow | undefined): void {
	place[KEY] = show;
}
