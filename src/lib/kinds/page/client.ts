/*
 * The script that runs inside a page's frame before the page's own code. It defines
 * `window.tile`, the page's one link to the tile it lives in: who is looking, and the data the
 * page keeps, which everyone with the page open shares.
 *
 *   tile.ready                 a Promise, resolved once the tile has said hello back
 *   tile.me                    { name, hue } once ready: who is looking, and their colour (CSS)
 *   tile.key()                 a random key for a new item
 *   tile.data.all()            Promise<[{ collection, key, value }]>
 *   tile.data.list(c)          Promise<[{ key, value }]>, sorted by key
 *   tile.data.get(c, k)        Promise<value | null>
 *   tile.data.set(c, k, v)     Promise<void>; v is plain JSON; null takes the item away
 *   tile.data.remove(c, k)     Promise<void>
 *   tile.data.on(c, fn)        fn(items) now (once ready) and after every change to that
 *                              collection, from anyone; returns a function that stops it
 *
 * A refused or unanswered request rejects with an Error whose `code` says why (`item_invalid`,
 * `artifact_too_large`, `too_fast`, `timeout`, …).
 *
 * The script keeps a copy of the page's items: filled by the tile's `init`, kept current by its
 * `change` messages and by the page's own writes once the tile has taken them. Reads answer
 * from that copy, so a listener and a `list` right after it always agree. A change is told to
 * listeners once, whichever way it arrives first (the tile's answer to a write, or its `change`
 * message about the same write): the second one finds nothing new.
 *
 * It talks to the tile with `postMessage` only (bridge.ts has the messages), asks it only to
 * change things (reads are answered from the copy) and listens to nobody but its parent. Kept as text because it is written into the frame's document
 * (frame.ts); plain ES2020, no backticks, no backslashes, and neither „</“ nor „<!--“, so it
 * sits in a script element as it is.
 */
