/*
 * What a visit to /auth/login asks of Kinde, worked out from its query. Plain functions with no
 * app imports, so tests can pin the rules (tests/kinde.test.ts).
 *
 * Written from Kinde's documentation and not run against a tenant yet (docs/sign-in.md).
 * The parameter names: `org_code`, `is_create_org` and `prompt=create` are in "Using
 * Kinde without an SDK"; `invitation_code` with `is_invitation=true` is what Kinde's Go SDK
 * appends to the authorization URL.
 */

/** What the person at the login route wants. Exactly one of these. */
export type LoginWish =
	/** Sign in; with `orgCode`, into that organisation (a person can be in several). */
	| { kind: 'sign-in'; orgCode?: string }
	/** Register and get an organisation of one's own: the workspace to invite others into. */
	| { kind: 'sign-up' }
	/** Accept an invitation: Kinde sends the invitee here with the code from the email. */
	| { kind: 'invitation'; code: string };

// Codes are opaque to us; this only keeps anything else out of a URL we build.
const CODE = /^[A-Za-z0-9_-]{1,200}$/;

/**
 * Reads the wish from the login route's query. An invitation wins over everything else: an
 * invitee must land in the inviter's organisation, never in a new one of their own.
 */
export function loginWish(query: URLSearchParams): LoginWish {
	const invitation = query.get('invitation_code');
	if (invitation && CODE.test(invitation)) return { kind: 'invitation', code: invitation };
	if (query.has('signup')) return { kind: 'sign-up' };
	const org = query.get('org');
	return org && CODE.test(org) ? { kind: 'sign-in', orgCode: org } : { kind: 'sign-in' };
}

/** The extra parameters the wish adds to Kinde's authorization URL. */
export function wishParams(wish: LoginWish): Record<string, string> {
	switch (wish.kind) {
		case 'invitation':
			return { invitation_code: wish.code, is_invitation: 'true' };
		case 'sign-up':
			// Only on registration: Kinde documents `is_create_org` for sign-up, and says nothing
			// about what it does when an existing person signs in with it set.
			return { prompt: 'create', is_create_org: 'true' };
		case 'sign-in':
			return wish.orgCode ? { org_code: wish.orgCode } : {};
	}
}
