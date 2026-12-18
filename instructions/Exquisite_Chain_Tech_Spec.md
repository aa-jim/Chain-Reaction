# Exquisite Chain

*Browser-based party game — Technical Specification & Build Plan*
Version 0.1 · Draft for UI/UX design handoff

---

## 1. Game Overview

A remote, browser-based party game for 4–6 players combining the telephone game with Pictionary/Telestrations-style alternating sentence/drawing chains. Each player starts a page with a sentence; pages are passed around the circle, alternating drawing and interpretation, until each page returns to its original owner. Players then vote anonymously on several "funniest" categories, and points are tallied.

### 1.1 Core Loop

- **Lobby**: players join a room via room code, game host starts when all players are ready.
- **Writing phase**: every player writes an opening sentence on their own page.
- **Chain phase**: pages rotate player-to-player (always to the next seat), alternating draw → interpret, for exactly N steps (N = player count), until each page returns to its owner. Only the most recent entry is ever visible to the active player — everything before it is "folded."
- **Reveal phase**: each page is unfolded in full chain order and shown to all players.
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

### 1.3 Turn-Count Math (confirmed design decision)

Each page takes exactly N steps to return to its owner, where step 1 is always the sentence and steps alternate Draw/Write thereafter. For even N the chain ends on a Drawing; for odd N it ends on a Written interpretation. **This asymmetry is accepted by design (Option 1)** — no padding or special-casing is added for odd player counts. This must NOT be "fixed" in a future iteration without revisiting this decision deliberately.

---

## 2. Functional Requirements

### 2.1 Must-have (MVP)

- Room creation with shareable room code, 4–6 player cap.
- Player join with display name; reconnect to same room/player slot if dropped.
- Synchronized turn phases across all pages simultaneously (lockstep rounds).
- 60-second timer per step, auto-submits/auto-passes on expiry (submits blank/placeholder if nothing entered).
- Canvas drawing tool: freehand brush, color picker, brush size, undo/redo, clear canvas.
- Fold mechanic: a player only ever sees the immediately preceding entry, never earlier history.
- Full chain reveal view after all pages complete their cycle.
- Secret voting UI per category, with self-vote prevention enforced server-side (not just hidden in UI).
- Score tally + leaderboard screen, tie handling.
- Basic room lifecycle: host start, disconnect handling, game-over / play-again.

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

---

## 3. Architecture

### 3.1 High-level shape

Client-server with a real-time channel. The server is authoritative for all game state (whose turn it is, what each player is allowed to see, timers, votes, scores). The client is a thin renderer + input layer — this matters specifically because of the folding rule: a client that locally holds the full page history could leak it via devtools, so the server must only ever send each client the single entry it's currently allowed to see.

| Layer | Responsibility |
|---|---|
| Client (browser) | UI/UX (your scope), canvas capture, rendering current-step content only, submitting entries/votes |
| Realtime transport | WebSocket connection per player; broadcasts phase changes, timer ticks, turn routing |
| Game server | Authoritative state machine: rooms, turn order, folding enforcement, timers, vote tallying, scoring |
| Persistence | Room/page/vote state; survives server restart and player reconnects |

### 3.2 Suggested stack

| Concern | Recommendation | Why |
|---|---|---|
| Frontend framework | React + Vite | Fast dev loop, component model fits lobby/canvas/vote/reveal screens |
| Drawing canvas | HTML5 Canvas API, custom thin wrapper (brush/color/size/undo stack) | Full control over stroke capture format for replay/export later; avoids heavy library lock-in |
| Realtime transport | Socket.IO (or raw WebSocket + small reconnect lib) | Built-in reconnect/room support, broad hosting compatibility |
| Game server | Node.js (TypeScript), single authoritative process per shard | Shares types with client if desired; simplest mental model for a turn-based lockstep state machine |
| State storage | Redis (ephemeral room state + timers) + Postgres (durable game history, optional for MVP) | Redis fits short-lived room lifecycles and pub/sub for scaling across server instances; Postgres only needed if you want persistence beyond a single game |
| Hosting | Any Node-friendly host with WebSocket support (Fly.io, Render, Railway, or a VPS) | Avoid pure serverless (Lambda/Vercel functions) for the game server — WebSockets need long-lived processes |

*Note: your UI/UX design work determines the component breakdown on the frontend; this spec only fixes the data contracts so your design and the backend can be built in parallel.*

### 3.3 Data model

**Room**
```
Room {
  code: string          // short joinable code, e.g. "FOXB12"
  phase: "lobby" | "writing" | "chain" | "reveal" | "voting" | "scoring"
  players: Player[]     // 4-6
  stepIndex: number      // current global step, 0-based
  pages: Page[]          // one per player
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
}
```

