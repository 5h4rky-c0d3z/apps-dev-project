# Re-Pair backend

This is the Node.js and SQLite backend from Re-Pair Beta v0.5.0. It handles sign-in and roles, provider verification, Smart Matching, service and vehicle distress requests, conversations, reviews, notifications, reports, and audit history. The server creates a local database from `schema.sql` and applies compatible schema updates at startup.

Use Node.js 24. From the repository root:

```powershell
npm --prefix backend/re-pair test
npm --prefix backend/re-pair start
```

The API starts without the UI. While it is running, open `http://127.0.0.1:3000/api/me` to check that it responds with `{"user":null}` before sign-in. The full app is available at `http://127.0.0.1:3000` after adding the separate `frontend-app/` folder at the repository root. Stop it with **Ctrl+C**.

Local loopback startup creates demonstration accounts unless `REPAIR_DEMO=0`. The local database and SQLite sidecar files stay under `data/` by default. The workflow test uses a temporary database.

## Runtime settings

| Setting | Use |
| --- | --- |
| `HOST` | Defaults to `127.0.0.1`. A hosting environment usually needs `0.0.0.0`. |
| `PORT` | Defaults to `3000`. Use the host-provided port when available. |
| `REPAIR_DB` | SQLite file path. Use a persistent writable path for a deployed instance. |
| `REPAIR_DEMO` | Set to `0` in the hosting environment. Start with a fresh database. |
| `REPAIR_HTTPS` | Set to `1` when the public URL uses HTTPS. This makes the session cookie secure. |
| `REPAIR_ADMIN_EMAIL`, `REPAIR_ADMIN_PASSWORD` | Set through the host's secret settings for the first startup with a fresh database. Remove them after you verify admin sign-in. |

Start the deployed app from the repository root with `npm --prefix backend/re-pair start` after both parts have been integrated. The server hosts the UI and API at the same address. This import keeps the original Laravel scaffold available. The Re-Pair server entry point is `server.mjs`.
