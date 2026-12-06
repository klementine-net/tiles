# Deploying

How Tiles goes to Convex's cloud and a Cloudflare Worker. **Nothing has been deployed yet.**

## Deploy (not done yet)

**Before a real team uses it: decide about pages.** A page tile runs HTML an agent wrote in
every member's browser. It cannot reach the app or send a request anywhere, but it can make the
browser look up and start to connect to a host it names ([pages.md](pages.md), „What the frame
holds and what it does not“). Until that is decided, do not deploy with pages open to agents.

Convex: link a project (run `npx convex login` in this repository's folder), then
`pnpm run deploy:convex`. **Before anything is created, set the Convex team's default region
to Europe (Ireland, `aws-eu-west-1`)** in the team settings:
every new deployment then lands there, whichever way it is made. A deployment's region can't be
changed afterwards (moving means a new deployment plus export and import). To be explicit as
well, make the production deployment before the first `deploy:convex`:
`npx convex deployment create <name> --type prod --region eu`
(docs.convex.dev/production/regions, read 2026-11-16). Kinde: create the business in the EU
region (Dublin). Cloudflare keeps an invocation log of every request (method, address,
response, metadata) besides our own error lines; `observability.logs.invocation_logs: false`
in `wrangler.jsonc` would keep only the error lines.

Worker: fill `vars` and `routes` in `wrangler.jsonc`, put
`KINDE_CLIENT_SECRET` in `.env.prod.local`, then `pnpm run deploy:worker`.

For sharing by link, set the service's address on the deployment:
`npx convex env set SHARE_URL https://…` ([sharing.md](sharing.md)).

Once per deployment that already holds tiles: `npx convex run search:backfill` (their words for
⌘K) and `npx convex run history:backfill` (their first version). Both are safe to run again.
