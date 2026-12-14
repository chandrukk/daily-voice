# Daily Voice

A personal voice journal for iPhone. Tap the mic and talk about your day: chores, how you feel, how work went. Check the words, then save. Later you can look back over days, weeks and months.

**Your data stays on your device.** Entries are saved only in your phone browser's own database (IndexedDB). Nothing is sent to a server, and nothing personal is stored in this repository. (Voice typing uses Apple's built-in speech recognition, the same one the keyboard mic uses.)

## What it does (v3)

| Area | What you get |
| --- | --- |
| Today | Big mic button, live words as you talk, edit before saving, and the day's timeline. Each entry gets **tags** (Work, Chores, Family, Exercise…), a **mood** worked out from your words, and the **things you did**, all changeable with one tap |
| Catch up | 📅 Missed a day or two? Today shows **Nothing for Tuesday or yesterday. Add one?** with a button per day (last 7 days). **Today · Yesterday · Pick a date** sit right above the mic, so you choose the day before you talk |
| Your day | Before 9 PM: **your day so far** (things done, mood through the day). After 9 PM: a crisp 3-sentence **summary**, your **top 3** (pin your own with ☆), and **Copy for Claude** for a deeper read. The time is a setting (9, 10 or 11 PM) |
| Evening wrap-up | 🌙 After the cutoff: check your top 3, answer one question by voice (saved as a Reflection), then watch your day video. Counts evenings in a row |
| Open loops | Things you said you need to do ("I need to call the dentist") show up with ✓ and ✕. When a later entry says you did it, the app points it out. Closed loops can make the top 3 |
| Looking back | **On this day** (a week, a month and a year ago) and a tappable **week story** that ends with a 45-second week video |
| Edit your day | ✏️ Tap **Edit summary and top 3** on the day card and write it your way. The day video, week story and Insights use your words; your entries stay as they were. **Back to automatic** undoes it |
| Remembered fixes | Fix a misheard word once ("anger kit" → "younger kid"), tap **Always fix**, and new entries get fixed too |
| Day video | 🎬 A funny ~30-second **stick-figure video** of the day (midnight to 11 PM), told in Morning, Afternoon and Evening chapters, with your people as the cast, music that fits your mood, your line of the day and your top 3. Pick a vibe (Fun, Sitcom, Trailer, Nature), a 15 s cut or 🔒 Private, then save it to Photos in full HD with a cover picture. Your figure's look is in Settings |
| Cartoon video | ✨ A richer **cartoon** take on the same day video, beside the stick one: illustrated avatars of you and your people (set their looks in Settings → **Your cartoon cast**), a set for each activity (a volleyball court, the kitchen, the office, the school bus), camera moves, captions and warmer music. Still all on the phone, no photos |
| Morning intention | ☀️ Before noon, say one thing you want to get to today. The evening wrap-up asks if it happened; if not, it becomes an open loop |
| Gentle streak | 📅 **Days logged this month** and a run that allows **one rest day a week**, so one missed day never resets it. After a few days away, Today says **Welcome back**, never a guilt trip |
| Rough days | 🌱 On a low evening, one line from **your own past**: what you'd done on low days that came before a better next day ("a walk"). Only shown when your entries back it up |
| History | 💬 **Ask your journal** in plain words ("When did I last go to the gym?", "What did I do last week?", "How was my mood in November?"), answered on the phone with the dates and words behind it. Every entry grouped by day with a one-line gist, search, and filters by tag, mood and date |
| Insights | Week, month and year views: summary in 3 lines, videos, top 5 life themes (tap one for its **story over time**), 👥 **People** (who came up, your mood on those days, what you did together), mood faces, **best day of the week** (mood by weekday), 😴 **sleep and mood** (from words like "slept badly" or "8 hours of sleep"), habits, and when you journal. ✨ **Year Wrapped**, shareable as a picture |
| Settings | Save and restore backups, Export CSV (with tags, mood and things done), when the day is done, week start, remembered fixes, and Delete all, with Undo for single deletes |

