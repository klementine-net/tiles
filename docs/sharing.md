# Sharing a tile by link

> **Off for now.** Tiles shares nowhere unless `SHARE_URL` names a service (see Run it), and
> share.klementine.net takes no new copies and shows no pages. What follows is how it works when
> it is on.

A tile can be shared with someone who has no Tiles: **Share** in its bar (and in ⌘K) makes a
link, and whoever has the link looks at the tile in a browser and saves it, without an account
and without an app. What the link opens is a **copy**, as the tile was when it was made.

## From Tiles

- **Nothing leaves by itself.** „Make a link“ sends a copy; what changes later stays here until
  „Update the copy“ is pressed, which puts the tile as it is now behind the same link. The dialog
  says of when the copy is, and when the tile has changed since.
- **One link a tile.** While there is one, the key in the bar says „Shared“. „Stop sharing“ asks
  once and deletes the copy; the link opens for nobody then, and the next one is another.
- **30 days** after it was made or last updated, the copy is deleted.
- **A tile that goes to the trash** loses its link a minute later, so an Undo in time keeps it.
  When the service cannot be reached then, it is asked again until it answers.
- **Which tiles:** every kind. Not templates.
- **Who may:** every member of the workspace (`sharedByMember`, `convex/lib/access.ts`). Agents
  have no tool for it.

## What a copy holds

What the tile shows, and nothing else. Each kind writes its own (`src/lib/kinds/<kind>/shared.ts`,
named in `src/lib/kinds/shared.ts`):

| Kind      | The copy                                   | What stays here                                                              |
| --------- | ------------------------------------------ | ---------------------------------------------------------------------------- |
| Document  | its Markdown file                          | the comments, what an agent asked for                                        |
| Sheet     | its own file, with formulas and styles     |                                                                              |
| Board     | its own file                               |                                                                              |
| Slides    | its Markdown file, charts with their rows  | speaker notes, which sheet a chart reads                                     |
| Dashboard | its cards, each with the numbers it showed | the sheets, the connections, the SQL; a number that cannot be read stays out |
| Page      | its file: the HTML and what it keeps       | everything people do in the tile later                                       |
| Kanban    | its own file: the columns and their cards  |                                                                              |

Comments stay here whatever the kind: they are kept apart from a tile's records
([comments.md](comments.md)). Pictures are in the copy, the tile's own ones only. A page keeps what its script put there, which can be
names: the dialog says that what people entered goes along. Otherwise no copy names a person, the workspace
or another tile. The data layer makes it and sends it
(`convex/sharing.ts`, `src/lib/share/service.ts`); it keeps the link's key, which changes and
deletes the copy, and no function a browser calls returns it.

## The service

`share/` is a small app of its own in this repository: SvelteKit on one Cloudflare Worker, the
copies in R2, a row for each in D1, both in the EU. It shows a copy with this app's own parts
(`#lib`), read-only: each kind brings a screen for it (`src/lib/kinds/<kind>/shared.svelte`, named
in `src/lib/kinds/shared-views.ts`) that needs no database and no account. None of what the app
needs to work on a tile is in it, so a Tiles that serves its own links later can show the same
screens.

- **The link is the only protection.** It holds 140 random bits; search engines are told to stay
  out (`X-Robots-Tag`), a link in the tile names no referrer, nobody in between keeps a copy
  (`no-store`), and requests are not logged. A copy that ran out, one that was deleted and one
  that never was answer the same.
- **Only a tile is taken.** What is sent has to be a copy its kind can read, 5 MB at most, or it is
  refused (`share/src/server/copy.ts`). The copy's file is sent as plain text that may do nothing;
  the page that reads it loads nothing from anywhere else (`Content-Security-Policy`).
