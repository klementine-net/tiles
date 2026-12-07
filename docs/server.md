# One server

Tiles as one server: one process and one port, with the database beside the app and the data
in one folder. It listens on this machine only, and nobody signs in.

## Run it as one server

```sh
pnpm install
pnpm build
pnpm start         # http://localhost:3000
```

One process (`server/start.ts`) and one port. It starts the database beside the app, pushes
the functions when they changed since the last start, and serves the app. The database is
Convex's backend as one program. The browser reaches it under the app's own address
(`/convex`, passed on by `server/proxy.ts`), so a host opens one port and nothing about the
address is fixed when the app is built.

- **The database program** (`server/program.ts`): the file `CONVEX_BIN` names, else one
  already on this machine, else it is fetched on the first start. Fetched is one fixed release
  of Convex's backend (`PROGRAM_VERSION`), 50 to 65 MB by system, from
  `github.com/convex/convex-backend/releases` (GitHub hands the file itself out from
  `release-assets.githubusercontent.com`), and it is kept only when its SHA-256 is the one
  the code names for this system: Linux and macOS on x64 and ARM, Windows on x64. It goes
  where Convex's own tool keeps its downloads (`~/.cache/convex/binaries/<version>/`, on
  Windows under `%LOCALAPPDATA%\convex\`), so `pnpm convex` and the one server share one
  copy, and a program already there is used, whatever its version. The start says how far the
  download got; one that fails says why and what to do (a firewall that holds Node back, or
  `CONVEX_BIN`), and leaves no file a later start would take for the program. Its licence is
  Convex's own, the Functional Source License (FSL-1.1-Apache-2.0), not MIT.
- **The functions** (`convex/`) are pushed to the database when they differ from those it was
  given last (a fingerprint in the data folder, `pushed`): the database's variables (who the
  person is, `SHARE_URL`) in one request, then one `convex deploy`. A start after an update
  takes a second or two longer for it.
- **The data** is one folder (`DATA_DIR`, by default `./data`): the database, its files, and
  the secret its keys are made from. A copy of it, taken while the server is stopped, is a
  backup.
- **Nobody signs in.** It listens on this machine only, and whoever opens it is its one
  person, named by the computer's account (its full name, else the login name:
  `server/person.ts`, given to the database as `DEV_USER_NAME`) until they choose another
  name in Settings, General; an address other machines reach (`HOST`) is refused at the
  start. The gate (`server/gate.ts`) turns away a request whose Host header does not name
  this machine (a page whose name was pointed here, a proxy that passes the world on) and
  keeps another site's page out of the database, which would answer any origin by itself.
- **Agents** connect to `http://localhost:3000/mcp` with a token from Settings, Agents.
- **Variables**, all optional: `PORT` (3000), `HOST` (127.0.0.1), `DATA_DIR`, `CONVEX_BIN`,
  `CONVEX_PORT` and `CONVEX_SITE_PORT` (3210 and 3211, the database's own ports on this
  machine), `ORIGIN` (the app's public address, when a proxy in front does not say it),
  `SHARE_URL` (the service tiles are shared to by link; unset or `off`, none and no Share:
  [sharing.md](sharing.md)).
- **Two builds of one app:** `pnpm build` is for Node, `pnpm build:worker` (`ADAPTER=cloudflare`)
  for a Cloudflare Worker. Server code in `src/` must run in both; `server/` is Node only.
- **Proven on Linux:** a first start on a machine that never had the program (an empty home
  folder): it fetched it, kept the same bytes Convex's tool unpacks from that release, and
  started; the second start fetched nothing and pushed nothing. The browser tests against it
  (`E2E_BASE_URL=http://localhost:3000 E2E_CONVEX_ENV_FILE=data/convex.env pnpm e2e`), an
  agent's write through the one port, and a second start that keeps the data and pushes
  nothing. The Convex CLI does the push; it is always told which database with `--env-file`,
  so it never touches the development one that `.env.local` names.
- **Not built yet:** a password, which listening beyond this machine needs; a Docker image.
  Of the password only the gate's rules are written (`password` in `server/gate.ts`, held by
  `tests/gate.test.ts`: any host, and every request needs a session cookie, except the sign-in
  page, what that page loads and the two doors that carry a token of their own). Nothing runs
  them: `server/start.ts` always starts the gate as `local`, no route answers `/sign-in`, and
  nothing makes the session cookie the gate would ask for, or checks one.
  Settings still shows Members. Not tried:
  macOS and Windows. A newer version on an older data folder was tried once, with the desktop
  package ([desktop.md](desktop.md), Packages). The checksums for macOS, Windows and Linux on
  ARM are taken from the release's list of files; those downloads have never run.
- Convex's backend has its own licence, the Functional Source License (FSL-1.1-Apache-2.0).
  Read it before putting the program into an image that is given to others.
