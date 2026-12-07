import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { useConvexClient, useQuery } from 'convex-svelte';
import BookmarkSimple from 'phosphor-svelte/lib/BookmarkSimple';
import Copy from 'phosphor-svelte/lib/Copy';
import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
import FolderSimple from 'phosphor-svelte/lib/FolderSimple';
import LinkSimple from 'phosphor-svelte/lib/LinkSimple';
import PencilSimple from 'phosphor-svelte/lib/PencilSimple';
import PushPin from 'phosphor-svelte/lib/PushPin';
import PushPinSimple from 'phosphor-svelte/lib/PushPinSimple';
import PushPinSimpleSlash from 'phosphor-svelte/lib/PushPinSimpleSlash';
import PushPinSlash from 'phosphor-svelte/lib/PushPinSlash';
import Robot from 'phosphor-svelte/lib/Robot';
import Trash from 'phosphor-svelte/lib/Trash';
import { untrack } from 'svelte';
import { api } from '#convex/_generated/api.js';
import type { Id } from '#convex/_generated/dataModel.js';
import { arriveWith } from '#lib/arrival.js';
import { useTabPins } from '#lib/desktop/tab-pins.svelte.js';
import { LIMITS } from '#lib/errors.js';
import { codeOf, errorText } from '#lib/i18n.js';
import { KIND, type Kind } from '#lib/kinds/index.js';
import { m } from '#lib/paraglide/messages.js';
import { toast } from '#lib/registry/ui/toast/index.js';
import { offerActions } from '#lib/screen-actions.svelte.js';
import type { ActionWay, ScreenAction } from '#lib/screen-actions.ts';
import { useTileExport } from '#lib/tile-export.svelte.js';
import { sayTrashed } from '#lib/trashed.js';

/** What a menu needs to know of a tile up front; the rest is read once the menu opens. */
export type TileRef = {
	id: string;
	title: string;
	kind?: Kind;
	workspaceId?: Id<'workspaces'>;
	projectId?: Id<'projects'>;
	template?: boolean;
};

/** What went wrong with an action from the menu, and how to run it again. */
export type MenuFailure = { text: string; retry: () => void };

type Options = {
	/** ⌘K lists these actions too (the tile's own page). Read once. */
	offered?: boolean;
	/** A row shows a failure on itself; without this it is a toast with the retry. */
	onfailure?: (failure: MenuFailure | null) => void;
	/** Opens the tile to do something there (Export), where a plain link would not (its tab). */
	open?: (href: string) => void;
};

const NONE = 'none';

/**
 * Everything a person can do with one tile as a thing, as one list: rename it, file it in a
 * project, pin it to the rail, pin its tab (in the desktop window), copy its link, copy the
 * prompt that names it for an agent, duplicate it, keep it as a template, export it, move it
 * to the trash (with Undo). Every place that offers a tile's menu reads this list: the ⋯ key
 * and the right-click menu on its rows in the rail and in lists, on its tab, and on its name
 * in its bar (tile-menu.svelte, tile-context.svelte); the name in its bar also offers it to
 * ⌘K. So the words and their order never differ. A template gets the short menu: rename and
 * trash. What belongs to the panel beside a tile (Comments, History, Info) is not here: those
 * are the bar's keys.
 *
 * Call during a component's init: it reads the app's contexts.
 */
export class TileActions {
	/** A menu of it was opened (or ⌘K asked): what the list needs is read from then on. */
	asked = $state(false);
	/** The rename dialog is open (tile-rename.svelte). */
	renaming = $state(false);

	readonly #ref: () => TileRef;
	readonly #o: Options;
	readonly #client = useConvexClient();
	readonly #exports = useTileExport();
	readonly #tabs = useTabPins();
	readonly #head;
	readonly #projects;
	readonly #pins;

