# Gym Tracker

A personal gym schedule and workout tracker that runs in your phone's browser and installs to the home screen. No account, no server: all data stays on the device.

## Features

- **Weekly schedule**: name each day (Push, Pull, Legs, Rest…) and pick its exercises with target sets × reps (or minutes for cardio). Fully editable.
- **Workout logging**: start today's workout (or any other day's), and weights from your last session are filled in. Log weight and reps per set, tick sets off, tick a whole exercise off, add or remove sets and exercises on the fly, log cardio minutes and distance, and add notes per exercise and per workout. A 🏆 appears the moment you beat your PR.
- **History**: every workout with sets, volume, duration and PRs. Tap one to edit or delete it.
- **Progress charts**:
  - Consistency calendar for the last 16 weeks, plus workouts per week and week streak
  - Per-exercise progression: estimated 1RM, heaviest set, or volume (minutes for cardio)
  - Weekly sets or volume per muscle group against your previous 4-week average, flagging muscles you're training less than usual
  - Total weekly volume for the last 12 weeks
  - Personal records table
- **kg or lb**, switchable any time in Settings.
- **Works offline** once opened (service worker), and installs as an app.
- **Backup**: export and import all data as a JSON file from Settings.
- **Demo data**: Settings → "Load demo data" fills 10 weeks of fake workouts so you can see the charts (it replaces your data, so use it before you start logging or after exporting a backup).

## Try it on your phone

The app is plain static files, so GitHub Pages can host it for free:

1. In this repo on GitHub go to **Settings → Pages**.
2. Under **Build and deployment**, set Source to **Deploy from a branch**, branch **main**, folder **/ (root)**, and Save.
3. After a minute it's live at `https://aman-tanwar07.github.io/gym-tracker/`.
4. Open that on your phone, then:
   - **iPhone (Safari)**: Share → **Add to Home Screen**.
   - **Android (Chrome)**: ⋮ → **Install app** / **Add to Home screen**.

Data is stored per browser, so log from the installed app (or always the same browser) and export a backup now and then.

## Run locally

Any static file server works, for example:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Project layout

| File | What it does |
|---|---|
| `index.html` | App shell and bottom tab bar |
| `styles.css` | Mobile-first styles, light and dark mode |
| `js/app.js` | Screens: Today, workout logger, Schedule, History, Progress, Settings |
| `js/store.js` | Data model, localStorage persistence, PR and volume calculations |
| `js/charts.js` | Small dependency-free SVG charts with tap tooltips |
| `sw.js` | Service worker for offline use (bump `VERSION` when files change) |
| `manifest.webmanifest`, `icons/` | Install-to-home-screen metadata |

Weights are stored in kg internally and converted for display. Estimated 1RM uses the Epley formula, capped at 12 reps.

## Ideas for later

- Bodyweight and measurements tracking
- Rest timer between sets
- Sync across devices (would need a small backend or cloud storage)
