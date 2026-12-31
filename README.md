# Garmin Fitness Tracker

A private cycling dashboard for your own Garmin data. It imports your whole ride history into a
file on your computer and shows how your fitness, fatigue and power have changed over the years.
Only cycling counts: runs, swims and the rest are left out of every figure.

Everything stays on your machine: no account, no hosting, no telemetry. The only service it talks
to is Garmin, with your own key.

## Setup

You need:

- **Node 22, 24 or 26.** The SQLite library comes ready-made for these. Another version may need a
  C++ compiler.
- **[Git](https://git-scm.com/downloads)**, to get the code.
- **A Garmin account** with your rides in it. The app asks for a key that Garmin makes for you.

**1. Get the code**

```bash
git clone https://github.com/PPPPetrov/Garmin-Fitness-Tracker.git
cd Garmin-Fitness-Tracker
npm install
```

**2. Start it**

```bash
npm run dev
```

**3. Make your Garmin key**

Open <http://localhost:5273>. The first screen has a link to the page where Garmin makes the key.
Garmin shows it only once, so copy it right away.

**4. Paste it in the app and press Connect**

The import starts by itself. Garmin limits how fast it can go, so a few hundred rides take several
minutes. The app counts them, and then the screens fill in.

From then on it syncs when you open it, at most once an hour. The **Sync** button does it at any
time. No settings file is needed. What can be changed is explained in
[`.env.example`](.env.example): copy it to `.env`, and restart the app after a change.

### If something goes wrong

| You see | What to do |
| --- | --- |
| "Garmin key expired" | Press **Sync**, make a new key and paste it. |
| "Last sync failed" | The reason is in the terminal. Mostly Garmin or the internet was away: press **Sync** again. |
| A ride you corrected in Garmin is still wrong here | **Sync** looks back 30 days. `npm run sync` reads your whole history again. |
| "Port 5273 is already in use" | Set `WEB_PORT` in `.env` to a free port. `API_PORT` does the same for 8787. |
| "npm.ps1 cannot be loaded because running scripts is disabled" | Windows blocks scripts in PowerShell. Use Command Prompt instead. |
| `npm install` fails on `better-sqlite3` | Check `node --version` and use Node 22, 24 or 26. |

## The screens

| Screen | The question it answers |
| --- | --- |
| Overview | Am I fitter than I was, and how tired am I today? |
| Trends | How has my training load moved, and how did each season go? |
| Performance | Is my body getting stronger, not just busier? |
| Planning | Where will my form be on the day of an event, if I ride this much until then? |
| Activities | Where is that ride, and was it hard or easy for me? |

## How the figures are worked out

- **Fitness** and **fatigue** are 42-day and 7-day averages of Garmin's training load. **Form** is
  the difference between them: [`docs/load-model.md`](docs/load-model.md).
- **Efficiency, critical power, ramp rate and VO2 max**:
  [`docs/performance.md`](docs/performance.md).
- **The projection to an event**: [`docs/planning.md`](docs/planning.md).

A `~` marks a load estimated from power, because the ride had no heart rate. A ride with neither is
counted as not measured.

These figures describe the training you have done. They do not measure recovery, and they are not
advice. Sleep, HRV and other wellness data are not imported.

## Backup

On Activities, **Back up** saves the whole database as one file, and **Export CSV** saves the listed
rides for a spreadsheet. The backup does not hold your Garmin key, but it does hold the places you
ride, so keep it private.

To restore a backup:

1. Stop the app. On a new computer, do step 1 of [Setup](#setup) and make a folder `data`.
2. Move `garmin.db`, `garmin.db-wal` and `garmin.db-shm` out of `data`, whichever are there.
   **Leave none behind:** an old `garmin.db-wal` silently undoes the backup.
3. Copy the backup into `data` and name it `garmin.db`.
4. Start the app. On a new computer, press **Sync** and paste a Garmin key.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app |
| `npm run sync` | Imports the rides from the terminal |
| `npm run sync:fit` | The same, with the power files |
| `npm run stats` | Prints the current numbers |
| `npm test`, `npm run typecheck` | Checks the code |

## Privacy

Your rides, the Garmin token and your key are in `data/`, or the key in `.env` if you put it there.
Git ignores both. The app has
no password and answers only on this computer, so do not expose its ports.

## Licence

MIT. See [`LICENSE`](LICENSE).
