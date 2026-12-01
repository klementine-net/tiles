import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
	createInvite,
	forgetTokens,
	KindeAdminError,
	listInvites,
	revokeInvite,
	type AdminConfig
} from '../src/lib/server/kinde-admin.ts';
import { loginWish, wishParams } from '../src/lib/server/kinde-flow.ts';

/*
 * What the app asks of Kinde, pinned as requests: the parameters of a sign-in and the calls
 * that invite someone. Written from Kinde's documentation; nothing here has met a tenant.
 */

const wish = (query: string) => wishParams(loginWish(new URLSearchParams(query)));

test('a plain visit signs in and asks for nothing else', () => {
	assert.deepEqual(wish(''), {});
	assert.deepEqual(wish('returnTo=/a/1'), {});
});

test('an organisation can be named for the sign-in', () => {
	assert.deepEqual(wish('org=org_1a2b3c'), { org_code: 'org_1a2b3c' });
	// Anything that is not a code is left out of the URL.
	assert.deepEqual(wish('org=a b&c=d'), {});
	assert.deepEqual(wish('org=' + 'x'.repeat(201)), {});
});

test('signing up asks Kinde to register and to make an organisation', () => {
	assert.deepEqual(wish('signup'), { prompt: 'create', is_create_org: 'true' });
	assert.deepEqual(wish('signup=1&org=org_1'), { prompt: 'create', is_create_org: 'true' });
});

test('an invitation wins: an invitee never gets an organisation of their own', () => {
	const invited = { invitation_code: 'inv_abc123', is_invitation: 'true' };
	assert.deepEqual(wish('invitation_code=inv_abc123'), invited);
	assert.deepEqual(wish('signup&invitation_code=inv_abc123'), invited);
	assert.deepEqual(wish('org=org_other&invitation_code=inv_abc123&signup=1'), invited);
	// A code that is not one is not an invitation.
	assert.deepEqual(wish('invitation_code=<script>'), {});
});

const config: AdminConfig = {
	issuer: 'https://example.kinde.com',
	clientId: 'm2m-id',
	clientSecret: 'm2m-secret',
	roles: ['admin']
};

type Call = { url: string; method: string; headers: Record<string, string>; body: string | null };

// Every test asks for its own machine token.
beforeEach(() => forgetTokens());

/** A stand-in for fetch: answers the token request, then `reply`; keeps every call. */
function fakeFetch(reply: (call: Call) => Response, lifetime: number | null = 3600) {
	const calls: Call[] = [];
	const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const call: Call = {
			url: String(input),
			method: init?.method ?? 'GET',
			headers: Object.fromEntries(new Headers(init?.headers).entries()),
			body: init?.body == null ? null : String(init.body)
		};
		calls.push(call);
		if (call.url.endsWith('/oauth2/token')) {
			return Response.json({ access_token: 'tok_123', expires_in: lifetime ?? undefined });
		}
		return reply(call);
	}) as typeof fetch;
	return { fetchFn, calls };
}

test('one machine token serves many calls until it is about to run out', async () => {
	const tokenCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith('/oauth2/token')).length;
	// A day's lifetime: asked for once, used for every call after.
	const day = fakeFetch(() => Response.json({ invites: [] }), 86_400);
	await listInvites(day.fetchFn, config, 'org_acme');
	await listInvites(day.fetchFn, config, 'org_acme');
	await revokeInvite(day.fetchFn, config, 'org_acme', 'inv_1');
	assert.equal(tokenCalls(day.calls), 1);
	assert.equal(day.calls.length, 4);
	// Another application has its own token.
	await listInvites(day.fetchFn, { ...config, clientId: 'other-m2m' }, 'org_acme');
	assert.equal(tokenCalls(day.calls), 2);

	// A token in its last minute, or with no lifetime given, is not used again.
	forgetTokens();
	for (const lifetime of [30, null]) {
		const short = fakeFetch(() => Response.json({ invites: [] }), lifetime);
		await listInvites(short.fetchFn, config, 'org_acme');
		await listInvites(short.fetchFn, config, 'org_acme');
		assert.equal(tokenCalls(short.calls), 2);
		forgetTokens();
	}
});

