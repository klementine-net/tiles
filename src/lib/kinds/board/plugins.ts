/*
 * What a board can hold, named once. The whiteboard engine keeps growing (pages, links); a
 * board takes a new kind only when it is added here, after the server, the agent's tools and
 * the sync know how to carry it. The server builds its editor from the engine's core plugins by
 * these names, the browser from the same names with their views.
 */

/** The engine plugins a board uses, by name, in toolbar order. */
export const BOARD_PLUGINS = [
	'select',
	'hand',
	'draw',
	'eraser',
	'geo',
	'line',
	'text',
	'note',
	'image',
	'frame',
	'group'
] as const;

/** The board's plugins out of `pool` (the engine's core list, or its list with views). */
export function pickPlugins<P extends { name: string }>(pool: readonly P[]): P[] {
	return BOARD_PLUGINS.map((name) => {
		const plugin = pool.find((p) => p.name === name);
		if (!plugin) throw new Error(`The whiteboard engine has no plugin "${name}".`);
		return plugin;
	});
}
