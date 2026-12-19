# Progress

> Live tracker. Update after every work unit. A phase is not "done" until its Definition of Done in the tech spec passes.

## Current position

- **Phase:** Phase 4 (post-MVP / deploy verification)
- **Next action:** Post-MVP backlog (reconnection polish, accessibility pass, analytics hooks, content moderation, PWA/offline, export/share, etc.). Remaining: verify Docker/Redis deploy in a real environment; hardening nice-to-haves (IP/connection limits, abuse metrics).

## Phase 0 — Foundations ✅

- [x] Workspace scaffold (`apps/client`, `apps/server`, `packages/shared-types`)
- [x] Shared data model, constants and event contract (Zod schemas, typed Socket.IO event maps, acks)
- [x] Bare Socket.IO create/join + `room:state` broadcast + diagnostic client
- [x] **DoD verified:** two browser tabs created/joined room `VVFPQL`, both saw both players; reload resumed the seat via `localStorage`; ready toggle broadcast. Verified with agent-browser on 2026-12-18.

### Contract additions locked in Phase 0

- Typed `Ack<T>` envelopes with `SessionGrant` credentials (`playerId`, `sessionToken`) returned once on create/join; token is stored hashed server-side and never broadcast.
- Extra commands: `room:leave`, `room:restart` (host Play again). Extra events: `room:left`, `room:closed`, `session:replaced`, `turn:submitted`, `voting:submitted`, `turn:auto_passed`.
- Progress counters in `room:state.progress` (`submittedCount`, `ballotsReceived`).
- Flag 1: `voting:open` is built per recipient; `categories` contains only eligible candidates. Server re-validates every ballot.
- Reconnect replays: pending assignment or current-step receipt during writing/chain; reveal pages + `voting:open` + voting status during voting; `scoring:result` during scoring.
- Session/room lifetime (AGENTS.md): only `{ code, playerId, sessionToken }` persisted in `localStorage` keyed by room code; rolling 2h TTL refreshed on room events; fixed 30-minute grace window once scoring completes; Play again returns to lobby, restarts rolling TTL, and keeps codes/tokens.
- Voting timer defaults to 120s (`VOTING_DURATION_SECONDS`).

## Design foundation

- [x] Figma layer audit → real tokens file (`docs/design-tokens.md`; no Variables/Styles exist in the file)
- [x] Fonts, base styles, breakpoint primitives (`apps/client/src/styles/*`, fontsource imports)
- [x] Strings module (designed copy + UI labels) (`apps/client/src/content/strings.ts`)
- [x] Screen → node manifest (`docs/screens.md`, 38 screens × 3 breakpoints)

## Phase 1 — Backend state machine ✅ (logic + tests complete)

- [x] Room lifecycle, ready, host, start rules, host migration
- [x] Turn routing + folding projections (`domain/routing.ts`, `domain/projections.ts`)
- [x] Deadlines, 10s warning, auto-pass receipts, restart scheduler recovery
- [x] Join rejection reasons (`invalid_code`, `room_full`, `already_started`)
- [x] Voting (Flag 1) + scoring + shared ranks (`domain/voting.ts`, `domain/scoring.ts`)
- [x] In-memory + Redis store adapters behind `RoomStore`; rolling/grace TTL
- [x] Tests: 29 passing (routing N=4/5/6, scoring/ties, Flag 1, integration, reconnect, lifetime)
- [x] Raw-socket harness: 4-player full game, forced timeout, forced tie, shared ranks, payload assertions
- [x] **DoD:** `npm run harness` passes end-to-end (verified 2026-12-18).

## Phase 2 — Client screens

