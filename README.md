# Game Studio

Jayden's game-design workspace: design questions, a live Game Doc, a sketchbook, dev requests and milestones. Plain HTML, CSS and JS with no build step. See `SPEC.md`.

## Link format

`https://ajthereal.github.io/game-studio/#k=<token>&u=<url-encoded Apps Script /exec URL>`

The first open saves the token and URL on the device and removes them from the address bar. The repo never holds them.

## Test mode

Add `?mock=1` to the address to use a fake backend stored in localStorage. A small "Test mode" tag shows in the top bar. To test failed saves, run `localStorage.setItem('gs-mock-fail','1')` in the console, then remove the key.

## Backend

`apps-script/Code.gs` keeps the placeholders `PASTE_TOKEN`, `PASTE_SHEET_ID` and `PASTE_FOLDER_ID`. Fill them in a private copy only.
