# Steward Pharmacy

Point of sale and inventory for Steward Pharmacy's branches in Davao City. It runs as a web app
and as an installed Windows app on each branch counter, and counters keep selling while offline.

- The clickable mockup in [`docs/mockup/`](docs/mockup/) is the visual and behavioral spec.
- Decisions and assumptions are recorded in [`docs/decisions.md`](docs/decisions.md).

## Requirements

- Node 22 (exact version in [`.nvmrc`](.nvmrc)). With nvm: `nvm install && nvm use`.
- pnpm 10.34.6. With Corepack: `corepack enable` (it reads `packageManager` in `package.json`),
  or `npm install -g pnpm@10.34.6`.
- Docker, for the local Postgres.

The repo sets `engine-strict`, so installing with another Node major fails on purpose.

## Setup (about five minutes)

```bash
nvm install && nvm use
corepack enable
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web: http://localhost:3000 (opens as the demo admin)
- API health: http://localhost:4000/health

`apps/web/.env.example` turns on `NEXT_PUBLIC_DEV_ROLE_SWITCHER`, which adds two temporary
development tools: "Preview as" in the account menu (switch between the admin and cashier views)
and a fake offline toggle on the sync card. Leave the flag off for production builds.

Both apps validate their environment on start and exit with a list of what is missing or invalid.

## Scripts

Run from the repo root.

| Script                                          | What it does                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                      | Starts the web app and the API in watch mode                                                            |
| `pnpm build`                                    | Static web export to `apps/web/out`, API bundle to `apps/api/dist`                                      |
| `pnpm lint`                                     | ESLint in every workspace                                                                               |
| `pnpm typecheck`                                | TypeScript (strict) in every workspace                                                                  |
| `pnpm test`                                     | Unit tests (Vitest)                                                                                     |
| `pnpm test:e2e`                                 | End-to-end tests (Playwright). First run: `pnpm --filter @steward/web exec playwright install chromium` |
| `pnpm --filter @steward/web test:e2e:fullstack` | Full-stack end-to-end tests: the web build against the real API on a fresh seeded in-memory database    |
| `pnpm format`                                   | Prettier, writing changes                                                                               |
| `pnpm db:up` / `pnpm db:down`                   | Starts or stops the local Postgres 16 container                                                         |
| `pnpm db:migrate`                               | Applies migrations (`-- --pglite <dir>` for a PGlite folder)                                            |
| `pnpm db:seed`                                  | Loads the mockup's demo data into an empty database                                                     |
| `pnpm db:generate`                              | Writes a new migration after a schema change                                                            |

A pre-commit hook (Husky and lint-staged) runs ESLint and Prettier on staged files.

## Layout

```
apps/
  web/        Next.js static app (all screens)
  api/        Hono server: auth, REST and sync endpoints, services
  desktop/    Electron shell (Milestone 11)
packages/
  domain/     Pure TS: money, dates, and later VAT, discounts, FIFO
  db/         Drizzle schema, migrations, seed (Milestone 4)
  data/       DataClient interface, RemoteClient, LocalClient (Milestone 2)
  sync/       Outbox and push/pull protocol types (Milestone 12)
  ui/         Design tokens and components (shadcn, restyled to the mockup)
  config/     Shared tsconfig and ESLint presets
```

Rules that keep the code honest:

- Money is always integer centavos. Pricing, VAT, discount and stock rules live only in
  `packages/domain`.
- Timestamps are stored in UTC and shown and bucketed in Asia/Manila (`packages/domain/src/dates.ts`).
- Screens in `apps/web/src` never call `fetch`, the API client or a database directly. They use
  `@steward/data`. ESLint enforces this.
- What each role may do is decided in one place: `can(role, action)` in
  `packages/domain/src/permissions.ts`.

## Data

Screens read and write through the `DataClient` interface (`packages/data`), using the TanStack
Query hooks in `apps/web/src/data/hooks.ts`. There are three implementations:

- `RemoteClient`: the API, on the web (default).
- `LocalClient`: the counter's own database, inside the desktop app (picked automatically).
- `FakeDataClient`: in-memory demo data with the same rules and permission checks, used by the UI
  tests and with `NEXT_PUBLIC_DATA_SOURCE=fake`.

Demo accounts: `admin` / `admin` (super admin) and `cashier1` / `pos` (cashier at NCCC Market).

## Web content security policy

The static web build writes a per-page CSP to `apps/web/dist/web-csp.caddy`. Publish it
with the matching `apps/web/out` export from the same build. Import it after Caddy rewrites
the request to the exported file so the header uses that page's SHA-256 hashes. For a site
with the export at `/srv/steward/web` and the generated include beside it, put this in the
site block alongside the API proxy:

```caddyfile
root * /srv/steward/web
handle {
    route {
        try_files {path}/index.html {path} =404
        import /srv/steward/web-csp.caddy
        file_server
    }
}
handle_errors 404 {
    route {
        rewrite * /404.html
        import /srv/steward/web-csp.caddy
        file_server
    }
}
```

Use `NEXT_PUBLIC_API_URL=/api` for a same-origin API. A full API URL adds only that origin to
`connect-src`. The Playwright web suites serve the same generated policies, including for
the static 404.

## Desktop app

`apps/desktop` is the Windows counter app: Electron loading the same static web build, with PGlite
in the main process and the API's own service layer running against it, so offline sales follow
the server's rules exactly.

```bash
pnpm --filter @steward/web build       # the UI the app loads
pnpm --filter @steward/desktop dev     # build the main process and start Electron
pnpm --filter @steward/desktop test:e2e:desktop   # drive the real app with Playwright
pnpm --filter @steward/desktop package --win      # NSIS installer in apps/desktop/release (on Windows)
```

On first launch, the app asks for the server address and a one-time code. An admin creates the
code in Settings → Devices; it expires after 15 minutes. The app then downloads its branch's data.
After that, staff sign in with their usual username and password, even with no internet.

## Design system

The mockup in `docs/mockup` is the visual spec. Tokens live in
[`packages/ui/src/styles/globals.css`](packages/ui/src/styles/globals.css) as CSS variables with
Tailwind theme mappings (`bg-brand`, `text-muted-foreground`, `bg-success-soft` and so on). Light is
the default and dark applies under `<html data-theme="dark">`. Import components from
`@steward/ui/components/<name>`, for example `@steward/ui/components/button`.

- Brand orange is only for the logo, the active nav icon, chart series, the Charge button and
  urgent or expiring badges.
- Use `num` (tabular numbers) on every amount, count, time and date. Use `code` (Geist Mono) only
  for SKUs, batch, receipt numbers, usernames and the receipt body.
- Copy is sentence case, with no em dashes and no all-caps labels.

## CI

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs install, format check,
lint, typecheck, unit tests and build on every push to `main` and on pull requests. A second job
runs the Playwright suites: UI on demo data, full stack against the real API, and the Electron app.
A third job builds the Windows installer as an artifact. End-to-end tests fail on any console
error.