export const CLIENT_SCRIPT = `(function () {
	'use strict';
	var BRIDGE = 'tiles-page';
	var TIMEOUT = 10000;
	var host = window.parent;

	var nextId = 1;
	// Requests on their way: id -> { resolve, reject, timer }.
	var waiting = new Map();
	// The page's copy of its data: collection -> Map(key -> value).
	var items = new Map();
	// Who wants to hear about a collection: collection -> Set(fn).
	var listeners = new Map();
	var me = null;
	var isReady = false;
	var markReady;
	var ready = new Promise(function (resolve) {
		markReady = resolve;
	});

	function failure(code, detail) {
		var error = new Error(detail || code);
		error.code = code;
		return error;
	}

	// A value as plain data of its own, so the page and the copy never share an object.
	function copy(value) {
		return JSON.parse(JSON.stringify(value));
	}

	// True for what a value may hold: no number that is not one (NaN and Infinity would be
	// written as null, and null takes an item away without a word).
	function finite(value, depth) {
		if (typeof value === 'number') return isFinite(value);
		if (value === null || typeof value !== 'object') return true;
		if (depth > 20) return false;
		var entries = Array.isArray(value) ? value : Object.keys(value).map(function (k) { return value[k]; });
		if (entries.length > 20000) return false;
		for (var i = 0; i < entries.length; i++) if (!finite(entries[i], depth + 1)) return false;
		return true;
	}

	function compare(a, b) {
		return a < b ? -1 : a > b ? 1 : 0;
	}

	function listIn(store, collection) {
		var map = store.get(collection);
		if (!map) return [];
		return Array.from(map.keys())
			.sort(compare)
			.map(function (key) {
				return { key: key, value: copy(map.get(key)) };
			});
	}

	function call(fn, collection) {
		try {
			fn(listIn(items, collection));
		} catch (error) {
			console.error(error);
		}
	}

	function tell(collection) {
		var set = listeners.get(collection);
		if (!set) return;
		Array.from(set).forEach(function (fn) {
			call(fn, collection);
		});
	}

	// Keeps one change in a store (null: the item is gone). True when it changed something.
	function keep(store, collection, key, value) {
		var map = store.get(collection);
		if (value === null || value === undefined) {
			if (!map || !map.has(key)) return false;
			map.delete(key);
			if (map.size === 0) store.delete(collection);
			return true;
		}
		if (!map) {
			map = new Map();
			store.set(collection, map);
		}
		if (map.has(key) && JSON.stringify(map.get(key)) === JSON.stringify(value)) return false;
		map.set(key, value);
		return true;
	}

	// The tile's hello back: who is looking, and every item. Sent again when the tile was read
	// anew; then only the collections that differ are told.
	function init(message) {
		var before = items;
		var next = new Map();
		(Array.isArray(message.items) ? message.items : []).forEach(function (item) {
			if (item) keep(next, item.collection, item.key, item.value);
		});
		items = next;
		var who = message.me || {};
		me = { name: String(who.name || ''), hue: String(who.hue || '') };
		if (!isReady) {
			isReady = true;
			clearInterval(greeting);
			markReady();
			Array.from(listeners.keys()).forEach(tell);
			return;
		}
		Array.from(listeners.keys()).forEach(function (collection) {
			var was = JSON.stringify(listIn(before, collection));
			if (was !== JSON.stringify(listIn(items, collection))) tell(collection);
		});
	}

	window.addEventListener('message', function (event) {
		if (event.source !== host) return;
		var message = event.data;
		if (!message || typeof message !== 'object' || message.bridge !== BRIDGE) return;
		if (message.event === 'init') return init(message);
		// Asked after each load of the frame: this page is still what it shows.
		if (message.event === 'there') return host.postMessage({ bridge: BRIDGE, there: true }, '*');
		// The app's appearance changed: the same page in the other colours, without a reload.
		if (message.event === 'theme') {
			var root = document.documentElement;
			root.dataset.theme = message.dark ? 'dark' : 'light';
			Object.keys(message.tokens || {}).forEach(function (name) {
				if (/^[a-z0-9-]+$/.test(name)) root.style.setProperty('--' + name, String(message.tokens[name]));
			});
			return;
		}
		if (message.event === 'change') {
			if (keep(items, message.collection, message.key, message.value) && isReady) {
				tell(message.collection);
			}
			return;
		}
		var pending = waiting.get(message.re);
		if (!pending) return;
		waiting.delete(message.re);
		clearTimeout(pending.timer);
		if (message.ok) pending.resolve(message.result);
		else pending.reject(failure(message.code || 'internal', message.detail));
	});

	// Sends one request and waits for the tile's answer to it.
	function ask(message) {
		return new Promise(function (resolve, reject) {
			var id = nextId++;
			var timer = setTimeout(function () {
				waiting.delete(id);
				reject(failure('timeout', 'The tile did not answer.'));
			}, TIMEOUT);
			waiting.set(id, { resolve: resolve, reject: reject, timer: timer });
			message.bridge = BRIDGE;
			message.id = id;
			host.postMessage(message, '*');
		});
	}

	// A write: once the tile has taken it, the copy has it and the listeners hear of it.
	function write(collection, key, value) {
		var message =
			value === null
				? { op: 'remove', collection: collection, key: key }
				: { op: 'set', collection: collection, key: key, value: value };
		return ask(message).then(function () {
			if (keep(items, collection, key, value) && isReady) tell(collection);
		});
	}

	// Resolves once the copy is filled; a tile that never says hello back is a timeout.
	function filled() {
		if (isReady) return Promise.resolve();
		return new Promise(function (resolve, reject) {
			var timer = setTimeout(function () {
				reject(failure('timeout', 'The tile did not answer.'));
			}, TIMEOUT);
			ready.then(function () {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	window.tile = {
		ready: ready,
		get me() {
			return me;
		},
		key: function () {
			var bytes = crypto.getRandomValues(new Uint8Array(16));
			return Array.from(bytes, function (b) {
				return (b % 36).toString(36);
			}).join('');
		},
		data: {
			all: function () {
				return filled().then(function () {
					var out = [];
					Array.from(items.keys())
						.sort(compare)
						.forEach(function (collection) {
							listIn(items, collection).forEach(function (item) {
								out.push({ collection: collection, key: item.key, value: item.value });
							});
						});
					return out;
				});
			},
			list: function (collection) {
				return filled().then(function () {
					return listIn(items, collection);
				});
			},
			get: function (collection, key) {
				return filled().then(function () {
					var map = items.get(collection);
					return map && map.has(key) ? copy(map.get(key)) : null;
				});
			},
			set: function (collection, key, value) {
				var plain;
				try {
					if (!finite(value, 0)) throw new Error('not finite');
					plain = copy(value);
				} catch (error) {
					return Promise.reject(
						failure('item_invalid', 'A value must be plain JSON, and its numbers finite.')
					);
				}
				return write(collection, key, plain);
			},
			remove: function (collection, key) {
				return write(collection, key, null);
			},
			on: function (collection, fn) {
				var set = listeners.get(collection);
				if (!set) {
					set = new Set();
					listeners.set(collection, set);
				}
				set.add(fn);
				if (isReady) call(fn, collection);
				return function () {
					set.delete(fn);
					if (set.size === 0 && listeners.get(collection) === set) listeners.delete(collection);
				};
			}
		}
	};

	// A link to a place on this page („#top“) scrolls there. Left to the browser it would ask
	// for the tile's own address with that ending, which a page's frame may not load.
	document.addEventListener(
		'click',
		function (event) {
			var target = event.target;
			var link = target && target.closest ? target.closest('a[href]') : null;
			var href = link ? link.getAttribute('href') : null;
			if (!href || href.charAt(0) !== '#') return;
			event.preventDefault();
			var name = href.slice(1);
			try {
				name = decodeURIComponent(name);
			} catch (error) {
				// not an encoded name: taken as it is written
			}
			var place = name ? document.getElementById(name) : document.documentElement;
			if (place) place.scrollIntoView();
		},
		true
	);

	// Hello: the frame is listening. Said again for a while, in case the tile was not yet.
	function greet() {
		host.postMessage({ bridge: BRIDGE, hello: true }, '*');
	}
	var tries = 0;
	var greeting = setInterval(function () {
		if (isReady || ++tries > 20) clearInterval(greeting);
		else greet();
	}, 500);
	greet();
})();`;
