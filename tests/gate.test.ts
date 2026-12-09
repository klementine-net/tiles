import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	check,
	databaseTarget,
	hostName,
	isLoopbackAddress,
	pathOf,
	type Ask,
	type Mode
} from '../server/gate.ts';

/*
 * The gate of the self-contained server: who may ask it anything. On this machine nobody signs
 * in, so the Host header has to name this machine; with a password every request needs the
 * session, except the sign-in page and the doors that carry a token. In both, the database and
 * every change are closed to another site's page.
 */

const local: Mode = { kind: 'local' };
const password: Mode = { kind: 'password', signedIn: (cookie) => cookie === 'session=good' };

const ask = (over: Partial<Ask>): Ask => ({
	method: 'GET',
	url: '/',
	host: 'localhost:3000',
	origin: undefined,
	cookie: undefined,
	upgrade: false,
	...over
});

const code = (a: Partial<Ask>, mode: Mode) => check(ask(a), mode)?.code ?? null;

test('an address only this machine reaches', () => {
	for (const a of ['127.0.0.1', '127.8.9.10', '::1', '[::1]', 'localhost', ' LOCALHOST ']) {
		assert.equal(isLoopbackAddress(a), true, a);
	}
	for (const a of [
		'0.0.0.0',
		'::',
		'192.168.1.4',
		'127.0.0.1.example.com',
		'localhost.example',
		''
	]) {
		assert.equal(isLoopbackAddress(a), false, a);
	}
});

test('a Host header gives its name without the port', () => {
	assert.equal(hostName('localhost:3000'), 'localhost');
	assert.equal(hostName('Example.COM'), 'example.com');
	assert.equal(hostName('[::1]:3000'), '[::1]');
	assert.equal(hostName('127.0.0.1'), '127.0.0.1');
	for (const bad of [undefined, '', 'a b', 'user@host', 'host:port', 'host/path', 'a:1:2']) {
		assert.equal(hostName(bad), null, String(bad));
	}
});

test('a path is read with its dots resolved, and only a path is taken', () => {
	assert.deepEqual(pathOf('/a/b?x=1'), { path: '/a/b', search: '?x=1' });
	assert.equal(pathOf('/mcp/../convex/api/query')?.path, '/convex/api/query');
	assert.equal(pathOf('/convex/%2e%2e/api/token')?.path, '/api/token');
	for (const bad of ['', 'convex', '//other.example/x', 'http://other.example/convex', '*']) {
		assert.equal(pathOf(bad), null, bad);
	}
});

test('what the database is asked for: the path under /convex, with its query', () => {
	assert.equal(databaseTarget('/convex/api/query'), '/api/query');
	assert.equal(databaseTarget('/convex/api/1.46.0/sync?x=1'), '/api/1.46.0/sync?x=1');
	assert.equal(databaseTarget('/convex'), '/');
	assert.equal(databaseTarget('/mcp/../convex/version'), '/version');
	// Not the database: a neighbour of the name, and a path that only passes through it.
	assert.equal(databaseTarget('/convexity'), null);
	assert.equal(databaseTarget('/convex/../api/token'), null);
	assert.equal(databaseTarget('/a/convex'), null);
});

test('on this machine: the Host header has to name this machine', () => {
	for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000', 'localhost']) {
		assert.equal(code({ host }, local), null, host);
	}
	// A page whose name was pointed at this machine names itself; a proxy passes on another name.
	for (const host of [
		'evil.example:3000',
		'tiles.example.com',
		'192.168.1.4:3000',
		undefined,
		'a b'
	]) {
		assert.equal(code({ host }, local), 'host_not_allowed', String(host));
	}
	// The same for the database and for a socket.
	assert.equal(
		code({ host: 'evil.example', url: '/convex/api/query', method: 'POST' }, local),
		'host_not_allowed'
	);
	assert.equal(
		code({ host: 'evil.example', url: '/convex/api/1.46.0/sync', upgrade: true }, local),
		'host_not_allowed'
	);
});

test('the database is closed to another site’s page, whatever the method', () => {
	const own = 'http://localhost:3000';
	for (const method of ['GET', 'POST', 'OPTIONS']) {
		const url = '/convex/api/query';
		assert.equal(code({ method, url, origin: own }, local), null, method);
		assert.equal(code({ method, url }, local), null, `${method} without an origin`);
		assert.equal(
			code({ method, url, origin: 'https://evil.example' }, local),
			'origin_not_allowed',
			method
		);
		// A sandboxed frame (a page tile's) says `null`.
		assert.equal(code({ method, url, origin: 'null' }, local), 'origin_not_allowed', method);
	}
	// The same host on another port is another origin.
	assert.equal(
		code({ method: 'POST', url: '/convex/api/mutation', origin: 'http://localhost:5173' }, local),
		'origin_not_allowed'
	);
	// A path that only looks like an open door is judged as what it is.
	assert.equal(
		code(
			{ method: 'POST', url: '/mcp/../convex/api/mutation', origin: 'https://evil.example' },
			local
		),
		'origin_not_allowed'
	);
});

