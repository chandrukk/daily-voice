# Daily Voice backlog: insights, summaries and next improvements

_Last updated 15 Dec 2026 (M8: your 2 kids, sized by age, in both day videos)._

**Status:** Chandru picked R1 and R2, then the stick-figure day video (Epic G). All three are **built** in this PR. R3 (AI summaries) and R4 (deeper insights) are parked for later. On 1 Dec, after a day of real use, Chandru's fixes (Epic H) and Claude's top 3 next-level ideas (Epic I) were added, and Chandru said go for all six, on the phone with no AI. Both epics are **built** (see "How it was built" under each).

**7 Dec 2026:** after a week of daily use, Chandru asked for a better Insights tab (a mood view that explains itself, and top 5 life themes instead of routine like "took a bath") and for the recap videos to be easy to find. That is **Epic J, built** in this PR. Two expert reviews of the market's best journaling and mood apps produced **Epic K**, a prioritized list of new ideas adapted to Daily Voice. Later on 7 Dec Chandru approved the top 5 (K1 to K5): **built** in the next PR, with a full QA pass. K6 to K15 stay **pending**.

**7 Dec 2026, next batch:** after trying the app that morning, Chandru approved the next five significant items plus one add-on, all on the phone with no AI: **F2** bigger storage (IndexedDB), **K8** Ask your journal (also covers E1), **K7** People, **K10** Theme threads, **K11** Morning intention, and **sharing Year Wrapped as a picture**. All **built** in one PR, with a full QA pass (see "How the next batch was built" under Epic K). Still pending: K6, K9, K12, K13, K14, F4. Parked: K15 / Epic C (anything that sends text off the phone).

