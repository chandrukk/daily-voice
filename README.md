# Daily Voice

A personal voice journal for iPhone. Tap the mic and talk about your day: chores, how you feel, how work went. Check the words, then save. Later you can look back over days, weeks and months.

**Your data stays on your device.** Entries are saved only in your browser's local storage. Nothing is sent to a server, and nothing personal is stored in this repository. (Voice typing uses Apple's built-in speech recognition, the same one the keyboard mic uses.)

## What it does (v2)

| Area | What you get |
| --- | --- |
| Today | Big mic button, live words as you talk, edit before saving, and the day's timeline. Each entry gets **tags** (Work, Chores, Family, Exercise…), a **mood** worked out from your words, and the **things you did**, all changeable with one tap |
| Day at a glance | A crisp 3-sentence **summary of the day**, your **top 3** (pin your own with ☆), the mood through the day, and **Copy for Claude** for a deeper read |
| Day video | 🎬 A funny ~30-second **stick-figure video** of the day (midnight to 11 PM), with music and jingles. Save it to Photos |
| History | Every entry grouped by day with a one-line gist, search, and filters by tag, mood and date |
| Insights | Week, month and year views: summary in 3 lines, mood chart, top things, what you talked about, habits, and when you journal |
| Settings | Save and restore backups, Export CSV (with tags, mood and things done), week start, and Delete all, with Undo for single deletes |

Everything above runs on the phone. Nothing is sent anywhere. Plans and next steps are in [docs/BACKLOG.md](docs/BACKLOG.md).

## Use it

Open the GitHub Pages link: https://chandrukk.github.io/daily-voice/

- **iPhone:** open in Safari, tap Share, then **Add to Home Screen**. The first time you tap the mic, tap Allow for the microphone and speech recognition.
- If voice typing isn't offered, tap the text box and use the mic on the iPhone keyboard instead.

## Run locally

No build step. From the repo folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

- `index.html`: page shell and tab bar
- `app.js`: voice capture, entries, history, insights screens, backup, restore and CSV export
- `insights.js`: tags, mood, things done, day summary and top 3, week/month/year digests (no DOM, tested in Node)
- `reel.js`: the stick-figure day video (canvas drawing, Web Audio music, MediaRecorder)
- `tests/`: unit tests (`node --test tests/*.test.js`) and browser tests (`node tests/e2e.mjs`, needs Playwright)
- `analysis/daily_voice_starter.ipynb`: a starter notebook for the CSV export
- `styles.css`: phone-first layout, light and dark mode
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app and offline support

## CSV columns (for data science)

`date, time, weekday, hour, words, tags, mood_score, mood_label, things_done, text, id`

`tags` and `things_done` are separated by `|`. `mood_score` runs from -2 (rough) to +2 (great). See `analysis/` for a starter notebook.

## Backup format

`{ "app": "daily-voice", "version": 2, "exportedAt": "...", "entries": [ { "id", "ts", "text", "editedAt?", "tags?", "mood?" } ], "pins": { "YYYY-MM-DD": ["..."] } }`

`tags` and `mood` are only stored when you changed them by hand. Version 1 backups still restore.