test('inviting asks for a machine token, then posts the invitation to the organisation', async () => {
	const { fetchFn, calls } = fakeFetch(() =>
		Response.json(
			{
				code: 'INVITATION_CREATED',
				invite: { code: 'inv_1', email: 'bo@example.com', created_on: '2026-11-14T10:00:00Z' }
			},
			{ status: 201 }
		)
	);
	const invite = await createInvite(fetchFn, config, 'org_acme', 'bo@example.com');
	assert.deepEqual(invite, {
		code: 'inv_1',
		email: 'bo@example.com',
		createdAt: '2026-11-14T10:00:00Z'
	});

	const [token, post] = calls;
	assert.equal(token.url, 'https://example.kinde.com/oauth2/token');
	assert.equal(token.method, 'POST');
	assert.equal(token.headers['content-type'], 'application/x-www-form-urlencoded');
	assert.deepEqual(Object.fromEntries(new URLSearchParams(token.body!)), {
		grant_type: 'client_credentials',
		client_id: 'm2m-id',
		client_secret: 'm2m-secret',
		audience: 'https://example.kinde.com/api'
	});

	assert.equal(post.url, 'https://example.kinde.com/api/v1/organization/org_acme/invites');
	assert.equal(post.method, 'POST');
	assert.equal(post.headers.authorization, 'Bearer tok_123');
	assert.equal(post.headers['content-type'], 'application/json');
	assert.deepEqual(JSON.parse(post.body!), {
		email: 'bo@example.com',
		roles: ['admin'],
		send_email: true
	});
	assert.equal(calls.length, 2);
});

test('listing and withdrawing go to the same organisation, with its code escaped', async () => {
	const list = fakeFetch(() =>
		Response.json({
			invites: [
				{ code: 'inv_1', email: 'bo@example.com', created_on: '2026-11-14T10:00:00Z' },
				{ code: 'inv_2', email: 'cy@example.com' },
				{ email: 'no-code@example.com' }
			]
		})
	);
	assert.deepEqual(await listInvites(list.fetchFn, config, 'org_acme'), [
		{ code: 'inv_1', email: 'bo@example.com', createdAt: '2026-11-14T10:00:00Z' },
		{ code: 'inv_2', email: 'cy@example.com', createdAt: null }
	]);
	assert.equal(
		list.calls[1].url,
		'https://example.kinde.com/api/v1/organization/org_acme/invites?page_size=100'
	);
	assert.equal(list.calls[1].method, 'GET');

	forgetTokens();
	const revoke = fakeFetch(() => new Response(null, { status: 200 }));
	await revokeInvite(revoke.fetchFn, config, 'org/../x', 'inv 1');
	assert.equal(
		revoke.calls[1].url,
		'https://example.kinde.com/api/v1/organization/org%2F..%2Fx/invites/inv%201'
	);
	assert.equal(revoke.calls[1].method, 'DELETE');
	assert.equal(revoke.calls[1].headers.authorization, 'Bearer tok_123');
});

test('a refusal carries Kinde’s own code and words', async () => {
	const { fetchFn } = fakeFetch(() =>
		Response.json(
			{ errors: [{ code: 'EMAIL_TOO_LONG', message: 'Email is too long.' }] },
			{ status: 400 }
		)
	);
	await assert.rejects(createInvite(fetchFn, config, 'org_acme', 'bo@example.com'), (e) => {
		assert.ok(e instanceof KindeAdminError);
		assert.deepEqual(
			[e.status, e.kindeCode, e.message],
			[400, 'EMAIL_TOO_LONG', 'Email is too long.']
		);
		return true;
	});

	// No token, no call to the organisation.
	forgetTokens();
	const calls: string[] = [];
	const refused = (async (input: RequestInfo | URL) => {
		calls.push(String(input));
		return new Response('nope', { status: 401 });
	}) as typeof fetch;
	await assert.rejects(listInvites(refused, config, 'org_acme'), KindeAdminError);
	assert.deepEqual(calls, ['https://example.kinde.com/oauth2/token']);
});