- [x] Design foundation complete
- [x] 01 Cover (code + desktop smoke)
- [x] 02 Create room (+ 19 validation) (code + desktop smoke)
- [x] 03 Join room (+ 20–22) (code + desktop smoke; prefill/code validation)
- [x] 04 Lobby (+ 13–18) (code + desktop smoke; ready/start/copy-link/menu/leave modal)
- [x] 05 Write (+ 25) (code + desktop smoke)
- [x] 06 Draw (+ 26–29) (code + desktop smoke; canvas/vector strokes, undo/redo/clear, brush/ink)
- [x] 07 Interpret (+ 30 warning state) (code; warning UI wired to server 10s event)
- [x] 08 Turn submitted (+ 31) (code + desktop smoke; auto-pass receipt dwell handled client-side)
- [x] 09 Reveal (+ 32) (code + desktop smoke; page picker/prev-next)
- [x] 10 Secret ballot (+ 33–37) (code + desktop smoke; per-recipient candidates, own-page disabled row, sealed view)
- [x] 11 Leaderboard (+ 38) (code + desktop smoke; host play again / back to reveal)
- [x] 12 How to play (code route/screen)
- [x] 13 Reconnecting / reconnect failed (23, 24) (code; overlays for joining/reconnecting/failed/replaced)

## Phase 3 — Integration

- [x] Real event wiring end-to-end (Socket.IO client + room reducer/hook)
- [x] Reconnect/resume with persisted session token (code; manual reconnect overlays)
- [x] Full-game playtests at 4 / 5 / 6 players (desktop smoke: 4-player all-browser; 5-player all-browser lobby + host-driven full flow with 4 socket seats; 6-player host-driven full flow with 5 socket seats; both reached leaderboard; 6-player confirmed even-table ends on drawing)
- [x] Reconnect-mid-turn / manual resume checks (reload mid-writing resumed same seat/assignment; invalid-token case showed "Couldn't reconnect" overlay with retry/return actions)
- [x] Privacy verification via network inspection (socket-level observer: no sessionToken in broadcast events; no token/hash in room:state; turn:assignment previousEntry only {step,type,content}; voting:open per-recipient with no identity fields; 4p candidate counts 3/6/3/3 match Flag 1)
- [x] Responsive breakpoint QA (Tablet/Phone) — smoke pass captured at 768x1024 and 390x844 for cover/create/join/how-to-play/lobby/write/turn-receipt/draw/interpret/reveal/ballot/leaderboard + room menu. Targeted state checks captured on phone: create/join validation errors (empty/invalid/full/started), copy-code toast, leave-room modal, waiting-for-players/host lobby states, 10s warning, auto-pass receipt, reconnect-failed overlay.
- [x] **DoD:** Phase 3 — full game playable end-to-end (4/5/6), reconnect/resume smoke passed, no leaked hidden information in socket inspection. Residual: full 38-screen × state visual QA not exhaustively screenshot-diffed.

## Phase 4 — Polish, hardening, rename

- [x] Hardening pass (baseline): Zod-strict payload validation on all client events; drawing/text/points/name limits enforced; Socket.IO `maxHttpBufferSize=1_000_000`; per-socket rate limits (20/60s auth events, 120/60s gameplay events) with `rate_limited` error; disconnect cleanup; scheduler recovery on start (`startScheduler()` re-schedules from store).
- [~] Deployment setup (Node + WebSocket host, Redis) — Dockerfile, .dockerignore, docker-compose (redis + server), README deploy notes added; not runtime-verified in this environment (no Docker/Redis installed).
- [x] "Chain Reaction" rename pass (strings + metadata only) — updated `apps/client/src/content/strings.ts` (brand name/imprint/mark), `apps/client/index.html` title, `README.md`, root `package.json` description. Package/import identifiers and storage key intentionally left as `exquisite-chain` to avoid code churn.
- [ ] Post-MVP backlog

## Log