**11 to 13 Dec 2026:** **F13** catch up on missed days (PR #14) and **Epic L** a better day video (PRs #15 and #16) are built. On 13 Dec Chandru picked **F5** ideas under the mic and **F14** a tag check with your own tags: built in one PR with a QA pass. **F9** ("yesterday I…" in what you say) was wrongly marked built and is back to pending; Chandru declined it for now on 11 Dec. Still pending: **K9/F10** app lock. Parked: **Epic C / K15 / E2** (anything that sends text off the phone).

**14 Dec 2026:** Chandru asked whether the app could make AI-quality videos (like Sora or Veo) with avatars of him and the kids, keeping the stick video. Claude can't generate video, and the paid services would need an API key, a small backend and uploading the kids' photos. Chandru chose the **free middle ground**: **Epic M**, a second, richer **✨ Cartoon** day video made entirely on the phone. **Built** in one PR with a QA pass.

**8 Dec 2026, everyday extras:** Chandru approved the next five, all on the phone with no AI: **F4** quick capture, **K6** forgiving streak, **K12** best day of the week, **K13** lift ideas on rough days and **K14** sleep as a factor. All **built** in one PR with a QA pass (see "How the everyday extras were built" under Epic K). The optional Face ID lock (**K9**) was offered and stays **pending** until Chandru decides.

**How to read status:** ✅ built · ⏳ pending (not started) · 🟡 partly built.

## 1. Where we are

**v1 is live and working on iPhone.** You tap the mic (or use the keyboard mic), talk, check the words and save. Entries are kept as text only in the phone's browser storage, with History, search, streak, backup, restore and CSV export.

**Was any of this in the backlog already?** Partly, but only as one-line ideas. The original plan (Plan the Daily Voice journal app thread) and the README's "Coming next" line list:

| Original idea | Status | What this backlog does with it |
| --- | --- | --- |
| Step 2: auto-tags (Chores, Work, Exercise, Mood, Family) and a mood worked out from speech | Not built | Kept, written up as Epic A with acceptance criteria |
| Step 3: daily, weekly and monthly views (what you did most, mood trend, streaks, work vs home days) | Not built | Kept and expanded into Epics C and D |
| Step 3: "Copy week for Claude" button | Not built | Kept, moved earlier (Epic B, story B4) because it's cheap and gives good summaries on day one |
| A crisp summary of each day | **Missing** | New: Epic B |
| Top 3 things of the day | **Missing** | New: Epic B |
| Year view and year in review | **Missing** | New: Epic D |
| Ask questions of your journal ("when did I last…") | **Missing** | New: Epic E |

So the answer is: **enhance and add.** The summary and top 3 ideas you described were not written down anywhere, and the insights that were listed had no acceptance criteria.

## 2. Key design choices

### 2.1 Who writes the summary? (the big one)

The app is a static GitHub Pages site and your journal lives only on your phone. There's no server of ours that could run AI. That leaves four realistic options:

| Option | How it works | Quality | Privacy | Cost and setup | Verdict |
| --- | --- | --- | --- | --- | --- |
| **A. On-device rules** | JavaScript in the app: keyword tags, a mood word list, and "extractive" summaries that pick your own most informative sentences | Fair. Good for counts, tags, trends and top items; summaries read like quotes rather than prose | Best: nothing leaves the phone | Free, works offline | **Foundation. Build first.** Every chart and pattern runs on this. |
| **B. Copy for Claude** | A button copies the day/week as a ready-made prompt; you paste it into the Claude app | Excellent | You choose each time what to share | Free with your Claude plan, one extra tap | **Build early.** Near-zero effort, great results while A matures. |
| **C. Claude API with your own key** | You paste an Anthropic API key into Settings once; the app calls the API directly from the phone to write summaries automatically | Excellent, fully automatic | Journal text for that period goes to Anthropic's API. Off by default, opt-in, clearly labeled | A few cents a month (estimate below); needs an Anthropic Console account and key | **Optional add-on.** Best experience; your call on privacy. |
| D. AI model running inside the browser | Download a small language model into Safari | Poor to fair on iPhone | Best | Large download, slow, memory limits in Safari | Not recommended for now |

**Recommendation:** build A as the base, ship B alongside it, then add C as an opt-in switch. The app always works without AI; AI only makes the words nicer.

**Cost estimate for option C** (Anthropic list prices as of Nov 2026, per million tokens): a busy day of talking is about 2,000 words, roughly 3,000 tokens in and 300 out.

| Model | Per day | Per month (daily + weekly + monthly roll-ups) |
| --- | --- | --- |
| Claude Haiku 5.5 ($0.10 in / $0.50 out) | well under 1 cent | about 1 to 2 cents |
| Claude Opus 5.5 ($4 in / $20 out) | about 2 cents | about 60 to 80 cents |

Notes for C: the key would be stored only on the phone (like the journal). Calling the API straight from a browser needs Anthropic's direct-browser-access header, which is meant for exactly this "bring your own key" case; a small spike (story C0) confirms it works from the iPhone home-screen app before we build on it.

### 2.2 Summarize in layers, not all at once

Year summaries shouldn't re-read every word you said all year. Instead:

```
entries ─▶ day digest ─▶ week digest ─▶ month digest ─▶ year digest
           (tags, mood,   (built from 7    (built from     (built from
            top 3, gist)   day digests)     week digests)   month digests)
```

Each digest is saved, with a fingerprint of the entries it came from. If you edit or add an entry, only that day and the layers above it are rebuilt. This keeps the app fast, keeps API costs tiny, and makes week/month/year views instant.

### 2.3 Enrich each entry once, keep the original

Each entry keeps your exact words. Tags, mood score and "things done" are stored next to it as derived fields that can always be recalculated, and any tag you change by hand wins over the automatic one. Backup files gain these fields (backup format version 2, still able to restore version 1 files).

### 2.4 Storage headroom

A typical entry is about 400 bytes. At 8 entries a day that's roughly 1.2 MB a year, and Safari allows about 5 MB for this kind of storage. That's 3+ years before it matters. Story F2 moves to IndexedDB (much bigger) before we get near the limit, and F1 asks Safari to treat the data as "persistent" so it isn't cleared.

## 3. User stories and acceptance criteria

Format: **As** Chandru, **I want** … **so that** … Acceptance criteria are written Given / When / Then. Size: S (under a day), M (1 to 3 days), L (3+ days).

### Epic A: Understand each entry (on-device)

**A1. Auto-tag entries (M)**
As Chandru, I want each entry tagged automatically (Work, Chores, Exercise, Health, Family, Social, Food, Errands, Learning, Rest, Mood), so that I can see where my time and attention go without typing anything.
- Given I save "did the dishwasher and laundry, then a 30 minute walk", when it is saved, then it shows the tags Chores and Exercise.
- Given an entry matches no keywords, then it is tagged Other, never left blank.
- Given the same text, the same tags always come back (no randomness).
- Tagging takes under 50 ms per entry on an iPhone and works offline.
- Given I have older entries from v1, when I open the new version, then all old entries are tagged once in the background.

**A2. Fix a tag with one tap (S)**
As Chandru, I want to tap a tag to remove it or add another, so that the patterns reflect what really happened.
- Given I change a tag, when the entry is re-processed later, then my change is kept.
- Given I edit the entry's text, then automatic tags refresh but my manual tags stay.

**A3. Mood worked out from what I say (M)**
As Chandru, I want the app to read my mood from my words, so that I never have to rate myself.
- Each entry gets a mood score from -2 to +2 and a label: Rough, Low, Okay, Good, Great.
- "great mood today, went for an evening walk" scores Good or Great; "hard day at work, exhausted" scores Low or Rough; "did the laundry" scores Okay (neutral).
- Simple negation is handled: "not bad" is not negative, "not great" is not positive.
- Given I tap the mood label, I can change it, and my choice wins.
- A test set of at least 40 example sentences lives in the repo, and the scorer gets at least 80% of them within one step of the expected label.

**A4. Pull out the "things done" (M)**
As Chandru, I want the app to spot the concrete things I did ("did the dishwasher", "finished the report", "called Mom"), so that summaries and top 3 lists are made of real actions.
- Phrases starting with action words (did, finished, went, called, cleaned, cooked, fixed, sent, met, bought, walked, ran, paid…) are captured as short items of at most 8 words.
- Given I mention the same thing twice in a day, it appears once.
- Items show as small chips under each entry and are included in the CSV export.

### Epic B: Make sense of a day

**B1. Day card: the day at a glance (M)**
As Chandru, I want a card at the top of each day, so that I see what happened without reading every entry.
- The card shows: number of entries, time span (first to last), the top 3 tags with counts, a mood line (start, end and average with a small sparkline), and the day's gist (B2) and top 3 (B3).
- Given a day has fewer than 2 entries, the card shows only what it can and says "Add a few more updates for a fuller summary".
- It appears on Today (for the day being viewed) and on each day in History.
- Given I add, edit or delete an entry, the card updates within a second.

**B2. Crisp summary of the day (M on-device, S with AI)**
As Chandru, I want a 2 to 3 sentence summary of my day, so that I can remember "what the hell happened" in five seconds.
- On-device: built from the day's tags, mood and things done, using a sentence template (for example "A busy work day with chores in the evening. Mood started low and ended good. Main things: finished the report, laundry, evening walk.").
- With AI on (Epic C): Claude writes the summary in plain, warm language, at most 60 words, in the first person ("I…").
- The summary never invents things: every fact must come from that day's entries (checked in the AI prompt and by spot tests).
- Shows a small label saying where it came from: "On-device" or "Claude".

**B3. Top 3 of the day (M)**
As Chandru, I want the three most important things from my day, so that I can see the highlights at a glance.
- Ranked by: things I did (A4) over things I only mentioned; strong feelings; words like "finally", "big", "important", "proud"; and things I spoke about at length or more than once.
- Given fewer than 3 clear items, show only what there is.
- I can pin or swap an item, and my choice is saved.
- With AI on, Claude picks the top 3 and gives each a one-line reason.

**B4. Copy for Claude (S)**
As Chandru, I want a button that copies a day, week or month as a ready prompt, so that I can get a great summary in the Claude app with no setup.
- The copied text includes a short instruction ("Summarize my day in 3 sentences, list my top 3 things, and note my mood pattern"), then each entry with its time.
- Works for the selected day, the last 7 days and the current month.
- A toast confirms "Copied. Paste it into Claude."
- For long periods, uses day digests instead of raw entries to stay under a sensible size (about 20,000 words).

**B5. End-of-day check-in prompt (S)**
As Chandru, I want an optional evening prompt ("Anything else about today?"), so that the summary has the full picture.
- In Settings I can pick a time; after that time, the Today screen shows a gentle banner if I haven't recorded since 6 pm.
- Note: a static web app can't send iPhone notifications on its own schedule. For a real nudge, the README will show how to make an iPhone Shortcuts automation that opens Daily Voice at that time.

### Epic C: AI summaries with your own key (opt-in)

**C0. Spike: confirm direct API calls work from the home-screen app (S)**
- A throwaway test page calls the Claude API from the iPhone home-screen app with a test key and gets a reply.
- Outcome written up in this file: works / doesn't, and any iOS quirks.

**C1. Turn on AI summaries (M)**
As Chandru, I want to paste my Anthropic API key in Settings and switch on AI summaries, so that summaries are written automatically.
- AI is off by default. Turning it on shows a clear note: "Your entries for the period being summarized are sent to Anthropic's API. Nothing else is sent."
- The key is stored only on this phone, is shown masked, can be removed with one tap, and is never put in backups or CSV exports.
- A "Test key" button confirms it works.
- I can choose the model: a low-cost option (Claude Haiku 5.5) or the best-quality option (Claude Opus 5.5).

**C2. Automatic daily summary (M)**
- Given AI is on, when I open the app on a new day, the previous day's summary and top 3 are generated once and saved.
- Given I open a past day without a saved AI summary, a "Summarize with Claude" button generates it.
- Given I edit an entry on a day that already has a summary, the card shows "Entries changed, refresh summary?"
- Given no network or a failed call, the on-device summary shows instead and the app says why in one line. Nothing is lost.
- The response is requested as structured data (summary, top 3 with reasons, mood arc, tags) so the app can display it reliably.

**C3. Spend guardrail (S)**
- Settings shows calls made and estimated cost this month.
- I can set a monthly cap; once reached, the app falls back to on-device summaries until next month.

### Epic D: Patterns over week, month and year

**D1. Insights tab (M)**
As Chandru, I want a new Insights tab with Week, Month and Year switches, so that I can see patterns over time.
- Arrows step back and forward through periods; can't go past the current period.
- Each view shows a headline summary (D2), charts (D3), and "notable" call-outs (D4).
- Works fully on-device; with AI on, the headline is written by Claude from the digests (2.2).

**D2. Week and month summary (M)**
- Week: "This week in 3 lines", the top 5 things done (now top 5 themes, J2), best and toughest day (by mood), and days journaled out of 7.
- Month: the same, plus the top 3 themes, and a comparison with last month ("more exercise, less late-night work").
- Built from day digests, never from raw text over the whole period.

**D3. Charts (M)** ✅ built in R2; mood view replaced by J1 on 7 Dec
- ~~Mood trend line (one point per day, with a 7-day rolling average).~~ Replaced by the mood faces in J1: it wasn't self-explanatory.
- Time spent talking about each tag (stacked bars by week).
- Time-of-day heatmap: when I journal, and what mood I'm in by hour and weekday.
- Habit streaks per tag (for example "Exercise 4 of the last 7 days").
- Charts readable in light and dark mode and at iPhone width, with no extra library over 50 KB.

**D4. Notable patterns (M, data science)** 🟡 partly built: J3 "What lifts you / what weighs on you". The days-with vs days-without version is K3.
As Chandru, I want the app to point out patterns I might not notice, so that I learn something about myself.
- Shows at most 3 call-outs per period, each backed by numbers, for example "Your mood is higher on days you mention Exercise (avg Good vs Okay, 12 days vs 9 days)".
- Only shows a pattern when there are at least 5 days on each side of the comparison; otherwise stays quiet rather than guessing.
- Correlation is worded as "tends to", never as cause.

**D5. Year in review (L)** 🟡 partly built: year mood faces (J1) and the year video (J4). Full "Year Wrapped" is K1.
- From the Year view: month-by-month mood, top themes per month, biggest streaks, most-mentioned people and places (opt-in), and a short story of the year (AI) or highlights list (on-device).
- Shareable as an image or PDF via the share sheet.

### Epic E: Ask your journal

**E1. Quick answers on-device (M)** ✅ built as K8 "Ask your journal" (History tab)
As Chandru, I want to ask things like "when did I last do laundry?" or "how many walks this month?", so that I don't have to scroll.
- Typed or spoken question box on History.
- Handles "when did I last X", "how many times X this week/month", and "show days with X" using search, tags and things done.
- Answers with a sentence plus links to the matching entries.

**E2. Open questions with Claude (M, needs Epic C)** ⏳ pending, parked with Epic C
- "What's been stressing me at work lately?" sends relevant day digests (not every entry) to Claude and shows an answer with dates cited.

### Epic G: Funny stick-figure day video (built)

Chandru's idea (30 Nov 2026): a short, funny video of the day, made from everything said between **12 AM and 11 PM** that day. It should put a smile on your face, with music and jingles, not be a rigid recap. Stick figures, no real faces.

**G1. Day video from the day's updates (built)**
As Chandru, I want a 30-second animated stick-figure video of my day, so that I can relive it with a laugh.
- Uses entries from midnight to 11 PM on that day, in the phone's time zone (Chandru's phone is on Eastern time).
- Each thing done becomes a 3 to 6 second scene from a library: bus stop, laundry, dishes, cleaning, meeting, desk work, gym, run, walk, cooking, couch, shopping, driving, phone call, reading, and a victory-dance fallback. Strong feelings with no action get a rain-cloud or sunshine scene.
- At most 6 scenes; the day's top 3 are always in; scenes stay in time order; the same scene twice in a row is skipped.
- Opens with a title card ("TODAY, starring: you, stick edition") and ends with a "Final score" of 1 to 5 stars from the day's mood.
- Every scene has a joke caption (for example "This meeting could have been an email.") plus the time and your own words.
- Total length about 30 seconds.

