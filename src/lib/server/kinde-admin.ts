/*
 * Kinde's Management API, as far as invitations need it: invite someone into an organisation
 * by email, list who is invited and not yet in, withdraw an invitation. Plain functions that
 * take `fetch` and the configuration, so tests can pin every request (tests/kinde.test.ts).
 *
 * Written from Kinde's API specification and not run against a tenant yet (docs/sign-in.md).
 * What the specification leaves open is marked where it matters.
 */

export type AdminConfig = {
	/** The Kinde domain, e.g. https://example.kinde.com (no trailing slash). */
	issuer: string;
	/** A machine-to-machine application with the three `organization_invites` scopes. */
	clientId: string;
	clientSecret: string;
	/** The role keys every invitation carries (the API requires `roles`). */
	roles: string[];
};

export type Invite = { code: string; email: string; createdAt: string | null };

/** Kinde refused a call or answered something else than the specification says. */
export class KindeAdminError extends Error {
	status: number;
	/** Kinde's own error code, when it sent one. */
	kindeCode: string | undefined;

	// Plain fields, no parameter properties: the tests load this file with Node's type stripping.
	constructor(status: number, kindeCode: string | undefined, message: string) {
		super(message);
		this.status = status;
		this.kindeCode = kindeCode;
	}
}

type Fetch = typeof fetch;

async function fail(response: Response): Promise<never> {
	let code: string | undefined;
	let message = `Kinde answered ${response.status}.`;
	try {
		const body = (await response.json()) as { errors?: { code?: string; message?: string }[] };
		const first = body.errors?.[0];
		if (first?.code) code = first.code;
		if (first?.message) message = first.message;
	} catch {
		// Not JSON: the status is all there is.
	}
	throw new KindeAdminError(response.status, code, message);
}

/**
 * Machine tokens already asked for, by application. Kinde counts every token it issues against
 * the plan's monthly allowance and does not count a token used again, so
 * one is kept until shortly before it runs out. Per server instance; that is enough to turn
 * "one per call" into "a few per hour".
 */
const tokens = new Map<string, { token: string; expiresAt: number }>();
/** A token is not used in its last minute. */
const EXPIRY_MARGIN_MS = 60_000;

/** Forgets the kept tokens (tests start clean with it). */
export const forgetTokens = () => tokens.clear();

/** A token for the Management API (client credentials), asked for only when none is kept. */
async function accessToken(fetchFn: Fetch, config: AdminConfig): Promise<string> {
	const key = `${config.issuer}|${config.clientId}`;
	const kept = tokens.get(key);
	if (kept && kept.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return kept.token;
	const response = await fetchFn(`${config.issuer}/oauth2/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			grant_type: 'client_credentials',
			client_id: config.clientId,
			client_secret: config.clientSecret,
			audience: `${config.issuer}/api`
		})
	});
	if (!response.ok) return fail(response);
	const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
	if (typeof body.access_token !== 'string' || !body.access_token) {
		throw new KindeAdminError(502, undefined, 'Kinde returned no access token.');
	}
	// Without a lifetime in the answer the token is used once and asked for again.
	const lifetime = typeof body.expires_in === 'number' ? body.expires_in * 1000 : 0;
	tokens.set(key, { token: body.access_token, expiresAt: Date.now() + lifetime });
	return body.access_token;
}

const invitesUrl = (config: AdminConfig, orgCode: string, inviteCode?: string) =>
	`${config.issuer}/api/v1/organization/${encodeURIComponent(orgCode)}/invites` +
	(inviteCode === undefined ? '' : `/${encodeURIComponent(inviteCode)}`);

const text = (v: unknown) => (typeof v === 'string' && v ? v : null);

function inviteOf(raw: unknown): Invite | null {
	const invite = raw as { code?: unknown; email?: unknown; created_on?: unknown } | null;
	const code = text(invite?.code);
	const email = text(invite?.email);
	return code && email ? { code, email, createdAt: text(invite?.created_on) } : null;
}

/** Invites `email` into the organisation; Kinde sends the email with the link. */
export async function createInvite(
	fetchFn: Fetch,
	config: AdminConfig,
	orgCode: string,
	email: string
): Promise<Invite> {
	const token = await accessToken(fetchFn, config);
	const response = await fetchFn(invitesUrl(config, orgCode), {
		method: 'POST',
		headers: {
			authorization: `Bearer ${token}`,
			'content-type': 'application/json',
			accept: 'application/json'
		},
		body: JSON.stringify({ email, roles: config.roles, send_email: true })
	});
	if (!response.ok) return fail(response);
	const invite = inviteOf(((await response.json()) as { invite?: unknown }).invite);
	if (!invite) throw new KindeAdminError(502, undefined, 'Kinde returned no invitation.');
	return invite;
}

/**
 * The organisation's open invitations (Kinde lists the pending ones by default). The
 * specification names the query parameters but the documentation read so far does not show
 * the response's shape: `invites` is assumed to be the list, as in the create response.
 */
export async function listInvites(
	fetchFn: Fetch,
	config: AdminConfig,
	orgCode: string
): Promise<Invite[]> {
	const token = await accessToken(fetchFn, config);
	const response = await fetchFn(`${invitesUrl(config, orgCode)}?page_size=100`, {
		headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
	});
	if (!response.ok) return fail(response);
	const invites = ((await response.json()) as { invites?: unknown }).invites;
	return Array.isArray(invites) ? invites.map(inviteOf).filter((i): i is Invite => !!i) : [];
}

/** Withdraws an invitation of this organisation: its link stops working. */
export async function revokeInvite(
	fetchFn: Fetch,
	config: AdminConfig,
	orgCode: string,
	inviteCode: string
): Promise<void> {
	const token = await accessToken(fetchFn, config);
	const response = await fetchFn(invitesUrl(config, orgCode, inviteCode), {
		method: 'DELETE',
		headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
	});
	if (!response.ok) return fail(response);
}
