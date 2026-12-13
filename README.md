# lupa-web

The web screen of Lupa, in three parts.

| Part | What it is | Status |
|---|---|---|
| `packages/core` | TypeScript, no DOM: server calls, what a watch is and how it is doing, turning captured events into runs, routes, theme choice, line selection and keys. Tested. | working |
| `apps/web` | React 19 and Vite. Uses the same `app.css` and class names as the shipped screen, so it looks the same. The build is plain files that the server can serve from its jar. | sign-in, top bar, theme, Home, class screen with code, selection by mouse and keys, starting and stopping watches, runs and values (simple) |
| `apps/desktop` | A Tauri window around the same build. Asks for the server address on sign-in. | written, not built here (needs the Tauri system libraries) |

`src/` is the shipped plain JavaScript screen. It stays as the reference until the React screen has every
screen of it, and `core` is tested against its functions.

## Run

```
npm install
npm test                                  # core tests
LUPA_SERVER=http://127.0.0.1:7500 npm run dev   # web, on http://localhost:8080
npm run build                             # apps/web/dist
python3 tests/react_keyboard.py <lupa build dir> <sources dir>   # real-server test
```

## Not in the React screen yet

Requests, All watches, Connect, Settings, History, the drawer, the search box, the values panel with
open objects, hidden and never-read chips. They show a short note and are done in the order of
`lupa-web-gaps.md`.

## Native

- Desktop: `apps/desktop` (Tauri). The server has to answer cross-origin calls from the app's origin.
- Phone: not started. A React Native app would reuse `packages/core` and write its own screens.