Everything above runs on the phone. Nothing is sent anywhere. Plans and next steps are in [docs/BACKLOG.md](docs/BACKLOG.md).

## Use it

Open the GitHub Pages link: https://chandrukk.github.io/daily-voice/

- **iPhone:** open in Safari, tap Share, then **Add to Home Screen**. The first time you tap the mic, tap Allow for the microphone and speech recognition.
- If voice typing isn't offered, tap the text box and use the mic on the iPhone keyboard instead.

## Open it in one tap (quick capture)

Daily Voice opens on **Today with the mic at the top** whenever you come back after 10 minutes or more (Settings → **Open ready to talk**). To launch it from the side of the phone:

1. Open the **Shortcuts** app, tap **+** to make a new shortcut, and name it **Daily Voice**.
2. Add the action **Open URLs** with `webapp://chandrukk.github.io/daily-voice/`. This opens the **home-screen app** (iOS 16.4 or later), not Safari.
3. Run it once to check that the Daily Voice app opens.
4. Pick a trigger:
   - **Action button** (iPhone 15 Pro and later): Settings → **Action Button** → swipe to **Shortcut** → choose **Daily Voice**.
   - **Back Tap** (any recent iPhone): Settings → **Accessibility** → **Touch** → **Back Tap** → **Double Tap** → choose **Daily Voice**. Now a double tap on the back of the phone opens it.
   - **Lock Screen or Control Center:** add the shortcut as a widget or control.

Don't put the `https://` address in a shortcut: that opens Safari, and Safari keeps its own separate journal, so entries saved there won't show in the home-screen app.

In a browser, `https://chandrukk.github.io/daily-voice/?new=1` opens straight to the text box with the cursor in it.

## A 9 PM reminder (iPhone Shortcuts)

Web apps can't schedule their own notifications on iPhone, so set this up once:

1. Open the **Shortcuts** app, tap **Automation**, then **+** and **Time of Day**.
2. Pick **9:00 PM** (or your cutoff time), **Daily**, and **Run Immediately**.
3. Add the action **Open URLs** with `https://chandrukk.github.io/daily-voice/` (or **Open App** if you prefer a notification first, choose **Run After Confirmation**).
4. Tap **Done**. At 9 PM your phone opens Daily Voice, ready for the wrap-up.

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
- `explore.js`: Ask your journal, People and Theme threads (no DOM, tested in Node)
- `version.js`: the app version; bump it with every release
- `reel.js`: the stick-figure day video (canvas drawing, Web Audio music, MediaRecorder)
- `tests/`: unit tests (`node --test tests/*.test.js`) and browser tests (`node tests/e2e.mjs`, needs Playwright)
- `analysis/daily_voice_starter.ipynb`: a starter notebook for the CSV export
- `styles.css`: phone-first layout, light and dark mode
- `sw.js`, `manifest.webmanifest`, `icons/`: installable app and offline support

## CSV columns (for data science)

`date, time, weekday, hour, words, tags, mood_score, mood_label, things_done, text, id`

`tags` and `things_done` are separated by `|`. `mood_score` runs from -2 (rough) to +2 (great). See `analysis/` for a starter notebook.

## Backup format

`{ "app": "daily-voice", "version": 3, "exportedAt": "...", "entries": [ { "id", "ts", "text", "editedAt?", "tags?", "mood?" } ], "pins": { "YYYY-MM-DD": ["..."] }, "dayEdits": { "YYYY-MM-DD": { "summary?", "top3?": ["..."] } }, "fixes": [ { "from", "to" } ], "wraps": { "YYYY-MM-DD": true }, "loops": { "<entryId>|<item>": { "state": "done|dismissed", "at" } }, "settings": { "cutoff", "weekStart" } }`

`tags` and `mood` are only stored when you changed them by hand. Open loops themselves are worked out from the text; only what you did with them is stored. Version 1 and 2 backups still restore.

## Updates

The app checks for a newer version each time you open it. If you're not typing, it refreshes by itself; otherwise a "New version ready · Update now" bar appears. Settings shows the version you're on. Release checklist: bump `DV_VERSION` in `version.js` (the offline cache name comes from it).
