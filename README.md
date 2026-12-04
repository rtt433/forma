# Forma — personal training log

An offline-first web app for iPhone. Add it to the home screen from Safari and it works like an app, with or without internet.

## What it does
- **Today:** suggests the day type based on recent training (an upper/lower pair, then cardio or rest), but you choose. Set a focus (Push / Pull for upper days, Squat-lunge / Hinge for lower days) and tap movement patterns to avoid when something is sore.
- **Blocks:** each workout is built from blocks: a primary lift alone, a primary + auxiliary pair, or a few auxiliaries. Change a block's format or swap any exercise with one tap.
- **Due:** weekly goals (Norwegian 4x4, sprints, jumps, pistol/ATG, weighted pull-ups, running) and per-exercise reminders ("remind me if not done in N days"). Due items are suggested, never forced.
- **Logging:** sets with weight (kg/lb per set) and reps/seconds, with your last performance shown and a "copy last time" option.
- **Exercise bank:** about 150 exercises with region, role, movement pattern and Polish name, plus progress charts and history per exercise.
- **Backup:** export/import a JSON file (Files / iCloud Drive). Data is stored on the device only.

## Files
- `index.html`, `styles.css`, `app.js`: the app (no build step, no dependencies)
- `sw.js`: service worker for offline use (bump `CACHE` when releasing)
- `seed.js`: generated starting data
- `tools/exercises.py`, `tools/build_seed.py`: source for the exercise bank (the personal history file is kept private)
