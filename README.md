# Prakhar: Smart energy, sharp decisions
A web app that monitors, forecasts and automatically manages a small solar + wind + battery plant.
**All plant data is simulated.** Built by Team Tech For Change, K.R. Mangalam University.

## Run (Node.js 18+)
    npm start          # then open http://localhost:3000

On first start the server prints an **admin invite code** (also saved in `data/admin-code.txt`, or set `ADMIN_CODE`). Use it on the Admin sign-up tab to create the first administrator. Everyone else signs up as a Viewer, can request Operator access, and an administrator approves it in Settings.

## Pages
Home, About, Sign in / Sign up, Dashboard (live data + forecast), Control (simulator, weather, faults, auto/manual), Alerts & decisions, Impact (with vs without Prakhar, energy summary, CSV export), Settings (operators only).

## Notes
- Accounts are stored in `data/users.json` (passwords hashed with scrypt). Plant control and the simulation run in the browser, so roles are enforced in the interface only.
- The forecast is a simple statistical baseline (scaled clear-sky curve), not a trained ML model.
- Impact numbers come from the simulation; the CO2 figure assumes 12 kg per diesel hour and is illustrative.