test('a socket is the app’s own page’s or nobody’s', () => {
	const url = '/convex/api/1.46.0/sync';
	assert.equal(code({ url, upgrade: true, origin: 'http://localhost:3000' }, local), null);
	assert.equal(
		code({ url, upgrade: true, origin: 'https://evil.example' }, local),
		'origin_not_allowed'
	);
	assert.equal(
		code({ url: '/anything', upgrade: true, origin: 'https://evil.example' }, local),
		'origin_not_allowed'
	);
});

test('a change to the app comes from its own pages; reading and the token doors do not ask', () => {
	const other = 'https://evil.example';
	assert.equal(
		code({ method: 'POST', url: '/api/token', origin: other }, local),
		'origin_not_allowed'
	);
	assert.equal(code({ method: 'DELETE', url: '/a/x', origin: other }, local), 'origin_not_allowed');
	assert.equal(code({ method: 'GET', url: '/a/x', origin: other }, local), null);
	// Sending a report is such a change: not another site's page, and not a page tile's frame,
	// whose HTML an agent wrote and whose origin is none (`null`), has this server send one.
	for (const origin of [other, 'null']) {
		assert.equal(code({ method: 'POST', url: '/api/report', origin }, local), 'origin_not_allowed');
	}
	assert.equal(
		code({ method: 'POST', url: '/api/report', origin: 'http://localhost:3000' }, local),
		null
	);
	// An agent has no page: its token answers for it.
	assert.equal(code({ method: 'POST', url: '/mcp', origin: other }, local), null);
	assert.equal(code({ method: 'POST', url: '/api/push', origin: other }, local), null);
	// An address for one picture is its own permission.
	assert.equal(code({ method: 'PUT', url: '/api/pictures/x', origin: undefined }, local), null);
	assert.equal(code({ method: 'POST', url: '/mcp' }, local), null);
});

test('an address that cannot be read is refused before anything else', () => {
	assert.equal(code({ url: '//other.example/x' }, local), 'path_invalid');
	assert.equal(code({ url: 'http://other.example/convex/api/query' }, local), 'path_invalid');
	assert.equal(code({ url: '' }, password), 'path_invalid');
});

test('with a password: any host, but every request needs the session', () => {
	const host = 'tiles.example.com';
	assert.equal(code({ host, cookie: 'session=good' }, password), null);
	assert.equal(code({ host }, password), 'sign_in_required');
	assert.equal(code({ host, cookie: 'session=old' }, password), 'sign_in_required');
	// The database and a socket too.
	const db = '/convex/api/query';
	assert.equal(code({ host, url: db, method: 'POST' }, password), 'sign_in_required');
	assert.equal(code({ host, url: db, method: 'POST', cookie: 'session=good' }, password), null);
	assert.equal(
		code({ host, url: '/convex/api/1.46.0/sync', upgrade: true }, password),
		'sign_in_required'
	);
});

test('with a password: only a page that is opened is sent to the sign-in page', () => {
	const host = 'tiles.example.com';
	assert.equal(check(ask({ host, url: '/a/x' }), password)?.signIn, true);
	assert.equal(check(ask({ host, url: '/a/x', method: 'POST' }), password)?.signIn, false);
	assert.equal(check(ask({ host, url: '/convex/api/query' }), password)?.signIn, false);
	assert.equal(
		check(ask({ host, url: '/convex/api/1.46.0/sync', upgrade: true }), password)?.signIn,
		false
	);
});

test('with a password: the sign-in page, what it loads and the token doors stay open', () => {
	const host = 'tiles.example.com';
	for (const url of [
		'/sign-in',
		'/sign-in?to=%2Fa%2Fx',
		'/sign-out',
		'/_app/immutable/x.js',
		'/favicon.svg'
	]) {
		assert.equal(code({ host, url }, password), null, url);
	}
	assert.equal(code({ host, url: '/mcp', method: 'POST' }, password), null);
	assert.equal(code({ host, url: '/api/push', method: 'POST' }, password), null);
	// Not open: a neighbour of an open name, and a path that only passes through one.
	for (const url of ['/sign-in/x', '/_app', '/_app/../a/x', '/mcpx', '/api/pushy']) {
		assert.equal(code({ host, url }, password), 'sign_in_required', url);
	}
	// Signing in is a change, so it too comes from this app's own page.
	assert.equal(
		code({ host, url: '/sign-in', method: 'POST', origin: 'https://evil.example' }, password),
		'origin_not_allowed'
	);
	assert.equal(
		code({ host, url: '/sign-in', method: 'POST', origin: 'https://tiles.example.com' }, password),
		null
	);
});
