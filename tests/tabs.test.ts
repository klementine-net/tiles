import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE, fromTab, toTab } from '../src/lib/desktop/bridge.ts';
import {
	activated,
	brought,
	closed,
	fresh,
	kept,
	moved,
	opened,
	ordered,
	ownPath,
	pinnedPage,
	pinnedPaths,
	reported,
	restored,
	stepped,
	tabTitle,
	type Tabs
} from '../src/lib/desktop/tabs.ts';

/*
 * The desktop window's tabs as data: opening, closing, stepping, what a page says about
 * itself, and what comes back after a restart. And what the window accepts from a tab's page.
 */

const row = (...urls: string[]): Tabs => {
	const tabs = urls.map((url, i) => ({ id: `t${i + 1}`, url, title: '' }));
	return { tabs, active: tabs[0].id };
};
const ids = (state: Tabs) => state.tabs.map((t) => t.id).join(' ');

test('the window opens with one tab on Home, and that tab is in front', () => {
	const state = fresh();
	assert.equal(state.tabs.length, 1);
	assert.equal(state.tabs[0].url, '/');
	assert.equal(state.active, state.tabs[0].id);
});

test('a new tab goes behind the tab it was opened from, in front or behind', () => {
	const state = row('/', '/a/one', '/a/two');
	const front = opened(state, '/a/new', { after: 't1' });
	assert.deepEqual(
		front.tabs.map((t) => t.url),
		['/', '/a/new', '/a/one', '/a/two']
	);
	assert.equal(front.active, front.tabs[1].id);

	const behind = opened(state, '/a/new', { after: 't2', background: true });
	assert.deepEqual(
		behind.tabs.map((t) => t.url),
		['/', '/a/one', '/a/new', '/a/two']
	);
	assert.equal(behind.active, 't1');

	// From nowhere in particular: at the end.
	assert.equal(opened(state, '/a/new').tabs.at(-1)?.url, '/a/new');
	assert.equal(opened(state, '/a/new', { after: 'gone' }).tabs.at(-1)?.url, '/a/new');
});

test('a new tab never opens another site or the window itself: it opens Home', () => {
	const state = row('/');
	for (const url of [
		'https://evil.example/',
		'//evil.example',
		'javascript:alert(1)',
		'/desktop',
		''
	]) {
		assert.equal(opened(state, url).tabs.at(-1)?.url, '/', url);
	}
});

test('closing the tab in front brings its right neighbour forward, else its left one', () => {
	const state = { ...row('/', '/a/one', '/a/two'), active: 't2' };
	const right = closed(state, 't2');
	assert.equal(ids(right), 't1 t3');
	assert.equal(right.active, 't3');

	const last = closed({ ...state, active: 't3' }, 't3');
	assert.equal(last.active, 't2');

	// A tab behind is closed: the one in front stays in front.
	assert.equal(closed(state, 't1').active, 't2');
	// An id that is not open changes nothing.
	assert.equal(closed(state, 'gone'), state);
});

test('the window never has no tab: closing the last one leaves a new tab on Home', () => {
	const state = closed(row('/a/one'), 't1');
	assert.equal(state.tabs.length, 1);
	assert.equal(state.tabs[0].url, '/');
	assert.notEqual(state.tabs[0].id, 't1');
	assert.equal(state.active, state.tabs[0].id);
});

test('stepping goes to the next or previous tab and round at the ends', () => {
	const state = row('/', '/a/one', '/a/two');
	assert.equal(stepped(state, 1).active, 't2');
	assert.equal(stepped(state, -1).active, 't3');
	assert.equal(stepped({ ...state, active: 't3' }, 1).active, 't1');
	// One tab: it stays, and nothing changes.
	const one = row('/');
	assert.equal(stepped(one, 1), one);
});

test('bringing a tab forward: only one that is open, and the same one changes nothing', () => {
	const state = row('/', '/a/one');
	assert.equal(activated(state, 't2').active, 't2');
	assert.equal(activated(state, 't1'), state);
	assert.equal(activated(state, 'gone'), state);
});

