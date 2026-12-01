/*
 * The desktop app's window, as its own page sees it. The window has no system title bar: the
 * row of tabs is the title bar, so the row moves the window (its free room is marked for the
 * shell to drag by) and, except on a Mac, carries the keys a title bar has. The shell allows
 * exactly these four things and nothing else (src-tauri/capabilities/default.json). In a
 * browser there is no such window, and `shellWindow` is null.
 */
export type ShellWindow = {
	minimize(): Promise<void>;
	toggleMaximize(): Promise<void>;
	isMaximized(): Promise<boolean>;
	close(): Promise<void>;
};

type Global = { __TAURI__?: { window?: { getCurrentWindow?: () => ShellWindow } } };

/** The window this page is shown in, when that is the desktop app's (browser only). */
export function shellWindow(): ShellWindow | null {
	try {
		return (window as unknown as Global).__TAURI__?.window?.getCurrentWindow?.() ?? null;
	} catch {
		return null;
	}
}