**DrawingPayload (serialized canvas)**
```
DrawingPayload {
  strokes: Stroke[]
  // Stroke: { color, width, points: [{x,y,t}, ...] }
  // Store as vector strokes, not raster, so size stays small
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

- Server computes, for each step, which seat holds which page (rotation: holder of page P at step k = `(ownerSeat + k) mod N`).
- At each step transition, server pushes to each connected client ONLY: the page id they now hold, the single most recent entry on it (type + content), and the step type they must produce (sentence/drawing/interpretation).
- Server never sends earlier entries to a holder mid-chain — full `entries[]` history is only ever sent in the reveal phase, after chain completion, to all players at once.
- Timer is server-driven (authoritative countdown); client renders a countdown from a server-sent deadline timestamp, not a client-started timer, to avoid drift/cheating.
- On expiry with no submission: auto-submit empty/placeholder entry (e.g. blank page or "(no sentence written)") so the chain never stalls.

### 3.5 Voting & scoring enforcement

- Server rejects any ballot where `voterSeat === authorSeat` of the targeted entry (self-vote block), and any ballot where `voterSeat === ownerSeat` of `targetPageId` for page-level categories.
- Ballots are buffered server-side and not revealed/tallied until all players have submitted all ballots (or voting timer expires).
- Tally: per category, find max vote count; all entries/pages tied at max receive full points for that category to their respective recipient.
- Final leaderboard: sum ScoreEvents per player, sort desc, display ranks with explicit tie display (shared rank) matching rule "Winner: most points > 2nd > 3rd...".

---

## 4. API / Event Contract (WebSocket)

*Illustrative event names — adjust to taste, but keep the client thin and the server authoritative per 3.1.*

### 4.1 Client → Server

| Event | Payload | Notes |
|---|---|---|
| `room:create` | `{ hostName }` | Creates room, returns code |
| `room:join` | `{ code, name }` | Fails if room full or in progress |
| `room:start` | `{ }` | Host only; requires 4-6 connected players |
| `entry:submit` | `{ pageId, content }` | content type must match expected step type |
| `vote:submit` | `{ category, targetPageId, targetEntryStep? }` | One per category per player |
| `player:reconnect` | `{ code, playerId, sessionToken }` | Resume into existing seat |

### 4.2 Server → Client

| Event | Payload | Notes |
|---|---|---|
| `room:state` | `{ phase, players, deadline }` | Broadcast on phase change |
| `turn:assignment` | `{ pageId, stepType, previousEntry }` | Sent privately per player each step; previousEntry is the ONLY history exposed |
| `turn:timeout_warning` | `{ secondsLeft }` | Optional UX nicety |
| `reveal:page` | `{ pageId, entries[] }` | Full history, sent once per page at reveal phase, to all |
| `voting:open` | `{ pages, deadline }` | Anonymized candidate list per category |
| `scoring:result` | `{ scoreEvents[], leaderboard }` | Final tally |

---

## 5. Build Plan

*Sequenced so backend/game-logic and your UI/UX track can run in parallel after Phase 0.*

### Phase 0 — Foundations (shared contract)

- Lock data model & event contract (Sections 3.3–4) — this is the interface your UI work plugs into.
- Scaffold repo: client (React/Vite) + server (Node/TS) + shared types package.
- Stand up bare WebSocket connection + room create/join (no game logic yet).

### Phase 1 — Core game state machine (backend)

- Implement room lifecycle & phase transitions (lobby → writing → chain → reveal → voting → scoring).
- Implement turn routing math (rotation + step-type derivation) and server-side folding enforcement.
- Implement server-authoritative timer with auto-submit on expiry.
- Unit tests for routing math across N=4,5,6 and tie-scoring logic.

### Phase 2 — Client screens (parallel with your UI/UX design)

- Lobby / join screen.
- Writing screen (sentence input).
- Drawing screen (canvas + brush/color/size/undo).
- Interpretation screen (view previous drawing, write guess).
- Reveal screen (full chain playback per page).
- Voting screen (per-category secret ballot, self-vote hidden/disabled).
- Leaderboard / scoring screen.

*Your UI/UX pass defines the actual look/flow of each screen above; this plan only fixes what data each screen receives and sends.*

### Phase 3 — Integration

- Wire client screens to real server events end-to-end.
- Reconnect/resume flow (drop mid-chain, rejoin same seat).
- Playtest with 4, 5, and 6 players to validate timer length (60s) and routing correctness live.

### Phase 4 — Polish & hardening

- Edge cases: player disconnects permanently mid-game (replace with bot/auto-pass vs. abort game — decide policy).
- Abuse/input validation (canvas payload size limits, text length limits, rate limiting on submits).
- Deploy pipeline, hosting setup with WebSocket support.
- Post-MVP backlog from Section 2.2 as time allows.

### 5.1 Open decisions (need your input before/during build)

- Permanent disconnect policy: pause game, auto-pass that player's turns, or replace with a bot filler?
- Exact self-vote UI treatment: hide own entries from ballot entirely, or show but disable?
- Whether brush/color/size persist across a player's turns or reset each turn.
- Whether reveal phase is paced (one page at a time, synchronized) or free-browse (everyone scrolls at their own pace).

---

## 6. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Folding rule bypassed via devtools/network tab | Never send future/past entries to a client; server computes exactly one visible entry per turn-assignment payload |
| Player drops mid-chain, page stalls | Server-authoritative timer auto-submits placeholder; reconnect flow restores session by token, not by trusting client-claimed identity |
| Odd vs even player count asymmetry (Section 1.3) | Accepted by design — document clearly in-game or in rules screen so players aren't confused, not treated as a bug |
| Canvas payload size/perf on low-end devices | Store as vector strokes (not raster PNG) to keep payloads small; cap stroke count or canvas resolution if needed |
| Self-vote or owner-vote loophole | Enforce server-side on every ballot submission, never rely on client UI hiding alone |

---

*End of document.*
