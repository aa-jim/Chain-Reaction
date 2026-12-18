# Exquisite Chain (ship name: Chain Reaction)

*Browser-based party game — Technical Specification & Build Plan*
**Version 0.2** · Updated from UI/UX design handoff (38 screens × 3 breakpoints) · Written for execution by AI coding agents

> **Naming note:** The product will ship as "Chain Reaction." The UI design files, string constants, and all screenshots referenced in this document still say "Exquisite Chain" — that rename has not been applied to assets yet. Section 10 tracks this as an open task. Agents implementing UI copy should pull strings from a single `strings.ts`/i18n file, not hardcode "Exquisite Chain," so the rename is a one-file change later.

---

## 0. Changelog from v0.1

This version resolves several items that v0.1 left as open questions, based on direct inspection of the delivered UI design. Each resolution is marked **[RESOLVED FROM UI]**. Items the UI *raised* but did not resolve are marked **[FLAG]** and listed in Section 10. Nothing in Sections 1–8 of v0.1 is overturned; this version adds precision on top of it.

| # | Topic | v0.1 status | v0.2 status |
|---|---|---|---|
| 1 | Reveal phase pacing | Open decision | **[RESOLVED FROM UI]** Free-browse, not paced (§3.6, §5.1) |
| 2 | Self-vote UI treatment | Open decision | **[FLAG]** UI shows two different patterns — needs a single decision (§5.1, §10) |
| 3 | Brush size control | "size" unspecified | **[RESOLVED FROM UI]** 4 fixed steps: 2/4/8/14px (§3.7) |
| 4 | Brush color control | Implied free picker | **[RESOLVED FROM UI]** 5 fixed named colors, not a color wheel (§3.7) |
| 5 | Permanent disconnect policy | Open decision | **[FLAG]** Still open — UI only covers voluntary leave (§10) |
| 6 | Host migration | Not discussed | **[FLAG]** No screen covers it; needs a decision (§10) |
| 7 | Room/player capacity UI states | Not discussed | **[RESOLVED FROM UI]** Explicit states for full room, in-progress room, invalid code (§4.3, §5.1) |
| 8 | Reconnect UX | "resume" mentioned | **[RESOLVED FROM UI]** Explicit reconnecting / reconnect-failed states with retry (§3.8, §5.1) |
| 9 | Replay / play-again flow | "game-over / play-again" | **[RESOLVED FROM UI]** Non-host sees "Waiting for host"; only host can restart with same code (§5.1) |

---

## 1. Game Overview

*(Unchanged from v0.1 — retained for context.)*

A remote, browser-based party game for 4–6 players combining the telephone game with Pictionary/Telestrations-style alternating sentence/drawing chains. Each player starts a page with a sentence; pages are passed around the circle, alternating drawing and interpretation, until each page returns to its original owner. Players then vote anonymously on several "funniest" categories, and points are tallied.

### 1.1 Core Loop

- **Lobby**: players join a room via room code, game host starts when all players are ready.
- **Writing phase**: every player writes an opening sentence on their own page.
- **Chain phase**: pages rotate player-to-player (always to the next seat), alternating draw → interpret, for exactly N steps (N = player count), until each page returns to its owner. Only the most recent entry is ever visible to the active player — everything before it is "folded."
- **Reveal phase**: each page is unfolded in full chain order and shown to all players. **[RESOLVED FROM UI: free-browse — see §3.6]**
- **Voting phase**: secret ballots for four award categories (below).
- **Scoring phase**: tally, apply tie rule, display leaderboard.

### 1.2 Scoring

| Achievement | Who receives points | Points |
|---|---|---|
| Funniest complete page | Original sentence writer | +2 |
| Funniest drawing | Artist | +1 |
| Funniest interpretation | Sentence writer (of that interpretation) | +1 |
| Most unexpected transformation | Original sentence writer | +1 |

- Nobody can vote for their own contribution (per-entry authorship check).
- Page owners cannot vote on their own complete page (for "funniest complete page" and "transformation" categories).
- Voting is secret — no partial results shown until all ballots are in.
- Ties: every tied winner receives full points (no splitting).
- A single player can win multiple categories, including on multiple pages.

The UI confirms this rule set exactly, including the tie-handling display: the Leaderboard screen shows shared ranks as `=02`, `=04` etc. and an explicit line reading "Tied winners each receive the full points." Treat that string as the canonical microcopy for this rule.

### 1.3 Turn-Count Math (confirmed design decision — do not revisit)

Each page takes exactly N steps to return to its owner, where step 1 is always the sentence and steps alternate Draw/Write thereafter. For even N the chain ends on a Drawing; for odd N it ends on a Written interpretation. **This asymmetry is accepted by design (Option 1)** — no padding or special-casing is added for odd player counts. This must NOT be "fixed" in a future iteration without revisiting this decision deliberately.