- 2026-12-18 — Discovery complete: v0.2 spec read; Figma file mapped (38 × 3 = 114 frames); confirmed no Figma variables/styles, no Code Connect mappings; Flag 1 and reveal→voting handoff decided; initial plan agreed.
- 2026-12-18 — Git repository initialized; AGENTS.md, README.md, PROGRESS.md, PROBLEMS.md created.
- 2026-12-18 — Phase 0 scaffold: shared-types contract, server create/join, client diagnostic page; typecheck/build green.
- 2026-12-18 — Phase 0 gate verified in two agent-browser sessions (create/join room, shared `room:state`, reload resume).
- 2026-12-18 — Phase 1 backend: routing, projections, voting/scoring, timers, gateway, memory+Redis stores, lifecycle. 29 vitest tests + raw-socket harness pass (4-player game with forced timeout, forced tie, hidden own entries).
- 2026-12-18 — Session/room lifetime rules implemented: rolling 2h TTL, fixed 30-minute post-scoring grace window, Play again preserves code/tokens and restarts TTL; lifetime tests added.
- 2026-12-18 — Design foundation + Phase 2/3 client: tokens/strings/screen manifest, router + screens (cover/create/join/lobby/write/draw/interpret/receipt/reveal/ballot/leaderboard/how-to-play/reconnect overlays), room session reducer/hook, drawing canvas, real Socket.IO wiring. Client typecheck/build pass.
- 2026-12-18 — Verification: `npm run test:server` (29 pass) and `npm run harness` pass after client wiring. Agent-browser desktop smoke (4 players, bots for 3 seats) exercised create→lobby→ready/start→write/draw/interpret/draw→reveal→ballot→leaderboard→back-to-reveal→play-again. Fixed late submit-ack clobbering next assignment (client-side guard + no duplicate ack dispatch). Full Tablet/Phone visual QA and 5/6-player playtests still pending.
- 2026-12-18 — Phase 3 playtests: 5-player and 6-player full-game desktop smokes completed (host in browser, remaining seats via socket.io bots). Both reached reveal → ballot → leaderboard; 6-player confirmed even-table ends on drawing. TTL constants/config already aligned to 2h rolling / 30m grace policy; `npm run typecheck`, `npm run test:server` (29 pass), and `npm run harness` all green.
- 2026-12-18 — Phase 3 QA: reconnect/resume smoke passed (reload mid-writing resumed same seat/assignment; invalid-token showed reconnect-failed overlay). Socket-level privacy inspection passed (no sessionToken leak, no history leak beyond previousEntry, voting:open per-recipient/no identity fields, Flag 1 counts correct). Tablet/Phone smoke screenshots captured (cover/create/lobby); full responsive QA still pending.
- 2026-12-18 — UI tweak: removed redundant room-code eyebrow (`ROOM / CODE`) from the room menu (`RoomScreen` + `strings.roomMenu`), per request. Responsive smoke expanded (phone/tablet) across join/how-to-play/write/receipt/draw/interpret/reveal/ballot/leaderboard/menu; full state-matrix QA still pending.
- 2026-12-18 — Phase 3 QA completed (smoke-level): targeted phone checks for create/join validation states, copy-code toast, leave modal, guest/host lobby waiting states, 10s warning, auto-pass receipt, reconnect-failed overlay. Phase 3 DoD marked satisfied with residual visual-QA caveat.
- 2026-12-18 — Phase 4 hardening (baseline): added Socket.IO `maxHttpBufferSize`, per-socket rate limiting (`rate_limited`), and disconnect limiter cleanup; confirmed schema/input bounds and scheduler recovery. Build/tests/harness green.
- 2026-12-18 — Deployment setup (unverified locally): added `Dockerfile`, `.dockerignore`, server service in `docker-compose.yml`, and README deployment notes. Docker/Redis runtime verification blocked by environment.
- 2026-12-18 — "Chain Reaction" rename pass (strings/metadata only): brand strings/title/README/root description updated; package/import/storage identifiers kept as `exquisite-chain` intentionally.
- 2026-12-19 — Voting behavior change: all participants must have votes recorded; disconnected/departed players get auto-pass ballots (first eligible candidate per category). Changed `countCompletedBallots`, `allEligibleVotersComplete`, `votingStatusForSeat` to use `votingParticipantSeats` (all seats) instead of `eligibleVoterSeats` (non-left only). Added `autoPassBallotsForSeat` and `autoPassVotesForSeatLocked` invoked on `disconnect`, `leaveRoom`, and `startVotingLocked` during voting phase. typecheck, 29 tests, and harness all pass.
- 2026-12-18 - Figma redesign pass (file nTUjLnYu80vcNNtxW5epdF): replaced client tokens/fonts/chrome and rewrote Cover/Create/Join/Lobby/Turn/Receipt/Reveal/Ballot/Leaderboard/HowTo/Room menu + confirm modals to match redesigned paper/ink UI. Turn draw toolbar now uses short labels only on phone (<=600px) to match Figma tablet/desktop. Typecheck/build/tests(29)/harness pass; agent-browser smoke verified cover/create/join/how-to/lobby/room-menu/leave modal at desktop+phone widths against running app.
