# game-studio — rules for Claude

- Read SPEC.md before any change. It is the source of truth; update it when a decision changes.
- Jayden (Game Designer) learns design, not code. Never add AI-generation features to the Studio.
- Code is written by Sonnet agents; the main Claude plans and checks the result (run the Playwright check in `?mock=1` before pushing).
- Plain HTML/CSS/JS, no build step. English UI. Never fail silently.
- Public repo: never commit the Apps Script token, URL, Sheet ID or folder ID. `apps-script/Code.gs` keeps placeholders; the filled copy goes to AJ as a .txt.
- Data lives in the Google Sheet "Game Studio Data" (append-only). Claude reads/writes it with the Google Sheets connector.
- Small commits with plain messages.