The UI's "How to play" screen states this to players directly ("Even tables end on a drawing; odd tables end on a guess"), confirming the product decision is to *teach* the asymmetry as a rule of the game rather than hide or patch it. Any agent tempted to "fix" the odd/even asymmetry during implementation should treat the rules-screen copy as a hard constraint, not just the backend logic comment.

---

## 2. Functional Requirements

### 2.1 Must-have (MVP)

- Room creation with shareable room code, 4–6 player cap.
- Player join with display name; reconnect to same room/player slot if dropped.
- Synchronized turn phases across all pages simultaneously (lockstep rounds).
- 60-second timer per step, auto-submits/auto-passes on expiry (submits blank/placeholder if nothing entered).
- Canvas drawing tool: freehand brush, **fixed brush-size picker (2/4/8/14px)**, **fixed 5-color named palette (Ink/Tomato/Leaf/Ochre/Chalk)**, undo/redo, clear canvas with confirmation. **[RESOLVED FROM UI — see §3.7; this replaces the free-picker assumption implied by v0.1's "color picker" wording]**
- Fold mechanic: a player only ever sees the immediately preceding entry, never earlier history.
- Full chain reveal view after all pages complete their cycle, **browsable by any player in any order (free-browse, not paced/synchronized)**. **[RESOLVED FROM UI — see §3.6]**
- Secret voting UI per category, with self-vote prevention enforced server-side (not just hidden in UI). **[FLAG: UI shows two different client patterns for "prevention" — see §5.1 and §10, item 1]**
- Score tally + leaderboard screen, tie handling, with explicit shared-rank display (`=02`, `=04`, …).
- Basic room lifecycle: host start, disconnect handling, game-over / play-again (**host-only restart; non-host sees a disabled "Waiting for host" state — see §5.1**).
- **Reconnect flow with explicit UI states**: "Finding your seat… / Reconnecting…" and a distinct "Couldn't reconnect" failure state with retry + "Return to cover" fallback. **[RESOLVED FROM UI — see §3.8]**
- **Room-state guard rails on join**: invalid/malformed code, room full (6/6), and room already in progress each get their own inline validation message on the Join screen, not a generic error. **[RESOLVED FROM UI — see §4.3]**

### 2.2 Nice-to-have (post-MVP)

- Spectator mode.
- Persistent accounts / history of past games.
- Custom timer length, custom categories, custom player count beyond 4–6.
- Replay/export of a completed page chain as an image or GIF.
- Mobile-optimized canvas input (pressure/palm rejection).

### 2.3 Non-functional requirements

- Must run over the public internet with no local network requirement.
- Real-time sync latency tolerance: under ~1s for phase transitions is sufficient (not a twitch game).
- Reconnect/resume support: a refresh or brief disconnect should not eliminate a player or corrupt the page state.
- No account system required for MVP — session/room-based identity is sufficient.
- Must prevent a player from seeing folded (prior) content via devtools/network inspection — enforce folding server-side, not just client-side hiding.
- **New:** must prevent a player from inspecting network traffic to recover *their own excluded ballot candidates* (see §10, item 1 — if the "hidden" pattern is adopted, the excluded entries must not be present in the `voting:open` payload at all for that player; if the "disabled" pattern is adopted instead, the entry's content may be sent but the client must be unable to construct a valid ballot targeting it, and the server must independently re-validate and reject it).

---

## 3. Architecture

### 3.1 High-level shape

*(Unchanged from v0.1.)*

Client-server with a real-time channel. The server is authoritative for all game state (whose turn it is, what each player is allowed to see, timers, votes, scores). The client is a thin renderer + input layer — this matters specifically because of the folding rule: a client that locally holds the full page history could leak it via devtools, so the server must only ever send each client the single entry it's currently allowed to see.

| Layer | Responsibility |
|---|---|
| Client (browser) | UI/UX, canvas capture, rendering current-step content only, submitting entries/votes |
| Realtime transport | WebSocket connection per player; broadcasts phase changes, timer ticks, turn routing |
| Game server | Authoritative state machine: rooms, turn order, folding enforcement, timers, vote tallying, scoring |
| Persistence | Room/page/vote state; survives server restart and player reconnects |

### 3.2 Suggested stack

*(Unchanged from v0.1.)*

| Concern | Recommendation | Why |
|---|---|---|
| Frontend framework | React + Vite | Fast dev loop, component model fits lobby/canvas/vote/reveal screens |
| Drawing canvas | HTML5 Canvas API, custom thin wrapper (brush/color/size/undo stack) | Full control over stroke capture format for replay/export later; avoids heavy library lock-in |
| Realtime transport | Socket.IO (or raw WebSocket + small reconnect lib) | Built-in reconnect/room support, broad hosting compatibility |
| Game server | Node.js (TypeScript), single authoritative process per shard | Shares types with client if desired; simplest mental model for a turn-based lockstep state machine |
| State storage | Redis (ephemeral room state + timers) + Postgres (durable game history, optional for MVP) | Redis fits short-lived room lifecycles and pub/sub for scaling across server instances; Postgres only needed if you want persistence beyond a single game |
| Hosting | Any Node-friendly host with WebSocket support (Fly.io, Render, Railway, or a VPS) | Avoid pure serverless (Lambda/Vercel functions) for the game server — WebSockets need long-lived processes |

### 3.3 Data model

Mostly unchanged from v0.1; additions from the UI are called out inline.

**Room**
```
Room {
  code: string          // short joinable code, e.g. "FOXB12"
  phase: "lobby" | "writing" | "chain" | "reveal" | "voting" | "scoring"
  players: Player[]     // 4-6
  stepIndex: number      // current global step, 0-based
  pages: Page[]          // one per player
  hostPlayerId: string   // NEW: explicit host pointer, required for the "Waiting for host" /
                         // "Start another round" gating seen on Lobby and Leaderboard screens
  createdAt, updatedAt
}
```

**Player**
```
Player {
  id: string
  name: string
  seat: number           // turn order position, 0..N-1
  connected: boolean
  ready: boolean          // NEW: lobby "READY"/"NOT READY" toggle state shown in UI
  score: number
}
```

**Page**
```
Page {
  id: string
  ownerSeat: number
  entries: Entry[]        // append-only, full history (server-only visibility)
  currentHolderSeat: number
}

Entry {
  step: number             // 0 = sentence, then alternating
  type: "sentence" | "drawing" | "interpretation"
  authorSeat: number
  content: string | DrawingPayload   // text, or serialized strokes
  submittedAt
  autoPassed: boolean      // NEW: UI distinguishes "folded and sent" (manual) from
                           // "a blank page was passed" / "auto-passed" (timeout) —
                           // the leaderboard/reveal does not need to show this distinction
                           // to other players, but the owning player's own "Turn submitted"
                           // screen does, so the flag must survive to that client.
}
```

**DrawingPayload (serialized canvas)**
```
DrawingPayload {
  strokes: Stroke[]
  // Stroke: { color: "ink"|"tomato"|"leaf"|"ochre"|"chalk", width: 2|4|8|14, points: [{x,y,t}, ...] }
  // RESOLVED FROM UI: color and width are closed enums, not arbitrary values —
  // see §3.7. Store as vector strokes, not raster, so size stays small
  // and reveal/export can re-render crisply at any size.
}
```

**Vote & Score**

```
Ballot {
  voterSeat: number
  category: "funniest_page" | "funniest_drawing" | "funniest_interpretation" | "unexpected_transformation"
  targetPageId: string
  targetEntryStep?: number   // for drawing/interpretation categories
}

ScoreEvent {
  playerSeat: number
  category: string
  points: number
  pageId: string
}
```

### 3.4 Turn routing & folding enforcement

*(Unchanged from v0.1.)*

- Server computes, for each step, which seat holds which page (rotation: holder of page P at step k = `(ownerSeat + k) mod N`).
- At each step transition, server pushes to each connected client ONLY: the page id they now hold, the single most recent entry on it (type + content), and the step type they must produce (sentence/drawing/interpretation).
- Server never sends earlier entries to a holder mid-chain — full `entries[]` history is only ever sent in the reveal phase, after chain completion, to all players at once.
- Timer is server-driven (authoritative countdown); client renders a countdown from a server-sent deadline timestamp, not a client-started timer, to avoid drift/cheating.
- On expiry with no submission: auto-submit empty/placeholder entry (e.g. blank page or "(no sentence written)") so the chain never stalls. Set `Entry.autoPassed = true` (see §3.3) so the submitting player's own "turn submitted" screen can show "A blank page was passed" copy instead of "Folded and sent" copy, matching the two distinct UI states observed (Desktop screens 08 and 31).

### 3.5 Voting & scoring enforcement

*(Unchanged from v0.1, with one addition.)*

- Server rejects any ballot where `voterSeat === authorSeat` of the targeted entry (self-vote block), and any ballot where `voterSeat === ownerSeat` of `targetPageId` for page-level categories.
- Ballots are buffered server-side and not revealed/tallied until all players have submitted all ballots (or voting timer expires).
- Tally: per category, find max vote count; all entries/pages tied at max receive full points for that category to their respective recipient.
- Final leaderboard: sum ScoreEvents per player, sort desc, display ranks with explicit tie display (shared rank) matching rule "Winner: most points > 2nd > 3rd...". Implement the shared-rank display exactly as `=02`, `=03`, etc., per the Leaderboard screen, not as a plain re-numbering — this is a product requirement, not just an incidental design choice, since it's the only visual signal to players that a tie occurred.
- **NEW — depends on resolving [FLAG #1] in §10:** the `voting:open` payload's candidate list construction differs depending on which self-vote pattern is chosen. See §10, item 1 for both payload shapes. Do not begin implementing `voting:open` until this is decided, since it changes the response schema, not just client rendering.

### 3.6 Reveal phase navigation — **[RESOLVED FROM UI]**

New subsection; not present in v0.1.

The Reveal screen ("Look what happened") is **free-browse**, not paced or synchronized:

- Each client independently selects which page to view via a page-picker control, labeled e.g. "Mina's page · 1/5", with `‹` / `›` step controls and a dropdown listing all pages by owner name ("01 Mina's page", "02 Pip's page", …).
- There is no server-pushed "everyone look at page 3 now" event during reveal. The server has no need to track or broadcast a shared reveal cursor.
- Each page's full `entries[]` is sent to all clients once, at reveal-phase entry (per the existing `reveal:page` event in §4.2) — the free-browse behavior is purely a client-side navigation state over data it already has in full.
- A page's entries render as a responsive grid (3-wide on desktop, collapsing to a single stacked column on phone — confirmed across breakpoints), in strict chain order (opening line → drawing → interpretation → …), with the final entry visually distinguished (highlighted background) since it's the "punchline" of that chain.
- A persistent "Go to voting →" control is available from the reveal screen at all times — reveal does not gate on every player having viewed every page. Do not implement a "has viewed all pages" completion check before allowing a player to proceed to voting.

### 3.7 Drawing tool constraints — **[RESOLVED FROM UI]**

New subsection; v0.1 described the canvas only as "freehand brush, color picker, brush size" without specifying ranges. The UI fixes both to small closed sets:

- **Brush size**: exactly 4 steps — `2px`, `4px`, `8px`, `14px`. Rendered as a menu (not a slider) with a visual stroke-weight preview per option and a checkmark on the active one. Implement as an enum, not a numeric range input.
- **Ink color**: exactly 5 named swatches — `Ink` (near-black), `Tomato` (red), `Leaf` (green), `Ochre` (yellow/gold), `Chalk` (off-white/cream). Rendered as a menu with color swatches and an "In use" label on the active one. Implement as an enum, not a hex/RGB color picker. This also simplifies `DrawingPayload.Stroke.color` to a 5-value enum (see §3.3), which keeps stroke payloads small and makes re-rendering trivially consistent across clients regardless of each client's color rendering (no risk of color-profile drift since there's no raw color value to misinterpret).
- **Clear canvas requires confirmation**: a modal ("Clear the canvas? This removes every stroke on the current page. You can't undo a clear.") with "Keep drawing" (default/safe) and "Clear canvas" (destructive) actions. This is a client-side-only confirmation; the server does not need a separate "confirm clear" event — by the time `entry:submit` is called, the canvas state is already final, so "clear" is just an edit to the in-progress local stroke buffer, not a distinct server action.
- Undo/redo operate over the in-progress stroke stack for the *current* turn only; per the existing fold rule, there is no cross-turn undo (a player cannot undo into a previous holder's strokes, since those were never sent to them in the first place).

### 3.8 Reconnection flow — **[RESOLVED FROM UI]**

New subsection; v0.1 only specified the server-side guarantee ("reconnect/resume support"). The UI defines the client states precisely:

1. **Reconnecting** ("Finding your seat…"): shown as soon as the client detects a dropped connection or loads with an existing session token. Copy explicitly warns the player that "the game clock keeps running, and the turn may advance while you're away" — i.e., reconnection does **not** pause the room's timers for other players. A "Back to cover" escape hatch is available immediately, in case the player wants to abandon reconnection and start fresh.
2. **Reconnect failed** ("Couldn't reconnect"): shown after a reconnection attempt times out or is rejected (e.g., session token invalid, room ended). Offers "Try reconnecting" (retry) and "Return to cover" (abandon). Copy: "Your connection is still down, or the room has ended. Try again from the same browser to resume your seat" — this implies **the resume mechanism is tied to the browser/session, not re-enterable by typing the room code + name again** if the original seat is still claimed. Confirm this against the `player:reconnect` event contract in §4.1, which already requires `sessionToken`, so this is consistent — just make sure the client persists that token (e.g., `localStorage`, not just in-memory) so "same browser" reconnection works after a full page reload, not just a brief network blip.
3. Both states render as a modal overlay on top of the player's last-known screen (dimmed/disabled underneath), not a full-screen takeover — this preserves context about what the player was doing when they dropped.

### 3.9 Room-state guard rails — **[RESOLVED FROM UI]**

New subsection, feeding into §4.3's event contract additions. The Join Room screen has distinct inline validation states (rendered as red-bordered input + helper text below the field, not a toast/alert):

| Condition | Message shown |
|---|---|
| Malformed/nonexistent code | "This code doesn't look right. Check it with your host." |
| Room at 6/6 capacity | "This room already has 6 players. Try a different room." |
| Room already past lobby phase | "This room has already started. Ask your host for the next round." |

These three must be distinguishable server responses to `room:join` (see §4.3), not a single generic "join failed" error — the client needs the specific reason to show the specific copy.

### 3.10 Session & room lifetime

**Scope:** no persistent identity, no accounts. Nothing survives past one room's lifetime; there is no "user", only "whoever currently holds a session token for this room."

**Room code & session token generation**
- `room:create` generates a short, human-shareable room code (e.g. `FOXB12`), typed/shared out of band.
- `room:create` and `room:join` each mint a `sessionToken` per player (random, high-entropy, server-generated, e.g. UUID v4). The token is returned once in the create/join response.
- The room code is the sharing mechanism. The session token is the identity mechanism: kept client-side, never shown to other players, used only by `player:reconnect` to prove "I am still seat N".
- Session tokens carry no meaning beyond occupying the current seat. A player who loses their token (clears storage, switches devices) cannot reclaim that seat; they may rejoin as a new player only if a seat is open, otherwise they receive the normal `room:join_rejected` reason.

**Client-side storage**
- Client persists `{ code, playerId, sessionToken }` in `localStorage`, scoped/keyed by room code (prevents multi-tab/multi-room clobbering).
- Nothing else is persisted client-side (no display-name history, no past-game records, no device fingerprinting).

**Server-side TTL / expiry (Redis)**
- Room state, player state, and session-token material live under Redis keys scoped to the room code; expiry is TTL-based, not manual cleanup.
- Active room (`lobby` → `scoring`): rolling 2-hour TTL, refreshed on every room event (join, submit, vote, reconnect, ready, etc.).
- After `scoring` completes: replace the rolling TTL with a fixed 30-minute grace window (enough for leaderboard/screenshot/host "Play again"), then expire the room.
- "Play again" (same room code, new round): reset phase to `lobby`, restart the rolling TTL, keep existing connected players' seats and session tokens. Mint new session tokens only for fresh joins.

**Non-goals**
- No login/email/OAuth/cross-game identity.
- No server-side "who played with whom" or historical scores after TTL expiry.
- No cross-device seat recovery; a different device is a new join.
- No durable Postgres persistence required for MVP. Future replay/export would store completed page chains independently of room/session lifetime, not player identity.

---

## 4. API / Event Contract (WebSocket)

*Illustrative event names — adjust to taste, but keep the client thin and the server authoritative per 3.1.*

### 4.1 Client → Server

*(Unchanged from v0.1, with `player:reconnect` annotated.)*

| Event | Payload | Notes |
|---|---|---|
| `room:create` | `{ hostName }` | Creates room, returns code |
| `room:join` | `{ code, name }` | Fails with a specific reason code — see §4.3 |
| `room:start` | `{ }` | Host only; requires 4-6 connected players |
| `room:ready` | `{ ready: boolean }` | **NEW**: toggles the player's own ready state in lobby (UI shows a "✓ Ready · change" control distinct from "Start game") |
| `entry:submit` | `{ pageId, content }` | content type must match expected step type |
| `vote:submit` | `{ category, targetPageId, targetEntryStep? }` | One per category per player |
| `player:reconnect` | `{ code, playerId, sessionToken }` | Resume into existing seat. **Client must persist `sessionToken` in durable storage (e.g. `localStorage`), not memory-only, to support the "same browser" resume path implied by the Reconnect-failed screen (§3.8).** |

### 4.2 Server → Client

*(Unchanged from v0.1, with `room:join_rejected` added and `reveal:page` annotated.)*

| Event | Payload | Notes |
|---|---|---|
| `room:state` | `{ phase, players, deadline, hostPlayerId }` | Broadcast on phase change. **`hostPlayerId` added** so clients can gate host-only controls (Start game, Play again) without relying on "am I player 0" assumptions. |
| `room:join_rejected` | `{ reason: "invalid_code" \| "room_full" \| "already_started" }` | **NEW** — see §3.9. Replaces a generic join-failure event; the client maps `reason` directly to the three copy strings in §3.9's table. |
| `turn:assignment` | `{ pageId, stepType, previousEntry }` | Sent privately per player each step; previousEntry is the ONLY history exposed |
| `turn:timeout_warning` | `{ secondsLeft }` | Optional UX nicety. **UI confirms this is used: a "10 seconds left" banner state exists distinct from the normal in-progress state — treat the threshold (10s) as a product constant, likely configurable later but hardcoded at 10 for MVP.** |
| `turn:auto_passed` | `{ pageId }` | **NEW** — distinct from the normal submit-confirmation flow; triggers the "Time's up / A blank page was passed" client state (see §3.4's `autoPassed` flag) rather than the "Folded and sent" state. |
| `reveal:page` | `{ pageId, entries[] }` | Full history, sent once per page at reveal phase, to all. **Per §3.6, this is sent for every page up front — there is no paced "page N is now open" follow-up event; the client owns navigation entirely once it has all pages.** |
| `voting:open` | `{ pages, deadline }` | Anonymized candidate list per category. **Payload shape depends on resolving [FLAG #1] — see §10, item 1 for both candidate shapes.** |
| `scoring:result` | `{ scoreEvents[], leaderboard, hostPlayerId }` | Final tally. `hostPlayerId` lets the client show "Play again" (host) vs. "Waiting for host" (non-host), per the Replay screens. |

### 4.3 Room-join rejection reasons — **[RESOLVED FROM UI]**

See §3.9 for the UI copy. Implement `room:join_rejected` with exactly these three reason codes for MVP; do not conflate "room full" and "already started" into one "cannot join" reason, since they produce different player-facing copy and, more importantly, different *recoverable actions* (a full room might free up a seat if someone leaves; an in-progress room will not, until the host starts a new round).

---

## 5. Build Plan

*Sequenced so backend/game-logic and UI/UX tracks can run in parallel after Phase 0. This section is restructured from v0.1 into agent-executable work units — each has an explicit "Definition of done" so an AI agent (or a human reviewing one) can verify completion without re-reading the whole spec.*

### Phase 0 — Foundations (shared contract)

**Work units:**
1. Lock data model & event contract (Sections 3.3–4.3) as a shared TypeScript types package (`packages/shared-types`).
2. Scaffold repo: `apps/client` (React/Vite), `apps/server` (Node/TS), `packages/shared-types`.
3. Stand up bare WebSocket connection + `room:create` / `room:join` (success path only, no rejection reasons yet) + `room:state` broadcast.

**Definition of done:** two browser tabs can create and join the same room and both receive a `room:state` broadcast reflecting both players present. No game logic yet.

### Phase 1 — Core game state machine (backend)

**Work units:**
1. Implement room lifecycle & phase transitions (lobby → writing → chain → reveal → voting → scoring), including the `room:ready` toggle and `hostPlayerId` tracking (§3.3, §4.1, §4.2).
2. Implement turn routing math (rotation + step-type derivation) and server-side folding enforcement.
3. Implement server-authoritative timer with auto-submit on expiry, setting `Entry.autoPassed` and emitting `turn:auto_passed` (§3.4, §4.2) distinctly from a normal submit.
4. Implement `room:join_rejected` with all three reason codes (§4.3).
5. Implement vote self-exclusion server-side per the rule chosen in §10 item 1 — **do not start this work unit until that flag is resolved**, since the payload shape it produces differs by chosen pattern.
6. Unit tests for: routing math across N=4,5,6; tie-scoring logic; all three join-rejection reasons; auto-pass vs. manual-submit entry flagging.

**Definition of done:** a scripted test harness (no UI) can drive a full 4-player game via raw WebSocket events from lobby through scoring, including at least one forced timeout and one forced tie, and assert correct state at every phase transition.

### Phase 2 — Client screens (parallel with Phase 1 once Phase 0 is done)

This phase is now **fully scoped against the delivered UI**, not a placeholder — each screen below maps to a reviewed design file. Build in this order; items earlier in the list unblock visual QA of items later in the list (e.g., you need Lobby built before you can screenshot-test Room Menu, which overlays it).

1. **Cover** (`01`) — marketing/landing screen, "Create a room" / "Join a room" CTAs, "Rules" link to How to Play.
2. **Create room** (`02`) + validation state (`19`) — display-name form; empty-name inline error.
3. **Join room** (`03`) + validation states (`20`, `21`, `22`) — room code + display-name form; three distinct inline errors per §3.9/§4.3.
4. **Lobby** (`04`, `13`, `14`, `15`, `16`, `17`, `18`) — seat list, ready-toggle, host-only Start, Room menu dropdown (copy link/code, how to play, leave room), leave-room confirmation modal, copy-feedback toasts, non-host "waiting for host" variant, partial-roster "waiting for players" variant.
5. **Write** (`05`, `25`) — opening-sentence input with char count, step tracker, side-panel coaching copy, empty state.
6. **Draw** (`06`, `26`, `27`, `28`, `29`) — canvas, brush-size menu (§3.7), ink-palette menu (§3.7), clear-canvas confirmation (§3.7), empty canvas state.
7. **Interpret** (`07`) — read-only prior entry + free-text guess input.
8. **Turn submitted** (`08`, `31`) — "Folded and sent" (manual) vs. "Time's up / blank page passed" (auto) variants; "N of M submitted" progress.
9. **Reveal** (`09`, `32`) — free-browse grid per §3.6, page-picker dropdown.
10. **Secret ballot** (`10`, `33`–`37`) — four category tabs, per-category candidate list (two patterns pending §10 resolution), own-entry exclusion UI, submission-confirmation screen, "N of M ballots received" progress.
11. **Leaderboard** (`11`, `38`) — ranked list with shared-rank display, award-ticket breakdown panel, host-only "Play again" vs. non-host "Waiting for host."
12. **How to play** (`12`) — static rules reference, reachable from Cover and from in-game Room menu.
13. **Reconnecting / reconnect failed** (`23`, `24`) — modal overlay states per §3.8.

**Definition of done per screen:** matches the reviewed design at Desktop, Tablet, and Phone breakpoints (spot-check against the extracted PNGs — do not need literal pixel parity, but layout behavior — e.g., grid-to-stack collapse, tab-row wrapping — must match); all copy strings sourced from the shared strings file (see naming note at top of document), not hardcoded; all interactive states (hover/disabled/selected/error) implemented, not just the happy path.

### Phase 3 — Integration

1. Wire client screens to real server events end-to-end.
2. Reconnect/resume flow (drop mid-chain, rejoin same seat) — implement exactly the two-state flow in §3.8, including `sessionToken` persistence.
3. Resolve **[FLAG #1]** (self-vote UI pattern) before building the final voting-screen wiring — see §10.
4. Playtest with 4, 5, and 6 players to validate timer length (60s) and routing correctness live.

**Definition of done:** a full game can be played start-to-finish by real humans across 4, 5, and 6 player counts, including at least one deliberate mid-game refresh/reconnect and one deliberate timeout, with no console errors and no visible folding leaks (verify via devtools network tab inspection as an explicit test step, per the non-functional requirement in §2.3).

### Phase 4 — Polish & hardening

1. Resolve **[FLAG #2]** (permanent disconnect policy) and **[FLAG #3]** (host migration) — see §10. These block final edge-case handling, not MVP happy-path play.
2. Abuse/input validation (canvas payload size limits, text length limits, rate limiting on submits).
3. Deploy pipeline, hosting setup with WebSocket support.
4. Apply the "Chain Reaction" rename across strings file, repo name, and metadata (see naming note at top of document) — do this last, once UI assets/strings are stable, to avoid repeated search-and-replace churn mid-build.
5. Post-MVP backlog from Section 2.2 as time allows.

---

## 6. Risks & Mitigations

*(Unchanged from v0.1, with one row added.)*

| Risk | Mitigation |
|---|---|
| Folding rule bypassed via devtools/network tab | Never send future/past entries to a client; server computes exactly one visible entry per turn-assignment payload |
| Player drops mid-chain, page stalls | Server-authoritative timer auto-submits placeholder; reconnect flow restores session by token, not by trusting client-claimed identity |
| Odd vs even player count asymmetry (Section 1.3) | Accepted by design — document clearly in-game (confirmed present on the How to Play screen) or in rules screen so players aren't confused, not treated as a bug |
| Canvas payload size/perf on low-end devices | Store as vector strokes (not raster PNG) to keep payloads small; cap stroke count or canvas resolution if needed |
| Self-vote or owner-vote loophole | Enforce server-side on every ballot submission, never rely on client UI hiding alone |
| **NEW:** Two inconsistent client-side self-vote exclusion patterns ship accidentally (one per category type, unintentionally) | Resolve **[FLAG #1]** explicitly before Phase 3 voting-screen wiring (§10) — do not let the two patterns observed in the design survive into implementation by default; pick one deliberately |

---

## 7. Open decisions — status after UI review

This replaces v0.1's §5.1. Each item is now either resolved or flagged with a recommendation.

| Item | v0.1 phrasing | Status |
|---|---|---|
| Permanent disconnect policy: pause, auto-pass, or bot filler? | Open | **[FLAG — unresolved]** UI covers voluntary leave ("auto-pass") but not involuntary/permanent disconnect. See §10 item 2. |
| Self-vote UI treatment: hide entirely, or show-but-disable? | Open | **[FLAG — partially resolved, inconsistently]** UI does *both*, split by category type. See §10 item 1. |
| Brush/color/size persistence across turns? | Open | **[RESOLVED FROM UI]** Not directly shown, but since color/size are now global enum settings (not per-stroke custom values), the natural implementation persists the player's last-used brush/color across their own turns. Recommend: persist per-player, reset is not required by anything in the UI. |
| Reveal phase: paced or free-browse? | Open | **[RESOLVED FROM UI]** Free-browse. See §3.6. |

---

## 8. Risks introduced by this document's own assumptions

Being transparent about where I (the assistant) am inferring behavior from static screenshots rather than confirmed interaction/motion specs, since an agent building from this document should know which parts are pixel-confirmed vs. reasonably-inferred:

- **Confirmed directly from images:** screen layouts, copy text, visible states (error messages, button labels, progress counts), the four fixed brush sizes, the five named ink colors, the free-browse reveal picker, the host-vs-non-host control gating, the tie-rank display format.
- **Inferred, not directly confirmed:** exact animation/transition behavior between phases (static PNGs don't show motion); whether the "10 seconds left" threshold is exactly 10 or just happened to be captured at 10 in this particular screenshot (treat as a constant to confirm with design, not hard fact); whether brush/color selection persists across a player's own turns (no screen shows a *second* turn by the same player to compare against); exact retry/backoff timing for the reconnect flow (only the states are shown, not the state-machine timing).

---

## 9. API / Event Contract Quick Reference (for agent implementers)

A condensed checklist version of Section 4, for an agent that wants a fast "did I implement everything" pass without re-reading prose.

**Client → Server events required for MVP:**
- [ ] `room:create`
- [ ] `room:join` (with 3-way rejection handling)
- [ ] `room:ready`
- [ ] `room:start`
- [ ] `entry:submit`
- [ ] `vote:submit`
- [ ] `player:reconnect` (with persisted `sessionToken`)

**Server → Client events required for MVP:**
- [ ] `room:state` (includes `hostPlayerId`)
- [ ] `room:join_rejected` (3 reason codes)
- [ ] `turn:assignment`
- [ ] `turn:timeout_warning`
- [ ] `turn:auto_passed`
- [ ] `reveal:page` (all pages, up front, no pacing)
- [ ] `voting:open` (shape pending §10 item 1)
- [ ] `scoring:result` (includes `hostPlayerId`)

---

## 10. Flags requiring a decision before/during build

These are the items this review could not resolve from the static UI alone and that should be confirmed with you (or whoever owns product decisions) before the relevant implementation work unit starts. Each lists a recommendation, but none should be treated as decided.

### Flag 1 — Self-vote exclusion pattern is inconsistent across categories

**What the UI shows:**
- *Funniest complete page* and *Unexpected transformation* (page-level categories): the player's own page **appears in the list**, with the "Choose" button replaced by a disabled "Your page" pill.
- *Funniest drawing* and *Funniest interpretation* (entry-level categories): the player's own entry is **omitted from the list entirely**, with a footnote reading "Your own entries are hidden from this category."

**Why this matters beyond visual polish:** your spec's own non-functional requirements (§2.3) say folding must be enforced "server-side, not just client-side hiding" because of devtools/network-inspection risk. The "shown but disabled" pattern means the *content* of the player's own page (which they already know, since they wrote/drew it) is harmless to show — but if the same shown-but-disabled pattern were ever applied to an entry-level category, it would be fine too, since a player already knows their own drawing/interpretation. So the inconsistency isn't a security bug either way; it's a **UX consistency bug** — a design decision was seemingly made twice, differently, with no apparent reason tied to the content type.

**Recommendation:** pick one pattern for both. I'd lean toward **hide entirely** for both, since it's one less state to design/implement/QA, and "your own work isn't eligible" is already stated as persistent footer copy on every ballot screen regardless — the disabled-pill pattern adds a UI state without adding information the player doesn't already have from that footer line.

**Blocks:** §3.5's `voting:open` payload shape, §4.2's `voting:open` schema, Phase 1 work unit 5, Phase 2 item 10, Phase 3 item 3.

### Flag 2 — Permanent disconnect policy

**What the UI shows:** only the *voluntary* leave-room flow ("Leave this room?" confirmation, with copy confirming "any missed turn will auto-pass"). No screen depicts a player being involuntarily and permanently disconnected (e.g., closed laptop, lost wifi for the rest of the game) as distinct from a transient drop that the Reconnecting/Reconnect-failed flow (§3.8) already covers.

**Why this matters:** auto-passing every turn for a permanently-gone player is a reasonable default and may be sufficient — but it has a real gameplay consequence worth confirming: a vanished player's pages will accumulate only blank/placeholder entries for the rest of the chain, and other players will be interpreting blanks, which may be less fun than a bot filling in something. Given the current UI, I'd assume auto-pass is the intended MVP behavior (bot-filler and bail-out-the-game are both bigger scope), but this should be an explicit confirmation, not an inferred one.

**Recommendation:** ship auto-pass-forever as MVP behavior (it requires zero new UI beyond what's already designed), and treat "replace with bot" as the nice-to-have it already was in v0.1 §2.2's spirit, even though that section doesn't list it verbatim.

**Blocks:** Phase 4 item 1 only — does not block MVP happy-path work.

### Flag 3 — Host migration

**What the UI shows:** nothing. Every lobby/leaderboard screen assumes the host is present and in control (Room menu, Start game, Play again are all gated on `hostPlayerId`). No screen shows what happens to room control if the host disconnects or leaves.

**Why this matters:** if the host permanently leaves, by current design **no one else can start the game, restart a round, or access the Room menu's host-only actions** — the room is effectively stuck. This is a real gap, not a cosmetic one.

**Recommendation:** simplest fix requiring no new screens: on host disconnect/leave, reassign `hostPlayerId` to the next-lowest connected `seat`, and broadcast the updated `room:state` as already specified in §4.2 — the existing "host vs non-host" UI conditionals will then just work for whoever the new host is, with no new UI needed. Flagging this as a decision rather than silently implementing it, since "who becomes the new host" could reasonably be seat order, join order, or an explicit handoff UI instead — all have different complexity.

**Blocks:** Phase 4 item 1 only — does not block MVP happy-path work, but should not ship to real users without *some* answer, since a stuck room is a bad failure mode for a party game with no accounts to fall back on.

---

*End of document — v0.2.*
