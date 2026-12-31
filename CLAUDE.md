# Duel FPS: project rules

A browser-based online 1v1 tactical FPS. One player creates a battle, sends the link to a friend, and they duel. Alone, they play against a bot (easy, medium, hard, expert). CS:GO is the reference for how it **feels**. Everything shipped is original or properly licensed.

## Read before you work

| Working on | Read first |
|---|---|
| Rooms, invite link, networking, deploy | `docs/01-hosting-netcode.md` |
| Movement, weapons, damage, map, rounds | `docs/02-gunplay-map.md` |
| Rendering, lighting, collision, sound, mouse | `docs/03-graphics-audio.md` |
| Any model, texture or sound file | `docs/04-assets-licences.md` |

The docs already hold the key facts, so open a link only when you need more detail or something does not work.

Labels in the docs:
- **[read]**: the page or package source was read during research (December 2026).
- **[seen]**: found in search only. Open it before relying on it.
- **[start]**: a starting value chosen for this project, not a sourced fact. Tune it by testing.

If a doc conflicts with current official documentation, follow the official documentation and tell the user.

## Fixed decisions

- TypeScript, Vite, `@cloudflare/vite-plugin`, Wrangler. One Worker serves the site and the API.
- One SQLite-backed Durable Object per match, over WebSocket, with location hint `apac-se`.
- `WebGLRenderer`. Pin exactly: `three@0.187.0`, `postprocessing@6.39.6`, `n8ao@2.1.2`.
- 60 Hz simulation. Clients send 30 packets/s with 2 commands each. The server sends 30 snapshots/s.
- 1 unit = 1 metre. Movement and collision live in `src/shared/`, with no DOM or three.js imports.
- Collision is a small hand-written module. Do not use `rapier3d-compat`: it fails in the Workers runtime.

## Folder layout

```
src/client/   rendering, input, audio, UI
src/server/   Worker routes, MatchRoom Durable Object
src/shared/   movement, collision, weapons, protocol, config
public/       optimised assets only
assets-src/   original downloads (the repo is public: only files whose licence allows sharing them)
CREDITS.md    source, author and licence of every asset
```

## Rules that must never break

1. The server decides positions, hits, damage, ammo and score. The client never reports "I hit".
2. The player's own shot shows flash, sound and recoil immediately. Hit markers and kills wait for the server.
3. Recoil (fixed pattern) and inaccuracy (random cone) are separate systems.
4. Camera shake, weapon bob and sway never change where a bullet goes.
5. The tick loop stops when the match ends or the room is empty.
6. No Valve or Call of Duty assets, map copies, traced spray patterns or real gun brand names.
7. No asset is added without a `CREDITS.md` entry.
8. All tuning values live in `src/shared/config.ts`.

## Working style

- Finish and test one phase before starting the next. The phases are in `PROMPT.md`.
- Report honestly: what was tested, how, and what still does not work. A headless browser with a software GPU cannot prove frame rate.
- If a needed asset is missing, use a clearly labelled stand-in and tell the user which file to download. Never present a stand-in as final art.
- Ask before anything that costs money. The user logs in to Cloudflare; never ask for passwords or tokens in chat, and never commit secrets. The repo is public: no private data about anybody, no paths with user names, and never the address of the live game.