- **A shared page** runs script somebody wrote, in front of somebody else. It runs in a frame that reaches
  nothing (`src/lib/kinds/page/stranger-frame.ts`, served at `/frame`): no request, no form, no pop-up, no
  other address, no storage, nothing of the page around it. What a visitor does in it stays in that window.
  Before any of it runs, a dialog outside the frame warns: somebody made this page, perhaps with AI,
  nobody has checked it, and no password or anything private belongs in it. It names no sender: a copy
  carries none, and a name there would be whatever the sender typed. Only „I understand“ starts the
  page: until then there is no frame. Escape is not a yes (the same words then stand in the page's place, with the same key), and
  it is asked again each time the link is opened. `pnpm share:admin pages off` takes pages away alone: none is taken,
  and the ones there open for nobody.
- **Nothing lists what is shared.** Every answer is about the one link in its address; the only
  query that reads more is the nightly clean-up, which no request can start. The bucket has no
  public address, and the Worker has only its own domain.
- **What holds back misuse:** 30 copies or reports and 120 uses a minute from one address (roughly:
  Cloudflare counts them in each of its places; the address is not kept), 8 GB in all
  (`STORAGE_GB`), „Report“ on every shared page, and a switch that takes no new copies.
- **What holds back the bill:** R2 has no spending limit, so the service has a daily one: 30,000
  tiles opened, saved, shared and updated, by everyone together (`USES_A_DAY`). Then it rests until
  midnight, UTC, and says so; deleting still works. With that and the 8 GB it stays inside what R2
  gives for free. It is one file and one line in the hook (`share/src/server/limit.ts`), to take out
  when it is in the way. It does not count what the Worker itself costs: on Cloudflare's free plan
  that stops by itself, on the paid one it has a spending limit in the dashboard.
- **One cookie, and not the service's own:** Cloudflare's Bot Fight Mode is on for klementine.net. It
  writes its check into the pages and remembers the result in `cf_clearance`, for a year. „How it
  works“ and the privacy page say so; a page that must do without it says
  `Cache-Control: no-transform`.
- **Its API:** `POST /api/tiles` with `{ kind, title, file }` answers `{ url, token, key, madeAt,
expiresAt }`; `PUT` and `DELETE /api/tiles/<token>` take the key as a bearer token. Every refusal
  is `{ code, detail }` (`share/src/server/errors.ts`).

## Run it

```sh
pnpm share:start                              # the service, http://localhost:5210
SHARE_URL=http://localhost:5210 pnpm start    # Tiles, sharing to it
```

Locally it keeps the copies in memory. `SHARE_URL` is the one setting on Tiles' side: unset or
`off`, no tile offers Share and nothing leaves, not even an update of a link made before („Stop
sharing“ still ends one). `pnpm start` and the desktop app share nowhere without it. With
`pnpm convex` it is a variable of the deployment:
`pnpm exec convex env set SHARE_URL http://localhost:5210`.

Deploying the service (the maintainer's step, or anyone's for their own: the names and the address
are in `share/wrangler.jsonc`). R2 has to be switched on for the Cloudflare account first, once, in
its dashboard (Storage & databases, R2, Overview): it has a checkout of its own.

```sh
pnpm share:setup            # says what is missing on Cloudflare
pnpm share:setup --apply    # makes the bucket, its 31-day rule and the database, or brings it up to date
pnpm share:deploy
pnpm share:admin reports    # what people reported; also: usage, remove <link>, sharing off
```

## What was checked, and what was not

- `convex/sharing.test.ts`: what leaves and what stays for a deck and a dashboard, the walls
  between workspaces, the link's life, the trash, every refusal. `share/tests/`: the copies
  written and read back, keeping, changing, deleting, the days.
- `pnpm share:e2e` (after `pnpm share:build`), in headless Chrome: every kind on a desk and on a
  phone through axe; that a board and a sheet cannot be changed; every way to save one; and copies
  a stranger wrote, with a second server listening that no request may reach. `e2e/sharing.e2e.ts`:
  from Tiles to a friend's browser and back, against the service.
- **Not built:** a link that follows the tile live, a password, a date of one's own, a list of
  everything a workspace shares, an agent's tool, links served by the app itself.
- **On Cloudflare itself** (share.klementine.net, 3 December 2026, without pages and pictures, which are
  not online yet): the same browser tests; tiles of
  up to 4.9 MB and 5,000 records; that no other address answers with a tile; one address asking too
  often; and that no link stands in the service's own log.
- **What a shared page can still do:** show lies (hence the words before it), and make its own window slow.
  Measured in Chrome 154 with its network log, a hostile page and a listener for WebRTC: with the header
  `Connection-Allowlist` nothing was looked up and nothing sent. Without it, which is how Firefox and Safari
  are, WebRTC, `prerender` and a link that is followed make the browser look up a host the page names, and
  a word or two can stand in that name. Nested WebRTC makes Chrome 154 end the tab.
- **Not tried:** Firefox and Safari, and Tiles running in a data centre, whose requests Bot Fight Mode
  may take for a bot's. The email about a report does not go out yet: its address has to be confirmed
  on Cloudflare first. Until then reports are only in the database (`pnpm share:admin reports`).
