# Transport Tracker · Mainali Tour & Travels

A small web app that replaces the daily Excel sheet Mehboob keeps for the cars and drivers.
Mehboob fills in the same columns as before (driver, pax, place of visit, collection, remarks,
expenses) and records when a driver hands in the cash he collected. The owner gets a live dashboard,
how much cash each driver is holding (with a statement per driver), and a log of every entry and edit.

The plan behind it (features, roles, hosting, next steps) is in [docs/PLAN.md](docs/PLAN.md).

## Run it

You need [Node.js](https://nodejs.org) 18 or newer (the LTS download). Nothing else to install.

- **Mac:** double-click `Start Tracker.command` (the first time, right-click it → Open, because it's
  a downloaded script). It uses Node from your PATH, or finds a Node folder you unzipped into
  Downloads (like `~/Downloads/node-v26.13.1-darwin-arm64`). **Windows:** double-click `Start Tracker.bat`.
- Or in a terminal: `node server.js`

It opens http://localhost:3000. Set distinct `OWNER_PIN` and `STAFF_PIN` values before first use.
For an existing offline demo, the local logins are in the private `data/db.json` file.
The owner can see which accounts still use a default PIN under **Import / export → Logins and PINs**.
Change each one before entering real data. Anyone can also
change their own PIN with **My PIN** (next to Log out) by typing their current PIN first.

The first start creates `data/db.json` with **made-up demo data** (45 days, the 13 drivers from
the sheet) so the dashboard has something to show. To use your real data:

1. Log in as owner and open **Import / export**.
2. Click **Remove demo entries**.
3. Pick your `Transport Tracker.xlsx`. Each sheet named like `261126` becomes 26 Nov 2026.
   Importing the same file again replaces those days rather than adding them twice.

Other commands:

```bash
node scripts/seed.js --reset          # replace everything with fresh demo data
node scripts/seed.js --reset --empty  # start with an empty tracker (drivers and places kept)
PORT=8080 DATA_DIR=/var/tracker node server.js   # different port / data folder
```

## Online (Vercel + a Postgres database)

The same app runs online so Mehboob can use it from a phone and the owner can check from anywhere.
Vercel serves the pages and runs `api/index.js` for the data. The data is kept in a Postgres
database, in its own `tracker` section. The easiest database is a free **Neon** one added from
inside Vercel, which fills in the database address by itself. Any Postgres works (Supabase too).

One-time setup:

1. **Add a database.** In the Vercel project, open **Storage → Create Database**, pick **Neon**
   (Serverless Postgres), choose the free plan and the **Mumbai (ap-south-1)** region, and connect it
   to this project. Vercel adds the database address to the project's settings for you (the tracker
   finds it whether it's called `DATABASE_URL`, `POSTGRES_URL` or `STORAGE_URL`, with or without a prefix).
2. **Set the first PINs.** Under **Settings → Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `OWNER_PIN` | the owner's PIN (4 to 8 digits) |
   | `STAFF_PIN` | Mehboob's PIN |

   They replace the demo PINs (also on a tracker that was already running with them), so the demo
   PINs stop working online. A PIN changed in the app is never overwritten. Change PINs and add staff
   logins in the app under **Import / export → Logins and PINs**.
3. **Redeploy** (Deployments → the latest one → Redeploy). The first visit creates the tables and the
   demo entries. Remove the demo entries and import the Excel from **Import / export** when you're
   ready. Set `NO_SEED=1` as well to start empty.

With another Postgres instead of Neon, put its address in `DATABASE_URL` yourself (for Supabase, use
the **Transaction pooler** address from **Connect**, because Vercel can't reach the direct one).

Online, 10 wrong PINs from one place lock that place out for 15 minutes.
The public login page never lists PINs. Hiding them does not invalidate an existing PIN.

## Dated backups

1. On the live site, sign in as owner and choose **Import / export → Download dated backup**.
   Save the ZIP with the five CSVs for drivers, places, trips, expenses and handovers.
   Its README includes the export time in India, environment, record counts and Git version when available.
   Keep separate database backups for settings, logins and activity history.
2. On a Mac with Git installed, double-click **Back Up Tracker.command**. Open the newest folder in
   **Backups**. It contains the committed source, Git history, tracked edits and the private local
   `data/db.json` if present. Untracked files other than the local database are excluded.
   **README.txt** gives the backup time, commit time and last local data change. All use India time.
3. Copy the ZIP and the entire dated folder to an encrypted SSD. Keep earlier folders.
   Check the copy with `shasum -a 256 -c SHA256SUMS` inside the copied folder and test the ZIP with
   `unzip -t`. Do not share the desktop backup because it can contain local PINs.

For a recovery test, use a separate empty tracker. Import the five CSVs individually using
**Import CSV**. Rows with matching IDs are updated, so avoid testing against the live tracker.

## Daily totals for the money sheet

Trips use Cash or UPI. The app counts older `T`, `T (online)` and `online` entries as UPI for
display, CSV exports and the online total. It leaves stored history intact. Blank payment methods
contribute to the overall collection only.

`GET /api/daily-totals?key=...&from=2026-12-17` gives each day's money in (done trips), cash and online
split, and expenses (opening balance left out, demo entries left out). It is read-only and shows only
totals. It works only when `SHEET_SYNC_KEY` (16 or more characters) is set in Vercel and the same key is
passed; otherwise it answers "Not found". The "Mainali Money In & Out Dashboard" Google Sheet reads it every
hour with a small Apps Script to fill its Transport tab.

The cashbook app (Mainalis_cashbook) reads the same totals live, each time its Transport pages load, with
its own key: `CASHBOOK_SYNC_KEY` here, and the same value as `TRACKER_SYNC_KEY` in the cashbook's Vercel
project. Either key works; changing one does not break the other reader.

To try the online version on your own computer: `npm install`, then
`DATABASE_URL=postgres://... node server.js`.

## What's where

| Path | What |
|---|---|
| `server.js` | Runs the tracker on your own computer (web pages + API, data in `data/db.json`) |
| `lib/tracker.js` | The JSON API: roles, logins and PINs, activity log, CSV export/import, Excel day import |
| `lib/store-file.js`, `lib/store-pg.js` | Where the data is kept: a JSON file, or Postgres (online) |
| `api/index.js`, `vercel.json` | The online version on Vercel |
| `public/` | The web app (plain HTML, CSS, JavaScript) |
| `public/vendor/xlsx.core.min.js` | SheetJS 0.18.5 (Apache-2.0), reads the .xlsx in the browser |
| `scripts/seed.js` | Demo data in the same shape as the Excel sheet |
| `public/brand/` | Mainali Tour & Travels logo (animated and static) and the knot emblem, adapted from the Mainali Hospitality artwork |
| `public/fonts/` | DM Sans and Inter (SIL Open Font License), bundled so the app works offline |
| `data/db.json` | The data (not committed; back it up) |