**G2. Music and jingles (built)**
- A bouncy background loop plus a sound per scene: bus honk, typing, sizzle, boing, "wah wah wah" for rough moments, "ta-da" at the end.
- All sound is generated on the phone; no audio files, nothing downloaded.

**G3. Save to Photos (built)**
- Save video records the animation with sound (MP4 on iPhone) and offers the share sheet, where Save Video puts it in Photos.
- Nothing is uploaded.

**Next ideas for the video**
- G4. More scenes ✅ built 12 Dec (see Epic L). Seasonal backgrounds still ⏳.
- G5. Pick the figure's look and a family cast ✅ built 12 Dec (see Epic L).
- G6. Choose the vibe ✅ built 12 Dec (see Epic L).
- G7. Weekly blooper reel ✅ (the week video, built in I3).
- G8. AI-written jokes from the day's words ⏳ parked with Epic C (it would send your words off the phone).

### Epic L: A better day video (built 12 Dec 2026)

Chandru, 12 Dec: the app is really good, but the video "can be made better". Claude proposed 8 ideas; Chandru chose **all 8**. All on the phone, no AI. Spoken narration was ruled out because an iPhone can't record its built-in voice into the video.

| # | Story | Acceptance criteria | Status |
| --- | --- | --- | --- |
| L1 | **The day as a story** | A full day video splits into Morning, Afternoon and Evening chapter cards (only when the day spans more than one). The sky follows the time of each update: sunrise, day, sunset, night with moon and stars. A quick diagonal wipe hides every cut. The ending shows your **line of the day** (a sentence from your happiest update, in your words), then **your top 3**, then the score. | ✅ |
| L2 | **Your cast and your look** | People you added in Insights appear in the scenes where you mention them (kids smaller, groups as two, a dog when you say "dog"), with name tags. The title says "starring: you, with ...". Settings has **Your stick figure**: color, hair (6 styles) and glasses, with a preview. | ✅ |
| L3 | **Music that fits the day** | Five soundtracks: Upbeat (good day), Chill (ordinary day), Gentle (rough day, ending on a brighter chord), Epic (Trailer) and Nature (Documentary). Soft instruments with a filter and a little echo instead of square-wave beeps. Every cut lands on a beat. | ✅ |
| L4 | **Fresher jokes** | At least 10 jokes per scene, rotated by date so none repeats within 10 days. The second meeting of a day is "Meeting #2". | ✅ |
| L5 | **More scenes** | 10 new: school pickup, homework, doctor or dentist, sick day, party or birthday, trip, quiet time (prayer, temple, meditation), sports, gardening, coffee. | ✅ |
| L6 | **Pick a vibe** | Fun, Sitcom (laugh track, "filmed before a live studio audience", applause), Trailer (black title, serif captions, letterbox, braams) and Nature (documentary narration captions). Remembered for next time. | ✅ |
| L7 | **Polish** | Full HD (1080 x 1920) at a higher bitrate. Jokes pop in, captions slide up, cast slides in. | ✅ |
| L8 | **Sharing** | A **15 s** cut (top 3 only), a **🖼 Cover** picture to share with the video, and **🔒 Private** mode: scene labels instead of your words, no names, no line of the day. Private is remembered. | ✅ |

