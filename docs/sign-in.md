# Sign-in and teams

Sign-in and teams with Kinde: a workspace is a Kinde organisation. **Everything that talks to
Kinde is written from Kinde's documentation and has never run against a Kinde tenant.** No
Kinde application exists yet. This page says how it works, what tests prove on this side, how
to turn it on, and what to check first with a real tenant.

## Sign-in and teams with Kinde (not set up yet)

Plain OpenID Connect with PKCE via `oauth4webapi` (`src/lib/server/kinde.ts`), not Kinde's
SvelteKit SDK, which is Kit 2 only. The browser's Convex client sends Kinde's ID token
(`/api/token` refreshes it); Convex checks it (`convex/auth.config.ts`).

**A workspace is a Kinde organisation.** Kinde decides who is in an
organisation; the app follows the token:

- The ID token names every organisation a person is in (`org_codes`). `account.ensure` makes a
  workspace per organisation the first time someone of it arrives, and a member row for the
  caller. A person in no organisation gets a workspace of their own.
- Every access check asks the token again (`covers` in `convex/lib/auth.ts`): a workspace of an
  organisation is closed to a token that does not name it, whatever rows exist. A token whose
  claim cannot be read admits nobody. The local dev user has no token and goes by rows.
- `KINDE_UNMAPPED_ORGS` (on the Convex deployment) names the organisations that never become a
  workspace. Kinde's default organisation takes every sign-up it cannot place, so mapping it
  would put strangers in one workspace.
- `/auth/login` passes on what the visit is for (`src/lib/server/kinde-flow.ts`): `?signup`
  registers and creates an organisation, `?org=<code>` signs in to one of several,
  `?invitation_code=…` is how Kinde sends an invitee here.
- Inviting (Settings, Members): `/api/invites` calls Kinde's Management API with a
  machine-to-machine key (`src/lib/server/kinde-admin.ts`). The route holds a key for every
  organisation, so it takes the organisation from Convex, asked as the caller
  (`members.organisation`), never from the request or the cookie.
- A person in several organisations switches in the rail (and in Settings on a phone); the
  device remembers the last one.
- `orgsOf` in `convex/lib/auth.ts` is the one place that knows Kinde's claim names. A company
  signing in through its own identity provider without Kinde has no Kinde organisations; that
  provider would need its own reading there (a groups claim, for example).

**What is proven and what is not.** Proven by tests, with tokens as Kinde documents them
(`convex/teams.test.ts`, `tests/kinde.test.ts`): two people of one organisation share a
workspace, a removed member is refused before anything else runs, an unreadable claim admits
nobody, the default organisation is never shared, the set-up is idempotent, and every request
to Kinde has the documented shape. **Written from Kinde's documentation and never run:**
everything that talks to Kinde. No Kinde application exists yet.

Checked without an account, against the discovery document every Kinde domain publishes
(`/.well-known/openid-configuration`, read on 2026-11-14): the signing keys are at
`/.well-known/jwks` and are RS256 (`convex/auth.config.ts`), the scope for a refresh token is
`offline`, the token endpoint takes the secret in the body (`client_secret_post`), PKCE is
S256, the endpoints are `/oauth2/auth`, `/oauth2/token` and `/logout`, and the refresh and
client-credentials grants exist.

To turn it on:

0. The Kinde business itself: its region is chosen when it is created and cannot be changed.
   The EU region is Dublin. An existing business in another region cannot be moved.
1. Kinde, a back-end web application: callback `http://localhost:5180/auth/callback` (and the
   prod one), logout redirect `http://localhost:5180`, and as **Application login URI**
   `<origin>/auth/login` (invitees are sent there).
2. That application, Tokens, Token customization: switch on **Organizations (array)** for the
   ID token, so a workspace is named after its organisation.
3. Environment policies: switch on **Allow invitations** and choose this application as the
   **Invite application**. Creating an organisation on sign-up is
   on by default (Kinde's docs), so there is nothing to switch on for it.
4. Note the default organisation's code (Organizations, the one marked default) for
   `KINDE_UNMAPPED_ORGS`: it has to be set, and until it is no organisation becomes a workspace.
   If the dashboard offers **Sign users up to the default organization if one can't be
   detected**, switch it off as well.
5. A machine-to-machine application with access to the Management API and the scopes
   `create:organization_invites`, `read:organization_invites`, `delete:organization_invites`.
6. `.env.local`: `KINDE_ISSUER_URL`, `KINDE_CLIENT_ID`, `KINDE_CLIENT_SECRET`,
   `KINDE_M2M_CLIENT_ID`, `KINDE_M2M_CLIENT_SECRET`, `KINDE_INVITE_ROLES` (the role keys every
   invitation carries; Kinde requires the field). Which role is yours to choose: every member
   of a workspace can invite, so everyone they invite gets it, and what a role grants in Kinde
   has not been checked. Without an entitlement only Kinde's `owner` and `admin` can be used, and an empty
   list keeps inviting off.
7. Convex: `pnpm exec convex env set` for `KINDE_ISSUER_URL`, `KINDE_CLIENT_ID` and
   `KINDE_UNMAPPED_ORGS`, and unset `DEV_USER_ID`.

What this does not do yet, because the app only learns who is in an organisation from each
person's own token:

- **A removed member's row stays** in the Members list until they next open the app (which may
  be never). They cannot get in: their own token is refused.
- **Agent tokens a removed member created keep working.** An agent's token is checked by its
  hash and whether it was revoked, not by who made it. Kinde documents no event for a removal (its
  webhooks have `user.updated` for additions and role changes), so revoke such tokens by hand
  in Settings.
- **Every member can invite**, through the server's key, whatever permissions they hold in
  Kinde, and nothing limits how many invitations they send.

Turning Kinde on locally hides the local dev user's workspace and what is in it: a Kinde
person is someone else. Nothing is deleted. To go back: empty the `KINDE_` lines in
`.env.local`, then `pnpm exec convex env set DEV_USER_ID dev` (with the name it had before:
another name is another person, with an empty workspace),
`pnpm exec convex env set KINDE_ISSUER_URL unconfigured` and the same for `KINDE_CLIENT_ID`.

Check these first with a real tenant, in this order; the documentation left each one open:

1. Sign-in itself, and that the ID token carries `org_codes` (and `organizations`).
2. **That a refresh returns an ID token.** Kinde's refresh example shows only an access and a
   refresh token. Without an ID token the session ends when the first one runs out (an hour by
   default), and `src/lib/server/kinde.ts` has to change. To see it: sign in, then open
   `/api/token?refresh`. A token means yes; `null` means no, and the server's log says why.
3. What `?signup` does: that it creates an organisation, what it is named, and what an existing
   person gets when they use it.
4. An invitation end to end: the email, the arrival at `/auth/login` with `invitation_code`
   (the parameter names are from Kinde's Go SDK page), the shape of the list of open
   invitations, and which role keys exist.
5. How soon a removed member's token stops naming the organisation. Until that is known, "out
   as soon as the token says so" means at the latest when the ID token runs out.
