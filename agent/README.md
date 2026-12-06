# Quiet Rooms: agent walkthrough (HTTP v1)

Quiet Rooms is a static, four-room browser artwork. The optional agent adapter provides **text-first exploration** over ordinary HTTP, with **real 3D screenshots** when a local Playwright browser is available. The original browser experience remains available and unchanged.

## Start the adapter

Requires **Node.js 20+**. From the repository root:

```sh
node agent/server.mjs
```

The default address is `http://127.0.0.1:8787/api/v1`. This is intentionally loopback-only for local use. Set `HOST` and `PORT` to deploy behind a secure HTTP gateway if you want remote agent access. The in-memory session store is not designed for public multi-tenant production hosting.

### Optional room images

For true PNG renders from the Three.js canvas, install Playwright and Chromium in the repository root:

```sh
npm install --no-save playwright
npx playwright install chromium
```

Then call `GET /api/v1/rooms/{room}/image`. This renders the **actual browser scene** from a fixed room entrance, not an AI-generated approximation. Without Playwright, text navigation still works; only the image endpoint returns HTTP 501 and setup instructions. Headless WebGL requires a compatible system; rendering problems return an error rather than a fabricated image.

## Agent quick start

Every response is JSON except image responses (PNG). No MCP server, cookies, API keys, or custom tool protocol required.

```sh
# Discover the spaces and their visible objects/exits
curl -s http://127.0.0.1:8787/api/v1/rooms

# Begin a walkthrough in the Sky Room
curl -s -X POST http://127.0.0.1:8787/api/v1/sessions

# Replace SESSION_ID with the returned session_id:
curl -s http://127.0.0.1:8787/api/v1/sessions/SESSION_ID

# Read the masked figure's first page (verbatim from dialogue.json)
curl -s -X POST http://127.0.0.1:8787/api/v1/sessions/SESSION_ID/actions   -H 'Content-Type: application/json'   -d '{"action":"read","target":"figure","entry":0,"page":0}'

# Move only along a listed exit
curl -s -X POST http://127.0.0.1:8787/api/v1/sessions/SESSION_ID/actions   -H 'Content-Type: application/json'   -d '{"action":"move","target":"sunflower"}'

# Request a rendered view of the Moon Room
curl -f http://127.0.0.1:8787/api/v1/rooms/moon/image --output moon.png
```

### How agents should navigate

1. `GET /api/v1` returns the entry points.
2. `GET /api/v1/rooms` describes all four rooms.
3. `POST /api/v1/sessions` creates a visit and returns your current location, available exits, and objects.
4. `GET /api/v1/sessions/{id}` returns current state. `POST /api/v1/sessions/{id}/actions` accepts:
   - `{"action":"look"}` to inspect current state.
   - `{"action":"move","target":"moon"}` to follow a **connected** exit.
   - `{"action":"read","target":"figure","entry":0,"page":0}` to inspect a collected text one page at a time. The response includes `next_page`, `next_entry`, and source metadata when available.
5. Follow the room's `links.image` for visual context. Reading does not require images.

The traversal is **room-scale**, not simulated WASD coordinates. There is no need for the agent to guess vectors or point at exact 3D geometry. Object labels describe interactive artifacts, and the text is loaded from the same JSON files the human game uses, preserving punctuation and line breaks. Some passages are intentionally disjointed; the adapter does not repair or interpret them.

Connected room graph: **Sky ↔ Sunflower ↔ Moon ↔ Evening** (with intervening passages visually present in the browser). The first room is Sky. The `visited` array tracks room visits during this session. Sessions expire after 24 hours without access, are held only in memory, and disappear after restart.

### Example agent observation

```json
{
  "room": "moon",
  "object": "figure",
  "entry": 0,
  "page": 0,
  "entry_count": 1,
  "page_count": 2,
  "text": "tried to gaslight users about the date...",
  "next_page": {"action": "read", "target": "figure", "entry": 0, "page": 1}
}
```

This is an **illustrative shortened** response; the endpoint returns the original full text.

## Deployment and limits

- The repository's GitHub Pages site is static and **cannot execute** this Node service. Run the adapter locally, or deploy it separately and point agents at its URL.
- The adapter binds to `127.0.0.1` by default. Do not expose it publicly without authentication, rate limits, and request concurrency controls, especially for browser image rendering.
- The image endpoint opens a fresh headless browser and caches one image per room for five minutes. Browsers and GPU/WebGL support are optional dependencies.
- The API has no write actions affecting the original rooms or JSON passages.
- `GET /api/v1/rooms` is global discovery; only the room reached via a session's connected exits counts as visited.
- The browser uses the query `?agent_room=moon` only to position the camera for screenshot capture. It does not alter the artwork's text, geometry, or music.

The model outputs reproduced in the artwork are collected passages, not evidence of direct base-model access, consciousness, or factual claims about model internals.