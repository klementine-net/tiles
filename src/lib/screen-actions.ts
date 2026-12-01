/*
 * What can be done with the thing a screen shows (a tile, a project, the Trash), as data: the
 * keys in the screen's bar say it, and Quick find (⌘K) lists the same. This file is the plain
 * part (types, and how ⌘K reads the list); who offers what right now is in
 * screen-actions.svelte.ts.
 */

import type { Component } from 'svelte';

/** A glyph for an action (a Phosphor icon). */
export type ActionIcon = Component<{
	'aria-hidden'?: 'true' | true;
	weight?: 'regular' | 'fill';
}>;

/** One way of doing an action that has several (a sheet's Download: its file, or CSV). */
export type ActionWay = {
	/** Stable among the action's ways. */
	id: string;
	label: string;
	icon?: ActionIcon;
	run: () => void;
	disabled?: boolean;
	/** The way that holds now (the project a tile is filed in). */
	current?: boolean;
};

export type ScreenAction = {
	/** Stable on its screen: `download`, `rename`. */
	id: string;
	/** As its key or menu row says it. */
	label: string;
	icon: ActionIcon;
	/** Does it. Left out where the action is only its ways. */
	run?: () => void;
	/** Several ways of doing it: its key opens a menu of these. */
	ways?: ActionWay[];
	/**
	 * The ways are names the person gave (projects). ⌘K lists them only once the action is
	 * chosen, so that typing a project's name finds the project and not „Move to“ it.
	 */
	named?: boolean;
	disabled?: boolean;
	/** It removes something: said in the danger ink. */
	destructive?: boolean;
	/**
	 * It opens something that takes the focus itself (a dialog, the show, an editor), so ⌘K
	 * does not hand the focus back to where it was.
	 */
	takesFocus?: boolean;
};

/** A row of ⌘K for the open screen. */
export type FindItem = {
	/** Unique in the list. */
	value: string;
	label: string;
	icon: ActionIcon;
	disabled: boolean;
	destructive: boolean;
	takesFocus: boolean;
	/** Whether this way holds now; undefined for a row that is not a way of several. */
	current?: boolean;
} & (
	| { run: () => void; narrows?: undefined }
	/** Choosing it narrows the list to this action's ways (the field then says its name). */
	| { narrows: { id: string; label: string }; run?: undefined }
);

const words = (text: string) => text.toLocaleLowerCase().split(/\s+/).filter(Boolean);

/** Whether `text` holds every word that was typed (in any order, each anywhere in it). */
export function holdsWords(text: string, typed: string): boolean {
	const hay = text.toLocaleLowerCase();
	return words(typed).every((word) => hay.includes(word));
}

/**
 * The action the field is narrowed to: the one chosen, for as long as the field still begins
 * with its name and the screen still offers it.
 */
export function narrowedTo(
	actions: ScreenAction[],
	chosen: { id: string; label: string } | null,
	typed: string
): ScreenAction | undefined {
	if (!chosen || !typed.startsWith(chosen.label)) return undefined;
	return actions.find((action) => action.id === chosen.id && action.ways);
}

/**
 * The rows ⌘K shows for the open screen's actions.
 *
 * - Nothing typed: every action, in the bar's order; one with several ways is a single row
 *   that narrows the list to them.
 * - Typed: the actions whose words hold what was typed. An action with several ways gives a
 *   row per way („Download: CSV, values only“, `say` puts the two together), unless its ways
 *   are the person's own names: then it stays the one row that narrows.
 * - Narrowed to an action (`within`): its ways, by what was typed after its name.
 */
export function findItems(
	actions: ScreenAction[],
	typed: string,
	say: (action: string, way: string) => string,
	within?: ScreenAction
): FindItem[] {
	const wayRow = (action: ScreenAction, way: ActionWay, label: string): FindItem => ({
		value: `here-${action.id}-${way.id}`,
		label,
		icon: way.icon ?? action.icon,
		run: way.run,
		disabled: (action.disabled || way.disabled) ?? false,
		destructive: action.destructive ?? false,
		takesFocus: action.takesFocus ?? false,
		current: way.current ?? false
	});
	if (within) {
		const rest = typed.slice(within.label.length);
		return (within.ways ?? [])
			.filter((way) => holdsWords(way.label, rest))
			.map((way) => wayRow(within, way, way.label));
	}
	return actions.flatMap((action): FindItem[] => {
		const row = {
			value: `here-${action.id}`,
			label: action.label,
			icon: action.icon,
			disabled: action.disabled ?? false,
			destructive: action.destructive ?? false,
			takesFocus: action.takesFocus ?? false
		};
		if (!action.ways) {
			const run = action.run;
			if (!run || (typed && !holdsWords(action.label, typed))) return [];
			return [{ ...row, run }];
		}
		if (typed && !action.named) {
			return action.ways
				.filter((way) => holdsWords(`${action.label} ${way.label}`, typed))
				.map((way) => wayRow(action, way, say(action.label, way.label)));
		}
		if (typed && !holdsWords(action.label, typed)) return [];
		return [{ ...row, narrows: { id: action.id, label: action.label } }];
	});
}