	constructor(ref: () => TileRef, o: Options = {}) {
		this.#ref = ref;
		this.#o = o;
		const find = untrack(() => o.offered)
			? offerActions({ order: 2, heading: () => this.tile.title, actions: () => this.actions })
			: undefined;
		const asked = () => this.asked || (find?.asked ?? false);
		// What the row did not say (a pinned tile, a tab knows only its id), once it is asked for.
		this.#head = useQuery(api.artifacts.head, () => {
			const r = this.#ref();
			const known = r.kind && r.workspaceId && r.template !== undefined;
			return asked() && r.id && !known ? { artifactId: r.id } : 'skip';
		});
		this.#projects = useQuery(api.projects.list, () => {
			const t = this.tile;
			return asked() && t.workspaceId && !t.template ? { workspaceId: t.workspaceId } : 'skip';
		});
		this.#pins = useQuery(api.pins.list, () => {
			const t = this.tile;
			return asked() && t.workspaceId && !t.template ? { workspaceId: t.workspaceId } : 'skip';
		});
	}

	/** The tile as the row knows it, filled in from its head once that is read. */
	get tile(): TileRef {
		const r = this.#ref();
		const h = this.#head.data;
		if (!h) return r;
		return {
			id: r.id,
			title: r.title || h.title,
			kind: h.kind,
			workspaceId: h.workspaceId,
			projectId: h.project?.id,
			template: h.template
		};
	}

	/** The tile could not be read (deleted, or no longer reachable): only its tab is left. */
	get gone() {
		return this.#head.error !== undefined;
	}

	get #href() {
		return resolve('/(member)/a/[id]', { id: this.#ref().id });
	}

	/** The menu is on the tile's own page: the panel and the exports are right here. */
	get #here() {
		return this.#exports !== undefined && page.params.id === this.#ref().id;
	}

	/** Runs an action; a failure goes to the row, or into a toast with the retry. */
	async #run(
		action: () => Promise<void>,
		say: (e: unknown) => string = (e) => errorText(codeOf(e))
	) {
		this.#o.onfailure?.(null);
		try {
			await action();
		} catch (e) {
			const failure = { text: say(e), retry: () => void this.#run(action, say) };
			if (this.#o.onfailure) this.#o.onfailure(failure);
			else {
				toast({
					title: failure.text,
					variant: 'butter',
					action: { label: m.action_retry(), onClick: failure.retry }
				});
			}
		}
	}

	/** Saves a new title (the rename dialog). */
	rename = (title: string) =>
		this.#client
			.mutation(api.artifacts.rename, { artifactId: this.#ref().id as Id<'artifacts'>, title })
			.then(() => undefined);

	#move = (to: string) =>
		this.#run(async () => {
			await this.#client.mutation(api.artifacts.move, {
				artifactId: this.#ref().id as Id<'artifacts'>,
				projectId: to === NONE ? null : (to as Id<'projects'>)
			});
		});

	#duplicate = () =>
		this.#run(async () => {
			const t = this.tile;
			const id = await this.#client.mutation(api.artifacts.copy, {
				artifactId: t.id as Id<'artifacts'>,
				as: 'artifact',
				projectId: t.projectId,
				title: m.copy_title({ title: t.title }).slice(0, LIMITS.title)
			});
			await goto(resolve('/(member)/a/[id]', { id }));
		});

	#pin = (on: boolean) =>
		this.#run(async () => {
			await this.#client.mutation(api.pins.set, {
				artifactId: this.#ref().id as Id<'artifacts'>,
				pinned: on
			});
		});

	// The tile's address, for the people of its workspace: it opens for nobody else.
	#copyLink = () =>
		this.#run(
			async () => {
				await navigator.clipboard.writeText(location.origin + this.#href);
				toast({ verb: m.toast_link_copied(), title: this.tile.title });
			},
			() => m.link_copy_failed()
		);

	// What to say to an agent about the tile: its kind's line, which names it by title and id.
	#copyPrompt = () =>
		this.#run(
			async () => {
				const t = this.tile;
				if (!t.kind) return;
				await navigator.clipboard.writeText(KIND[t.kind].prompt({ title: t.title, id: t.id }));
				toast({ verb: m.toast_prompt_copied(), title: t.title });
			},
			() => m.prompt_copy_failed()
		);

	#saveTemplate = () =>
		this.#run(async () => {
			await this.#client.mutation(api.artifacts.copy, {
				artifactId: this.#ref().id as Id<'artifacts'>,
				as: 'template'
			});
			toast({ verb: m.toast_template_saved(), title: this.tile.title });
		});

	// On the tile's own page its screen exports at once; elsewhere the tile opens and does it.
	#export = (way: string) => {
		if (this.#here && this.#exports) return this.#exports.run(way);
		arriveWith(this.#ref().id, { export: way });
		if (this.#o.open) this.#o.open(this.#href);
		else void goto(this.#href);
	};

	#trash = () =>
		this.#run(async () => {
			const { id, title } = this.tile;
			await this.#client.mutation(api.artifacts.trash, { artifactId: id as Id<'artifacts'> });
			toast({
				verb: m.toast_trashed(),
				title,
				action: {
					label: m.action_undo(),
					onClick: () =>
						void this.#client
							.mutation(api.artifacts.restore, { artifactId: id as Id<'artifacts'> })
							.catch((e) => toast({ title: errorText(codeOf(e)), variant: 'butter' }))
				}
			});
			// A page that shows it leaves (the tile's route listens); a list just loses the row.
			sayTrashed(id);
		});

	/** The menu's rows, in their order; ⌘K lists the same. */
	get actions(): ScreenAction[] {
		const t = this.tile;
		const tabs = this.#tabs;
		if (!t.id) return [];
		const tabPinned = tabs?.pinned(this.#href) ?? false;
		const pinTab: ScreenAction[] = tabs
			? [
					{
						id: 'pin-tab',
						label: tabPinned ? m.action_unpin_tab() : m.action_pin_tab(),
						icon: tabPinned ? PushPinSimpleSlash : PushPinSimple,
						run: () => tabs.toggle(this.#href)
					}
				]
			: [];
		// Gone: there is nothing to do with it but its tab.
		if (this.gone) return pinTab;
		const rename: ScreenAction = {
			id: 'rename',
			label: m.action_rename(),
			icon: PencilSimple,
			run: () => (this.renaming = true),
			takesFocus: true
		};
		const toTrash: ScreenAction = {
			id: 'trash',
			label: m.action_trash(),
			icon: Trash,
			run: () => void this.#trash(),
			destructive: true
		};
		if (t.template) return [rename, ...pinTab, toTrash];
		const pins = this.#pins;
		const pinned = pins.data?.some((p) => p.id === t.id) ?? false;
		const exports = t.kind ? KIND[t.kind].exports() : [];
		// On the tile's own page its screen says which ways can run now.
		const screen = this.#here ? this.#exports : undefined;
		const ways: ActionWay[] = exports.map((way) => {
			// Here, a way is off until the content is there and the screen offers it, and one it
			// offers is off if it says so.
			const now = screen?.ways.find((w) => w.id === way.id);
			return {
				id: way.id,
				label: way.label,
				run: () => this.#export(way.id),
				disabled: screen ? !screen.ready || !now || !!now.disabled : false
			};
		});
		const exporting: ScreenAction[] =
			ways.length === 0
				? []
				: [
						{
							id: 'download',
							label: m.action_download(),
							icon: DownloadSimple,
							...(ways.length === 1
								? { run: ways[0].run, disabled: ways[0].disabled }
								: { ways, disabled: ways.every((w) => w.disabled) })
						}
					];
		return [
			rename,
			{
				id: 'move',
				label: m.action_move(),
				icon: FolderSimple,
				named: true,
				ways: [
					{
						id: NONE,
						label: m.move_none(),
						current: !t.projectId,
						run: () => void this.#move(NONE)
					},
					...(this.#projects.data ?? []).map((project) => ({
						id: project.id,
						label: project.name,
						current: project.id === t.projectId,
						run: () => void this.#move(project.id)
					}))
				]
			},
			{
				id: 'pin',
				label: pinned ? m.action_unpin() : m.action_pin(),
				icon: pinned ? PushPinSlash : PushPin,
				run: () => void this.#pin(!pinned),
				disabled: !pins.data
			},
			...pinTab,
			{
				id: 'copy-link',
				label: m.action_copy_link(),
				icon: LinkSimple,
				run: () => void this.#copyLink()
			},
			{
				id: 'copy-prompt',
				label: m.action_copy_prompt(),
				icon: Robot,
				run: () => void this.#copyPrompt(),
				disabled: !t.kind
			},
			{
				id: 'duplicate',
				label: m.action_duplicate(),
				icon: Copy,
				run: () => void this.#duplicate()
			},
			{
				id: 'save-template',
				label: m.action_save_template(),
				icon: BookmarkSimple,
				run: () => void this.#saveTemplate()
			},
			...exporting,
			toTrash
		];
	}
}