test('what a page says about itself is kept on its tab; another site is not taken', () => {
	const state = row('/', '/a/one');
	const told = reported(state, 't2', { url: '/a/one?x=1#top', title: 'Launch plan · Tiles' });
	assert.deepEqual(told.tabs[1], { id: 't2', url: '/a/one?x=1#top', title: 'Launch plan · Tiles' });
	// The same again changes nothing, so nothing is written again.
	assert.equal(reported(told, 't2', { url: '/a/one?x=1#top', title: 'Launch plan · Tiles' }), told);
	assert.equal(reported(state, 't2', { url: 'https://evil.example/', title: 'x' }), state);
	assert.equal(reported(state, 'gone', { url: '/a/x', title: 'x' }), state);
	assert.equal(
		reported(state, 't2', { url: '/a/one', title: 'x'.repeat(500) }).tabs[1].title.length,
		200
	);
});

test('a tab moves to another place in the row', () => {
	const state = row('/', '/a/one', '/a/two');
	assert.equal(ids(moved(state, 't1', 2)), 't2 t3 t1');
	assert.equal(ids(moved(state, 't3', 0)), 't3 t1 t2');
	assert.equal(moved(state, 't2', 1), state);
	assert.equal(ids(moved(state, 't1', 99)), 't2 t3 t1');
	assert.equal(moved(state, 'gone', 0), state);
});

test('the tabs come back after a restart as they were', () => {
	const state = {
		tabs: [
			{ id: 'a', url: '/', title: 'Home · Tiles' },
			{ id: 'b', url: '/a/one', title: 'Launch plan · Tiles' }
		],
		active: 'b'
	};
	assert.deepEqual(restored(kept(state)), state);
});

test('what was kept is read with suspicion: bad entries go, and nothing usable opens fresh', () => {
	const opensFresh = (raw: string | null) => {
		const state = restored(raw);
		assert.equal(state.tabs.length, 1, String(raw));
		assert.equal(state.tabs[0].url, '/');
	};
	for (const raw of [
		null,
		'',
		'not json',
		'[]',
		'{}',
		'{"tabs":"x"}',
		'{"tabs":[]}',
		'{"tabs":[null,7,{}]}'
	]) {
		opensFresh(raw);
	}
	const mixed = restored(
		JSON.stringify({
			tabs: [
				{ id: 'a', url: 'https://evil.example/', title: 'x' },
				{ id: 'b', url: '/a/one', title: 7 },
				{ id: 'b', url: '/a/twice', title: 'same id' },
				{ id: 'c', url: '/desktop', title: 'the window itself' },
				{ id: 'd', url: '/p/two', title: 'A project' }
			],
			active: 'a'
		})
	);
	assert.deepEqual(mixed.tabs, [
		{ id: 'b', url: '/a/one', title: '' },
		{ id: 'd', url: '/p/two', title: 'A project' }
	]);
	// The tab that was in front is gone: the first one is.
	assert.equal(mixed.active, 'b');

	const many = restored(
		JSON.stringify({
			tabs: Array.from({ length: 300 }, (_, i) => ({ id: `t${i}`, url: '/', title: '' }))
		})
	);
	assert.equal(many.tabs.length, 40);
});

test('a path of this app: one slash at the start, and never the window itself', () => {
	for (const url of ['/', '/a/abc', '/p/x?y=1#z', '/trash', '/desktopish'])
		assert.equal(ownPath(url), true, url);
	for (const url of [
		'',
		'a/b',
		'//host/x',
		'/\\host',
		'https://x/',
		'/desktop',
		'/desktop?x',
		'/desktop/x',
		null,
		7
	]) {
		assert.equal(ownPath(url), false, String(url));
	}
	assert.equal(ownPath('/' + 'x'.repeat(3000)), false);
});

test('a tab shows the page’s title without the app’s name behind it', () => {
	assert.equal(tabTitle('Launch plan · Tiles', 'Tiles'), 'Launch plan');
	assert.equal(tabTitle('Home · Tiles', 'Tiles'), 'Home');
	assert.equal(tabTitle('Tiles', 'Tiles'), '');
	assert.equal(tabTitle('', 'Tiles'), '');
	assert.equal(tabTitle('Tiles · a guide', 'Tiles'), 'Tiles · a guide');
});

