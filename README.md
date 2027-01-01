# Influencer Campaign Platform

**Influencer campaigns, from shortlist to client approval to results.**

[Website](https://lokislayer87.github.io/influencer-campaign-platform/) · [Team app](https://lokislayer87.github.io/influencer-campaign-platform/app/) · [Client portal](https://lokislayer87.github.io/influencer-campaign-platform/app/client/)

![The agency overview](site/img/overview.jpg)

Agencies often run campaigns across spreadsheets, PDFs and chat. Creators get double-booked, approvals stall, and clients wait for results. This platform puts the whole campaign in one place, with a separate portal for clients.

## Use the app

Open it in a browser, or install it from the browser menu to use it like any other app, offline too. Sample accounts are on the sign-in pages:

| Sign in as | What to look at |
|---|---|
| [CEO (Admin)](https://lokislayer87.github.io/influencer-campaign-platform/app/?as=admin) | The campaign board, adding creators, managing access |
| [Intern (Read only)](https://lokislayer87.github.io/influencer-campaign-platform/app/?as=viewer) | The same workspace with nothing to change |
| [Marketing Head (Client)](https://lokislayer87.github.io/influencer-campaign-platform/app/client/?as=client) | Campaign cards, approving or declining creators, requesting someone else |

Changes are kept in your browser and shared between both portals: decline a creator as the client, then sign in as the agency to see it. Nobody else sees them. All people, brands and numbers are invented.

## What it does

- **Two sign-ins:** a team workspace and a client portal
- **Four access levels:** admin, editor, read only and client
- **Shared creator database:** duplicates are caught by handle, and spreadsheets can be imported
- **Live availability:** overlapping bookings are refused
- **Client approval:** approve or decline each creator, change a decision before the list is finished, and request someone else. This works on running campaigns too
- **Results:** reach, engagement and clicks by post, creator and campaign

![A client reviewing creators in the campaign window](site/img/review.jpg)

## How it is built

- `shared/core.js`: every business rule, independent of where it runs
- `server/`: HTTP, sign-in and SQLite storage, using only what comes with Node
- `public/`: both portals in plain JavaScript
- `demo/` and `site/`: the public app and landing page, published to GitHub Pages

The public app runs the same rules and screens as the server version, but keeps its records in your browser. The access limits are only truly enforced in the server version, where clients' data is filtered before it is sent.

The tests cover access for every role, what clients can receive, double bookings made at the same moment, and sign-in limits.

```bash
npm test
```

## Run the full version

Needs Node 22.13 or newer, and nothing to install. Sample logins are printed in the terminal.

```bash
npm run sample
```

To host it, run the `Dockerfile` with a persistent disk at `/data` behind HTTPS, and set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the first admin. `render.yaml` does this on Render's paid plan. Run one copy only.

| Setting | Meaning |
|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First admin, used only while the database is empty |
| `DB_FILE` | Database file, `/data/platform.db` in Docker |
| `CLIENT_IP_HEADER` | Header in which your host's proxy puts the visitor's address, used to limit password guessing |

A clean copy of the database is saved to `/data/backups` every day, and the last 14 are kept.
