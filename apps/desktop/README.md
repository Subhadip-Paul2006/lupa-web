# Lupa desktop

A window around the same web build (`apps/web`). It adds one thing the browser page does not need:
the address of the Lupa server, asked for on the sign-in screen and kept on this computer.

Run: `npm run desktop` from the repository root (needs Rust and the Tauri system libraries,
see https://tauri.app/start/prerequisites/).

The server must accept calls from the app's origin (`tauri://localhost`, or `http://tauri.localhost`
on Windows). Until the server sends the cross-origin headers for a configured origin, the
desktop window cannot sign in to it.