test('the window takes four kinds of word from a tab’s page (a pin is below), and nothing else', () => {
	const here = {
		bridge: BRIDGE,
		type: 'here',
		url: '/a/one',
		title: 'One · Tiles',
		traversal: true
	};
	assert.deepEqual(fromTab(here), here);
	// Only a plain `true` says that Back or Forward led there.
	assert.deepEqual(fromTab({ ...here, traversal: 'yes' }), { ...here, traversal: false });
	assert.deepEqual(fromTab({ bridge: BRIDGE, type: 'open', url: '/a/two', background: true }), {
		bridge: BRIDGE,
		type: 'open',
		url: '/a/two',
		background: true
	});
	assert.deepEqual(fromTab({ bridge: BRIDGE, type: 'key', key: 'close' }), {
		bridge: BRIDGE,
		type: 'key',
		key: 'close'
	});

	for (const bad of [
		null,
		'here',
		{ type: 'here', url: '/', title: '' },
		{ bridge: 'other', type: 'here', url: '/', title: '' },
		{ bridge: BRIDGE, type: 'here', url: 'https://evil.example/', title: '' },
		{ bridge: BRIDGE, type: 'here', url: '/', title: 7 },
		{ bridge: BRIDGE, type: 'open', url: '//evil.example' },
		{ bridge: BRIDGE, type: 'open', url: '/desktop' },
		{ bridge: BRIDGE, type: 'key', key: 'quit' },
		{ bridge: BRIDGE, type: 'eval', code: 'x' }
	]) {
		assert.equal(fromTab(bad), null, JSON.stringify(bad));
	}
});

test('a tab’s page takes three kinds of word from the window: a place of this app, Search or Settings, and the pinned pages (below)', () => {
	assert.deepEqual(toTab({ bridge: BRIDGE, type: 'go', url: '/trash' }), {
		bridge: BRIDGE,
		type: 'go',
		url: '/trash'
	});
	assert.deepEqual(toTab({ bridge: BRIDGE, type: 'do', what: 'find' }), {
		bridge: BRIDGE,
		type: 'do',
		what: 'find'
	});
	assert.equal(toTab({ bridge: BRIDGE, type: 'do', what: 'settings' })?.type, 'do');
	for (const bad of [
		null,
		{ type: 'go', url: '/trash' },
		{ bridge: BRIDGE, type: 'go', url: 'https://evil.example/' },
		{ bridge: BRIDGE, type: 'go', url: '//evil.example' },
		{ bridge: BRIDGE, type: 'go', url: 'javascript:alert(1)' },
		{ bridge: BRIDGE, type: 'go', url: '/desktop' },
		{ bridge: BRIDGE, type: 'do', what: 'quit' },
		{ bridge: BRIDGE, type: 'key', key: 'new' }
	]) {
		assert.equal(toTab(bad), null, JSON.stringify(bad));
	}
	// The window hears a page ask for the rail to be hidden or shown.
	assert.deepEqual(fromTab({ bridge: BRIDGE, type: 'key', key: 'rail' }), {
		bridge: BRIDGE,
		type: 'key',
		key: 'rail'
	});
});

test('a page brought forward comes in the tab that is on it, else in a new one', () => {
	const state = row('/', '/a/one?panel=info', '/a/two', '/a/one');
	assert.equal(brought(state, '/a/two').active, 't3');
	assert.equal(brought(state, '/a/one').active, 't2');
	assert.equal(brought(state, '/').active, 't1');
	// The tab in front is on it already: it stays, whatever stands before it.
	assert.equal(brought({ ...state, active: 't4' }, '/a/one').active, 't4');
	const more = brought(state, '/a/three');
	assert.equal(more.tabs.length, 5);
	assert.equal(more.tabs.at(-1)!.url, '/a/three');
	assert.equal(more.active, more.tabs.at(-1)!.id);
	// Not a page of this app: nothing moves.
	for (const url of ['https://x', '//x', '/desktop']) assert.equal(brought(state, url), state);
});

