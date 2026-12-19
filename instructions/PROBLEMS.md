# Problems

> Open issues, gaps and risks, in the order they will be solved. Move resolved items to the "Resolved" section with the fix and date.

## Open

1. **Redis / Docker unavailable in this environment.** Neither `redis-server` nor `docker` is installed. The Redis room-store adapter and `docker-compose.yml` exist, but only the in-memory adapter can be exercised locally. Real Redis verification moves to deployment hardening.
2. **No Figma variables or styles.** `get_variable_defs`, the Figma Plugin API variable/style APIs and library checks returned zero variables, collections, paint/text/effect styles and Code Connect mappings. Token extraction used a raw-layer audit; provenance is in `docs/design-tokens.md`.
3. **`create_design_system_rules` is not exposed by the connected Figma MCP server.** The Figma design-to-code skill is used directly as the styling workflow reference instead.
4. **Voting timer length is unspecified.** Default is 120 seconds (`VOTING_DURATION_SECONDS`); record/revisit if product wants a different value.
5. **Turn-receipt dwell at global timeout.** The next assignment can arrive immediately after auto-pass, so screen 31 may be momentary. Server remains authoritative; client applies a local 1600ms auto-pass dwell (`AUTO_RECEIPT_DWELL_MS`) as a UX hold.
6. **Full responsive/QA pass not exhaustive.** Desktop smoke passed for main flow (4/5/6 players). Reconnect/resume smoke passed (reload mid-writing + invalid-token overlay). Socket-level privacy inspection passed (no token leak, no hidden-entry/history leak, Flag 1 candidate filtering confirmed). Tablet/Phone smoke covered key screens plus targeted states (create/join validation, copy toast, leave modal, waiting states, 10s warning, auto-pass receipt, reconnect-failed overlay). Still not a full 38-screen × state pixel/behavior QA across all breakpoints.
7. **Dev command port collision.** `npm run dev` can fail if stale Vite/server processes already hold 5173/3001 (observed during this session). Needs a friendlier dev startup or documented cleanup.
8. **Room state is in-memory across the running server process only.** The server restart during smoke dropped the prior room and forced reconnect-failure overlays for old sessions (expected given memory store); Redis-backed persistence is required for real deploy resilience.
9. **Reconnect overlay copy during initial join can appear as "Finding your seat…" when socket drops before room state is known.** It is functionally safe but could be tuned after real reconnect QA.
10. **Rate limiting is basic (in-memory, per-socket).** Good enough for MVP/single-node; needs shared limits if horizontally scaled.

## Resolved

- **Flag 1 (self-vote pattern)** — decided: hide own ineligible pages/entries in every category; `voting:open` is per-recipient. (2026-12-18)
- **Reveal → voting handoff** — decided: ballots open together with reveal data; clients land on Reveal and "Go to voting" is local navigation. (2026-12-18)
- **Late submit ack clobbered next assignment** — `entry:submit` ack could arrive after `turn:assignment` for the next step (last submitter) and re-show the previous receipt, blocking progress. Fixed by ignoring stale ack dispatch in `useRoomSession` and guarding stale receipts in `roomState` reducer. Verified by 4-player browser smoke + harness/tests. (2026-12-18)
- **Voting completion now requires all participants** — `votingParticipantSeats` counts every seat in the rotation (not just non-left players). Disconnected/departed players get auto-pass ballots (`autoPassBallotsForSeat`, first eligible candidate per category) via `autoPassVotesForSeatLocked` on `disconnect`, `leaveRoom`, and voting start. Voting finalizes only when all participants have votes recorded or the deadline expires. Verified by typecheck, 29 tests, and harness. (2026-12-19)
11. **Redesign QA is smoke-level, not full-state.** The 2026-12-18 redesign was verified by typecheck/build/tests/harness and agent-browser smoke (cover/create/join/how-to/lobby/menu/leave modal). Full in-browser visual QA for turn warning/receipt, reveal picker states, ballot locked/sealed states, leaderboard host/guest variants, and reconnect overlays at all breakpoints still needs a pass on the running app.
12. **Leaderboard guest banner is eyebrow-only.** Figma `d38` shows only the `NEXT ROUND` label (no body). Current code renders the eyebrow only; confirm before re-adding body copy.