Notes: the full day video is now about 35 seconds (30 of scenes plus the ending). The style is saved in backups (settings.look, reelVibe, reelPriv) and restored when this phone has none set.

### Epic M: ✨ Cartoon day video (built 14 Dec 2026)

Chandru, 14 Dec: keep the stick-figure video and add a much richer one, with avatars of him and the kids, without paying for an AI video service. Everything is drawn on the phone; no photos and no text leave it.

| # | Story | Acceptance criteria | Status |
| --- | --- | --- | --- |
| M1 | **Pick Stick figures or ✨ Cartoon** | The video box has a **Stick figures / ✨ Cartoon** switch above the vibes. The choice is remembered and saved in backups (settings.reelKind). Same timeline, music, vibes, 15 s cut, Private mode, Cover and Save as the stick video. Day, week, month and year videos all work. The stick video itself is unchanged. | ✅ |
| M2 | **Illustrated avatars of you and your people** | Flat, outlined cartoon people with faces that blink, laugh, talk and frown, hair, clothes, shoes and props. Kids have kid proportions. 25+ poses (wave, cheer, run, spike, swing, lift, sit, pray, dance, bow…). | ✅ |
| M3 | **Your cartoon cast in Settings** | **Your cartoon cast** card: you plus each person from People, with skin tone (6), hair (8 styles), hair color (5), outfit (9), glasses, beard and adult/kid, and a live preview. Starts from your stick figure's look and each person's relation (a daughter starts as a kid with a ponytail). Saved in backups (settings.avatars). | ✅ |
| M4 | **Scenes that match what you said** | 46 activities, each with its own set and action: volleyball, cricket, soccer, basketball, tennis/pickleball, badminton, baseball, golf, swimming, cycling, running, hiking, gym, yoga, dance, music practice, party, prayer, trip, doctor, sick day, nap, getting ready, homework, reading, gaming, play time, movie time, cooking, meals, eating out, coffee, dishes, laundry, cleaning, gardening, shopping, school pickup, school run, driving, meetings, phone calls, desk work, playground, beach, walk (with the dog), plus rough-patch rain and good-vibes sun. "Played volleyball with my younger kid" shows a beach volleyball court with you and a kid, not cricket. Watching a match on TV is movie time. | ✅ |
| M5 | **People show up without setup** | Anyone you mention ("my younger kid", "my wife", "the kids", "friends") joins that scene even before you add them in People; People you added use their saved looks and name tags. | ✅ |
| M6 | **A richer picture** | Parallax sets (sky, far, middle, front layers) with the sky and light following the time of each update (sunrise, day, sunset, night with stars), drifting clouds, and a camera move per scene (push in, pull out, pans, drift, tracking for runs and rides). Crossfades between parts. Title with the whole cast waving, chapter cards over a landscape, line of the day on a park bench in a speech bubble, top 3 cards with activity icons, and a curtain-call ending with confetti. | ✅ |
| M7 | **Captions and music** | Activity chip and a joke card on top (5 jokes per activity, rotated by date), your words revealed word by word at the bottom with the time. A warmer soundtrack: a soft pad and a music-box line on top of the mood-picked track. | ✅ |

| M8 | **Your kids, no more and no less** (15 Dec) | Chandru has 2 kids, about 12 and 7, and a scene showed 3 ("the kids" plus "the younger one" were drawn as different children). Settings → Your cartoon cast now has **Kids** (how many, default 2) and, per kid, **Age** (default 12 and 7) and **Boy or girl**. "The kids", "my son", "my daughter", "the older/younger one" and "the kid" always point at these kids, so a scene never shows more kids than you have, oldest first. Heights follow age (7 is about 70% of an adult, 12 about 88%), and younger kids get a bigger head for their size. Each kid starts with their own outfit. The stick video follows the same rule and sizes. Saved in backups (settings.kids). | ✅ |

