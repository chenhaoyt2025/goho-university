# GOHO PARTY API · TEST infrastructure

This Worker project lives separately from the static site. Its configured name is `goho-party-api`; it has no custom domain and does not change Pages, `goho.party`, DNS, or routes. The deployed entrypoint provides `/health`, a TEST-secret-protected infrastructure probe, and a single public global chat room over WebSocket. The existing community API source is not the deployed entrypoint.

## TEST resources

| Resource | Name / binding | State |
| --- | --- | --- |
| Worker | `goho-party-api` | Existing Worker found in the authorized account |
| D1 | `goho-party-test-db` / `DB` | Created in APAC; ID `dd4cdb70-4837-4164-82e8-2c94bca13b07`; infrastructure probe migration applied and remote CLI write/read/delete verified |
| R2 | `goho-party-test-assets` / `ASSETS` | Created; Standard class; currently empty after remote probe cleanup |
| SQLite Durable Object | `RoomHub` / `ROOMS` | SQLite-backed `new_sqlite_classes` migration `v1` deployed; also hosts the public chat WebSocket |

The existing Worker is deployed at `https://goho-party-api.noisehoho.workers.dev` (version `2d33bdfc-6b48-4b5e-b384-d1a262f4e659`). The secret `GOHO_TEST_SECRET` protects infrastructure writes; never put its value in source or documentation.

Do not use `--env test`: the configured Worker name is the existing `goho-party-api`. The TEST boundary is `GOHO_ENV=TEST` and the named TEST resources. No production database or custom domain is configured here.

## Local verification

- `npm run test:infra` runs isolated Worker-runtime checks against local D1, R2 and SQLite Durable Object emulators.
- `npm run typecheck` checks TypeScript.
- `npm run db:migrate:remote` applies only `infra_migrations/` to the named TEST D1.
- `POST /__test/infrastructure` requires the `X-GOHO-Test-Secret` header and `GOHO_ENV=TEST`; it writes, reads and removes a unique D1 row and R2 object, then increments and rereads a fixed test-room counter.

Remote infrastructure verification: `/health` returned HTTP 200 with D1, R2, and Durable Objects all `ok`; the protected infrastructure probe returned HTTP 200 twice, with the SQLite RoomHub count persisting from 0→1→2. Each run wrote/read/deleted its temporary D1 row and R2 object. An unauthenticated probe returned HTTP 403. Local isolated tests (3) and TypeScript checks passed. R2 is enabled; Cloudflare displayed $0 current billable usage after setup. Usage beyond its free monthly limits can be billed to the account payment method.

## Basic chat

- Frontend: `../chat.js` renders the public lobby, reconnects automatically, and safely inserts messages as text.
- WebSocket: `GET /api/chat/ws`; one global `goho-party-global-chat` Durable Object broadcasts messages and sends the last 50 on connect.
- D1: `public_chat_messages` stores message history. Server assigns a temporary Guest nickname per connection; no account login is required. Message text is limited to 300 characters with a per-connection send interval.
- Allowed browser origins are `https://goho.party`, `https://www.goho.party`, `https://goho-university.pages.dev`, and local port 4173.
- The public chat remains on the existing API route. The Cat Clash preview was uploaded to the Pages preview branch `cat-clash-prototype`; production Pages was not changed and no Git push was performed.

## Cat Clash · feature branch

- Feature branch: `codex/game-cat-clash`; these game changes are not deployed yet.
- Worker entry remains `src/infra.ts`; the existing `RoomHub` binding and chat route are preserved.
- The new public room is `cat-clash-main`, backed by the SQLite Durable Object class `CatClashRoom` and `CAT_CLASH` binding. Wrangler migration `v2` adds only that new class.
- WebSocket endpoint: `/api/games/cat-clash/ws`; the front end uses the existing `workers.dev` URL until an API custom domain is configured.
- Cat Clash accepts `goho.party`, `www.goho.party`, the Pages preview origin `cat-clash-prototype.goho-university.pages.dev`, and local port 4173. The existing chat origin allowlist is unchanged.
- Server accepts directional input and jump requests only. Movement, acceleration, gravity, collision, falling, scoring, respawn, the 10-player cap and FIFO promotion are server-owned.
- While players are active, the room uses a 30 Hz in-memory simulation timer and saves a recovery snapshot twice per second. Cloudflare documents that scheduled timers prevent Durable Object hibernation; the room stops its timer when no player occupies a slot. Expect active-duration usage while a match is running. Disconnected slots are retained for 20 seconds using a Durable Object alarm.
- The client resumes using an opaque random token held in local storage. The server prevents concurrent sockets for the same token. This is a temporary game identity, not an authenticated GOHO account.
