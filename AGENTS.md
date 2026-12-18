# Chain Reaction — Agent Guide

Working title: **Exquisite Chain**. Ship name: **Chain Reaction**.

## Source of truth

Read these before changing game behavior or UI:

1. `Exquisite_Chain_Tech_Spec_v0.2.md` — current technical spec (rules, data model, event contract, build plan, Definitions of Done). `Exquisite_Chain_Tech_Spec.md` (v0.1) supplies unchanged background.
2. Figma file `nTUjLnYu80vcNNtxW5epdF` (38 screens × Desktop / Tablet / Phone). Visual and copy details come from Figma, pulled live through the Figma MCP tools — never from stale exports or memory.
3. `PROGRESS.md` — current phase, completed work units and next step.
4. `PROBLEMS.md` — open defects / gaps, worked in listed order.

When Figma and the spec disagree: Figma wins for visual/copy details; the spec wins for game logic, data model and event contract. Record unclear conflicts in `PROBLEMS.md` and ask rather than guessing.

## Locked product decisions

- **Flag 1:** a player's own ineligible pages/entries are **hidden everywhere** in the ballot. `voting:open` is built per recipient and contains only eligible candidates. The server re-validates every ballot.
- **Reveal → voting:** when the chain ends, the server sends all `reveal:page` events and `voting:open` together with one deadline. Room phase becomes `voting`; clients land on Reveal and "Go to voting" is local navigation.
- **Flag 2:** permanent disconnect policy = auto-pass forever (blank entry with `autoPassed: true`).
- **Flag 3:** host migration = on host disconnect/leave, `hostPlayerId` moves to the lowest-seat connected player and `room:state` is rebroadcast.
- Turn-count asymmetry (odd tables end on a guess, even tables on a drawing) is intentional. Do not "fix" it.

## Session & room lifetime

- No persistent identity/accounts. Nothing survives past a single room's lifetime. There is no "user", only "whoever currently holds a session token for this room."
- `room:create` generates a short, human-shareable room code (e.g. `FOXB12`). `room:create` / `room:join` mint a high-entropy server-generated `sessionToken` (UUID v4 or equivalent) per player, returned once in the create/join response. The room code is the sharing mechanism; the session token is the seat-identity mechanism (never shown to other players, used only by `player:reconnect`).
- Session tokens are not passwords/usernames. Losing a token (cleared storage / different device) means the seat cannot be reclaimed; the player may only rejoin as a new player if a seat is open, otherwise `room:join` is rejected per existing reasons.
- Client persists only `{ code, playerId, sessionToken }` in `localStorage`, keyed by room code (so multiple room tabs don't clobber each other). No display-name history, past-game records, or device fingerprinting.
- Server-side room/player/session state lives in Redis, keyed by room code, with TTL (no manual cleanup). Active rooms (`lobby` → `scoring`) use a rolling 2-hour TTL refreshed on every room event (join, submit, vote, reconnect, ready, etc.). After `scoring` completes, replace the rolling TTL with a fixed 30-minute grace window (enough to view leaderboard / screenshot / host "Play again"), then expire the room.
- "Play again" (same room code, new round) resets phase to `lobby` and restarts the rolling TTL. It does not mint new session tokens for still-connected players; tokens are reissued only on a fresh join.
- No durable Postgres persistence for MVP. If replay/export is added later, store completed page chains independently of room/session lifetime (not player identity).
- Deliberately out of scope: login/email/OAuth/cross-game identity, cross-game history/leaderboards, cross-device seat recovery.

## Architecture

npm workspaces, strict TypeScript.

- `packages/shared-types` — data model, constants, event contract, Zod schemas. Build before server/client.
- `apps/server` — Node HTTP + Socket.IO authoritative game server. Pure domain functions, room store interface (in-memory + Redis adapters), deadline timers.
- `apps/client` — React + Vite. CSS Modules over design tokens; Socket.IO client; strings live in one strings module.

Keep server code layered:

- `domain/` pure rules (routing, scoring, candidate filtering, projections) — no I/O.
- `game/` room state machine, timer scheduler, service.
- `store/` persistence adapters.
- `net/` Socket.IO wiring and validation only.

Never emit an authoritative `Room` or `Page` object directly. Build per-recipient projections in `domain/projections.ts` so folded history, ballots and tokens cannot leak.

## Commands

```bash
npm run build            # build shared-types, server, client
npm run typecheck        # typecheck all workspaces
npm run test             # run all tests
npm run test:server      # server unit/integration tests
npm run dev              # run server + client in dev
npm run harness          # scripted raw-socket full-game harness
```

Environment: Node 24 is installed here. Redis is optional locally; without `REDIS_URL` the server uses the in-memory store. Production/runtime is designed around Redis.

## Conventions

- Shared constants (timers, limits, enum values) live in `packages/shared-types`; do not duplicate magic numbers.
- Runtime-validate every client payload with Zod on the server.
- All user-facing copy belongs in `apps/client/src/content/strings.ts` (including labels and generated counts). Initial brand copy matches Figma ("Exquisite Chain"); the rename to "Chain Reaction" is a late, single-file pass.
- No hardcoded hex colors in components; use CSS custom properties from `apps/client/src/styles/tokens.css`.
- Before writing a designed screen, pull `get_design_context` and the screenshot for all three breakpoints; download assets via Figma MCP.
- After UI changes use the `agent-browser` skill to inspect the running app at Desktop / Tablet / Phone widths.
- Update `PROGRESS.md` after each work unit and `PROBLEMS.md` whenever an issue is found or resolved.

## Build order (do not skip gates)

- Phase 0: shared contract + bare room create/join. **Gate:** two tabs share a room state.
- Design foundation: real tokens from Figma layer audit, strings, primitives.
- Phase 1: full backend state machine + tests/harness. **Gate:** scripted 4-player game through scoring with forced timeout and tie.
- Phase 2: screens in the spec's order, all three breakpoints. **Gate:** per-screen responsive/state checks.
- Phase 3: real event wiring, reconnect, full-game playtests. **Gate:** Phase 3 DoD in the spec.
- Phase 4: hardening, deployment, rename (last), backlog.

## Known environment limitations

See `PROBLEMS.md`. Currently Redis/Docker are not installed on this machine, so Redis is implemented behind the store interface but verified only in memory until an instance is available.
