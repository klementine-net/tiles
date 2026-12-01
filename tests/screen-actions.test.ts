import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	findItems,
	holdsWords,
	narrowedTo,
	type ActionIcon,
	type ScreenAction
} from '../src/lib/screen-actions.ts';

// What ⌘K lists for the screen that is open: a sheet filed nowhere, with two projects to move to.

const icon = (() => undefined) as unknown as ActionIcon;
const ran: string[] = [];
const run = (what: string) => () => void ran.push(what);

const download: ScreenAction = {
	id: 'download',
	label: 'Download',
	icon,
	ways: [
		{ id: 'file', label: 'Sheet file', run: run('file') },
		{ id: 'csv', label: 'CSV, values only', run: run('csv'), disabled: true }
	]
};
const rename: ScreenAction = {
	id: 'rename',
	label: 'Rename',
	icon,
	run: run('rename'),
	takesFocus: true
};
const move: ScreenAction = {
	id: 'move',
	label: 'Move to',
	icon,
	named: true,
	ways: [
		{ id: 'none', label: 'No project', run: run('none'), current: true },
		{ id: 'p1', label: 'Marketing', run: run('p1') },
		{ id: 'p2', label: 'Download archive', run: run('p2') }
	]
};
const trash: ScreenAction = {
	id: 'trash',
	label: 'Move to trash',
	icon,
	run: run('trash'),
	destructive: true
};
const actions = [download, rename, move, trash];
const say = (action: string, way: string) => `${action}: ${way}`;
const labels = (typed: string, within?: ScreenAction) =>
	findItems(actions, typed, say, within).map((item) => item.label);

test('typed words are found in any order, each anywhere in the text', () => {
	assert.equal(holdsWords('Download: CSV, values only', 'csv down'), true);
	assert.equal(holdsWords('Move to trash', 'TRASH'), true);
	assert.equal(holdsWords('Move to trash', 'trash can'), false);
	assert.equal(holdsWords('Rename', '   '), true);
});

test('nothing typed: every action in the bar’s order; several ways are one row that narrows', () => {
	const items = findItems(actions, '', say);
	assert.deepEqual(
		items.map((item) => item.label),
		['Download', 'Rename', 'Move to', 'Move to trash']
	);
	assert.deepEqual(items[0].narrows, { id: 'download', label: 'Download' });
	assert.equal(items[0].run, undefined);
	assert.equal(items[1].narrows, undefined);
	assert.equal(items[1].takesFocus, true);
	assert.equal(items[3].destructive, true);
	assert.equal(new Set(items.map((item) => item.value)).size, items.length);
});

test('typed: an action’s ways are rows of their own, said with the action', () => {
	assert.deepEqual(labels('down'), ['Download: Sheet file', 'Download: CSV, values only']);
	assert.deepEqual(labels('csv'), ['Download: CSV, values only']);
	const [csv] = findItems(actions, 'csv', say);
	assert.equal(csv.disabled, true);
	assert.equal(csv.narrows, undefined);
});

test('typed: ways that are the person’s own names stay behind their action', () => {
	// A project's name finds the project, never „Move to“ it.
	assert.deepEqual(labels('marketing'), []);
	// „Download archive“ is a project: only the real Download answers.
	assert.deepEqual(labels('download'), ['Download: Sheet file', 'Download: CSV, values only']);
	assert.deepEqual(labels('move'), ['Move to', 'Move to trash']);
	assert.deepEqual(findItems(actions, 'move', say)[0].narrows, { id: 'move', label: 'Move to' });
});

test('narrowed to an action: its ways, by what is typed after its name', () => {
	assert.deepEqual(labels('Move to ', move), ['No project', 'Marketing', 'Download archive']);
	assert.deepEqual(labels('Move to mark', move), ['Marketing']);
	assert.deepEqual(labels('Move to nothing', move), []);
	const [none, marketing] = findItems(actions, 'Move to ', say, move);
	assert.equal(none.current, true);
	assert.equal(marketing.current, false);
	ran.length = 0;
	marketing.run?.();
	assert.deepEqual(ran, ['p1']);
});

test('an action that is off turns its ways off; one with nothing to do is not listed', () => {
	const off = [
		{ ...download, disabled: true },
		{ id: 'idle', label: 'Idle', icon }
	];
	assert.deepEqual(
		findItems(off, 'download', say).map((item) => item.disabled),
		[true, true]
	);
	assert.deepEqual(
		findItems(off, '', say).map((item) => item.label),
		['Download']
	);
});

test('the list stays narrowed while the field begins with the action’s name and the screen offers it', () => {
	const chosen = { id: 'move', label: 'Move to' };
	assert.equal(narrowedTo(actions, chosen, 'Move to '), move);
	assert.equal(narrowedTo(actions, chosen, 'Move to mark'), move);
	assert.equal(narrowedTo(actions, chosen, 'Move t'), undefined);
	assert.equal(narrowedTo(actions, null, 'Move to '), undefined);
	// The screen changed under it: the action is gone, or no longer has ways.
	assert.equal(narrowedTo([rename], chosen, 'Move to '), undefined);
	assert.equal(narrowedTo(actions, { id: 'rename', label: 'Rename' }, 'Rename '), undefined);
});