test('a pinned tab stands first, and the menu pins and unpins it by its page', () => {
	let state = opened(opened(fresh(), '/a/one'), '/a/two');
	const [home, one, two] = state.tabs;
	state = pinnedPage(state, '/a/two');
	assert.deepEqual(
		state.tabs.map((t) => [t.id, !!t.pinned]),
		[
			[two.id, true],
			[home.id, false],
			[one.id, false]
		]
	);
	// The next pinned one goes after it; the page's query and hash do not matter.
	state = pinnedPage(state, '/a/one?x=1#y');
	assert.deepEqual(
		state.tabs.map((t) => t.id),
		[two.id, one.id, home.id]
	);
	assert.deepEqual(pinnedPaths(state), ['/a/two', '/a/one']);
	// Unpinned, it goes to the start of the rest.
	state = pinnedPage(state, '/a/two');
	assert.deepEqual(
		state.tabs.map((t) => [t.id, !!t.pinned]),
		[
			[one.id, true],
			[two.id, false],
			[home.id, false]
		]
	);
	// A page without a tab gets one, pinned and in front.
	const before = state.tabs.length;
	state = pinnedPage(state, '/p/three');
	assert.equal(state.tabs.length, before + 1);
	const made = state.tabs.find((t) => t.url === '/p/three')!;
	assert.equal(made.pinned, true);
	assert.equal(state.active, made.id);
	assert.deepEqual(pinnedPaths(state), ['/a/one', '/p/three']);
	// Never another site or the window itself.
	assert.equal(pinnedPage(state, 'https://evil.example/'), state);
	assert.equal(pinnedPage(state, '/desktop'), state);
});

test('two tabs on one page: the menu pins its own tab, not the one in front', () => {
	let state = opened(opened(fresh(), '/a/one'), '/a/one');
	const [home, first, second] = state.tabs;
	assert.equal(state.active, second.id);
	// The menu of the tab behind: that tab is pinned, the one in front stays as it was.
	state = pinnedPage(state, '/a/one', first.id);
	assert.deepEqual(
		state.tabs.map((t) => [t.id, !!t.pinned]),
		[
			[first.id, true],
			[home.id, false],
			[second.id, false]
		]
	);
	// A tab on another page is no tab of this one: then the one in front is.
	state = pinnedPage(state, '/a/one', home.id);
	assert.deepEqual(
		state.tabs.filter((t) => t.pinned).map((t) => t.id),
		[first.id, second.id]
	);
});

test('the pinned tabs stay first whatever moved, and come back pinned after a restart', () => {
	let state = pinnedPage(opened(fresh(), '/a/one'), '/a/one');
	const [one, home] = state.tabs;
	// A tab dragged in front of a pinned one: the row puts the pinned ones first again.
	state = ordered(moved(state, home.id, 0));
	assert.deepEqual(
		state.tabs.map((t) => t.id),
		[one.id, home.id]
	);
	assert.equal(ordered(state), state);
	const back = restored(kept(state));
	assert.deepEqual(back, state);
	// Kept by a version without pins: every tab comes back, none pinned.
	const older = JSON.stringify({ tabs: [{ id: 'a', url: '/', title: '' }], active: 'a' });
	assert.deepEqual(restored(older).tabs, [{ id: 'a', url: '/', title: '' }]);
	// Only a plain `true` pins.
	const odd = JSON.stringify({
		tabs: [{ id: 'a', url: '/', title: '', pinned: 'yes' }],
		active: 'a'
	});
	assert.equal(restored(odd).tabs[0].pinned, undefined);
});

test('a page asks the window to pin its tab, and hears which pages are pinned', () => {
	assert.deepEqual(fromTab({ bridge: BRIDGE, type: 'pin', url: '/a/one' }), {
		bridge: BRIDGE,
		type: 'pin',
		url: '/a/one'
	});
	assert.equal(fromTab({ bridge: BRIDGE, type: 'pin', url: 'https://evil.example/' }), null);
	assert.equal(fromTab({ bridge: BRIDGE, type: 'pin', url: '/desktop' }), null);
	assert.deepEqual(
		toTab({ bridge: BRIDGE, type: 'pins', urls: ['/a/one', '//evil.example', '/desktop', 7] }),
		{ bridge: BRIDGE, type: 'pins', urls: ['/a/one'] }
	);
	assert.equal(toTab({ bridge: BRIDGE, type: 'pins', urls: 'all' }), null);
});