Notes: code is in `cartoon.js` (window.Cartoon), which builds on the plan from `reel.js`. reel.js gained four small hooks that leave the stick video as it was: `opts.kindOf` and `opts.textScene` for planning, `plan.draw` / `plan.drawCover` for drawing, `plan.rich` for the extra music layer. Frame check: `node tests/cartoon-frames.mjs <outdir>`. Ruled out for now: photoreal or AI video (paid service, backend and uploading photos), spoken narration (iPhone can't record its own voice into the video).

### Epic H: Fixes from the first full day of use (built)

Chandru used v2 for a full day on 30 Nov 2026. Verdict: "MVP has definitely come good". Three things to fix. Agreed as worth doing; Chandru asked to wait before building. Estimated effort: about 1 day in total.

**H1. Lock the summary and top 3 at an evening cutoff (S)**
As Chandru, I want the top 3 and summary picked from my whole day, not midway, so that they reflect what really mattered.
- Before the cutoff, the card is titled "Your day so far" and shows only a running list of things done and the mood so far. No top 3 and no "final" summary.
- At the cutoff (default 9 PM; Settings lets me choose 9, 10 or 11 PM), the card becomes "Your day", with the final summary and top 3 from every entry that day.
- An entry added after the cutoff is still saved and shown, and the card offers "Update summary with your late entries".
- Past days always show the final version.
- The day video uses the same rule: before the cutoff it is labeled "Preview: day so far".
- Times follow the phone's time zone (Chandru: Eastern).

**H2. Remember my corrections (M)**
As Chandru, I want the app to learn from words I fix, so that mishearings like "anger kit" (for "younger kid") don't keep showing up in summaries and videos.
- When I edit an entry and change a phrase, the app offers: "Always fix 'anger kit' → 'younger kid'?" with Yes or Just this once.
- Remembered fixes apply automatically to new entries before saving, so I see the corrected text in the box.
- Summaries, top 3, tags, CSV export and the day video always use the corrected text.
- Settings lists my fixes, and I can delete any of them.
- Fixes match whole words only and ignore case ("Anger Kit" is fixed too, "danger kite" is not).
- Fixes are included in backups.
- Limit, said plainly in the app: a brand-new mishearing still needs one manual fix. Catching unseen mistakes needs AI (Epic C, opt-in).

**H3. Plain-language labels on Day at a glance (S)**
As Chandru, I want the numbers and chart on the card to explain themselves.
- Tag counts read as a sentence: "You talked about family in 5 updates, work in 4 and chores in 4."
- The mood line becomes a labeled strip: the mood at each update with its time, for example "😕 8 AM → 😐 1 PM → 🙂 8 PM", plus the words "Mood through the day".
- Each block has a short heading, so nothing on the card needs guessing.

How Epic H was built (kept simple, as Chandru asked):
- H1: entries saved after the cutoff simply flow into the final summary, so no separate "Update summary" button is needed.
- H2: fixes are applied when you tap Save (a toast says so), rather than while you talk. Ignoring the "Always fix" toast is "just this once". Settings also lets you add a fix by hand.
- H3: as written.

**H4. Edit the day's summary and top 3 in place (S, built)**
From Chandru's retest on 1 Dec: the "Always fix" box edits raw entries, but what matters is the generated summary and top 3, because that is what the video shows.
- The day card has "Edit summary and top 3": one box for the summary and three for the top 3.
- My version replaces the generated one on the card, in the wrap-up, the day video captions, the week story and the week video. It holds after the cutoff.
- Raw entries are not changed. "Back to automatic" removes my version. Edits are in backups.

### Epic I: Next-level ideas (Claude's top 3, built)

Picked for any user, not just Chandru: each one gives a reason to open the app every day, or makes it more valuable the longer it's used. All work on the phone with no AI.

**I1. Evening wrap-up: a 60-second ritual to close the day (M)**
Why: a journal sticks when it has a moment in the day. This turns the H1 cutoff into a small, satisfying routine.
- At the cutoff time, Today shows "Wrap up your day". One tap opens a short flow: (1) here's your day in 3 lines, (2) confirm or swap your top 3, (3) answer one rotating question by voice ("Best moment today?", "What's one thing for tomorrow?", "Who made your day better?"), (4) the day video unlocks as the reward.
- The answer is saved as a normal entry tagged Reflection.
- A small streak counter for wrap-ups ("5 evenings in a row").
- Reminder: web apps on iPhone can't schedule their own notifications, so the README shows a one-time iPhone Shortcuts automation that opens Daily Voice at 9 PM.

**I2. Open loops: things you said you'd do (M)**
Why: people often say "I need to call the dentist" or "tomorrow I'll finish the deck". Catching those makes the journal useful going forward, not only looking back, and gives a reason to open it in the morning.
- The app spots phrases like "need to", "have to", "should", "don't forget", "tomorrow I'll", "remind me to" and lists them as open loops.
- Next morning, Today shows "From yesterday: call the dentist, finish the deck" with a tap to mark done or dismiss.
- When I later say "called the dentist", the app offers to close that loop.
- Done loops count as things done and can make the top 3.
- Week view adds "Loops closed this week: 6 of 9".

**I3. On this day, plus a weekly story (M)**
Why: looking back is the emotional payoff of journaling, and it grows in value every week the app is used.
- Today shows a small "On this day" card when there's an entry from 1 week, 1 month or 1 year ago: the gist, the mood, and a tap to open that day.
- Every Sunday evening (or Saturday, if the week starts on Sunday), Insights shows "Your week" as a swipeable story: best moment, toughest moment, top things, mood arc, habits. It ends with a 45-second weekly video made of each day's best scene (builds on G7).
- Both work on the phone, from the existing day digests.

How Epic I was built:
- I1: as written, with 10 rotating questions and Skip.
- I2: open loops from the last 3 weeks show on Today with ✓ and ✕ (and Undo); "Looks done" appears when a later entry matches. Loops closed show in week and month views.
- I3: the week story opens from a "📖 Your week story" button in the week view, and Today shows a "Your week story is ready" banner on the first two days of a new week. Tap or swipe through slides; the last one plays the week video.

### Epic J: Insights that make sense, and videos you can find (built 7 Dec 2026)

From Chandru's feedback after a week of daily entries: "the mood graph, I don't know what it means", "top things says took a bath... that's not a top thing", and "I was seeing the funny videos a few days back, now I don't know where to check them".

**Where the videos were:** nothing was removed. Since 30 Nov the day video was a small "🎬 Day video" button at the *bottom* of the "Your day" card on Today, and the week video was the *last slide* of the week story. As more cards were added (wrap-up, open loops, On this day), the button slid far down the screen. J4 fixes that.

**J1. Mood you can read at a glance (S)** ✅
- Replaces the line chart. Week: 7 day tiles, each with a face and a word (Great, Good, Okay, Low, Rough). Month: a calendar of faces. Year: a face per month with the number of days.
- One headline: "Mostly okay 😐 this week", plus best and toughest day with what happened that day.
- A legend of the 5 faces, and "worked out from your words". Tap a day to open it. Empty days are dashed, never shown as bad.

**J2. Top 5 life themes instead of "top things" (M)** ✅
- Each part of what you say is matched to life themes: Caring for the kids, Planning events (renamed "Planning the kids' events" when most of them are about the kids), Work, Family and relationships, Health and fitness, Home and projects, Friends, Errands and money, Learning, Cooking, Fun and downtime.
- Ranked by time and emphasis: how many days and updates, how much you said, hours you mentioned ("2 hours", "whole afternoon"), and words like "finally" or "big".
- Everyday routine is left out: bath, shower, tea or coffee, meals, sleep, dishes, laundry, and anything you say almost every day. The commute counts a little towards Work, but is never shown.
- Each theme shows days, updates, hours mentioned, and up to 3 examples in your own words. The 3-line summary now says "Most of your time went to work, caring for the kids and…". The week story uses the themes too.

**J3. What lifts you and what weighs on you (S)** ✅
- Themes whose updates came with a better or worse mood than your usual for that period. Says "early hint" when there are fewer than 5 updates, and "a pattern, not a cause".

**J4. Recap videos, easy to find (M)** ✅
- Insights now opens with a "🎬 Your videos" card: Week, Month or Year video for the period on screen, the latest day's video, and the week story.
- New month video (up to 10 best days, about 50 s) and year video (best day of each month, about 60 s).
- Today: a big "🎬 Watch your day video" button at the top of the day card. History: a "🎬 Video" link on every day.

### Epic K: Ideas from the best apps on the market (K1 to K8 and K10 to K14 built; K9 pending, K15 parked)

Two expert reviews (7 Dec 2026) of Day One, Apple Journal, Stoic, Rosebud, Reflectly, Journey, Untold, AudioPen, Daylio, How We Feel, Bearable, Finch, Exist and Spotify Wrapped. Each idea is adapted to Daily Voice: on the phone, from your own words, no AI unless you opt in.

| ID | Idea | Inspired by | How it works in Daily Voice | Size | Priority | Status |
| --- | --- | --- | --- | --- | --- | --- |
| K1 | **Year Wrapped** | Stoic Wrapped, Spotify Wrapped, Daylio Year in Pixels | Swipeable year story: days logged, year of mood faces, top 5 themes and how they shifted by month, happiest month, best moment, one quote per month, a fun "persona" (e.g. "The Juggler" when kids and work lead). Ends with the year video. Share as image. Timely in December. | M | P1 || ✅ |
| K2 | **One more question** after an entry | Day One "Go Deeper", Rosebud "Dig Deeper" | After saving, one optional follow-up picked by rules from what you said: low-mood work → "What made work heavy today?"; "need to…" → "What's the first small step?". Never repeats within 30 days. One tap to answer, one to skip. | S | P1 || ✅ |
| K3 | **Mood patterns, days with vs without** | Bearable Factor Effect, Exist, Reflectly | Upgrades J3 once there is enough data: compare mood on days with a theme vs days without, only after 3+ days on each side; tap to see the days behind it. | S | P1 || ✅ |
| K4 | **"How did it go?" callbacks** | Apple Journal suggestions, Rosebud memory | Spot future plans ("dentist on Friday", "interview tomorrow"); on that day the wrap-up asks "You mentioned the dentist. How did it go?" | M | P1 || ✅ |
| K5 | **Data safety first** | Lost-data complaints about Journey, Stoic, Daylio | Show "Last backup N days ago" on Today, one-tap backup to Files, monthly reminder. Pairs with F2 (IndexedDB) and F8. | S | P1 || ✅ |
| K6 | **Forgiving streak** | Apple Journal flexible streaks; Finch and Day One complaints | Count "days logged this month" instead of a strict streak; allow one rest day a week; "Welcome back" after a gap, never guilt. | S | P2 | ✅ |
| K7 | **People view** | Untold, Day One | Learn names you mention (you confirm them). Each person gets a page: how often, mood when they come up, last mention, On this day. Great for "time with the kids". | M | P2 |✅ |
| K8 | **Ask your journal (offline)** | Untold "Ask your entries", Voicenotes | Merges with E1: "when did I last…", "how often…", "what did I do in March", answered from the phone with dates and snippets. | M | P2 |✅ |
| K9 | **App lock and privacy blur** | Diarium, Stoic, Day One | Face ID style lock (passkey) and blur when the app goes to the background. Same as F10. | M | P2 | ⏳ |
| K10 | **Theme threads** | AudioPen Super Summaries, Day One multi-entry summary | Tap a theme (e.g. "Planning the kids' events") to see its story over time: first mention, things done, what's still open. | M | P2 |✅ |
| K11 | **Morning intention** | Rosebud, Stoic morning and evening | Optional "Today I want to…" in the morning; the 9 PM wrap-up asks if it happened; if not, it becomes an open loop. | S | P2 |✅ |
| K12 | **Best day of the week and steadiness** | Exist, Daylio | 7 small bars of mood by weekday plus one line: "Your best days are usually Saturdays". | S | P3 | ✅ |
| K13 | **Lift ideas on rough days** | Bearable, How We Feel | On a Low or Rough evening, one line from your own data: "On past low days, a walk or time with family came before a better next day." | M | P3 | ✅ |
| K14 | **Sleep words as a factor** | Apple Health State of Mind | Spot "slept badly", "8 hours" and use sleep in the mood patterns (a web app can't read Apple Health). | M | P3 | ✅ |
| K15 | **Opt-in Claude with your own key** | Day One Daily Chat | Same as Epic C: off by default, shows exactly what text is sent, used only for week or year write-ups. | M | P3 | ⏳ parked |

How K1 to K5 were built (7 Dec 2026):
- **K1 Year Wrapped:** "✨ Your 2026 Wrapped" button in Insights → Year (inside the videos card), and a Today banner in December and the first week of January. Slides: days in your own words, by the numbers (updates, words, things done, longest run), a persona ("The Juggler" when kids and work lead), top 5 themes, top theme month by month, year of mood faces with the happiest month, best day, quotes in your words, first and latest entry, then the year video. Sharing as a picture was added in the next batch.
- **K2 One more question:** after saving an entry on today, one short question shows above the mic ("What made work feel heavy?", "What was the best moment with the kids?", "What's the first small step for …?"). The answer is saved with the question shown above it. At most 3 a day, never the same one within 30 days, Skip any time, and an On/Off switch in Settings.
- **K3 Mood patterns:** "What lifts you / what weighs on you" now compares days with a theme against days without it once there are 3+ of each ("days with it were mostly good, other days okay, 4 vs 5 days"); with less data it says "early hint". "See the days" lists them, tap to open.
- **K4 How did it go?:** plans said with a day ("parent teacher meeting tomorrow", "interview on Friday", "party on the 12th", "on January 3rd") show on Today on that day and the next under "💬 How did it go?". Tell me puts the question above the mic; ✕ drops it. The evening wrap-up uses a due one as its question. Skipped if you already talked about it.
- **K5 Data safety:** Today ends with "💾 Backed up today · N entries on this phone · Back up now" (the 7-day warning banner still shows when overdue). The journal also asks Safari to keep storage persistent (F1).

How the next batch was built (7 Dec 2026, version 2026.12.07.4):
- **F2 Bigger storage:** the journal now lives in the phone browser's database (IndexedDB) instead of localStorage, which stops at about 5 MB. On the first open after the update, entries and settings move over once and are checked; a copy of the old data stays for 30 days. If the database isn't available, the app keeps using localStorage as before. The draft you're typing stays in localStorage. Settings says where the journal is kept.
- **K8 Ask your journal:** a box at the top of History. Plain questions, answered from your entries on the phone: "When did I last…", "When did I first…", "How often did I… this month", "What did I do last week / yesterday / in March", "How was my mood in November", "What was my best (or toughest) day", "What's still open". It understands today, yesterday, this or last week, month and year, "the last 2 weeks", month names, "on Dec 3", "on Monday", and "since March". Kids also finds children, son and daughter; Mom also finds mother. Every answer lists the dates and your words behind it; tap a date to open the day. Example questions are one tap away, and the keyboard mic works for asking out loud.
- **K7 People:** a card in Insights. Daily Voice suggests people from your words: names you say (Ravi, Priya) and the people in your life (the kids, my wife, Mom, my boss). You tap Add or No; you can also add someone by name, and give a nickname. Each person has a page: how many days they came up, first and last mention, your mood on those days compared with other days (only called a pattern once there are 3+ days each side), a 6-month chart, what you did together, and recent mentions. The card shows who came up in the week, month or year on screen.
- **K10 Theme threads:** tap a theme in "Your top themes" to see its story: when it started (first thing you said), mood on those days, what's still open, what got done, and month by month what you said, newest first.
- **K11 Morning intention:** before noon, Today asks "Today I want to…" (one thing; Not today skips it). It then shows on Today with ✓ to mark it done. The evening wrap-up asks "Did it happen?": Yes counts it as done (it can join the top 3); Not yet moves it to open loops, marked as an intention. On/Off in Settings.
- **Share Year Wrapped as a picture:** "📤 Share image" in Year Wrapped makes a phone-sized poster (persona, numbers, top 5 themes, year of mood faces, happiest month and best day) and opens the share sheet to save it to Photos or send it. It leaves out quotes from your entries, so private words aren't shared by surprise.
- **Backup** now also holds intentions and your People list. "Delete everything" clears them too.

How the everyday extras were built (8 Dec 2026, version 2026.12.08.1):
- **F4 Quick capture:** `?new=1` (or `#new`) opens Today with the cursor in the text box, then tidies the address. Because iPhone resumes the home-screen app (and ignores the path when a shortcut opens it cold), the app also comes back on Today, scrolled to the mic, after 10+ minutes away when you're not in the middle of something (Settings → Open ready to talk, on by default). The README has a guide for a Shortcut with `webapp://chandrukk.github.io/daily-voice/` on the Action button, Back Tap or a Lock Screen widget, with a warning that an `https://` link opens Safari's separate journal.
- **K6 Forgiving streak:** History shows days journaled, days logged this month and a **day run** where one missed day a week counts as a rest day (two misses in a row, or two in one week, end it; an empty today never breaks it). Today ends with "📅 N days logged in December · 9-day run, rest days included". After 2+ days away, Today says "👋 Welcome back. No catching up needed" until you log.
- **K12 Best day of the week:** an Insights card with 7 mood bars by weekday (in your week-start order) and one line such as "Your best days are usually Saturdays, and the toughest Mondays". Week and month look back 12 weeks; the year uses the year. It needs 10+ days, and a weekday must clearly stand apart from a typical one before it's named. Also says whether mood has been steady or had swings.
- **K13 Lift ideas on rough days:** after 5 PM on a Low or Rough day, Today shows one line from your own past: "On past low days, a walk came before a better next day (3 of 4 times)". It looks at low days followed by a better next day, and only names things (walk, exercise, family, friends, outside, rest, music, reading, cooking, prayer or meditation) that came up on 2+ of them and more often than on low days that stayed low. No data, no tip; ✕ hides it for the day.
- **K14 Sleep as a factor:** spots sleep words ("slept badly", "couldn't sleep", "woke up at 3", "slept well", "8 hours of sleep", "only 5 hours"); hours alone count as poor under 6 and good from 7. Insights gets a "😴 Sleep and mood" card (nights mentioned, average hours, mood after a poor night vs other days, see the days). With 3+ poor nights and 3+ other days, "A poor night's sleep" joins What weighs on you. The sleep words are left out of the mood for this comparison so they don't count twice.

What successful apps avoid, and so will we:
1. **Nagging and streak guilt.** At most one reminder a day, at a time you choose, never after you've already logged.
2. **Charts with no answer.** Every chart leads with a plain sentence; show the evidence ("based on 6 updates") and never claim a cause.
3. **Repeating prompts and feature overload.** Questions come from your own words and don't repeat; the mic stays one tap from opening the app.

### Epic F: Fresh-eyes improvements to the current app

From a review of v1 (code, QA report and iPhone behaviour):

| ID | Improvement | Why | Size | Status |
| --- | --- | --- | --- | --- |
| F1 | Ask Safari to keep data persistent (`navigator.storage.persist()`), and show the storage status in Settings | Safari can clear website data for sites not used for a while; this lowers that risk | S | ✅ |
| F2 | Move storage from localStorage to IndexedDB, with an automatic one-time migration | Room for years of entries plus saved digests; localStorage is about 5 MB | M | ✅ (next batch) |
| F3 | Undo after delete (toast with Undo for 5 seconds) | Delete is permanent today; one wrong tap loses an entry | S | ✅ |
| F4 | Quick capture link: `?new=1` opens straight to the text box, and a README guide for an iPhone Shortcut / Back Tap / Action button to launch it | Fewer taps between the thought and the save | S | ✅ |
| F5 | Guided prompts under the mic that rotate ("What did you get done?", "How's your energy?", "Anything on your mind?") | Better input means better summaries and patterns | S | ✅ (13 Dec) |
| F6 | History filters: by tag, mood and date range | Search is text only today | M | ✅ |
| F7 | Richer CSV: add tags, mood score, mood label, things done; plus a starter Jupyter notebook in `analysis/` | You like to analyze in Python; this makes it a 5-minute job | S | ✅ |
| F8 | Backup reminder upgrade: show "Last backup: 3 days ago" quietly in Settings and on the Day card, not only once it's overdue | The 7-day banner works, but you can't see how safe you are until it fires | S | ✅ (K5 backup line on Today, plus Settings) |
| F9 | "Said yesterday" handling: if I say "yesterday I…", offer to file it under yesterday | Entries often describe earlier events | S | ⏳ Not built. PR #7 only files an entry on the day you're viewing and fixes misfiled ones; it doesn't read "yesterday" from what you say. Declined for now on 11 Dec |
| F10 | Optional app lock with Face ID (passkey-based local lock) | Journal is private and the phone may be shared | M | ⏳ (see K9) |
| F11 | Automated test suite in the repo (the QA thread's Playwright scripts with the fake speech engine) run on each PR by GitHub Actions | The insight logic is easy to break silently; tests make every change safer | M | ✅ |
| F12 | Self-updating app: version number in Settings, a check each time the app opens, auto-refresh when idle, otherwise a "New version ready · Update now" bar | On iPhone a home-screen app is resumed, not restarted, so Chandru kept seeing an old version after PR 9 and PR 10 (7 Dec) | S | ✅ |
| F13 | Catch up on missed days: a card at the top of Today naming missed days from the last week (one tap each, "Not now" for today), and Today / Yesterday / Pick a date chips above the mic, with a "Saved to …" toast | Recording two missed days meant scrolling to the day arrows (11 Dec) | S | ✅ (PR #14) |
| F14 | Tag check and your own tags: a Tags card in Settings to hide tags, add your own words to a tag, turn on extra tags (Kids and Sports split out of Family and Exercise; Travel, Money, Hobbies, Faith) and make your own. A tag check looks at the last 60 days and suggests changes: an extra tag that would catch a lot, a word that keeps showing up in entries with no tag, a tag that never comes up | Answers open question 2: the starting tag list was never checked against real use (13 Dec) | M | ✅ (13 Dec) |

**How F5 and F14 were built (13 Dec 2026):**
- **Ideas under the mic (F5):** a 💡 line under the mic, picked first from what's missing today (no feelings yet: "How are you feeling right now?"; a weekday afternoon with no work: "How did work go today?"; an evening with no family or exercise), then from the time of day. Tap it for another; it moves on after each save and when you come back to the app. A past day gets "What do you remember about that day?". Settings → Ideas under the mic turns it off (the old one-line hint comes back). `Insights.micPrompts`.
- **Tags (F14):** `Insights.configureTags(meta.tagPrefs)` rebuilds the live tag list in place (`{ on, off, custom, words }`), so all entries, old and new, use the new tags; tags you set by hand on an entry are kept. `Insights.tagCheck` makes the suggestions, with one suggestion per group of entries and "Not now" remembered in `meta.tagNo`. Tag choices and the ideas switch are saved in backups. Deleting your own tag takes it off entries you tagged by hand.

## 4. Recommended build order

| Release | Contents | Why this order | Rough effort |
| --- | --- | --- | --- |
| **R1. Make sense of a day** ✅ built | A1, A2, A3, A4, B1, B2 (on-device), B3, B4, F7, F11 | Gives you a crisp day card and top 3 right away with no setup and no privacy trade-off. Copy for Claude covers "great prose" in the meantime. Tests land with the logic they protect | 1.5 to 2 weeks |
| **R2. See the patterns** ✅ built | D1, D2, D3, F1, F3, F6 | Needs a few weeks of tagged data, which R1 starts collecting | 1.5 weeks |
| **R2.5 Day video** ✅ built | G1, G2, G3 | Chandru's pick right after R2 | Done |
| **R2.6 Day-one fixes** (built) | H1, H2, H3 | From Chandru's first full day; small and high value | About 1 day |
| **R2.7 Daily habit** (built) | I1, I2, I3 | Gives a reason to open the app every morning and evening | About 1 to 1.5 weeks |
| **R2.8 Insights that make sense** ✅ built | J1, J2, J3, J4 | Chandru's feedback after a week of daily use | About 1 day |
| **R2.9 Best-of-market top 5** ✅ built | K1 Year Wrapped, K2 One more question, K3 mood patterns, K4 callbacks, K5 data safety | Chandru approved 7 Dec; December timing for the year recap | About 1 day |
| **R2.10 Next batch** ✅ built | F2 bigger storage, K8 Ask your journal (E1), K7 People, K10 Theme threads, K11 Morning intention, share Wrapped as a picture | Chandru approved 7 Dec after a morning of use | About 1 day |
| **R2.12 A better day video** ✅ built | L1 to L8 | Chandru chose all 8 on 12 Dec | About 1 day |
| **R2.13 Catch up on missed days** ✅ built | F13 | Chandru found filling in missed days hard (11 Dec) | About half a day |
| **R2.14 Ideas and tags** ✅ built | F5 ideas under the mic, F14 tag check and your own tags | Chandru picked these two first on 13 Dec; app lock comes later | About 1 day |
| **R2.11 Everyday extras** ✅ (K9 ⏳) | K6 forgiving streak, F4 quick capture, K12 best day of the week, K13 lift ideas on rough days, K14 sleep as a factor built 8 Dec 2026; K9 app lock still waiting on Chandru | Smaller everyday value and privacy | About 1 week |
| **R3. AI summaries (opt-in)** | C0, C1, C2, C3, then AI headlines for D1/D2 | Upgrades the words once the structure works; you decide on the privacy trade-off | 1 week |
| **R4. Deeper insights** | E2 (needs Epic C), F10/K9 app lock (next up), F9 "yesterday I…" (declined for now) | Patterns need months of data to be meaningful; storage move before the year view | 2 to 3 weeks |

Quick wins that can go into any release: F3 (undo delete), F4 (quick capture), F5 (guided prompts), all built.

## 5. Open questions for Chandru

Answered: tags (question 2) are now yours to shape in Settings → Tags, with suggestions from your own entries (13 Dec). R1 and R2 first, then the day video; R3 and R4 later. Week start defaults to Monday and can be changed in Settings. Summaries are written without "I" or "you" ("A full day, mostly work…").

1. **AI summaries (for R3, later):** are you comfortable sending a day's journal text to Anthropic's API with your own key (option C), or should we stay fully on-device plus Copy for Claude?
2. **Tags:** is the starting list right (Work, Chores, Exercise, Health, Family, Social, Food, Errands, Learning, Rest, Mood)? Anything specific to your life to add, like a project name or hobby?
3. **Week start:** Monday or Sunday?
4. **Summary voice:** first person ("I finished the report") or third person ("You finished the report")?
