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

## Stage 2 and 3 additions
- **Profile:** change password (signs out other devices), sign out everywhere, alert notification settings.
- **History:** readings are saved on the server (`data/history.json`) every 20 s while an Operator or Admin is signed in; view by plant and date range. Viewers get a 403 if they try to save, so this part is enforced on the server.
- **Report:** print or save as PDF with the logo and a chart, or create a read-only share link (`/#r-<id>`, opens without login).
- **Alerts:** browser pop-ups plus simulated SMS / WhatsApp (outbox only, nothing is really sent). Rule: critical only, or warnings too.
- **Guided demo:** a 3-minute scripted story on a fresh plant; your own plant is restored afterwards.
- **Learned forecast:** a small TensorFlow.js network trained in the browser, compared with the baseline on unseen readings (loads TF.js from jsDelivr, so it needs internet).
- **Map, Planner (solar and battery sizing, diesel savings in rupees with editable assumptions), Hindi / English toggle** (navigation and the new pages only).
- **Hardware endpoint:** an Admin generates a device key; an ESP32 posts to `/api/ingest`:

      curl -X POST http://HOST:3000/api/ingest -H "X-Device-Key: KEY" -H "Content-Type: application/json" \
        -d '{"plant":0,"solar":12.3,"wind":3.1,"load":9.8,"soc":64}'

  Readings are range-checked and the latest one per plant is shown on the History page. They do not yet drive the dashboard simulation.