# Daily Voice

A personal voice journal for iPhone. Tap the mic and talk about your day: chores, how you feel, how work went. Check the words, then save. Later you can look back over days, weeks and months.

**Your data stays on your device.** Entries are saved only in your browser's local storage. Nothing is sent to a server, and nothing personal is stored in this repository. (Voice typing uses Apple's built-in speech recognition, the same one the keyboard mic uses.)

## What it does (v1)

| Area | What you get |
| --- | --- |
| Today | Big mic button, live words as you talk, edit before saving, timeline of the day's entries with edit and delete, and a way to step back to earlier days |
| History | Every entry grouped by day, a search box (for example "walk" or "laundry"), entry count, days journaled, and your current streak |
| Settings | Save backup and Restore backup (to Files or iCloud Drive), Export CSV for analysis, help with voice permissions, and Delete all |

Coming next: automatic tags (Chores, Work, Exercise, Mood and more), mood worked out from what you say, and daily, weekly and monthly insights.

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
- `app.js`: voice capture, entries, history, backup, restore and CSV export
- `styles.css`: phone-first layout, light and dark mode
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app and offline support

## CSV columns (for data science)

`date, time, weekday, hour, words, text, id`

## Backup format

`{ "app": "daily-voice", "version": 1, "exportedAt": "...", "entries": [ { "id", "ts", "text", "editedAt?" } ] }`
