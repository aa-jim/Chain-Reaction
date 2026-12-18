# Chain Reaction

*(Working title during design: Exquisite Chain.)* A browser party game that combines the telephone game with drawing and guessing. 4–6 players write, pass, draw, interpret, unfold the ridiculous results, vote in secret, and tally the laughs.

This repository is being built from `Exquisite_Chain_Tech_Spec_v0.2.md` and the live Figma file [Chain Reaction](https://www.figma.com/design/nTUjLnYu80vcNNtxW5epdF/Chain-Reaction).

## Stack

- React + Vite + TypeScript (client)
- Node.js + Socket.IO + TypeScript (authoritative server)
- Shared TypeScript contract + Zod validation (`packages/shared-types`)
- Redis for runtime room persistence (in-memory store used when `REDIS_URL` is absent, and in tests)
- HTML5 Canvas drawing wrapper with vector strokes

## Getting started

Requirements: Node.js 20+ and npm. Redis is optional for local development.

```bash
npm install
npm run build
npm run dev
```

- Client: http://localhost:5173
- Server: http://localhost:3001 (health check at `/healthz`)

By default the client connects to `http://localhost:3001`. Override with `VITE_SERVER_URL` in `apps/client/.env.local`.

To run with Redis:

```bash
docker compose up -d redis
# PowerShell:  $env:REDIS_URL="redis://localhost:6379"; npm run dev
# bash:        REDIS_URL=redis://localhost:6379 npm run dev
```

## Checks

```bash
npm run typecheck
npm run test
npm run harness
npm run build
```

`npm run harness` drives a full 4-player game over raw Socket.IO events (including forced timeout and forced tie) and asserts each phase.

## Deployment

- **Server:** Node + Socket.IO (stateful WebSocket host). Set `CLIENT_ORIGIN` to the deployed client origin, and `REDIS_URL` to a Redis instance for durable room storage across restarts.
- **Client:** static Vite build (`npm run build -w @exquisite-chain/client`), hosted on any static host. Set `VITE_SERVER_URL` at build time to the server URL.
- **Redis:** required for production room persistence/recovery; without `REDIS_URL` the server uses in-memory storage (local dev/tests only).

Docker (server + Redis):

```bash
docker compose up --build
```

The server exposes `GET /healthz` for health checks.

## Repository layout

```text
apps/
  client/                 React + Vite application
  server/                 Socket.IO game server, state machine, tests
packages/
  shared-types/           Contract, constants, schemas
docs/                     Decisions, screen map, audits
PROGRESS.md               What is done / in progress / next
PROBLEMS.md               Open issues, in priority order
AGENTS.md                 Instructions for coding agents
```

## Current status

See [PROGRESS.md](PROGRESS.md) for the live status and [PROBLEMS.md](PROBLEMS.md) for known issues. The progress file is updated after every work unit.
