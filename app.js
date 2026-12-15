/* Daily Voice - a personal voice journal.
 * Talk, review the words, save. All data stays on this phone: entries and settings live in the
 * browser's database (IndexedDB), with localStorage as the fallback. No server, no accounts.
 */
'use strict';

// ---------- Storage ----------
const KEY_ENTRIES = 'dv.entries';
const KEY_META = 'dv.meta';
const KEY_DRAFT = 'dv.draft';

// Small, quick things (the draft you're typing) stay in localStorage.
const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      toast('Could not save on this device. Is private browsing on?');
      return false;
    }
  }
};

// The journal itself lives in IndexedDB (F2): room for years of entries, where localStorage stops at about 5 MB.
// On the first open after this update, entries move over once from localStorage, are checked, and a copy of the
// old data is kept for 30 days just in case. If IndexedDB isn't available, the app keeps using localStorage.
const DB_NAME = 'daily-voice', DB_STORE = 'kv';
const db = {
  conn: null,
  open() {
    return new Promise((resolve) => {
      try {
        if (!window.indexedDB) return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE); };
        req.onsuccess = () => {
          db.conn = req.result;
          db.conn.onversionchange = () => { db.conn.close(); db.conn = null; };
          resolve(db.conn);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
        setTimeout(() => resolve(db.conn), 4000); // never hang the app on a stuck database
      } catch (e) { resolve(null); }
    });
  },
  get(key) {
    return new Promise((resolve, reject) => {
      try {
        const req = db.conn.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) { reject(e); }
    });
  },
  // Writes several keys in one go. The values are copied right away, so later changes in memory can't leak in.
  put(pairs) {
    return new Promise((resolve) => {
      try {
        const tx = db.conn.transaction(DB_STORE, 'readwrite');
        const os = tx.objectStore(DB_STORE);
        Object.entries(pairs).forEach(([k, v]) => os.put(v, k));
        tx.oncomplete = () => resolve(true);
        tx.onerror = tx.onabort = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }
};
let storageKind = 'local'; // 'idb' once the journal lives in IndexedDB
let saveFailed = false;
function persist(key, value) {
  if (storageKind === 'idb' && db.conn) {
    db.put({ [key]: value }).then(ok => {
      if (ok) { saveFailed = false; return; }
      // The database refused: keep the data safe in localStorage instead, and say so once.
      if (!saveFailed) toast("Couldn't save to the phone's database. Saved a copy in the browser instead.");
      saveFailed = true;
      store.set(key, value);
    });
    return true;
  }
  return store.set(key, value);
}

// Entry: { id, ts (ISO time), text, editedAt?, tags? (your own tags), mood? (your own mood, -2..2), followUp? (the question it answers) }
// Tags, mood and "things done" are worked out by insights.js; tags/mood here are only set when you change them.
const I = window.Insights;
// Clean up an entry from storage or a backup file so odd values can't break the app.
// Any tidy tag name is kept: your own tags and extra tags are set up after the entries load.
const isTagName = (t) => typeof t === 'string' && /^[A-Za-z0-9][A-Za-z0-9 &'-]{0,19}$/.test(t);
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || typeof e.text !== 'string' || !e.text.trim()) return null;
  if (e.id == null || e.id === '' || e.ts == null || e.ts === '') return null;
  const d = new Date(e.ts);
  if (isNaN(d)) return null;
  const out = { id: String(e.id), ts: d.toISOString(), text: e.text };
  if (e.editedAt && !isNaN(new Date(e.editedAt))) out.editedAt = new Date(e.editedAt).toISOString();
  if (Array.isArray(e.tags)) {
    const tags = [...new Set(e.tags.filter(isTagName))];
    if (tags.length) out.tags = tags;
  }
  if (Number.isInteger(e.mood) && e.mood >= -2 && e.mood <= 2) out.mood = e.mood;
  if (typeof e.followUp === 'string' && e.followUp.trim()) out.followUp = e.followUp.trim().slice(0, 160);
  return out;
}
function cleanList(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map(cleanEntry).filter(e => e && !seen.has(e.id) && seen.add(e.id));
}
let entries = [];
let meta = {};
const saveEntries = () => persist(KEY_ENTRIES, entries);
const saveMeta = () => persist(KEY_META, meta);

// Loads the journal, moving it from localStorage to IndexedDB the first time.
async function loadJournal() {
  const conn = await db.open();
  if (conn) {
    try {
      const moved = await db.get('movedAt');
      if (moved) {
        entries = cleanList(await db.get(KEY_ENTRIES));
        meta = (await db.get(KEY_META)) || {};
        if (typeof meta !== 'object' || Array.isArray(meta)) meta = {};
        storageKind = 'idb';
        // The pre-move copy is only a safety net: drop it after 30 days.
        if (daysBetween(dateKey(new Date(moved)), todayKey()) > 30) { localStorage.removeItem('dv.entries.premove'); localStorage.removeItem('dv.meta.premove'); }
        return;
      }
      const oldEntries = cleanList(store.get(KEY_ENTRIES, []));
      const oldMeta = store.get(KEY_META, {}) || {};
      const at = new Date().toISOString();
      if (await db.put({ [KEY_ENTRIES]: oldEntries, [KEY_META]: oldMeta, movedAt: at })) {
        const check = await db.get(KEY_ENTRIES);
        if (Array.isArray(check) && check.length === oldEntries.length) {
          entries = oldEntries; meta = oldMeta; storageKind = 'idb';
          try {
            const rawE = localStorage.getItem(KEY_ENTRIES), rawM = localStorage.getItem(KEY_META);
            if (rawE) localStorage.setItem('dv.entries.premove', rawE);
            if (rawM) localStorage.setItem('dv.meta.premove', rawM);
            localStorage.removeItem(KEY_ENTRIES); localStorage.removeItem(KEY_META);
          } catch (e) { /* the copy is a nice-to-have */ }
          return;
        }
      }
    } catch (e) { /* fall back to localStorage below */ }
  }
  storageKind = 'local';
  entries = cleanList(store.get(KEY_ENTRIES, []));
  meta = store.get(KEY_META, {}) || {};
}

// ---------- Helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// toast('Saved') or toast('Deleted', { label: 'Undo', act: 'undoDelete' }) for a tappable action.
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action ? ` <button class="toast-btn" data-act="${esc(action.act)}">${esc(action.label)}</button>` : '');
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, action ? 6000 : 2600);
}

function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function addDays(k, n) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
const todayKey = () => dateKey(new Date());
const entryDay = (e) => dateKey(new Date(e.ts));
function prettyDate(k) {
  const t = todayKey();
  if (k === t) return 'Today';
  if (k === addDays(t, -1)) return 'Yesterday';
  return parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function longDate(k) {
  return parseKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}
const shortDay = (k) => k === todayKey() ? 'today' : k === addDays(todayKey(), -1) ? 'yesterday' : parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const timeOf = (e) => new Date(e.ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const wordCount = (s) => (String(s).trim().match(/\S+/g) || []).length;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function joinText(a, b) {
  a = (a || '').trim(); b = (b || '').trim();
  if (!a) return b;
  if (!b) return a;
  return a + ' ' + b;
}

// Speech engines often skip the capital letter and the full stop. Tidy that up on save.
function tidy(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  t = t.charAt(0).toUpperCase() + t.slice(1);
  t = t.replace(/\bi\b/g, 'I');
  if (!/[.!?]$/.test(t)) t += '.';
  return t;
}

function entriesOn(k) {
  return entries.filter(e => entryDay(e) === k).sort((a, b) => b.ts.localeCompare(a.ts));
}

// newId() starts with Date.now(), so an entry's id tells when it was really said.
function saidAt(e) {
  const m = /^([0-9a-z]{8})[0-9a-z]{5}$/.exec(e.id);
  if (!m) return null;
  const ms = parseInt(m[1], 36);
  return ms > Date.UTC(2025, 0, 1) && ms < Date.now() + 86400000 ? new Date(ms) : null;
}
// Entries saved while an earlier day was open got that day's date with the time you spoke.
// Spot them: said on a later day than they're filed under, at the same clock time.
function misfiled() {
  const skip = new Set(meta.misfileKept || []);
  return entries.filter(e => {
    if (skip.has(e.id)) return false;
    const said = saidAt(e);
    if (!said) return false;
    const filed = new Date(e.ts);
    return dateKey(said) > entryDay(e) && said.getHours() === filed.getHours() && said.getMinutes() === filed.getMinutes();
  });
}
function misfiledCardHTML(k) {
  if (k !== todayKey()) return '';
  const list = misfiled();
  if (!list.length) return '';
  const n = list.length;
  const rows = list.slice().sort((a, b) => a.ts.localeCompare(b.ts)).map(e =>
    `<li>Said <b>${esc(shortDay(dateKey(saidAt(e))))}, ${esc(timeOf(e))}</b>, filed under ${esc(shortDay(entryDay(e)))}: ${esc(e.text.length > 60 ? e.text.slice(0, 57) + '...' : e.text)}</li>`).join('');
  return `<div class="card banner warn misfiled" aria-label="Entries on the wrong day">
    <p><b>${n} entr${n === 1 ? 'y was' : 'ies were'} saved to an earlier day</b> than the day you said ${n === 1 ? 'it' : 'them'}.</p>
    <ul class="small">${rows}</ul>
    <div class="row between"><button class="btn link" data-act="keepMisfiled">Leave as is</button>
      <button class="btn" data-act="moveMisfiled">Move to the right day</button></div>
  </div>`;
}
function moveMisfiled() {
  const list = misfiled();
  const old = list.map(e => e.ts);
  list.forEach(e => { e.ts = saidAt(e).toISOString(); });
  if (!saveEntries()) { list.forEach((e, i) => { e.ts = old[i]; }); return; }
  toast(`Moved ${list.length} entr${list.length === 1 ? 'y' : 'ies'} to the day you said ${list.length === 1 ? 'it' : 'them'}`);
  render();
}
function keepMisfiled() {
  meta.misfileKept = [...new Set([...(meta.misfileKept || []), ...misfiled().map(e => e.id)])];
  saveMeta();
  render();
}

// Forgiving streak (K6): days logged this month, and a run where one missed day a week is a rest day.
function rhythmNow() { return I.rhythm([...new Set(entries.map(entryDay))], todayKey(), weekStart()); }
const monthName = (k) => parseKey(k).toLocaleDateString(undefined, { month: 'long' });
function rhythmLineHTML() {
  const r = rhythmNow();
  if (r.monthDays < 2 && r.run < 2) return '';
  const bits = [`<b>${r.monthDays}</b> day${r.monthDays === 1 ? '' : 's'} logged in ${esc(monthName(todayKey()))}`];
  if (r.run >= 2) bits.push(`${r.run}-day run${r.rests ? ', rest days included' : ''}`);
  return `<p class="small muted rhythm" data-rest="${r.restLeft ? 1 : 0}">📅 ${bits.join(' · ')}${r.run >= 2 && r.restLeft ? '. One rest day a week is fine.' : ''}</p>`;
}
function welcomeBackHTML(k, list) {
  if (k !== todayKey() || list.length) return '';
  const r = rhythmNow();
  if (!r.welcomeBack) return '';
  return `<div class="card welcome"><p>👋 <b>Welcome back.</b> Good to hear from you.</p>
    <p class="small muted">No catching up needed. Just tap the mic and say how today is going.</p></div>`;
}

// ---------- Catching up on missed days ----------
// Days in the last week with nothing saved, after the first day you ever logged. "Not now" hides it until tomorrow.
const MISSED_LOOKBACK = 7;
function missedNow() {
  if (meta.missedSkip === todayKey()) return [];
  return I.missedDays([...new Set(entries.map(entryDay))], todayKey(), MISSED_LOOKBACK);
}
// "Yesterday", or "Tue 9" (weekday plus date, so a week ago doesn't look like today).
function dayChipLabel(k) {
  if (k === todayKey()) return 'Today';
  if (k === addDays(todayKey(), -1)) return 'Yesterday';
  const d = parseKey(k);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
}
function dayName(k) {
  return k === addDays(todayKey(), -1) ? 'yesterday' : parseKey(k).toLocaleDateString(undefined, { weekday: 'long' });
}
function missedChipsHTML(days, extra) {
  return `<div class="chips missedchips">${days.map(d =>
    `<button class="chip" data-act="catchUp" data-day="${d}">+ ${esc(dayChipLabel(d))}</button>`).join('')}${extra || ''}</div>`;
}
function missedLine(days) {
  if (days.length > 3) return `Nothing saved on ${days.length} of the last ${MISSED_LOOKBACK} days.`;
  const names = days.map(dayName);
  const list = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
  return `Nothing for ${list}.`;
}
function missedCardHTML(k) {
  if (k !== todayKey()) return '';
  const missed = missedNow();
  if (!missed.length) return '';
  return `<div class="card missed"><p>📅 <b>${esc(missedLine(missed))}</b> Add one?</p>
    ${missedChipsHTML(missed, '<button class="btn link notnow" data-act="missedSkip">Not now</button>')}</div>`;
}
// Date chips right above the mic: choose the day before you talk.
function dayChipsHTML(k) {
  const t = todayKey(), y = addDays(t, -1);
  const other = k !== t && k !== y;
  return `<div class="daychips" role="group" aria-label="Which day is this for?">
    <button class="chip${k === t ? ' on' : ''}" data-act="pickDay" data-day="${t}" aria-pressed="${k === t}">Today</button>
    <button class="chip${k === y ? ' on' : ''}" data-act="pickDay" data-day="${y}" aria-pressed="${k === y}">Yesterday</button>
    <label class="chip datechip${other ? ' on' : ''}"><span>📅 ${other ? esc(dayChipLabel(k)) : 'Pick a date'}</span>
      <input type="date" id="pickDate" max="${t}" value="${k}" aria-label="Pick a date"></label>
  </div>`;
}
function goToDay(k, toTop) {
  const t = todayKey();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k || '')) return;
  viewDate = k > t ? t : k;
  editingId = null;
  if (currentTab !== 'today') setTab('today', viewDate); else renderToday();
  if (toTop) window.scrollTo(0, 0); // the mic is at the top, ready for that day
}

// ---------- Voice ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const voice = {
  supported: !!SR,
  rec: null,
  want: false,      // the user wants to keep listening
  base: '',         // text already committed before this listening session
  final: '',        // final words from the current session
  interim: '',      // words still being worked out
  blocked: false
};

function draftText() { return store.get(KEY_DRAFT, ''); }
function setDraft(t) { store.set(KEY_DRAFT, t); }

const isStandalone = () => !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));

// Keyboard mode: used when the browser has no voice typing, or when it failed on this
// device before. The mic button then opens the keyboard, whose own mic key works everywhere.
const keyboardMode = () => !voice.supported || !!meta.voiceFail;

function useKeyboardMic() {
  const ta = $('#draft');
  if (ta) {
    ta.focus();
    const end = ta.value.length;
    try { ta.setSelectionRange(end, end); } catch (e) { /* ignore */ }
    ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  toast('Tap the mic key on your keyboard, then talk.');
}

// Voice typing didn't work. Say so plainly, remember it, and switch to the keyboard mic.
function voiceFailed(code) {
  cancelListening();
  meta.voiceFail = { code: String(code || 'unknown'), standalone: isStandalone(), at: new Date().toISOString() };
  saveMeta();
  if (currentTab === 'today') renderToday();
}

function voiceNoteHTML() {
  if (!voice.supported) return '';
  const f = meta.voiceFail;
  if (!f) return '';
  const blocked = f.code === 'not-allowed' || f.code === 'service-not-allowed';
  let msg;
  if (f.standalone) {
    msg = 'Voice typing didn\'t start in the home-screen app. iPhone often blocks it there. ' +
      'Tap the mic button, then the mic key on your keyboard: it works the same way. ' +
      'Or open chandrukk.github.io/daily-voice in Safari, where the big mic works.';
  } else if (blocked) {
    msg = 'iPhone blocked the microphone or speech recognition. In the Settings app, check Apps, Safari, Microphone (Allow), ' +
      'and that Siri or Dictation is turned on. Until then, tap the mic button and use the mic key on your keyboard.';
  } else {
    msg = 'Voice typing didn\'t start. Tap the mic button and use the mic key on your keyboard instead.';
  }
  return `<div class="voice-note" role="status">
      <p>${esc(msg)}</p>
      <div class="row between"><span class="muted small">Code: ${esc(f.code)}</span>
      <button class="btn link" data-act="retryVoice">Try voice again</button></div>
    </div>`;
}

function startListening() {
  if (keyboardMode()) { useKeyboardMic(); return; }
  const ta = $('#draft');
  voice.base = ta ? ta.value : draftText();
  voice.final = '';
  voice.interim = '';
  voice.want = true;
  voice.blocked = false;
  voice.quickEnds = 0;
  voice.alive = false;
  openSession();
  renderRecorderState();
  // Some iPhones (often the home-screen app) accept start() and then never begin
  // listening, with no error. If nothing happens within a few seconds, say so.
  clearTimeout(voice.watchdog);
  voice.watchdog = setTimeout(() => {
    if (voice.want && !voice.alive) voiceFailed('no-start');
  }, 4000);
}

function openSession() {
  const rec = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  const alive = () => { if (!voice.alive) { voice.alive = true; renderRecorderState(); } };
  rec.onstart = alive;
  rec.onaudiostart = alive;
  rec.onresult = (ev) => {
    voice.alive = true;
    let fin = '', mid = '';
    for (let i = 0; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) fin = joinText(fin, r[0].transcript);
      else mid = joinText(mid, r[0].transcript);
    }
    voice.final = fin;
    voice.interim = mid;
    showLive();
  };

  rec.onerror = (ev) => {
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      voice.blocked = true;
      // A restart after a pause can be refused on iPhone even though the first start worked.
      // Only treat it as broken if listening never got going.
      if (!voice.alive || ev.error === 'service-not-allowed') { voiceFailed(ev.error); return; }
      voice.want = false;
    } else if (ev.error === 'audio-capture') {
      voice.want = false;
      toast('No microphone found.');
    } else if (ev.error === 'network' || ev.error === 'language-not-supported' || ev.error === 'bad-grammar') {
      voice.want = false;
      toast('Voice typing stopped. Check your connection and try again.');
    }
    // 'no-speech' and 'aborted' are normal pauses; onend handles restarting.
  };

  // iPhone stops listening after a pause. Keep what we heard, and start again
  // if the user hasn't tapped stop.
  rec.onend = () => {
    if (voice.rec !== rec) return; // an old session we already let go of
    commitSession();
    // Guard against a tight restart loop if the engine keeps ending straight away.
    const now = Date.now();
    voice.quickEnds = (now - voice.startedAt < 1500) ? (voice.quickEnds || 0) + 1 : 0;
    if (voice.want && voice.quickEnds < 5) {
      try { openSession(); } catch (e) { voice.want = false; }
      if (voice.want) return;
    }
    const neverStarted = voice.want && !voice.alive;
    voice.want = false;
    voice.rec = null;
    if (neverStarted) { voiceFailed('ended'); return; }
    renderRecorderState();
  };

  voice.rec = rec;
  voice.startedAt = Date.now();
  try {
    rec.start();
  } catch (e) {
    voice.want = false;
    voice.rec = null;
    voiceFailed('start-error');
  }
}

function commitSession() {
  voice.base = joinText(voice.base, joinText(voice.final, voice.interim));
  voice.final = '';
  voice.interim = '';
  const ta = $('#draft');
  if (ta) ta.value = voice.base;
  setDraft(voice.base);
  showLive();
}

function stopListening() {
  voice.want = false;
  if (voice.rec) {
    try { voice.rec.stop(); } catch (e) { /* already stopped */ }
  }
  renderRecorderState();
}

// Stop listening and throw away whatever the engine still has in flight.
function cancelListening() {
  clearTimeout(voice.watchdog);
  voice.want = false;
  const rec = voice.rec;
  voice.rec = null;
  if (rec) {
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try { rec.abort(); } catch (e) { /* already stopped */ }
  }
  voice.final = '';
  voice.interim = '';
  const live = $('#interim');
  if (live) live.textContent = '';
  renderRecorderState();
}

function showLive() {
  const ta = $('#draft');
  if (ta && voice.want) {
    ta.value = joinText(voice.base, voice.final);
    setDraft(ta.value);
  }
  const live = $('#interim');
  if (live) live.textContent = voice.interim;
  updateDraftButtons();
}

function renderRecorderState() {
  const on = voice.want;
  const mic = $('#mic');
  if (!mic) return;
  mic.classList.toggle('on', on);
  mic.setAttribute('aria-label', on ? 'Stop listening' : 'Start talking');
  mic.innerHTML = on ? STOP_SVG : MIC_SVG;
  $('#micLabel').textContent = on ? (voice.alive ? 'Listening. Tap to stop.' : 'Starting the mic...') : (draftText() ? 'Tap to add more' : 'Tap and talk');
  updateDraftButtons();
}

function updateDraftButtons() {
  const ta = $('#draft');
  const has = !!(ta && ta.value.trim());
  const save = $('#saveEntry'), clear = $('#clearDraft');
  if (save) {
    save.disabled = !has;
    save.textContent = viewDate === todayKey() ? 'Save entry' : `Save to ${shortDay(viewDate)}`;
  }
  if (clear) clear.disabled = !has && !voice.want;
}

const MIC_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="22"/></svg>';
const STOP_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

// ---------- Saving entries ----------
function saveDraftAsEntry() {
  if (voice.want) {
    commitSession();
    cancelListening();
  }
  const ta = $('#draft');
  const said = tidy(ta ? ta.value : draftText());
  if (!said) return;
  const text = I.applyFixes(said, fixesList()); // words you taught the app to fix
  const fixed = text !== said;
  const now = new Date();
  // Saving while looking at an earlier day files the entry on that day, at the current time.
  let ts = now;
  if (viewDate !== todayKey()) {
    const d = parseKey(viewDate);
    d.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
    ts = d;
  }
  const entry = { id: newId(), ts: ts.toISOString(), text };
  const answering = wrapQ && wrapQ.day === todayKey() && viewDate === todayKey();
  const following = !answering && followQ && followQ.day === todayKey() && viewDate === todayKey();
  if (answering) entry.tags = I.autoTags(text).filter(t => t !== 'Other').concat('Reflection');
  if (following) entry.followUp = followQ.q;
  entries.push(entry);
  if (!saveEntries()) { entries.pop(); return; }
  setDraft('');
  voice.base = '';
  if (answering) {
    if (wrapQ.cb) { closeCallback(wrapQ.cb, 'told'); saveMeta(); }
    finishWrap();
    return;
  }
  if (following) {
    if (followQ.cb) closeCallback(followQ.cb, 'told');
    followQ = null;
    saveMeta();
  } else {
    followQ = pickFollowUp(entry);
    if (followQ) { markAsked(followQ.key); saveMeta(); }
  }
  if (viewDate !== todayKey()) toast(`Saved to ${shortDay(viewDate)}${fixed ? ', with your remembered fixes' : ''}`, { label: 'Back to today', act: 'goToday' });
  else toast(fixed ? 'Saved, with your remembered fixes' : 'Saved');
  if (persisted === false && entries.length === 1) askPersist();
  ideaTurn = 0; // the best-fitting idea for what's still missing today
  renderToday();
}

// ---------- Evening wrap-up flow ----------
function finishWrap() {
  const day = wrapQ ? wrapQ.day : todayKey();
  wrapQ = null;
  meta.wraps = meta.wraps || {};
  meta.wraps[day] = true;
  saveMeta();
  const s = wrapStreak();
  toast(s > 1 ? `Day wrapped. 🌙 ${s} evenings in a row` : 'Day wrapped. Sleep well 🌙');
  renderToday();
  openReel(day);
}
function openWrap() {
  if (voice.want) stopListening();
  closeWrap();
  wrapBox = document.createElement('div');
  wrapBox.className = 'reel-overlay';
  wrapBox.setAttribute('role', 'dialog');
  wrapBox.setAttribute('aria-label', 'Wrap up your day');
  document.body.appendChild(wrapBox);
  renderWrap();
}
function renderWrap() {
  if (!wrapBox) return;
  const k = todayKey();
  const d = digestFor(k);
  if (!d) { closeWrap(); return; }
  const pins = pinsFor(k);
  wrapBox.innerHTML = `<div class="reel-box sheet">
    <h2>🌙 Your day</h2>
    <p class="summary">${esc(d.summary)}</p>
    <h3 class="sub">Top 3</h3>
    <ol class="top3">${d.top3.map(t => `<li><b>${t.pinned ? '★ ' : ''}${esc(t.text)}</b></li>`).join('')}</ol>
    ${d.items.length > 1 ? `<p class="small muted">Not right? Tap up to 3 things to pin them as your top 3.</p>
    <div class="chips">${d.items.slice(0, 12).map(i => { const on = pins.includes(i); return `<button class="chip done${on ? ' on' : ''}" data-act="pin" data-day="${k}" data-item="${esc(i)}" aria-pressed="${on}">${on ? '★' : '☆'} ${esc(i)}</button>`; }).join('')}</div>` : ''}
    ${intentFor(k) && !intentFor(k).state ? `<div class="intentask"><p class="small muted">☀️ This morning you wanted to</p><p><b>${esc(intentFor(k).text)}</b></p>
      <p class="small">Did it happen?</p><div class="row"><button class="btn secondary" data-act="intentYes">Yes ✓</button>
      <button class="btn secondary" data-act="intentNotYet">Not yet</button></div></div>` : ''}
    ${intentFor(k) && intentFor(k).state ? `<p class="small muted">☀️ ${intentFor(k).state === 'done' ? `Done: ${esc(intentFor(k).text)} ✓` : `“${esc(intentFor(k).text)}” is on your open loops.`}</p>` : ''}
    <div class="row between">
      <span class="row"><button class="btn link" data-act="wrapClose">Later</button>
      <button class="btn link" data-act="dayEdit" data-day="${k}">✏️ Edit</button></span>
      <button class="btn" data-act="wrapNext">Next: one question</button>
    </div>
  </div>`;
}
function closeWrap() {
  if (wrapBox) { wrapBox.remove(); wrapBox = null; }
}

// ---------- Backup, restore, export ----------
function backupDue() {
  if (entries.length < 3) return false;
  if (!meta.lastBackup) return true;
  return daysBetween(dateKey(new Date(meta.lastBackup)), todayKey()) >= 7;
}

function backupJSON() {
  return JSON.stringify({ app: 'daily-voice', version: 3, exportedAt: new Date().toISOString(), entries,
    pins: meta.pins || {}, dayEdits: meta.dayEdits || {}, fixes: fixesList(), wraps: meta.wraps || {}, loops: meta.loops || {},
    loopEdits: meta.loopEdits || {}, callbacks: meta.callbacks || {}, intents: meta.intents || {}, people: peopleList(), peopleNo: meta.peopleNo || [],
    settings: { cutoff: cutoffHour(), weekStart: weekStart(), look: lookOf(), reelVibe: meta.reelVibe || 'fun', reelPriv: !!meta.reelPriv, tagPrefs: I.cleanTagPrefs(meta.tagPrefs), hints: hintsOn(), reelKind: meta.reelKind || 'stick', avatars: meta.avatars || {}, kids: kidsList() } }, null, 2);
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// On iPhone, the share sheet lets you save the file to Files or iCloud Drive, or email it to yourself.
async function shareOrDownload(name, text, type, title) {
  try {
    const file = new File([text], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title });
      return true;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return false; // closed the share sheet
  }
  download(name, text, type);
  return true;
}

async function saveBackup() {
  const ok = await shareOrDownload(`daily-voice-backup-${todayKey()}.json`, backupJSON(), 'application/json', 'Daily Voice backup');
  if (!ok) return;
  meta.lastBackup = new Date().toISOString();
  saveMeta();
  toast('Backup saved');
  render();
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportCSV() {
  const rows = [['date', 'time', 'weekday', 'hour', 'words', 'tags', 'mood_score', 'mood_label', 'things_done', 'text', 'id']];
  [...entries].sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => {
    const d = new Date(e.ts);
    const a = I.analyze(e);
    rows.push([
      dateKey(d),
      d.toTimeString().slice(0, 5),
      d.toLocaleDateString('en-US', { weekday: 'short' }),
      d.getHours(),
      wordCount(e.text),
      a.tags.join('|'),
      a.mood,
      a.moodLabel,
      a.items.join('|'),
      e.text,
      e.id
    ]);
  });
  // The leading BOM tells Excel the file is UTF-8, so accents and emoji show correctly.
  const text = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  shareOrDownload(`daily-voice-${todayKey()}.csv`, text, 'text/csv', 'Daily Voice entries');
}

// Restore keeps what's on the phone and only adds what's missing.
function mergeMeta(data) {
  const isDay = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k);
  if (Array.isArray(data.fixes)) {
    const have = fixesList();
    data.fixes.forEach(f => {
      if (f && typeof f.from === 'string' && typeof f.to === 'string' && f.from.trim() && f.to.trim() && !have.some(h => sameFix(h, f))) have.push({ from: f.from.trim(), to: f.to.trim() });
    });
    meta.fixes = have;
  }
  if (data.dayEdits && typeof data.dayEdits === 'object') {
    meta.dayEdits = meta.dayEdits || {};
    Object.entries(data.dayEdits).forEach(([k, v]) => {
      const c = I.cleanEdit(v);
      if (isDay(k) && !meta.dayEdits[k] && Object.keys(c).length) meta.dayEdits[k] = c;
    });
  }
  if (data.wraps && typeof data.wraps === 'object') {
    meta.wraps = meta.wraps || {};
    Object.keys(data.wraps).forEach(k => { if (isDay(k) && data.wraps[k]) meta.wraps[k] = true; });
  }
  if (data.loops && typeof data.loops === 'object') {
    meta.loops = meta.loops || {};
    Object.entries(data.loops).forEach(([k, v]) => {
      if (!meta.loops[k] && v && ['done', 'dismissed'].includes(v.state)) meta.loops[k] = { state: v.state, at: String(v.at || '') };
    });
  }
  if (data.callbacks && typeof data.callbacks === 'object') {
    meta.callbacks = meta.callbacks || {};
    Object.entries(data.callbacks).forEach(([k, v]) => { if (!meta.callbacks[k] && typeof v === 'string') meta.callbacks[k] = v.slice(0, 20); });
  }
  if (data.intents && typeof data.intents === 'object') {
    meta.intents = meta.intents || {};
    Object.entries(data.intents).forEach(([k, v]) => {
      if (isDay(k) && !meta.intents[k] && v && typeof v.text === 'string' && v.text.trim()) {
        const it = { text: v.text.trim().slice(0, 90), at: String(v.at || '') };
        if (['done', 'notyet'].includes(v.state)) it.state = v.state;
        if (v.doneAt) it.doneAt = String(v.doneAt);
        meta.intents[k] = it;
      }
    });
  }
  if (Array.isArray(data.people)) {
    const have = peopleList();
    data.people.forEach(p => {
      if (!p || typeof p.name !== 'string' || !p.name.trim()) return;
      if (have.some(h => (p.rel && h.rel === p.rel) || X.sameName(h.name, p.name))) return;
      const c = { id: String(p.id || 'p' + newId()), name: X.cleanName(p.name) };
      if (p.rel && X.RELATIONS.some(r => r.rel === p.rel)) c.rel = p.rel;
      if (Array.isArray(p.aliases)) { const a = p.aliases.filter(x => typeof x === 'string').map(X.cleanName).filter(Boolean).slice(0, 5); if (a.length) c.aliases = a; }
      have.push(c);
    });
    meta.people = have;
  }
  // Your video style comes back too, unless you already set one on this phone.
  const st = data.settings && typeof data.settings === 'object' ? data.settings : {};
  if (!meta.look && st.look && typeof st.look === 'object') {
    const L = window.Reel ? window.Reel.LOOK_COLORS : {};
    const look = {};
    if (L[st.look.color]) look.color = st.look.color;
    if (window.Reel && window.Reel.HAIRS.includes(st.look.hair)) look.hair = st.look.hair;
    look.glasses = !!st.look.glasses;
    meta.look = look;
  }
  if (!meta.reelVibe && window.Reel && window.Reel.VIBES.includes(st.reelVibe)) meta.reelVibe = st.reelVibe;
  if (meta.reelPriv == null && typeof st.reelPriv === 'boolean') meta.reelPriv = st.reelPriv;
  if (!meta.reelKind && (st.reelKind === 'cartoon' || st.reelKind === 'stick')) meta.reelKind = st.reelKind;
  if (!meta.kids && Array.isArray(st.kids)) meta.kids = st.kids.filter(k => k && Number.isInteger(k.age) && k.age >= 1 && k.age <= 17).slice(0, 4)
    .map(k => (k.gender === 'boy' || k.gender === 'girl' ? { age: k.age, gender: k.gender } : { age: k.age }));
  // Cartoon looks: yours, and your people's (by id, so only the people that came back with the backup).
  if (!meta.avatars && st.avatars && typeof st.avatars === 'object' && window.Cartoon) {
    const av = {};
    Object.entries(st.avatars).forEach(([id, l]) => { if ((id === 'me' || /^kid\d$/.test(id) || personById(id)) && l && typeof l === 'object') av[id] = window.Cartoon.cleanLook(l); });
    if (Object.keys(av).length) meta.avatars = av;
  }
  // Your tag choices come back too, unless you already changed tags on this phone.
  if (!meta.tagPrefs && st.tagPrefs && typeof st.tagPrefs === 'object') { meta.tagPrefs = I.cleanTagPrefs(st.tagPrefs); applyTagPrefs(); }
  if (meta.hints == null && typeof st.hints === 'boolean') meta.hints = st.hints;
  if (Array.isArray(data.peopleNo)) meta.peopleNo = [...new Set((meta.peopleNo || []).concat(data.peopleNo.filter(x => typeof x === 'string')))].slice(-200);
  if (data.loopEdits && typeof data.loopEdits === 'object') {
    meta.loopEdits = meta.loopEdits || {};
    Object.entries(data.loopEdits).forEach(([k, v]) => {
      if (!meta.loopEdits[k] && typeof v === 'string' && v.trim()) meta.loopEdits[k] = v.trim().slice(0, 90);
    });
  }
  saveMeta();
}

function onRestoreFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || data.app !== 'daily-voice' || !Array.isArray(data.entries)) throw new Error('bad');
      const have = new Set(entries.map(e => e.id));
      const add = cleanList(data.entries).filter(e => !have.has(e.id));
      if (data.pins && typeof data.pins === 'object') {
        meta.pins = meta.pins || {};
        Object.entries(data.pins).forEach(([k, v]) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v) && !meta.pins[k]) meta.pins[k] = v.filter(x => typeof x === 'string').slice(0, 3);
        });
        saveMeta();
      }
      mergeMeta(data);
      if (add.length) {
        entries = entries.concat(add);
        if (!saveEntries()) { entries = entries.slice(0, entries.length - add.length); return; }
      }
      toast(add.length ? `Restored ${add.length} entr${add.length === 1 ? 'y' : 'ies'}` : 'Nothing new in that backup. Your entries are all here.');
      render();
    } catch (e) {
      toast("That file isn't a Daily Voice backup.");
    }
  };
  reader.readAsText(file);
  ev.target.value = '';
}

// ---------- Views ----------
let currentTab = 'today';
let viewDate = todayKey();
let editingId = null;
let confirmDeleteId = null;
let searchQuery = '';
let confirmWipe = false;
let tagEditId = null;
let tagOpen = null;
let ideaTurn = 0;
let lastDeleted = null;
const filters = { tag: '', mood: '', range: 'all' };
let insightsKind = 'week';
let insightsAnchor = todayKey();
const weekStart = () => (meta.weekStart === 0 ? 0 : 1);

// Tapping the Today tab always lands on today. Only "Open" on a past day passes that day,
// so an entry you say now can't quietly land on a day you looked at earlier.
function setTab(tab, day) {
  if (voice.want && tab !== 'today') stopListening();
  if (tab === 'today') viewDate = day || todayKey();
  currentTab = tab;
  editingId = null;
  confirmDeleteId = null;
  confirmWipe = false;
  tagEditId = null;
  document.querySelectorAll('.tabbar button').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  render();
  window.scrollTo(0, 0);
}

function render() {
  if (currentTab === 'today') renderToday();
  else if (currentTab === 'history') renderHistory();
  else if (currentTab === 'insights') renderInsights();
  else renderSettings();
}

function backupBanner() {
  if (!backupDue()) return '';
  const ago = meta.lastBackup ? ` (last one ${daysBetween(dateKey(new Date(meta.lastBackup)), todayKey())} days ago)` : '';
  return `<div class="banner warn row between"><span>Your journal lives only on this phone. Save a backup so you can't lose it${ago}.</span>
    <button class="btn" data-act="backup">Save backup</button></div>`;
}

const MOOD_EMOJI = { '-2': '😣', '-1': '😕', '0': '😐', '1': '🙂', '2': '😄' };
const moodClass = (m) => 'm' + String(Math.round(m)).replace('-', 'n');

function pinsFor(day) { return (meta.pins && meta.pins[day]) || []; }

// ---------- Evening cutoff (H1) ----------
// Before the cutoff, today is "your day so far". After it, the summary and top 3 are final.
const cutoffHour = () => ([21, 22, 23].includes(meta.cutoff) ? meta.cutoff : 21);
const cutoffLabel = () => `${cutoffHour() - 12} PM`;
const isFinal = (k) => k < todayKey() || new Date().getHours() >= cutoffHour();

// ---------- Remembered corrections (H2) ----------
let pendingFix = null;
const fixesList = () => (Array.isArray(meta.fixes) ? meta.fixes : []);
const sameFix = (a, b) => a.from.toLowerCase() === b.from.toLowerCase();
function addFix(fix) {
  meta.fixes = fixesList().filter(f => !sameFix(f, fix)).concat({ from: fix.from, to: fix.to });
  saveMeta();
  let n = 0;
  entries.forEach(e => {
    const t = I.applyFixes(e.text, [fix]);
    if (t !== e.text) { e.text = t; e.editedAt = new Date().toISOString(); n++; }
  });
  if (n) saveEntries();
  return n;
}

// ---------- Open loops (I2) ----------
// Loops come from what you say ("I need to call the dentist"). Only their state is stored.
// The on-phone check skips past events ("I got to...") and anything that doesn't read as a sensible to-do.
// You can fix a loop's wording; your words are kept in meta.loopEdits.
const loopState = (key) => (meta.loops && meta.loops[key]) || null;
const loopEditOf = (key) => (meta.loopEdits && meta.loopEdits[key]) || '';
function loopsIn(list) {
  const out = [];
  list.slice().sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => I.openLoops(e.text).forEach(auto => {
    const key = e.id + '|' + I.itemKey(auto);
    const st = loopState(key);
    out.push({ key, text: loopEditOf(key) || auto, auto, day: entryDay(e), ts: e.ts, state: st ? st.state : '', at: st ? st.at : '' });
  }));
  return out;
}
function openLoopsNow() {
  const from = addDays(todayKey(), -20);
  return loopsIn(entries.filter(e => entryDay(e) >= from)).concat(intentLoops(from)).filter(l => !l.state)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}
// A morning intention that didn't happen becomes an open loop (K11).
function intentLoops(from) {
  return Object.entries(meta.intents || {}).filter(([day, it]) => it && it.state === 'notyet' && day >= from).map(([day, it]) => {
    const key = 'intent|' + day;
    const st = loopState(key);
    return { key, text: loopEditOf(key) || it.text, auto: it.text, day, ts: it.at || day + 'T12:00:00.000Z', state: st ? st.state : '', at: st ? st.at : '', intent: true };
  });
}
function loopHint(loop) {
  for (const e of entries) {
    if (e.ts <= loop.ts) continue;
    const hit = I.analyze(e).items.find(it => I.loopClosedBy(loop.text, it));
    if (hit) return hit;
  }
  return '';
}
function setLoop(key, state) {
  meta.loops = meta.loops || {};
  if (state) meta.loops[key] = { state, at: new Date().toISOString() };
  else delete meta.loops[key];
  saveMeta();
}
// Loops you closed on a day count as things done, so they can make that day's top 3.
function closedOn(day) {
  const intent = (meta.intents || {})[day];
  const mine = intent && intent.state === 'done' ? [{ text: intent.text, why: 'your morning intention', ts: intent.doneAt || intent.at }] : [];
  return mine.concat(Object.entries(meta.loops || {}).filter(([, v]) => v.state === 'done' && v.at && dateKey(new Date(v.at)) === day)
    .map(([key, v]) => {
      const id = key.split('|')[0];
      if (id === 'intent') {
        const it = (meta.intents || {})[key.slice(7)];
        return it ? { text: loopEditOf(key) || it.text, why: 'closed an open loop', ts: v.at } : null;
      }
      const e = entries.find(x => x.id === id);
      const l = e && I.openLoops(e.text).find(t => key === id + '|' + I.itemKey(t));
      return l ? { text: loopEditOf(key) || l, why: 'closed an open loop', ts: v.at } : null;
    }).filter(Boolean));
}

let loopEditing = null; // open loop whose wording is being fixed
const editFor = (k) => (meta.dayEdits && meta.dayEdits[k]) || null;
const digestFor = (k, list) => I.dayDigest(list || entriesOn(k), { pins: pinsFor(k), extra: closedOn(k), edit: editFor(k) });
// How your videos look: vibe and private mode (remembered), your figure's look, and your people as the cast.
const CAST_KIND = { kids: 'kids', son: 'kid', daughter: 'kid', younger: 'kid', older: 'kid', team: 'group', friends: 'group', parents: 'group', inlaws: 'group' };
const lookOf = () => Object.assign({ color: 'ink', hair: 'none', glasses: false }, meta.look || {});
// Your kids (Settings → Your cartoon cast): how many and how old. Chandru has two, about 12 and 7.
const KID_RELS = new Set(['kids', 'son', 'daughter', 'younger', 'older']);
function kidsList() {
  const k = Array.isArray(meta.kids) ? meta.kids.filter(x => x && Number.isInteger(x.age)).slice(0, 4) : null;
  return k || [{ age: 12 }, { age: 7 }];
}
// Which of your kids "my son" or "the younger one" is: the same rule the cartoon video uses.
function kidSlotOf(rel) {
  const kids = kidsList();
  if (window.Cartoon) return window.Cartoon.kidSlots(rel, kids)[0];
  return rel === 'older' ? 0 : kids.length - 1;
}
function reelStyle(short) {
  const kids = kidsList();
  const cast = peopleList().map(p => ({ name: p.name, rel: p.rel, kind: CAST_KIND[p.rel] || 'adult', slot: CAST_KIND[p.rel] === 'kid' ? kidSlotOf(p.rel) : undefined,
    test: X.personTest(p), look: (meta.avatars || {})[p.id] }))
    .filter(c => c.kind !== 'kids' && c.kind !== 'kid' ? true : kids.length > 0);
  return { vibe: meta.reelVibe || 'fun', priv: !!meta.reelPriv, short: !!short, look: lookOf(), cast, me: avatarOf('me'), avatars: meta.avatars || {},
    kidAges: kids.map(k => k.age), kids: kids.map((k, i) => Object.assign({}, k, { look: (meta.avatars || {})['kid' + i] })) };
}
// Which day video: the stick-figure one, or the cartoon one with avatars of you and your people (remembered).
const cartoonOn = () => meta.reelKind === 'cartoon' && !!window.Cartoon;
const videoLib = () => (cartoonOn() ? window.Cartoon : window.Reel);
const reelOpts = (k, short) => Object.assign({ pins: pinsFor(k), edit: editFor(k) }, reelStyle(short));
// A week, month or year video, made again whenever the style changes.
const periodMaker = (start, end, kind) => (short) => videoLib().planPeriod(entries, start, end, I,
  Object.assign({ kind, pins: meta.pins || {}, edits: meta.dayEdits || {} }, reelStyle(short)));
// Your cartoon look and your people's (Settings). meta.avatars = { me: {...}, <person id>: {...} }.
function avatarOf(id) {
  const C = window.Cartoon;
  if (!C) return null;
  const saved = (meta.avatars || {})[id];
  if (id === 'me') return C.cleanLook(saved, C.meDefault(lookOf()));
  const km = /^kid(\d)$/.exec(id);
  if (km) { const kids = kidsList(); return C.kidLook(kids.map((k, i) => Object.assign({}, k, { look: (meta.avatars || {})['kid' + i] })), +km[1]); }
  const p = personById(id);
  return C.cleanLook(saved, C.personDefault(p && p.rel, p && p.name));
}
let dayEditing = null; // day whose summary and top 3 are open for editing

// ---------- Evening wrap-up (I1) ----------
const WRAP_QUESTIONS = [
  'What made you smile today?', 'What would you do differently today?', 'What are you grateful for today?',
  'What drained your energy today?', 'Who made your day better?', 'What did you learn today?',
  'What are you looking forward to tomorrow?', 'What was the hardest part of today?',
  'What is one small win from today?', 'What should tomorrow-you remember?'
];
function wrapQuestion(day) {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return WRAP_QUESTIONS[h % WRAP_QUESTIONS.length];
}
const isWrapped = (k) => !!(meta.wraps && meta.wraps[k]);
function wrapStreak() {
  let k = isWrapped(todayKey()) ? todayKey() : addDays(todayKey(), -1);
  let n = 0;
  while (isWrapped(k)) { n++; k = addDays(k, -1); }
  return n;
}
let wrapQ = null; // { day, q } while the wrap-up question is waiting for an answer
// One more question (K2) or "How did it go?" (K4): { day, q, key?, cb? } while it waits for an answer.
let followQ = null;
const followOn = () => meta.followUps !== false;
const lowerName = (t) => /^[A-Z][a-z]+'s\b/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
function askedLately(key, days) {
  const at = meta.asked && meta.asked[key];
  return !!at && daysBetween(at, todayKey()) < days;
}
function markAsked(key) {
  meta.asked = meta.asked || {};
  meta.asked[key] = todayKey();
  // keep the list small
  Object.keys(meta.asked).forEach(k => { if (daysBetween(meta.asked[k], todayKey()) > 60) delete meta.asked[k]; });
}
function pickFollowUp(entry) {
  if (!followOn() || entryDay(entry) !== todayKey()) return null;
  const today = Object.values(meta.asked || {}).filter(d => d === todayKey()).length;
  if (today >= 3) return null; // never more than three a day
  const opts = I.followUp(entry);
  const o = opts && opts.find(x => x.key === 'loop' || !askedLately(x.key, 30));
  return o ? { day: todayKey(), q: o.q, key: o.key } : null;
}
// Plans you mentioned with a day attached, due today or yesterday, not yet asked about.
function callbacksDue() {
  const t = todayKey(), from = addDays(t, -35);
  const out = [];
  const seen = new Set();
  entries.filter(e => { const d = entryDay(e); return d >= from && d < t; }).forEach(e => {
    I.futureMentions(e).forEach(c => {
      if (c.day > t || c.day < addDays(t, -1)) return;
      if (meta.callbacks && meta.callbacks[c.key]) return;
      const k = I.itemKey(c.text);
      if (seen.has(k)) return;
      // Already talked about it on or after the day? Then no need to ask.
      const told = entries.some(x => entryDay(x) >= c.day && x.id !== e.id && I.loopClosedBy(c.text, x.text));
      if (told) return;
      seen.add(k);
      out.push(c);
    });
  });
  return out;
}
function callbackQ(c) { return { day: todayKey(), q: `You mentioned “${lowerName(c.text)}”. How did it go?`, cb: c.key }; }
function closeCallback(key, how) { meta.callbacks = meta.callbacks || {}; meta.callbacks[key] = how; }
let wrapBox = null;

// ---------- Morning intention (K11) ----------
// One optional "Today I want to…" in the morning. The evening wrap-up asks if it happened;
// if not, it becomes an open loop. Stored in meta.intents[day] = { text, at, state?: 'done' | 'notyet', doneAt? }.
const intentOn = () => meta.intentOn !== false;
const intentFor = (k) => (meta.intents && meta.intents[k]) || null;
const isMorning = () => { const h = new Date().getHours(); return h >= 4 && h < 12; };
let intentEditing = false;
function intentCardHTML(k) {
  if (k !== todayKey() || !intentOn()) return '';
  const it = intentFor(k);
  if (!it || intentEditing) {
    if (!intentEditing && (!isMorning() || (meta.intentSkip === k))) return '';
    return `<div class="card intentcard">
      <h2>☀️ Morning intention</h2>
      <p class="muted small">One thing you want to get to today. Tonight's wrap-up asks if it happened.</p>
      <form class="row askform" data-form="intent">
        <input type="text" id="intentInput" placeholder="Today I want to…" value="${esc(it ? it.text : '')}" maxlength="90" aria-label="Today I want to" autocomplete="off">
        <button class="btn" type="submit">Set</button>
      </form>
      <div class="row end"><button class="btn link" data-act="${it ? 'intentCancel' : 'intentSkip'}">${it ? 'Cancel' : 'Not today'}</button></div>
    </div>`;
  }
  if (it.state === 'done') return `<div class="intentline done small">☀️ Today's intention: <b>${esc(it.text)}</b> ✓ done</div>`;
  if (it.state === 'notyet') return `<div class="intentline small muted">☀️ “${esc(it.text)}” moved to your open loops.</div>`;
  return `<div class="intentline row between"><span>☀️ Today I want to: <b>${esc(it.text)}</b></span>
    <span class="row"><button class="iconbtn" data-act="intentEdit" aria-label="Change today's intention">✏️</button>
    <button class="iconbtn ok" data-act="intentDone" aria-label="Mark today's intention done">✓</button></span></div>`;
}
function setIntention() {
  const inp = $('#intentInput');
  let v = String((inp && inp.value) || '').replace(/\s+/g, ' ').trim().replace(/[.!\s]+$/, '');
  v = v.replace(/^(today )?i (want|would like|need|plan|hope) to\s+/i, '');
  if (!v) { toast('Type one thing, or tap Not today'); return; }
  const k = todayKey();
  meta.intents = meta.intents || {};
  const prev = meta.intents[k];
  meta.intents[k] = { text: v.charAt(0).toUpperCase() + v.slice(1).slice(0, 89), at: (prev && prev.at) || new Date().toISOString() };
  intentEditing = false;
  saveMeta();
  toast(prev ? 'Intention updated' : 'Set for today ☀️');
  renderToday();
}
function answerIntent(state) {
  const k = todayKey();
  const it = intentFor(k);
  if (!it) return;
  it.state = state;
  if (state === 'done') it.doneAt = new Date().toISOString(); else delete it.doneAt;
  saveMeta();
}

// ---------- On this day (I3) ----------
function monthsBack(k, n) {
  const d = parseKey(k);
  const t = new Date(d.getFullYear(), d.getMonth() - n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(d.getDate(), last));
  return dateKey(t);
}
function onThisDay(k) {
  return [['A week ago', addDays(k, -7)], ['A month ago', monthsBack(k, 1)], ['A year ago', monthsBack(k, 12)]]
    .map(([label, day]) => ({ label, day, list: entriesOn(day) })).filter(x => x.list.length);
}

function entryHTML(e, highlight) {
  const a = I.analyze(e);
  if (editingId === e.id) {
    return `<div class="entry" data-id="${esc(e.id)}">
      <div class="time">${esc(timeOf(e))}</div>
      <textarea id="editText" aria-label="Edit entry">${esc(e.text)}</textarea>
      <div class="actions">
        <button class="btn link" data-act="cancelEdit">Cancel</button>
        <button class="btn" data-act="saveEdit" data-id="${esc(e.id)}">Save</button>
      </div></div>`;
  }
  let body = esc(e.text);
  if (highlight) {
    // Mark matches in the plain text first, then escape each piece, so & and quotes stay intact.
    const re = new RegExp(highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let html = '', last = 0, m;
    while ((m = re.exec(e.text)) !== null) {
      html += esc(e.text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    body = html + esc(e.text.slice(last));
  }
  const day = entryDay(e);
  const pins = pinsFor(day);
  const confirming = confirmDeleteId === e.id;
  const tagEditor = tagEditId === e.id ? `
    <div class="tag-editor" role="group" aria-label="Change tags and mood">
      <p class="small muted">Tap tags to turn them on or off.</p>
      <div class="chips">${[...new Set(I.TAG_NAMES.concat(a.tags))].map(t => `<button class="chip tag${a.tags.includes(t) ? ' on' : ''}" data-act="toggleTag" data-id="${esc(e.id)}" data-tag="${esc(t)}" aria-pressed="${a.tags.includes(t)}">${esc(t)}</button>`).join('')}</div>
      <p class="small muted">Mood</p>
      <div class="chips">${[-2, -1, 0, 1, 2].map(m => `<button class="chip mood ${moodClass(m)}${a.mood === m ? ' on' : ''}" data-act="setMood" data-id="${esc(e.id)}" data-mood="${m}" aria-pressed="${a.mood === m}">${MOOD_EMOJI[m]} ${I.moodLabel(m)}</button>`).join('')}</div>
      <div class="row between">
        <button class="btn link" data-act="resetTags" data-id="${esc(e.id)}" ${a.tagsManual || a.moodManual ? '' : 'disabled'}>Back to automatic</button>
        <button class="btn" data-act="doneTags">Done</button>
      </div>
    </div>` : '';
  return `<div class="entry" data-id="${esc(e.id)}">
    <div class="time">${esc(timeOf(e))}${e.editedAt ? ' <span class="muted small">(edited)</span>' : ''}</div>
    ${e.followUp ? `<p class="small muted fq">💬 ${esc(e.followUp)}</p>` : ''}
    <p class="text">${body}</p>
    <div class="chips meta-chips">
      <button class="chip mood ${moodClass(a.mood)}" data-act="editTags" data-id="${esc(e.id)}" aria-label="Mood ${a.moodLabel}${a.moodManual ? ', set by you' : ''}. Tap to change">${MOOD_EMOJI[a.mood]} ${a.moodLabel}</button>
      ${a.tags.map(t => `<button class="chip tag" data-act="editTags" data-id="${esc(e.id)}" aria-label="Tag ${t}. Tap to change">${t}</button>`).join('')}
    </div>
    ${a.items.length ? `<div class="done-items"><span class="small muted">Done:</span> ${a.items.map(i => {
      const pinned = pins.includes(i);
      return `<button class="chip done${pinned ? ' on' : ''}" data-act="pin" data-day="${day}" data-item="${esc(i)}" aria-pressed="${pinned}" aria-label="${esc(i)}. ${pinned ? 'Pinned to top 3, tap to unpin' : 'Tap to pin to top 3'}">${pinned ? '★' : '☆'} ${esc(i)}</button>`;
    }).join('')}</div>` : ''}
    ${tagEditor}
    <div class="actions">
      ${confirming
        ? `<span class="muted small" style="align-self:center">Delete this entry?</span>
           <button class="btn link" data-act="cancelDelete">Keep</button>
           <button class="btn danger" data-act="doDelete" data-id="${esc(e.id)}">Delete</button>`
        : `<button class="btn link" data-act="edit" data-id="${esc(e.id)}">Edit</button>
           <button class="btn link" data-act="askDelete" data-id="${esc(e.id)}">Delete</button>`}
    </div></div>`;
}

function fmtTime(iso) { return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }

// Mood through the day in plain words: an emoji and a time for each update (up to 6).
function moodStrip(list) {
  const sorted = list.slice().sort((a, b) => a.ts.localeCompare(b.ts));
  if (sorted.length < 2) return '';
  const pick = sorted.length <= 6 ? sorted : [0, 1, 2, 3, 4, 5].map(i => sorted[Math.round(i * (sorted.length - 1) / 5)]);
  return `<div class="moodstrip" aria-label="Mood through the day">
    <span class="small muted">Mood through the day</span>
    <div class="ms-row">${pick.map(e => { const m = I.analyze(e).mood; return `<span class="ms ${moodClass(m)}" title="${esc(I.moodLabel(m))}"><b>${MOOD_EMOJI[m]}</b><i>${esc(timeOf(e))}</i></span>`; }).join('')}</div>
  </div>`;
}

function dayCardHTML(k, list) {
  const d = digestFor(k, list);
  if (!d) return '';
  const final = isFinal(k);
  const today = k === todayKey();
  const glance = `<div class="glance">
      <div><span class="k">Entries</span><span class="v">${d.count}</span></div>
      <div><span class="k">Time</span><span class="v small">${esc(fmtTime(d.first))}${d.count > 1 ? ' to ' + esc(fmtTime(d.last)) : ''}</span></div>
      <div><span class="k">Overall mood</span><span class="v small">${MOOD_EMOJI[Math.round(d.mood.avg)]} ${esc(I.moodLabel(d.mood.avg))}</span></div>
    </div>`;
  const tagLine = I.tagSentence(d.tags) ? `<p class="small muted tagline">${esc(I.tagSentence(d.tags))}</p>` : '';
  const videoBtn = `<button class="btn videobtn" data-act="openReel" data-day="${k}">🎬 Watch your ${final ? 'day' : 'day so far'} video</button>`;
  const buttons = `<div class="row end">
      <button class="btn link" data-act="copyClaude" data-kind="day" data-day="${k}">Copy for Claude</button>
    </div>`;
  if (!final && dayEditing === k) return soFarEditHTML(k, d);
  if (!final) {
    // Once you've fixed the list it's yours, so show all of it (lines you added are at the end).
    const done = d.edited.items ? d.items.slice(0, 20) : d.items.slice(0, 6);
    const more = d.items.length - done.length;
    return `<div class="card daycard" aria-label="Your day so far">
      <div class="row between"><h2>Your day so far</h2><span class="source">${d.edited.items ? '✏️ Your words' : 'On-device'}</span></div>
      ${videoBtn}
      ${done.length ? `<h3 class="sub">Done so far</h3><ul class="sofar">${done.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${more > 0 ? `<p class="small muted">and ${more} more</p>` : ''}` : '<p class="muted small">Nothing done yet. Say what you did and it shows up here.</p>'}
      <div class="row end"><button class="btn link" data-act="dayEdit" data-day="${k}">✏️ ${done.length ? 'Fix this list' : 'Add what you did'}</button></div>
      ${glance}${moodStrip(list)}${tagLine}
      <p class="lockin small">🔒 Your summary and top 3 lock in at ${cutoffLabel()}, when the day is done.</p>
      ${buttons}
    </div>`;
  }
  if (dayEditing === k) {
    const t3 = [0, 1, 2].map(i => (d.top3[i] && d.top3[i].text) || '');
    return `<div class="card daycard editing" aria-label="Edit your day">
      <h2>Edit your day</h2>
      <p class="muted small">Change the words to how you see your day. The video and week story use your version. Your entries stay as they are.</p>
      <label class="small muted" for="editSummary">Summary</label>
      <textarea id="editSummary" rows="4">${esc(d.summary)}</textarea>
      <p class="small muted" style="margin:8px 0 2px">Top 3</p>
      ${t3.map((t, i) => `<input type="text" class="top3in" id="editTop${i}" value="${esc(t)}" aria-label="Top ${i + 1}" placeholder="${i + 1}.">`).join('')}
      <div class="row between">
        <button class="btn link" data-act="dayEditReset" data-day="${k}" ${editFor(k) ? '' : 'disabled'}>Back to automatic</button>
        <span class="row"><button class="btn link" data-act="dayEditCancel">Cancel</button>
        <button class="btn" data-act="dayEditSave" data-day="${k}">Save</button></span>
      </div>
    </div>`;
  }
  const mine = d.edited.summary || d.edited.top3;
  return `<div class="card daycard" aria-label="Your day">
    <div class="row between"><h2>Your day</h2><span class="source">${isWrapped(k) ? '🌙 Wrapped up' : mine ? '✏️ Your words' : 'On-device'}</span></div>
    ${videoBtn}
    <p class="summary">${esc(d.summary)}</p>
    ${d.top3.length ? `<h3 class="sub">Top 3</h3><ol class="top3">${d.top3.map(t => `<li><b>${t.pinned ? '★ ' : ''}${esc(t.text)}</b> <span class="muted small">${esc(t.why)}</span></li>`).join('')}</ol>` : ''}
    <div class="row end"><button class="btn link" data-act="dayEdit" data-day="${k}">✏️ Edit summary and top 3</button></div>
    ${glance}${moodStrip(list)}${tagLine}
    ${d.enough ? '' : '<p class="muted small">Add a few more updates for a fuller summary.</p>'}
    ${today && isWrapped(k) && wrapStreak() > 1 ? `<p class="small">🌙 ${wrapStreak()} evenings in a row</p>` : ''}
    ${buttons}
  </div>`;
}

// Fix the "Done so far" list during the day: change the wording, clear a line to take it out, or add what's missing.
// Kept in meta.dayEdits[k].items by the automatic item, so new entries still add to the list and never undo your fixes.
function soFarEditHTML(k, d) {
  const fixes = (editFor(k) && editFor(k).items) || {};
  const drop = new Set(fixes.drop || []), fix = fixes.fix || {};
  const row = (key, value, ph) => `<div class="sfrow"><input type="text" class="top3in sfin" data-key="${esc(key)}" value="${esc(value)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}">
      <button class="btn link sfclear" data-act="soFarClear" aria-label="Take out">✕</button></div>`;
  const autoRows = d.autoItems.filter(t => !drop.has(I.itemKey(t))).map(t => row(I.itemKey(t), fix[I.itemKey(t)] || t, 'Done so far'));
  const addRows = (fixes.add || []).concat(['', '']).map(t => row('', t, 'Add something you did'));
  return `<div class="card daycard editing" aria-label="Fix your day so far">
    <h2>Fix your day so far</h2>
    <p class="muted small">Change the wording, tap ✕ to take out what's wrong, or add what's missing at the bottom. Your fixes stay when you add more updates, and your top 3 tonight picks from this list. Your entries stay as they are.</p>
    ${autoRows.join('')}${addRows.join('')}
    <div class="row between">
      <button class="btn link" data-act="soFarReset" data-day="${k}" ${fixes.fix || fixes.drop || fixes.add ? '' : 'disabled'}>Back to automatic</button>
      <span class="row"><button class="btn link" data-act="dayEditCancel">Cancel</button>
      <button class="btn" data-act="soFarSave" data-day="${k}">Save</button></span>
    </div>
  </div>`;
}

function wrapCardHTML(k, list) {
  if (k !== todayKey() || !list.length || !isFinal(k) || isWrapped(k) || wrapQ) return '';
  const s = wrapStreak();
  return `<div class="card wrapcard">
    <h2>🌙 Wrap up your day</h2>
    <p class="muted small">Two minutes: check your top 3, answer one question, then watch your day video.${s ? ` You're on ${s} evening${s === 1 ? '' : 's'} in a row.` : ''}</p>
    <div class="row end"><button class="btn" data-act="wrapStart">Start wrap-up</button></div>
  </div>`;
}

function loopsCardHTML(k) {
  if (k !== todayKey()) return '';
  const loops = openLoopsNow().reverse(); // newest first
  if (!loops.length) return '';
  const t = todayKey();
  const when = (day) => day === t ? 'today' : day === addDays(t, -1) ? 'yesterday' : prettyDate(day);
  const shown = loops.slice(0, 6);
  return `<div class="card loopscard">
    <div class="row between"><h2>Open loops</h2><span class="muted small">${loops.length} to do</span></div>
    <p class="muted small">Things you said you still need to do. Tap ✓ when done, ✏️ to fix the wording.</p>
    <ul class="loops">${shown.map(l => {
      if (loopEditing === l.key) {
        return `<li class="loopedit">
        <input type="text" id="loopEditText" value="${esc(l.text)}" aria-label="Fix the wording of this to-do" maxlength="90">
        <button class="btn link" data-act="loopEditCancel">Cancel</button>
        <button class="btn" data-act="loopEditSave" data-key="${esc(l.key)}">Save</button>
      </li>`;
      }
      const hint = loopHint(l);
      return `<li>
        <div class="lt"><b>${esc(l.text)}</b> <span class="muted small">${l.intent ? '☀️ intention from' : 'said'} ${esc(when(l.day))}</span>
          ${hint ? `<div class="small hint">Looks done: “${esc(hint)}”</div>` : ''}</div>
        <button class="iconbtn" data-act="loopEdit" data-key="${esc(l.key)}" aria-label="Fix the wording of ${esc(l.text)}">✏️</button>
        <button class="iconbtn ok" data-act="loopDone" data-key="${esc(l.key)}" aria-label="Mark ${esc(l.text)} done">✓</button>
        <button class="iconbtn" data-act="loopDrop" data-key="${esc(l.key)}" aria-label="Remove ${esc(l.text)} from the list">✕</button>
      </li>`;
    }).join('')}</ul>
    ${loops.length > shown.length ? `<p class="muted small">And ${loops.length - shown.length} more.</p>` : ''}
  </div>`;
}

function onThisDayHTML(k) {
  if (k !== todayKey()) return '';
  const list = onThisDay(k);
  if (!list.length) return '';
  return `<div class="card otd">
    <h2>On this day</h2>
    ${list.map(x => {
      const d = digestFor(x.day, x.list);
      const gist = d.top3.length ? d.top3.map(t => t.text).join(', ') : x.list[0].text;
      return `<div class="otd-row"><div><span class="small muted">${x.label}, ${esc(longDate(x.day))}</span>
        <p class="gist">${MOOD_EMOJI[Math.round(d.mood.avg)]} ${esc(gist.length > 110 ? gist.slice(0, 107) + '…' : gist)}</p></div>
        <button class="btn link" data-act="openDay" data-day="${x.day}">Open</button></div>`;
    }).join('')}
  </div>`;
}

// "How did it go?" for plans you mentioned (K4).
function callbacksCardHTML(k) {
  if (k !== todayKey() || followQ || wrapQ) return '';
  const due = callbacksDue();
  if (!due.length) return '';
  return `<div class="card callbacks"><h2>💬 How did it go?</h2>
    <p class="muted small">Things you said were coming up.</p>
    <ul class="loops">${due.slice(0, 3).map(c => `<li><div class="lt"><b>${esc(c.text)}</b> <span class="muted small">${c.day === todayKey() ? 'today' : 'yesterday'}</span></div>
      <button class="btn secondary" data-act="cbTell" data-key="${esc(c.key)}">Tell me</button>
      <button class="iconbtn" data-act="cbDrop" data-key="${esc(c.key)}" aria-label="Don't ask about ${esc(c.text)}">✕</button></li>`).join('')}</ul></div>`;
}

// Data safety (K5): always show how fresh the backup is, with one tap to save one.
function backupStatusHTML() {
  if (!entries.length || backupDue()) return ''; // the banner at the top covers it
  const n = meta.lastBackup ? daysBetween(dateKey(new Date(meta.lastBackup)), todayKey()) : null;
  const when = n == null ? 'No backup yet' : n === 0 ? 'Backed up today' : `Last backup ${n} day${n === 1 ? '' : 's'} ago`;
  return `<div class="backupline row between"><span class="small muted">💾 ${when} · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} on this phone</span>
    <button class="btn link" data-act="backup">Back up now</button></div>`;
}

// Year Wrapped banner in December and the first week of January (K1).
function wrappedYear() {
  const d = parseKey(todayKey());
  if (d.getMonth() === 11) return d.getFullYear();
  if (d.getMonth() === 0 && d.getDate() <= 7) return d.getFullYear() - 1;
  return null;
}
function wrappedBannerHTML(k) {
  const y = wrappedYear();
  if (k !== todayKey() || !y || meta.wrappedSeen === y) return '';
  if (new Set(entries.filter(e => entryDay(e).startsWith(String(y))).map(entryDay)).size < 3) return '';
  return `<div class="banner story row between"><span>✨ Your ${y} Wrapped is ready.</span>
    <span class="row"><button class="btn" data-act="openWrapped" data-year="${y}">Open</button>
    <button class="btn link" data-act="wrappedDismiss" data-year="${y}" aria-label="Dismiss">✕</button></span></div>`;
}

// A nudge for the weekly story on the first two days of a new week.
function storyBannerHTML(k) {
  if (k !== todayKey()) return '';
  const cur = I.periodRange('week', k, weekStart()).start;
  if (daysBetween(cur, k) > 1) return '';
  const prev = addDays(cur, -7);
  if (meta.storySeen === prev) return '';
  if (!entries.some(e => { const d = entryDay(e); return d >= prev && d < cur; })) return '';
  return `<div class="banner story row between"><span>📖 Your week story is ready.</span>
    <span class="row"><button class="btn" data-act="openStory" data-day="${prev}">Watch</button>
    <button class="btn link" data-act="storyDismiss" data-day="${prev}" aria-label="Dismiss">✕</button></span></div>`;
}

function renderToday() {
  const t = todayKey();
  const k = viewDate;
  const list = entriesOn(k);
  $('#title').textContent = 'Daily Voice';
  const draft = voice.want ? joinText(voice.base, voice.final) : draftText();
  const hint = voice.supported && !meta.voiceFail
    ? (k === t ? 'Say what you did, how you feel, or how work went.' : '')
    : (k === t ? 'Tap the mic, then the mic key on your keyboard, and talk.' : '');

  app.innerHTML = `
    ${backupBanner()}
    ${missedCardHTML(k)}
    <div class="card recorder">
      ${dayChipsHTML(k)}
      <button class="mic${voice.want ? ' on' : ''}" id="mic" data-act="mic" aria-label="${voice.want ? 'Stop listening' : (keyboardMode() ? 'Talk with the keyboard mic' : 'Start talking')}">${voice.want ? STOP_SVG : MIC_SVG}</button>
      <p class="mic-label" id="micLabel">${voice.want ? 'Listening. Tap to stop.' : (draft ? 'Tap to add more' : 'Tap and talk')}</p>
      ${k !== t ? `<div class="pastday" role="status"><p>📅 Saving to <b>${esc(parseKey(k).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))}</b>, not today.</p></div>` : ''}
      ${wrapQ && k === t ? `<div class="wrapq"><p class="small muted">🌙 One question to end your day</p><p class="q">${esc(wrapQ.q)}</p>
        <div class="row end"><button class="btn link" data-act="wrapSkip">Skip</button></div></div>`
        : followQ && k === t ? `<div class="wrapq followq"><p class="small muted">💬 ${followQ.cb ? 'How did it go?' : 'One more question, if you like'}</p><p class="q">${esc(followQ.q)}</p>
        <div class="row end"><button class="btn link" data-act="followSkip">Skip</button></div></div>`
        : micIdeaHTML(k, list, hint)}
      ${voiceNoteHTML()}
      <div class="draft">
        <textarea id="draft" aria-label="Your entry" placeholder="Your words show up here. You can fix them before saving.">${esc(draft)}</textarea>
        <div class="interim small" id="interim"></div>
        <div class="row between">
          <button class="btn link" id="clearDraft" data-act="clearDraft">Clear</button>
          <button class="btn" id="saveEntry" data-act="saveEntry">${k === t ? 'Save entry' : `Save to ${esc(shortDay(k))}`}</button>
        </div>
      </div>
    </div>

    ${welcomeBackHTML(k, list)}
    ${intentCardHTML(k)}
    ${misfiledCardHTML(k)}
    ${storyBannerHTML(k)}
    ${liftCardHTML(k, list)}
    ${wrapCardHTML(k, list)}
    ${dayCardHTML(k, list)}
    ${callbacksCardHTML(k)}
    ${loopsCardHTML(k)}
    ${onThisDayHTML(k)}
    ${wrappedBannerHTML(k)}

    <div class="card">
      <div class="row between day-nav">
        <button class="iconbtn" data-act="prevDay" aria-label="Previous day">&#8249;</button>
        <h2>${esc(prettyDate(k))}</h2>
        <button class="iconbtn" data-act="nextDay" aria-label="Next day" ${k >= t ? 'disabled' : ''}>&#8250;</button>
      </div>
      <p class="muted small center" style="margin:4px 0 6px">${list.length ? `${list.length} entr${list.length === 1 ? 'y' : 'ies'}, ${list.reduce((n, e) => n + wordCount(e.text), 0)} words` : ''}</p>
      ${list.length
        ? list.map(e => entryHTML(e)).join('')
        : `<p class="muted empty center">${k === t ? 'Nothing yet today. Tap the mic and say how it\'s going.' : 'No entries on this day.'}</p>`}
      ${k !== t ? '<div class="row end"><button class="btn link" data-act="goToday">Back to today</button></div>' : ''}
    </div>
    ${k === t ? rhythmLineHTML() : ''}
    ${k === t ? backupStatusHTML() : ''}`;
  updateDraftButtons();
}

function renderHistory() {
  $('#title').textContent = 'History';
  const totalDays = new Set(entries.map(entryDay)).size;
  const r = rhythmNow();
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(label)}</option>`;

  app.innerHTML = `
    ${backupBanner()}
    <div class="card">
      <div class="stats four">
        <div class="stat"><div class="v">${entries.length}</div><div class="k">entries</div></div>
        <div class="stat"><div class="v">${totalDays}</div><div class="k">days journaled</div></div>
        <div class="stat"><div class="v">${r.monthDays}</div><div class="k">days in ${esc(monthName(todayKey()))}</div></div>
        <div class="stat"><div class="v">${r.run}</div><div class="k">day run</div></div>
      </div>
      <p class="muted small">The run allows one rest day a week, so a missed day doesn't reset it.</p>
    </div>
    ${askCardHTML()}
    <div class="card">
      <input type="search" id="search" placeholder="Search your entries, like walk or laundry" value="${esc(searchQuery)}" aria-label="Search entries">
      <div class="filters">
        <select id="fTag" aria-label="Filter by tag">${opt('', 'All tags', filters.tag)}${I.TAG_NAMES.map(t => opt(t, t, filters.tag)).join('')}</select>
        <select id="fMood" aria-label="Filter by mood">${opt('', 'Any mood', filters.mood)}${[2, 1, 0, -1, -2].map(m => opt(m, `${MOOD_EMOJI[m]} ${I.moodLabel(m)}`, filters.mood)).join('')}</select>
        <select id="fRange" aria-label="Filter by date">${opt('all', 'All time', filters.range)}${opt('7', 'Last 7 days', filters.range)}${opt('30', 'Last 30 days', filters.range)}${opt('year', 'This year', filters.range)}</select>
      </div>
      <p class="muted small" id="matchCount" role="status"></p>
    </div>
    <div id="results"></div>`;
  renderHistoryResults();
}

// ---------- Ask your journal (K8) ----------
// Plain questions, answered on the phone from your own entries, with the dates and words behind the answer.
let askQ = '';
let askResult = null;
const ASK_EXAMPLES = ['When did I last go to the gym?', 'How often did I talk about the kids this month?', 'What did I do last week?',
  'How was my mood in November?', "What's still open?", 'What was my best day this year?'];
function askCardHTML() {
  const r = askResult;
  return `<div class="card askcard">
    <h2>💬 Ask your journal</h2>
    <form class="askform row" data-form="ask">
      <input type="text" id="askInput" enterkeyhint="search" placeholder="Like: when did I last call Mom?" value="${esc(askQ)}" aria-label="Ask a question about your journal" autocomplete="off">
      <button class="btn" type="submit">Ask</button>
    </form>
    ${r ? `<div class="askanswer" role="status"><p class="ans">${esc(r.answer)}</p>
      ${r.rows.length ? `<ul class="askrows">${r.rows.map(x => `<li>${x.day ? `<button class="btn link small" data-act="openDay" data-day="${x.day}">${esc(shortDay(x.day))}</button>` : ''}
        <span>${esc(x.text)}</span></li>`).join('')}</ul>` : ''}
      <div class="row between"><span class="muted small">Worked out on this phone from your entries.</span>
        <button class="btn link" data-act="askClear">Clear</button></div></div>`
    : `<p class="muted small">Ask in plain words. Tap the keyboard mic to say it. Try:</p>
      <div class="chips">${ASK_EXAMPLES.map(x => `<button class="chip" data-act="askExample" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}
  </div>`;
}
function runAsk(q) {
  askQ = String(q || '').trim();
  if (!askQ) { askResult = null; renderHistory(); return; }
  askResult = window.Explore.ask(askQ, entries, { today: todayKey(), weekStart: weekStart(), openLoops: openLoopsNow() });
  renderHistory();
}

function filteredEntries() {
  const q = searchQuery.trim().toLowerCase();
  const t = todayKey();
  const from = filters.range === '7' ? addDays(t, -6) : filters.range === '30' ? addDays(t, -29)
    : filters.range === 'year' ? t.slice(0, 4) + '-01-01' : '';
  return entries.filter(e => {
    if (q && !e.text.toLowerCase().includes(q)) return false;
    if (from && entryDay(e) < from) return false;
    if (filters.tag || filters.mood !== '') {
      const a = I.analyze(e);
      if (filters.tag && !a.tags.includes(filters.tag)) return false;
      if (filters.mood !== '' && a.mood !== Number(filters.mood)) return false;
    }
    return true;
  });
}

function renderHistoryResults() {
  const box = $('#results');
  if (!box) return;
  const q = searchQuery.trim().toLowerCase();
  const filtering = !!(q || filters.tag || filters.mood !== '' || filters.range !== 'all');
  const matches = filteredEntries();
  const byDay = {};
  matches.forEach(e => { (byDay[entryDay(e)] = byDay[entryDay(e)] || []).push(e); });
  const days = Object.keys(byDay).sort().reverse();
  const count = $('#matchCount');
  count.textContent = filtering ? `${matches.length} entr${matches.length === 1 ? 'y' : 'ies'} found${q ? ` for "${searchQuery.trim()}"` : ''}` : '';
  count.hidden = !filtering;
  box.innerHTML = `${days.length ? days.map(k => {
      const list = byDay[k].sort((a, b) => b.ts.localeCompare(a.ts));
      const d = digestFor(k);
      return `<div class="card daygroup">
        <div class="row between">
          <h3>${esc(longDate(k))} <span class="count">· ${list.length}</span></h3>
          <span class="row"><button class="btn link" data-act="openReel" data-day="${k}" aria-label="Watch the video for ${esc(longDate(k))}">🎬 Video</button>
          <button class="btn link" data-act="openDay" data-day="${k}">Open</button></span>
        </div>
        ${d ? `<p class="gist">${MOOD_EMOJI[Math.round(d.mood.avg)]} ${esc(d.summary)}</p>` : ''}
        ${list.map(e => entryHTML(e, q)).join('')}
      </div>`;
    }).join('') : `<div class="card"><p class="muted center">${filtering ? 'No entries match that.' : 'Your saved entries will show up here.'}</p></div>`}`;
}

// ---------- Insights ----------
function periodTitle(p) {
  const s = I.parseKey(p.start), e = I.parseKey(p.end);
  if (p.kind === 'year') return String(s.getFullYear());
  if (p.kind === 'month') return s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const f = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${f(s)} to ${f(e)}`;
}

// Mood you can read at a glance: one face per day (or per month in a year), coloured by mood.
const MOOD_LEGEND = `<p class="legend small muted">${[2, 1, 0, -1, -2].map(m => `<span class="lg ${moodClass(m)}">${MOOD_EMOJI[m]} ${I.moodLabel(m)}</span>`).join(' ')}</p>`;
function moodTile(label, mood, sub, day) {
  const has = mood != null;
  const inner = `<span class="mt-l">${esc(label)}</span><span class="mt-e">${has ? MOOD_EMOJI[Math.round(mood)] : '·'}</span>${sub ? `<span class="mt-s">${esc(sub)}</span>` : ''}`;
  const cls = `mtile ${has ? moodClass(mood) : 'empty'}`;
  const aria = `${label}: ${has ? I.moodLabel(mood) : 'no entries'}`;
  return day && has ? `<button class="${cls}" data-act="openDay" data-day="${day}" aria-label="${esc(aria)}. Open this day">${inner}</button>` : `<span class="${cls}" aria-label="${esc(aria)}">${inner}</span>`;
}
function moodView(p) {
  const why = (d) => (d && d.top3[0] ? ` (${lower1(d.top3[0].text)})` : '');
  const fmt = (k) => I.parseKey(k).toLocaleDateString(undefined, p.kind === 'week' ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
  let head = `<p class="moodhead">Mostly <b>${esc(I.moodLabel(p.moodAvg).toLowerCase())}</b> ${MOOD_EMOJI[Math.round(p.moodAvg)]} this ${p.kind}.</p>`;
  if (p.best && p.worst && p.best.day !== p.worst.day && p.best.mood.avg - p.worst.mood.avg >= 0.5) {
    head += `<p class="small">Best day: <b>${esc(fmt(p.best.day))}</b>${esc(why(p.best))}. Toughest: <b>${esc(fmt(p.worst.day))}</b>${esc(why(p.worst))}.</p>`;
  }
  let grid;
  if (p.kind === 'week') {
    const days = [];
    for (let k = p.start; k <= p.end; k = addDays(k, 1)) days.push(k);
    grid = `<div class="mgrid week">${days.map(k => moodTile(I.parseKey(k).toLocaleDateString(undefined, { weekday: 'short' }), p.moodByDay[k], p.moodByDay[k] != null ? I.moodLabel(p.moodByDay[k]) : '', k)).join('')}</div>`;
  } else if (p.kind === 'month') {
    const lead = (I.parseKey(p.start).getDay() - weekStart() + 7) % 7;
    const heads = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(2024, 0, 7 + weekStart() + i).toLocaleDateString(undefined, { weekday: 'narrow' }));
    const cells = [];
    for (let k = p.start; k <= p.end; k = addDays(k, 1)) cells.push(moodTile(String(I.parseKey(k).getDate()), p.moodByDay[k], '', k));
    grid = `<div class="mgrid month">${heads.map(h => `<span class="mh">${h}</span>`).join('')}${'<span></span>'.repeat(lead)}${cells.join('')}</div>`;
  } else {
    grid = `<div class="mgrid year">${p.byMonth.map(m => moodTile(new Date(2000, m.month, 1).toLocaleDateString(undefined, { month: 'short' }), m.mood, m.days ? `${m.days} day${m.days === 1 ? '' : 's'}` : '', null)).join('')}</div>`;
  }
  const L0 = p.links || { lifts: [], weighs: [] };
  const L = { lifts: L0.lifts.slice(), weighs: L0.weighs.slice() };
  const S = p.sleep;
  if (S && S.sure && Math.abs(S.diff) >= 0.35) {
    const row = { emoji: '😴', name: 'A poor night\'s sleep', sure: true, mood: S.poor.mood, other: S.other.mood, daysWith: S.poor.n, daysWithout: S.other.n, days: S.poor.days };
    (S.diff < 0 ? L.weighs : L.lifts).unshift(row);
  }
  const fmtD = (k) => I.parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const linkLine = (t) => `<li>${t.emoji} <b>${esc(t.name)}</b>
    <span class="muted small">${t.sure
      ? `days with it were mostly ${esc(I.moodLabel(t.mood).toLowerCase())}, other days ${esc(I.moodLabel(t.other).toLowerCase())} (${t.daysWith} vs ${t.daysWithout} days)`
      : `mostly ${esc(I.moodLabel(t.mood).toLowerCase())} when it came up, early hint (${t.entries} updates)`}</span>
    <details class="seedays"><summary class="small">See the days</summary><span class="chips">${t.days.map(k => `<button class="chip" data-act="openDay" data-day="${k}">${esc(fmtD(k))}</button>`).join('')}</span></details></li>`;
  const links = L.lifts.length || L.weighs.length ? `
    ${L.lifts.length ? `<h3 class="sub">What lifts you</h3><ul class="links">${L.lifts.map(linkLine).join('')}</ul>` : ''}
    ${L.weighs.length ? `<h3 class="sub">What weighs on you</h3><ul class="links">${L.weighs.map(linkLine).join('')}</ul>` : ''}
    <p class="muted small">Compared with your usual mood this ${p.kind}. A pattern, not a cause.</p>` : '';
  return `${head}${grid}${MOOD_LEGEND}
    <p class="muted small">Each face is ${p.kind === 'year' ? 'a month' : 'a day'}, worked out from your words.${p.kind === 'year' ? '' : ' Tap one to open that day.'}</p>${links}`;
}
const lower1 = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// Top 5 life themes: where your time and attention went, routine left out.
function themesHTML(p) {
  if (!p.themes || !p.themes.length) return '';
  const max = p.themes[0].score;
  return `<div class="card themes"><h2>Your top ${p.themes.length === 1 ? 'theme' : p.themes.length + ' themes'}</h2>
    <p class="muted small">Where your time and attention went this ${p.kind}, from how often and how much you talked about it. Everyday routine like a bath, tea, meals or the commute is left out. Tap a theme to see its story.</p>
    <ol class="themelist">${p.themes.map(t => {
      const facts = [`${t.days} day${t.days === 1 ? '' : 's'}`, `${t.mentions} update${t.mentions === 1 ? '' : 's'}`];
      if (t.hours >= 1) facts.push(`about ${t.hours} h you mentioned`);
      return `<li><button class="themebtn" data-act="openTheme" data-id="${t.id}" aria-label="See the story of ${esc(t.name)}"><b>${t.emoji} ${esc(t.name)}</b> <span class="go" aria-hidden="true">›</span></button>
        <span class="bt"><span class="bf" style="width:${Math.max(6, Math.round(100 * t.score / max))}%"></span></span>
        <span class="small muted">${esc(facts.join(' · '))}</span>
        ${t.examples.length ? `<span class="small ex">${t.examples.map(esc).join(' · ')}</span>` : ''}</li>`;
    }).join('')}</ol></div>`;
}

// ---------- People (K7) ----------
// People you mention, learned from your words; you confirm each one. meta.people = [{ id, name, rel?, aliases? }],
// meta.peopleNo = names (or "rel:wife") you said aren't people to track.
const X = window.Explore;
const peopleList = () => (Array.isArray(meta.people) ? meta.people : []);
const personById = (id) => peopleList().find(p => p.id === id) || null;
const whoName = (p) => p.rel ? p.name.replace(/^My /, 'your ').replace(/^The /, 'the ') : p.name;
function peopleCardHTML(p) {
  const people = peopleList();
  const inRange = entries.filter(e => { const d = entryDay(e); return d >= p.start && d <= p.end; });
  const rows = X.peopleIn(people, inRange);
  const quiet = people.filter(x => !rows.some(r => r.p.id === x.id));
  const sugg = X.suggestPeople(entries, people, meta.peopleNo).slice(0, 3);
  const max = rows.length ? rows[0].days : 1;
  return `<div class="card people"><h2>👥 People</h2>
    <p class="muted small">${people.length ? `Who came up this ${p.kind}. Tap a name to see how often, your mood on those days and what you did together.` : 'Daily Voice can learn the people you talk about, like the kids, your wife or a friend. You choose who to add.'}</p>
    ${rows.length ? `<ul class="peoplelist">${rows.map(r => `<li><button class="personbtn" data-act="openPerson" data-id="${esc(r.p.id)}">
      <b>${esc(r.p.name)}</b><span class="bt"><span class="bf" style="width:${Math.max(6, Math.round(100 * r.days / max))}%"></span></span>
      <span class="small muted">${r.days} day${r.days === 1 ? '' : 's'} · ${r.mentions} update${r.mentions === 1 ? '' : 's'}</span></button></li>`).join('')}</ul>` : ''}
    ${quiet.length ? `<p class="small muted">Not mentioned this ${p.kind}: ${quiet.map(x => `<button class="btn link small" data-act="openPerson" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join(' ')}</p>` : ''}
    ${sugg.length ? `<div class="suggest">${sugg.map(c => `<div class="row between sugg"><span class="small">Add <b>${esc(c.name)}</b>? <span class="muted">in ${c.count} updates</span></span>
      <span class="row"><button class="btn secondary" data-act="personAdd" data-name="${esc(c.name)}" data-rel="${esc(c.rel || '')}">Add</button>
      <button class="btn link" data-act="personNo" data-name="${esc(c.rel ? 'rel:' + c.rel : c.name)}" aria-label="Don't track ${esc(c.name)}">No</button></span></div>`).join('')}</div>` : ''}
    <form class="row askform" data-form="addPerson">
      <input type="text" id="personInput" placeholder="Add someone by name" maxlength="40" aria-label="Add a person by name" autocomplete="off">
      <button class="btn secondary" type="submit">Add</button>
    </form>
  </div>`;
}
function addPerson(name, rel) {
  name = X.cleanName(name);
  if (!name) return null;
  if (!rel) {
    const r = X.RELATIONS.find(x => X.sameName(x.name, name) || X.sameName(x.rel, name));
    if (r) { rel = r.rel; name = r.name; }
  }
  const people = peopleList();
  const have = people.find(p => (rel && p.rel === rel) || X.sameName(p.name, name));
  if (have) { toast(`${have.name} is already on your list`); return have; }
  const p = { id: 'p' + newId(), name: rel ? name : name.charAt(0).toUpperCase() + name.slice(1) };
  if (rel) p.rel = rel;
  meta.people = people.concat(p);
  meta.peopleNo = (meta.peopleNo || []).filter(n => !X.sameName(n, name) && n !== 'rel:' + rel);
  saveMeta();
  toast(`Added ${p.name}`);
  return p;
}
function addPersonFromInput() {
  const inp = $('#personInput');
  const p = addPerson(inp && inp.value);
  if (p) render();
}
function personSheetHTML(id) {
  const p = personById(id);
  if (!p) return '<p>That person is no longer on your list.</p>';
  const st = X.personStats(p, entries, { today: todayKey() });
  const who = whoName(p);
  const fmt = (k) => I.parseKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: I.parseKey(k).getFullYear() !== I.parseKey(todayKey()).getFullYear() ? 'numeric' : undefined });
  const maxM = Math.max(1, ...st.months.map(m => m.n));
  const mood = st.mood == null ? '' : st.sure
    ? `Days with ${esc(who)} were mostly <b>${esc(I.moodLabel(st.mood).toLowerCase())}</b> ${MOOD_EMOJI[Math.round(st.mood)]}, other days ${esc(I.moodLabel(st.other).toLowerCase())}. A pattern, not a cause.`
    : `Mostly <b>${esc(I.moodLabel(st.mood).toLowerCase())}</b> ${MOOD_EMOJI[Math.round(st.mood)]} on days ${esc(who)} came up (early hint, ${st.days} day${st.days === 1 ? '' : 's'}).`;
  return `<div class="row between"><h2>${esc(p.name)}</h2><button class="btn link" data-act="sheetClose">Close</button></div>
    ${st.mentions ? `<p>Came up on <b>${st.days} day${st.days === 1 ? '' : 's'}</b> (${st.mentions} update${st.mentions === 1 ? '' : 's'}). First ${esc(fmt(st.first))}, last ${esc(shortDay(st.last))}.</p>
    <p class="small">${mood}</p>
    <h3 class="sub">Last 6 months</h3>
    <div class="minibars" aria-label="Days with ${esc(p.name)} each month">${st.months.map(m => `<span class="mb${m.n ? '' : ' zero'}"><span class="mbn">${m.n || ''}</span><span class="mbb"><span class="mbf" style="height:${Math.round(100 * m.n / maxM)}%"></span></span><span class="mbl">${esc(m.label)}</span></span>`).join('')}</div>
    ${st.together.length ? `<h3 class="sub">What you did together</h3><ul class="plain">${st.together.map(t => `<li>${esc(t.text)} <span class="muted small">${esc(shortDay(t.day))}</span></li>`).join('')}</ul>` : ''}
    ${st.themes.length ? `<p class="small muted">Usually comes up with: ${st.themes.map(t => `${t.emoji} ${esc(t.name.toLowerCase())}`).join(', ')}</p>` : ''}
    <h3 class="sub">Recent mentions</h3>
    <ul class="askrows">${st.recent.map(r => `<li><button class="btn link small" data-act="sheetOpenDay" data-day="${r.day}">${esc(shortDay(r.day))}</button> <span>${esc(r.text)}</span></li>`).join('')}</ul>`
    : `<p class="muted">No mentions yet. When you say ${p.rel ? esc(who) : `“${esc(p.name)}”`} in an entry, it shows up here.</p>`}
    ${p.rel ? '' : `<form class="row askform" data-form="alias" data-id="${esc(p.id)}">
      <input type="text" id="aliasInput" placeholder="Also called (like a nickname)" value="${esc((p.aliases || []).join(', '))}" maxlength="80" aria-label="Other names for ${esc(p.name)}">
      <button class="btn secondary" type="submit">Save</button></form>`}
    <div class="row end"><button class="btn link danger-text" data-act="personRemove" data-id="${esc(p.id)}">Remove from People</button></div>`;
}

// ---------- Theme threads (K10) ----------
function themeSheetHTML(id) {
  const t = X.themeThread(id, entries);
  if (!t || !t.count) return '<div class="row between"><h2>Nothing yet</h2><button class="btn link" data-act="sheetClose">Close</button></div>';
  const fmt = (k) => I.parseKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: I.parseKey(k).getFullYear() !== I.parseKey(todayKey()).getFullYear() ? 'numeric' : undefined });
  const open = openLoopsNow().filter(l => t.test(l.text));
  return `<div class="row between"><h2>${t.emoji} ${esc(t.name)}</h2><button class="btn link" data-act="sheetClose">Close</button></div>
    <p>Came up on <b>${t.days} day${t.days === 1 ? '' : 's'}</b> since ${esc(fmt(t.first.day))}. Mood on those days: mostly ${esc(I.moodLabel(t.mood).toLowerCase())} ${MOOD_EMOJI[Math.round(t.mood)]}.</p>
    <p class="small muted">It started with: “${esc(t.first.text)}” (${esc(fmt(t.first.day))}). Latest: “${esc(t.last.text)}” (${esc(shortDay(t.last.day))}).</p>
    ${open.length ? `<h3 class="sub">Still open</h3><ul class="plain">${open.map(l => `<li>⏳ ${esc(l.text)}</li>`).join('')}</ul>` : ''}
    ${t.done.length ? `<h3 class="sub">Done</h3><ul class="plain">${t.done.map(d => `<li>✓ ${esc(d.text)} <span class="muted small">${esc(shortDay(d.day))}</span></li>`).join('')}</ul>` : ''}
    <h3 class="sub">Month by month</h3>
    ${t.months.map(m => `<div class="thmonth"><p class="small"><b>${esc(m.label)}</b> <span class="muted">${m.days} day${m.days === 1 ? '' : 's'}</span></p>
      <ul class="askrows">${m.items.map(b => `<li><button class="btn link small" data-act="sheetOpenDay" data-day="${b.day}">${esc(I.parseKey(b.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}</button> <span>${esc(b.text)}</span></li>`).join('')}</ul>
      ${m.more ? `<p class="muted small">And ${m.more} more.</p>` : ''}</div>`).join('')}`;
}

// A full-height sheet for a person or a theme.
let sheet = null; // { box, kind, id }
function openSheet(kind, id) {
  if (voice.want) stopListening();
  closeSheet();
  const box = document.createElement('div');
  box.className = 'reel-overlay';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', kind === 'person' ? 'Person' : 'Theme story');
  document.body.appendChild(box);
  box.addEventListener('click', (ev) => { if (ev.target === box) closeSheet(); });
  sheet = { box, kind, id };
  renderSheet();
}
function renderSheet() {
  if (!sheet) return;
  sheet.box.innerHTML = `<div class="reel-box sheet tall">${sheet.kind === 'person' ? personSheetHTML(sheet.id) : themeSheetHTML(sheet.id)}</div>`;
}
function closeSheet() {
  if (sheet) { sheet.box.remove(); sheet = null; }
}

// Recap videos for the period on screen, right at the top of Insights.
function videosHTML(p) {
  if (!p.days.length) return '';
  const lastDay = p.days[p.days.length - 1].day;
  const dayLabel = lastDay === todayKey() ? 'Today' : lastDay === addDays(todayKey(), -1) ? 'Yesterday' : I.parseKey(lastDay).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const name = p.kind === 'week' ? 'Week video' : p.kind === 'month' ? 'Month video' : 'Year video';
  return `<div class="card videos">
    <div class="row between"><h2>🎬 Your videos</h2><span class="source">Made on your phone</span></div>
    <p class="muted small">Funny stick-figure recaps of what you said, with music. Save them to Photos.</p>
    <div class="vbtns">
      <button class="btn" data-act="periodVideo" data-kind="${p.kind}" data-start="${p.start}" data-end="${p.end}">▶ ${esc(name)}</button>
      <button class="btn secondary" data-act="openReel" data-day="${lastDay}">▶ ${esc(dayLabel)}'s video</button>
      ${p.kind === 'week' ? `<button class="btn secondary" data-act="openStory" data-day="${p.start}">📖 Week story</button>` : ''}
    </div>
    ${p.kind === 'year' ? `<button class="btn wrappedbtn" data-act="openWrapped" data-year="${I.parseKey(p.start).getFullYear()}">✨ Your ${I.parseKey(p.start).getFullYear()} Wrapped</button>
    <p class="muted small">The year video shows the best day of each month. It gets better as the year fills up.</p>` : ''}
  </div>`;
}

function tagBars(p) {
  const tags = p.tags.filter(t => t.tag !== 'Other').slice(0, 8);
  if (!tags.length) return '<p class="muted small">No tags yet.</p>';
  const max = tags[0].count;
  return `<div class="bars">${tags.map(t => `<div class="barrow"><span class="bl">${t.tag}</span>
    <span class="bt"><span class="bf" style="width:${Math.max(4, Math.round(100 * t.count / max))}%"></span></span><span class="bn">${t.count}</span></div>`).join('')}</div>`;
}

function habitsHTML(p) {
  const total = p.kind === 'week' ? 7 : p.totalDays;
  const list = p.habits.filter(h => h.tag !== 'Feelings').slice(0, 6);
  if (!list.length) return '';
  if (p.kind !== 'week') {
    return `<ul class="habits">${list.map(h => `<li><b>${h.tag}</b> on ${h.days} of ${total} days</li>`).join('')}</ul>`;
  }
  const days = [];
  for (let k = p.start; k <= p.end; k = addDays(k, 1)) days.push(k);
  const has = (k, tag) => { const d = p.days.find(x => x.day === k); return d && d.tags.some(t => t.tag === tag); };
  return `<ul class="habits">${list.map(h => `<li><b>${h.tag}</b> ${h.days} of 7 days
    <span class="dots" aria-hidden="true">${days.map(k => `<i class="${has(k, h.tag) ? 'on' : ''}"></i>`).join('')}</span></li>`).join('')}</ul>`;
}

function heatHTML(p) {
  if (!p.entries) return '';
  const names = [0, 1, 2, 3, 4, 5, 6].map(i => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })); // 1 Jan 2024 was a Monday
  const max = Math.max(1, ...p.heat.flat().map(c => c.n));
  return `<table class="heat" aria-label="When you journal, and your mood then">
    <tr><th></th>${p.slots.map(s => `<th>${s}</th>`).join('')}</tr>
    ${p.heat.map((row, i) => `<tr><th>${names[i]}</th>${row.map(c => c.n
      ? `<td class="${moodClass(c.mood)}" style="opacity:${(0.35 + 0.65 * c.n / max).toFixed(2)}" title="${c.n} entr${c.n === 1 ? 'y' : 'ies'}, mood ${esc(I.moodLabel(c.mood))}">${c.n}</td>`
      : '<td></td>').join('')}</tr>`).join('')}
  </table>
  <p class="muted small">Night is before 6 AM, Early 6 to 9, Morn 9 to noon, Aftn noon to 5, Eve 5 to 9, Late after 9. Numbers are entries; color is the mood at that time.</p>`;
}

function loopStats(p) {
  const loops = loopsIn(entries.filter(e => { const d = entryDay(e); return d >= p.start && d <= p.end; }));
  return { total: loops.length, done: loops.filter(l => l.state === 'done').length, open: loops.filter(l => !l.state) };
}
function loopsStatHTML(p) {
  if (p.kind === 'year') return '';
  const st = loopStats(p);
  if (!st.total) return '';
  return `<div class="card"><h2>Open loops</h2>
    <p>You closed <b>${st.done} of ${st.total}</b> things you said you needed to do this ${p.kind}.</p>
    ${st.open.length ? `<p class="muted small">Still open: ${esc(st.open.slice(0, 4).map(l => l.text).join(', '))}${st.open.length > 4 ? ' and more' : ''}.</p>` : ''}
  </div>`;
}

// ---------- Lift ideas on rough days (K13) ----------
// On a low evening, one line from your own past: what came before a better next day.
function liftCardHTML(k, list) {
  if (k !== todayKey() || !list.length || new Date().getHours() < 17 || meta.liftSeen === k) return '';
  const d = digestFor(k, list);
  if (!d || d.mood.avg > -0.5) return '';
  const L = I.liftIdeas(entries, k);
  if (!L.line) return '';
  const fmtD = (x) => I.parseKey(x).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return `<div class="card liftcard"><div class="row between"><p class="small muted">🌱 A tougher day. That's okay.</p>
      <button class="btn link" data-act="liftDismiss" data-day="${k}" aria-label="Hide for today">✕</button></div>
    <p>${esc(L.line)}</p>
    <details class="seedays"><summary class="small">See those days</summary><span class="chips">${L.days.map(x => `<button class="chip" data-act="openDay" data-day="${x}">${esc(fmtD(x))}</button>`).join('')}</span></details>
    <p class="muted small">From your own entries. A pattern, not a promise.</p></div>`;
}

// ---------- Best day of the week (K12) ----------
function weekdayHTML(p) {
  // A week is too short to see a weekday pattern, so week and month look back 12 weeks; a year uses the year.
  const start = p.kind === 'year' ? p.start : addDays(p.end, -83);
  const list = entries.filter(e => { const k = entryDay(e); return k >= start && k <= p.end; });
  const w = I.weekdayMoods(I.dayMoods(list));
  if (!w.days) return '';
  const order = [0, 1, 2, 3, 4, 5, 6].map(i => (i + weekStart()) % 7);
  const bars = order.map(dow => {
    const b = w.bars[dow];
    const h = b.avg == null ? 0 : Math.round(12 + 88 * (b.avg + 2) / 4);
    const cls = b.avg == null ? 'empty' : moodClass(b.avg);
    const lbl = `${b.name}: ${b.avg == null ? 'no days yet' : `${I.moodLabel(b.avg)}, ${b.n} day${b.n === 1 ? '' : 's'}`}`;
    return `<div class="wdb${w.best && w.best.dow === dow ? ' best' : ''}" role="img" aria-label="${esc(lbl)}">
      <span class="wdv"><span class="wdf ${cls}" style="height:${h}%"></span></span>
      <span class="wdl">${esc(b.name.slice(0, 3))}</span><span class="wdn">${b.avg == null ? '·' : MOOD_EMOJI[Math.round(b.avg)]}</span></div>`;
  }).join('');
  const span = p.kind === 'year' ? `this year` : 'the last 12 weeks';
  return `<div class="card weekdays"><h2>Best day of the week</h2>
    <p class="moodhead">${w.need ? `Log ${w.need} more day${w.need === 1 ? '' : 's'} to see which weekday tends to be your best.` : esc(w.line)}</p>
    <div class="wdbars">${bars}</div>
    <p class="muted small">Average mood by weekday over ${span} (${w.days} day${w.days === 1 ? '' : 's'}).${w.steady ? ` Day to day, your mood had ${w.steady === 'steady' ? 'been fairly steady' : w.steady === 'big swings' ? 'some big swings' : 'some ups and downs'}.` : ''}</p></div>`;
}

// ---------- Sleep as a factor (K14) ----------
function sleepFor(p) {
  return I.sleepMood(entries.filter(e => { const k = entryDay(e); return k >= p.start && k <= p.end; }));
}
function sleepHTML(p, S) {
  if (!S.mentions) return '';
  const lbl = (m) => esc(I.moodLabel(m).toLowerCase());
  const fmtD = (k) => I.parseKey(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const counts = [];
  if (S.poor.n) counts.push(`${S.poor.n} poor night${S.poor.n === 1 ? '' : 's'}`);
  if (S.good.n) counts.push(`${S.good.n} good`);
  let lead = `You talked about sleep on <b>${S.mentions}</b> day${S.mentions === 1 ? '' : 's'} this ${p.kind}${counts.length ? ` (${counts.join(', ')})` : ''}.`;
  if (S.avgHours != null && S.hoursN >= 2) lead += ` About ${S.avgHours} hours a night when you said.`;
  let link = '';
  if (S.poor.n && S.other.n) {
    const a = lbl(S.poor.mood), b = lbl(S.other.mood);
    link = S.sure
      ? `After a poor night, your days were mostly <b>${a}</b>; other days <b>${b}</b> (${S.poor.n} vs ${S.other.n} days).`
      : `Early hint: after a poor night your day was mostly ${a}, other days ${b}. Needs 3+ poor nights to call it a pattern.`;
  }
  return `<div class="card sleepcard"><h2>😴 Sleep and mood</h2><p>${lead}</p>${link ? `<p class="small">${link}</p>` : ''}
    ${S.poor.n ? `<details class="seedays"><summary class="small">See the poor nights</summary><span class="chips">${S.poor.days.map(k => `<button class="chip" data-act="openDay" data-day="${k}">${esc(fmtD(k))}</button>`).join('')}</span></details>` : ''}
    <p class="muted small">From things like “slept badly” or “8 hours of sleep”. The sleep words themselves are left out of the mood here. A pattern, not a cause.</p></div>`;
}

function renderInsights() {
  $('#title').textContent = 'Insights';
  const p = I.periodDigest(entries, insightsKind, insightsAnchor, { weekStart: weekStart(), pins: meta.pins || {}, edits: meta.dayEdits || {} });
  p.sleep = sleepFor(p);
  const atEnd = p.end >= todayKey();
  const seg = (k, label) => `<button class="seg${insightsKind === k ? ' on' : ''}" data-act="insKind" data-kind="${k}" aria-pressed="${insightsKind === k}">${label}</button>`;
  app.innerHTML = `
    ${backupBanner()}
    <div class="segs" role="group" aria-label="Period">${seg('week', 'Week')}${seg('month', 'Month')}${seg('year', 'Year')}</div>
    <div class="card">
      <div class="row between day-nav">
        <button class="iconbtn" data-act="insPrev" aria-label="Previous ${insightsKind}">&#8249;</button>
        <h2>${esc(periodTitle(p))}</h2>
        <button class="iconbtn" data-act="insNext" aria-label="Next ${insightsKind}" ${atEnd ? 'disabled' : ''}>&#8250;</button>
      </div>
      ${p.days.length ? `
        <div class="row between"><h3 class="sub">This ${insightsKind} in 3 lines</h3><span class="source">On-device</span></div>
        <div class="summary">${p.summary.map(l => `<p>${esc(l)}</p>`).join('')}</div>
        <div class="row end">
          <button class="btn link" data-act="copyClaude" data-kind="${insightsKind}" data-day="${p.start}">Copy for Claude</button></div>`
      : `<p class="muted center empty">No entries in this ${insightsKind}${atEnd ? ' yet. Talk to Daily Voice a few times and come back.' : '.'}</p>`}
    </div>
    ${p.days.length ? `
    ${videosHTML(p)}
    ${themesHTML(p)}
    ${peopleCardHTML(p)}
    <div class="card"><h2>Your mood</h2>${moodView(p)}</div>
    ${weekdayHTML(p)}
    ${sleepHTML(p, p.sleep)}
    ${loopsStatHTML(p)}
    <div class="card"><h2>Topics you mentioned</h2><p class="muted small">How many updates touched each topic.</p>${tagBars(p)}</div>
    <div class="card"><h2>Habits</h2>${habitsHTML(p) || '<p class="muted small">Nothing regular yet.</p>'}</div>
    ${p.kind !== 'year' ? `<div class="card"><h2>When you journal</h2>${heatHTML(p)}</div>` : `
    <div class="card"><h2>Month by month</h2><ul class="habits">${p.byMonth.filter(m => m.days).map(m => `<li><b>${new Date(2000, m.month, 1).toLocaleDateString(undefined, { month: 'long' })}</b> ${m.days} days, mood ${esc(I.moodLabel(m.mood))}${m.top ? `, mostly ${esc(m.top.tag.toLowerCase())}` : ''}</li>`).join('')}</ul></div>`}
    ` : ''}`;
}

// ---------- Ideas under the mic (F5) ----------
const hintsOn = () => meta.hints !== false;
function ideasFor(k, list) {
  const now = new Date();
  return I.micPrompts(k === todayKey() ? list : [], now.getHours(), now.getDay(), k !== todayKey());
}
function micIdeaHTML(k, list, hint) {
  if (!hintsOn()) return `<p class="muted small mic-hint">${hint}</p>`;
  const ideas = ideasFor(k, list);
  // Until the keyboard-mic habit sticks, keep the how-to line too.
  const how = keyboardMode() && entries.length < 5 && k === todayKey() ? `<p class="muted small mic-hint">${hint}</p>` : '';
  return `<button class="mic-idea" id="micIdea" data-act="nextIdea" aria-label="Show another idea of what to talk about">
      <span aria-hidden="true">💡</span> <span id="ideaText">${esc(ideas[ideaTurn % ideas.length])}</span> <span class="again" aria-hidden="true">↻</span></button>${how}`;
}

// ---------- Your tags ----------
function applyTagPrefs() { meta.tagPrefs = I.configureTags(meta.tagPrefs); }
function saveTags(msg) {
  applyTagPrefs(); saveMeta();
  if (msg) toast(msg);
  renderSettings();
}
const tagPrefs = () => I.cleanTagPrefs(meta.tagPrefs);
const isCore = (t) => I.CORE_TAGS.some(x => x.name === t);
const isExtra = (t) => I.EXTRA_TAGS.some(x => x.name === t);
const tidyWord = (w) => String(w || '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
function setTagOn(tag, on) {
  const p = tagPrefs();
  if (isCore(tag)) p.off = on ? p.off.filter(x => x !== tag) : p.off.concat(tag);
  else if (isExtra(tag)) p.on = on ? p.on.concat(tag) : p.on.filter(x => x !== tag);
  else return;
  meta.tagPrefs = p;
  if (!on && tagOpen === tag) tagOpen = null;
  const ex = I.EXTRA_TAGS.find(x => x.name === tag);
  saveTags(on ? `${tag} is on${ex && ex.takeFrom ? `. Those words no longer count as ${ex.takeFrom}` : ''}` : `${tag} is hidden. Turn it back on any time`);
}
function addTagWord(tag, word) {
  const w = tidyWord(word);
  if (w.length < 2) { toast('Type a word first'); return false; }
  const p = tagPrefs();
  p.words[tag] = [...new Set((p.words[tag] || []).concat(w))];
  meta.tagPrefs = p;
  applyTagPrefs(); saveMeta();
  toast(`“${w}” now counts as ${tag}`);
  return true;
}
function dropTagWord(tag, word) {
  const p = tagPrefs();
  p.words[tag] = (p.words[tag] || []).filter(x => x !== word);
  meta.tagPrefs = p;
  saveTags(`“${word}” no longer counts as ${tag}`);
}
function newTag(name, words) {
  const n = String(name || '').replace(/[^A-Za-z0-9 &'-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20).replace(/^./, c => c.toUpperCase());
  if (!n) { toast('Give the tag a name'); return; }
  const p = tagPrefs();
  const lower = n.toLowerCase();
  const builtIn = I.CORE_TAGS.concat(I.EXTRA_TAGS).find(x => x.name.toLowerCase() === lower);
  if (builtIn) { tagOpen = builtIn.name; setTagOn(builtIn.name, true); return; }
  if (['reflection', 'other'].includes(lower) || p.custom.some(x => x.toLowerCase() === lower)) { toast(`You already have a ${n} tag`); return; }
  if (p.custom.length >= 12) { toast('That is the most tags you can add'); return; }
  p.custom.push(n);
  const ws = (words || []).map(tidyWord).filter(w => w.length >= 2);
  if (ws.length) p.words[n] = [...new Set(ws)];
  meta.tagPrefs = p;
  tagOpen = n;
  saveTags(`Added the ${n} tag`);
}
function deleteTag(tag) {
  const p = tagPrefs();
  if (!p.custom.includes(tag)) return;
  p.custom = p.custom.filter(x => x !== tag);
  delete p.words[tag];
  meta.tagPrefs = p;
  // Take it off entries you tagged by hand; an entry left with nothing goes back to automatic.
  let changed = false;
  entries.forEach(e => {
    if (Array.isArray(e.tags) && e.tags.includes(tag)) {
      e.tags = e.tags.filter(x => x !== tag); changed = true;
      if (!e.tags.length) delete e.tags;
    }
  });
  if (changed) saveEntries();
  if (tagOpen === tag) tagOpen = null;
  saveTags(`Removed the ${tag} tag`);
}
function tagsCardHTML() {
  const p = tagPrefs();
  const chk = I.tagCheck(entries, todayKey(), 60);
  const no = new Set(meta.tagNo || []);
  const keyOf = (s) => s.kind === 'word' ? 'w:' + s.word : s.kind + ':' + s.tag;
  const sugg = chk.suggestions.filter(s => !no.has(keyOf(s))).slice(0, 5);
  const live = I.TAG_NAMES.filter(t => t !== 'Reflection' && t !== 'Other');
  const options = '<option value="" selected disabled>Count it as…</option>' + live.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('') + '<option value="__new">Its own new tag</option>';
  const suggHTML = chk.entries < 10
    ? '<p class="muted small">After about 10 entries, Daily Voice suggests tag changes from what you actually talk about.</p>'
    : `<div class="tagcheck">
        <p class="small"><b>Tag check</b> <span class="muted">· last ${chk.days} days: ${chk.entries} entries, ${chk.untagged} with no tag</span></p>
        ${sugg.length ? `<ul class="tagsugg">${sugg.map((s, i) => `<li><p class="small">${esc(s.text)}</p>
          <div class="row end">
            <button class="btn link" data-act="tagNo" data-key="${esc(keyOf(s))}">Not now</button>
            ${s.kind === 'extra' ? `<button class="btn secondary" data-act="tagOn" data-tag="${esc(s.tag)}">Turn on ${esc(s.tag)}</button>`
              : s.kind === 'hide' ? `<button class="btn secondary" data-act="tagOff" data-tag="${esc(s.tag)}">Hide ${esc(s.tag)}</button>`
              : `<select id="tagTo${i}" aria-label="Which tag should “${esc(s.word)}” count as">${options}</select>
                 <button class="btn secondary" data-act="tagSuggestWord" data-word="${esc(s.word)}" data-i="${i}">Add</button>`}
          </div></li>`).join('')}</ul>` : '<p class="muted small">Your tags fit what you talk about. Nothing to change.</p>'}
      </div>`;
  const rows = live.map(t => {
    const mine = p.words[t] || [];
    const custom = p.custom.includes(t);
    const sample = I.tagWords(t, 8);
    const open = tagOpen === t;
    return `<li class="tagrow${open ? ' open' : ''}">
      <button class="tagname" data-act="tagOpen" data-tag="${esc(t)}" aria-expanded="${open}">
        <span>${esc(t)}${custom ? ' <span class="muted small">(yours)</span>' : ''}</span>
        <span class="muted small">${chk.counts[t] || 0} · ${open ? 'Close' : 'Edit'}</span></button>
      ${open ? `<div class="tagedit">
        ${sample.length ? `<p class="muted small">Listens for words like ${esc(sample.join(', '))}.</p>` : ''}
        <p class="small">${mine.length ? 'Your words:' : custom ? 'Add the words that should count as this tag.' : 'Add your own words, like a project name or a sport.'}</p>
        ${mine.length ? `<div class="chips">${mine.map(w => `<button class="chip" data-act="tagWordDrop" data-tag="${esc(t)}" data-word="${esc(w)}" aria-label="Stop counting ${esc(w)} as ${esc(t)}">${esc(w)} ✕</button>`).join('')}</div>` : ''}
        <div class="row fixform">
          <input type="text" id="tagWord" placeholder="Add a word" aria-label="Word that counts as ${esc(t)}" autocapitalize="off" maxlength="30">
          <button class="btn secondary" data-act="tagWordAdd" data-tag="${esc(t)}">Add</button>
        </div>
        <div class="row end">${custom
          ? `<button class="btn link" data-act="tagDelete" data-tag="${esc(t)}">Delete tag</button>`
          : `<button class="btn link" data-act="tagOff" data-tag="${esc(t)}">Hide this tag</button>`}</div>
      </div>` : ''}
    </li>`;
  }).join('');
  const more = I.CORE_TAGS.map(x => x.name).filter(t => p.off.includes(t)).concat(I.EXTRA_TAGS.map(x => x.name).filter(t => !p.on.includes(t)));
  return `<div class="card" id="tagsCard">
    <h2>Tags</h2>
    <p class="muted small">Each entry gets tags from the words you use. Keep the tags that fit your life and teach them your own words. Changes apply to all your entries, old and new.</p>
    ${suggHTML}
    <p class="small"><b>Your tags</b> <span class="muted">· entries in the last ${chk.days} days</span></p>
    <ul class="tagrows">${rows}</ul>
    ${more.length ? `<p class="small"><b>More tags</b></p><div class="chips">${more.map(t => {
      const ex = I.EXTRA_TAGS.find(x => x.name === t);
      return `<button class="chip" data-act="tagOn" data-tag="${esc(t)}" aria-label="Turn on ${esc(t)}${ex && ex.takeFrom ? `, split out of ${ex.takeFrom}` : ''}">+ ${esc(t)}</button>`;
    }).join('')}</div>
    <p class="muted small">Kids and Sports split out of Family and Exercise, so time with the kids and the games you play get their own place in Insights.</p>` : ''}
    <p class="small"><b>Make your own</b></p>
    <div class="row fixform tagnew">
      <input type="text" id="tagNewName" placeholder="Tag name" aria-label="New tag name" maxlength="20">
      <input type="text" id="tagNewWords" placeholder="Its words, like retro, sprint" aria-label="Words for the new tag" autocapitalize="off">
      <button class="btn secondary" data-act="tagNew">Add</button>
    </div>
  </div>`;
}

function renderSettings() {
  $('#title').textContent = 'Settings';
  const standalone = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  app.innerHTML = `
    ${backupBanner()}
    <div class="card">
      <h2>Your data</h2>
      <p class="muted">Everything is saved only in this browser on this phone. Nothing is sent to a server.</p>
      <div class="row">
        <button class="btn" data-act="backup">Save backup</button>
        <button class="btn secondary" data-act="restore">Restore backup</button>
        <button class="btn secondary" data-act="csv">Export CSV</button>
      </div>
      <p class="muted small">A backup file holds all your entries. Save it to Files or iCloud Drive so you can restore it on a new phone. Restoring adds the entries from the file and never removes what's already here.
        ${meta.lastBackup ? `Last backup: ${esc(new Date(meta.lastBackup).toLocaleDateString())}.` : 'No backup saved yet.'}
        CSV is for Excel or Python analysis, with tags, mood and things done in their own columns.</p>
      <p class="muted small" id="persistNote">${storageNote()}</p>
      <div class="row between"><span class="small muted">App version ${esc(APP_VERSION)}</span>
        <button class="btn link" data-act="checkUpdate">Check for updates</button></div>
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
    </div>

    <div class="card">
      <h2>Insights</h2>
      <p class="muted small">Tags, mood and summaries are worked out on this phone from what you say. Nothing is sent anywhere.</p>
      <div class="row">
        <span>Day is done at</span>
        <div class="segs inline" role="group" aria-label="Day is done at">
          ${[21, 22, 23].map(h => `<button class="seg${cutoffHour() === h ? ' on' : ''}" data-act="setCutoff" data-v="${h}" aria-pressed="${cutoffHour() === h}">${h - 12} PM</button>`).join('')}
        </div>
      </div>
      <p class="muted small">Before this time, Today shows your day so far. After it, your summary and top 3 lock in and the wrap-up opens. Tip: an iPhone Shortcuts automation can remind you at this time (see the README).</p>
      <div class="row">
        <span>Weeks start on</span>
        <div class="segs inline" role="group" aria-label="Week starts on">
          <button class="seg${weekStart() === 1 ? ' on' : ''}" data-act="setWeekStart" data-v="1" aria-pressed="${weekStart() === 1}">Monday</button>
          <button class="seg${weekStart() === 0 ? ' on' : ''}" data-act="setWeekStart" data-v="0" aria-pressed="${weekStart() === 0}">Sunday</button>
        </div>
      </div>
      <div class="row">
        <span>One more question</span>
        <div class="segs inline" role="group" aria-label="Ask a follow-up question after an entry">
          <button class="seg${followOn() ? ' on' : ''}" data-act="setFollow" data-v="1" aria-pressed="${followOn()}">On</button>
          <button class="seg${!followOn() ? ' on' : ''}" data-act="setFollow" data-v="0" aria-pressed="${!followOn()}">Off</button>
        </div>
      </div>
      <p class="muted small">After you save, Daily Voice may ask one short question about what you said (at most 3 a day, never the same one within a month). Skip any time.</p>
      <div class="row">
        <span>Morning intention</span>
        <div class="segs inline" role="group" aria-label="Ask for a morning intention">
          <button class="seg${intentOn() ? ' on' : ''}" data-act="setIntentOn" data-v="1" aria-pressed="${intentOn()}">On</button>
          <button class="seg${!intentOn() ? ' on' : ''}" data-act="setIntentOn" data-v="0" aria-pressed="${!intentOn()}">Off</button>
        </div>
      </div>
      <p class="muted small">Before noon, Today asks for one thing you want to get to. The evening wrap-up asks if it happened.</p>
      <div class="row">
        <span>Open ready to talk</span>
        <div class="segs inline" role="group" aria-label="Open on Today, ready to talk">
          <button class="seg${quickOpen() ? ' on' : ''}" data-act="setQuickOpen" data-v="1" aria-pressed="${quickOpen()}">On</button>
          <button class="seg${!quickOpen() ? ' on' : ''}" data-act="setQuickOpen" data-v="0" aria-pressed="${!quickOpen()}">Off</button>
        </div>
      </div>
      <p class="muted small">When you come back after 10 minutes or more, Daily Voice opens on Today with the mic at the top. A Shortcut, Back Tap or the Action button can open it in one tap: see the guide in the README.</p>
      <div class="row">
        <span>Ideas under the mic</span>
        <div class="segs inline" role="group" aria-label="Show ideas of what to talk about under the mic">
          <button class="seg${hintsOn() ? ' on' : ''}" data-act="setHints" data-v="1" aria-pressed="${hintsOn()}">On</button>
          <button class="seg${!hintsOn() ? ' on' : ''}" data-act="setHints" data-v="0" aria-pressed="${!hintsOn()}">Off</button>
        </div>
      </div>
      <p class="muted small">A short idea of what to talk about, picked from the time of day and what you haven't mentioned yet today. Tap it for another.</p>
    </div>

    ${tagsCardHTML()}

    ${lookCardHTML()}

    ${castCardHTML()}

    <div class="card">
      <h2>Remembered fixes</h2>
      <p class="muted small">When you correct a word the phone misheard, tap <b>Always fix</b> and Daily Voice fixes it in new entries too.</p>
      ${fixesList().length ? `<ul class="fixes">${fixesList().map((f, i) => `<li><span>“${esc(f.from)}” → “${esc(f.to)}”</span>
        <button class="iconbtn" data-act="dropFix" data-i="${i}" aria-label="Stop fixing ${esc(f.from)}">✕</button></li>`).join('')}</ul>` : '<p class="muted small">No fixes yet.</p>'}
      <div class="row fixform">
        <input type="text" id="fixFrom" placeholder="Heard" aria-label="Word the phone heard" autocapitalize="off">
        <input type="text" id="fixTo" placeholder="Meant" aria-label="Word you meant" autocapitalize="off">
        <button class="btn secondary" data-act="addFixManual">Add</button>
      </div>
    </div>

    <div class="card">
      <h2>Voice</h2>
      ${meta.voiceFail ? `<p class="muted">Voice typing didn't work on this phone last time (code ${esc(meta.voiceFail.code)}), so the mic button uses the keyboard mic. You can try again from the Today page.</p>` : ''}
      ${voice.supported
        ? '<p class="muted">Voice typing is available. The first time you tap the mic, iPhone asks for permission to use the microphone and speech recognition. Tap Allow.</p>'
        : '<p class="muted">This browser doesn\'t offer voice typing to web apps. You can still talk: tap the text box, then tap the mic on the keyboard.</p>'}
      <p class="muted small">If you said no by mistake: open the iPhone Settings app, go to Apps, then Safari, then Microphone, and choose Allow. Also check that Settings, General, Keyboard, Enable Dictation is on.</p>
    </div>

    ${standalone ? '' : `<div class="card">
      <h2>Add to your home screen</h2>
      <p class="muted">In Safari, tap the Share button, then <b>Add to Home Screen</b>. Daily Voice then opens like a regular app.</p>
    </div>`}

    <div class="card">
      <h2>Delete everything</h2>
      <p class="muted small">Deletes every entry on this phone. Save a backup first if you might want them.</p>
      ${confirmWipe
        ? `<div class="row"><span>Are you sure? This can't be undone.</span>
             <button class="btn link" data-act="cancelWipe">Cancel</button>
             <button class="btn danger" data-act="doWipe">Yes, delete all</button></div>`
        : '<button class="btn danger" data-act="askWipe">Delete all entries</button>'}
    </div>
    <p class="muted small center">Daily Voice v3</p>`;
  const lp = $('#lookPreview');
  if (lp && window.Reel) window.Reel.drawLook(lp, lookOf());
  drawCastPreview();
}
// ---------- Cartoon cast (Settings) ----------
let castSel = 'me';
// Who's in the cast: you, your kids (oldest first), and the grown-ups from People.
function castMembers() {
  const kids = kidsList();
  const kidName = (i) => (kids.length === 2 ? ['Older kid', 'Younger kid'][i] : kids.length === 1 ? 'Your kid' : 'Kid ' + (i + 1)) + ' · ' + kids[i].age;
  return [{ id: 'me', name: 'You' }].concat(kids.map((k, i) => ({ id: 'kid' + i, name: kidName(i), kid: true })),
    peopleList().filter(p => !KID_RELS.has(p.rel)).slice(0, 6).map(p => ({ id: p.id, name: p.name })));
}
function drawCastPreview() {
  const cv = $('#castPreview');
  if (!cv || !window.Cartoon) return;
  const all = castMembers();
  if (!all.some(m => m.id === castSel)) castSel = 'me';
  // Up to 4 beside you; the one you're editing is always in the picture.
  let shown = all.slice(1, 5);
  if (castSel !== 'me' && !shown.some(m => m.id === castSel)) shown = shown.slice(0, 3).concat(all.find(m => m.id === castSel));
  const sel = castSel === 'me' ? 0 : shown.findIndex(m => m.id === castSel) + 1;
  window.Cartoon.drawLineup(cv, avatarOf('me'), shown.map(m => ({ name: m.name, look: avatarOf(m.id) })), sel);
}
function castCardHTML() {
  const C = window.Cartoon;
  if (!C) return '';
  const all = castMembers();
  if (!all.some(m => m.id === castSel)) castSel = 'me';
  const look = avatarOf(castSel);
  const isKid = /^kid\d$/.test(castSel);
  const kids = kidsList();
  const kid = isKid ? kids[+castSel.slice(3)] : null;
  const who = all.map(m => [m.id, m.name]);
  const btn = (k, v, label, on, extra) => `<button class="seg${on ? ' on' : ''}" data-act="setAvatar" data-k="${k}" data-v="${v}" aria-pressed="${on}"${extra || ''}>${label}</button>`;
  const sw = (col) => `<span class="swatch" style="background:${col}"></span>`;
  const HAIRN = { short: 'Short', side: 'Side part', curly: 'Curly', spiky: 'Spiky', long: 'Long', bun: 'Bun', pony: 'Ponytail', bald: 'Bald' };
  const COLN = { black: 'Black', brown: 'Brown', auburn: 'Auburn', blonde: 'Blonde', grey: 'Grey' };
  const name = esc((all.find(m => m.id === castSel) || {}).name || 'you');
  const kb = (act, v, label, on, aria) => `<button class="seg${on ? ' on' : ''}" data-act="${act}" data-v="${v}"${on == null ? '' : ` aria-pressed="${on}"`}${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`;
  return `<div class="card look castcard">
      <h2>Your cartoon cast</h2>
      <p class="muted small">How you and your people look in the ✨ Cartoon day video. Everything is drawn on your phone, no photos. "The kids", "my son" or "the younger one" always mean these kids, so a scene never shows more kids than you have.</p>
      <canvas id="castPreview" width="540" height="300" aria-label="Your cartoon cast"></canvas>
      <div class="row between"><p class="small"><b>Kids</b></p><div class="segs inline" role="group" aria-label="How many kids">${kb('kidCount', -1, '−', null, 'One kid fewer')}<span class="seg static" aria-live="polite">${kids.length}</span>${kb('kidCount', 1, '+', null, 'One more kid')}</div></div>
      ${who.length > 1 ? `<div class="segs wrap" role="group" aria-label="Who to change">${who.map(([id, n]) =>
        `<button class="seg${castSel === id ? ' on' : ''}" data-act="castWho" data-id="${esc(id)}" aria-pressed="${castSel === id}">${esc(n)}</button>`).join('')}</div>` : ''}
      <p class="small"><b>Skin</b></p><div class="segs wrap" role="group" aria-label="Skin tone for ${name}">${C.SKINS.map((col, i) => btn('skin', i, sw(col), look.skin === i, ` aria-label="Skin tone ${i + 1}"`)).join('')}</div>
      <p class="small"><b>Hair</b></p><div class="segs wrap" role="group" aria-label="Hair for ${name}">${C.HAIR_STYLES.map(h => btn('hair', h, HAIRN[h], look.hair === h)).join('')}</div>
      <p class="small"><b>Hair color</b></p><div class="segs wrap" role="group" aria-label="Hair color for ${name}">${Object.keys(C.HAIR_COLORS).map(h => btn('hairColor', h, sw(C.HAIR_COLORS[h]) + ' ' + COLN[h], look.hairColor === h)).join('')}</div>
      <p class="small"><b>Outfit</b></p><div class="segs wrap" role="group" aria-label="Outfit color for ${name}">${Object.keys(C.OUTFITS).map(o => btn('top', o, sw(C.OUTFITS[o]), look.top === o, ` aria-label="${o}"`)).join('')}</div>
      <div class="row between"><p class="small"><b>Glasses</b></p><div class="segs inline" role="group" aria-label="Glasses">${btn('glasses', 0, 'No', !look.glasses)}${btn('glasses', 1, 'Yes', look.glasses)}</div></div>
      ${look.age === 'adult' ? `<div class="row between"><p class="small"><b>Beard</b></p><div class="segs inline" role="group" aria-label="Beard">${btn('beard', 0, 'No', !look.beard)}${btn('beard', 1, 'Yes', look.beard)}</div></div>` : ''}
      ${isKid ? `<div class="row between"><p class="small"><b>Age</b></p><div class="segs inline" role="group" aria-label="Age">${kb('kidAge', -1, '−', null, 'Younger')}<span class="seg static" aria-live="polite">${kid.age}</span>${kb('kidAge', 1, '+', null, 'Older')}</div></div>
      <div class="row between"><p class="small"><b>Boy or girl</b></p><div class="segs inline" role="group" aria-label="Boy or girl">${kb('kidGender', 'boy', 'Boy', kid.gender === 'boy')}${kb('kidGender', 'girl', 'Girl', kid.gender === 'girl')}</div></div>
      <p class="muted small">"My son" and "my daughter" go to the kid marked boy or girl.</p>`
        : castSel !== 'me' ? `<div class="row between"><p class="small"><b>Age</b></p><div class="segs inline" role="group" aria-label="Adult or kid">${btn('age', 'adult', 'Adult', look.age === 'adult')}${btn('age', 'kid', 'Kid', look.age === 'kid')}</div></div>` : ''}
      ${(meta.avatars || {})[castSel] ? `<div class="row end"><button class="btn link" data-act="resetAvatar">Back to the starting look</button></div>` : ''}
    </div>`;
}
const LOOK_NAMES = { ink: 'Classic', blue: 'Blue', red: 'Red', green: 'Green', purple: 'Purple', orange: 'Orange' };
const HAIR_NAMES = { none: 'None', short: 'Short', long: 'Long', bun: 'Bun', curly: 'Curly', spiky: 'Spiky' };
function lookCardHTML() {
  const look = lookOf();
  const segs = (k, names, label) => `<div class="segs wrap" role="group" aria-label="${label}">${Object.keys(names).map(v =>
    `<button class="seg${String(look[k]) === v ? ' on' : ''}" data-act="setLook" data-k="${k}" data-v="${v}" aria-pressed="${String(look[k]) === v}">${
      k === 'color' ? `<span class="swatch" style="background:${window.Reel.LOOK_COLORS[v]}"></span>` : ''}${names[v]}</button>`).join('')}</div>`;
  return `<div class="card look">
      <h2>Your stick figure</h2>
      <p class="muted small">How you look in your videos. The people you added in Insights join you as the cast.</p>
      <div class="lookrow">
        <canvas id="lookPreview" width="160" height="200" aria-label="Preview of your stick figure"></canvas>
        <div class="lookopts">
          <p class="small"><b>Color</b></p>${segs('color', LOOK_NAMES, 'Figure color')}
          <p class="small"><b>Hair</b></p>${segs('hair', HAIR_NAMES, 'Hair')}
          <p class="small"><b>Glasses</b></p>${segs('glasses', { false: 'No', true: 'Yes' }, 'Glasses').replace(/data-v="(true|false)"/g, (m, v) => `data-v="${v === 'true' ? 1 : 0}"`)}
        </div>
      </div>
    </div>`;
}

// ---------- Events ----------
document.addEventListener('click', (ev) => {
  const tabBtn = ev.target.closest('.tabbar button');
  if (tabBtn) { setTab(tabBtn.dataset.tab); return; }
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'mic':
      if (voice.want) stopListening(); else startListening();
      break;
    case 'retryVoice':
      delete meta.voiceFail;
      saveMeta();
      renderToday();
      startListening(); // still inside the tap, so iPhone allows the mic prompt
      break;
    case 'saveEntry':
      saveDraftAsEntry();
      break;
    case 'clearDraft':
      if (voice.want) cancelListening();
      voice.base = ''; voice.final = ''; voice.interim = '';
      setDraft('');
      $('#draft').value = '';
      $('#interim').textContent = '';
      renderRecorderState();
      break;
    case 'moveMisfiled':
      moveMisfiled();
      break;
    case 'keepMisfiled':
      keepMisfiled();
      break;
    case 'prevDay':
      viewDate = addDays(viewDate, -1); editingId = null; renderToday();
      break;
    case 'nextDay':
      if (viewDate < todayKey()) { viewDate = addDays(viewDate, 1); editingId = null; renderToday(); }
      break;
    case 'goToday':
      viewDate = todayKey(); renderToday();
      break;
    case 'pickDay':
      goToDay(b.dataset.day);
      break;
    case 'catchUp':
      goToDay(b.dataset.day, true);
      break;
    case 'missedSkip':
      meta.missedSkip = todayKey(); saveMeta(); renderToday();
      break;
    case 'openDay':
      setTab('today', b.dataset.day);
      break;
    case 'edit':
      editingId = id; confirmDeleteId = null; render();
      { const ta = $('#editText'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
      break;
    case 'cancelEdit':
      editingId = null; render();
      break;
    case 'saveEdit': {
      const e = entries.find(x => x.id === id);
      const text = tidy($('#editText').value);
      if (e && text) {
        if (text !== e.text) {
          const fix = I.findFix(e.text, text);
          e.text = text; e.editedAt = new Date().toISOString(); saveEntries();
          if (fix && !fixesList().some(f => sameFix(f, fix) && f.to === fix.to)) {
            pendingFix = fix;
            toast(`Fixed “${fix.from}”`, { label: 'Always fix', act: 'addFix' });
          } else toast('Updated');
        }
      } else if (e && !text) {
        toast('An entry can\'t be empty. Use Delete instead.');
        return;
      }
      editingId = null; render();
      break;
    }
    case 'askDelete':
      confirmDeleteId = id; editingId = null; render();
      break;
    case 'cancelDelete':
      confirmDeleteId = null; render();
      break;
    case 'doDelete':
      lastDeleted = entries.find(e => e.id === id) || null;
      entries = entries.filter(e => e.id !== id);
      saveEntries();
      confirmDeleteId = null;
      toast('Deleted', lastDeleted ? { label: 'Undo', act: 'undoDelete' } : null);
      render();
      break;
    case 'undoDelete':
      if (lastDeleted && !entries.some(e => e.id === lastDeleted.id)) {
        entries.push(lastDeleted);
        saveEntries();
        toast('Entry is back');
        render();
      }
      lastDeleted = null;
      break;
    case 'editTags':
      tagEditId = tagEditId === id ? null : id; editingId = null; confirmDeleteId = null; render();
      break;
    case 'doneTags':
      tagEditId = null; render();
      break;
    case 'toggleTag': {
      const e = entries.find(x => x.id === id);
      if (!e) break;
      const cur = I.analyze(e).tags.filter(t => t !== 'Other' || b.dataset.tag === 'Other');
      const tag = b.dataset.tag;
      let next = cur.includes(tag) ? cur.filter(t => t !== tag) : cur.filter(t => t !== 'Other').concat(tag);
      if (tag === 'Other' && !cur.includes('Other')) next = ['Other'];
      if (!next.length) { toast('An entry needs at least one tag.'); break; }
      e.tags = I.TAG_NAMES.filter(t => next.includes(t));
      saveEntries(); render();
      break;
    }
    case 'setMood': {
      const e = entries.find(x => x.id === id);
      if (!e) break;
      e.mood = Number(b.dataset.mood);
      saveEntries(); render();
      break;
    }
    case 'resetTags': {
      const e = entries.find(x => x.id === id);
      if (!e) break;
      delete e.tags; delete e.mood;
      saveEntries(); toast('Back to automatic tags and mood'); render();
      break;
    }
    case 'pin': {
      const day = b.dataset.day, item = b.dataset.item;
      meta.pins = meta.pins || {};
      const list = meta.pins[day] || [];
      if (list.includes(item)) meta.pins[day] = list.filter(x => x !== item);
      else if (list.length >= 3) { toast('You already pinned 3. Unpin one first.'); break; }
      else meta.pins[day] = list.concat(item);
      if (!meta.pins[day].length) delete meta.pins[day];
      saveMeta(); render(); renderWrap();
      break;
    }
    case 'dayEdit':
      dayEditing = b.dataset.day; closeWrap(); render();
      { const ta = $('#editSummary'); if (ta) ta.focus(); }
      break;
    case 'dayEditCancel':
      dayEditing = null; render();
      break;
    case 'soFarClear': {
      const r = b.closest('.sfrow');
      if (!r) break;
      // Tap ✕ to take a line out (it shows crossed out), tap ↺ to keep it after all.
      const out = r.classList.toggle('gone');
      r.querySelector('input').disabled = out;
      b.textContent = out ? '↺' : '✕';
      b.setAttribute('aria-label', out ? 'Keep it' : 'Take out');
      break;
    }
    case 'soFarSave': {
      const k = b.dataset.day;
      const prev = editFor(k) || {};
      const old = prev.items || {};
      const auto = I.dayDigest(entriesOn(k), { pins: pinsFor(k), extra: closedOn(k) });
      const autoText = {};
      auto.items.forEach(t => { autoText[I.itemKey(t)] = t; });
      const line = (v) => tidy(v).replace(/[.\s]+$/, '');
      // Lines taken out earlier aren't in the box, so they stay out.
      const drop = new Set((old.drop || []).filter(key => autoText[key]));
      const fix = {}, add = [];
      document.querySelectorAll('.sfin').forEach(inp => {
        const key = inp.dataset.key, v = inp.closest('.sfrow.gone') ? '' : line(inp.value);
        if (key) {
          if (!v) drop.add(key);
          else if (v !== autoText[key]) fix[key] = v;
        } else if (v) add.push(v);
      });
      const items = {};
      if (Object.keys(fix).length) items.fix = fix;
      if (drop.size) items.drop = [...drop];
      if (add.length) items.add = add;
      const edit = Object.assign({}, prev);
      delete edit.items;
      if (Object.keys(items).length) edit.items = items;
      meta.dayEdits = meta.dayEdits || {};
      if (Object.keys(edit).length) meta.dayEdits[k] = edit; else delete meta.dayEdits[k];
      saveMeta();
      dayEditing = null;
      const changed = JSON.stringify(items) !== JSON.stringify(old);
      toast(Object.keys(items).length ? 'Saved. Your list stays fixed as you add more.' : changed ? 'Back to the automatic list' : 'No changes');
      render();
      break;
    }
    case 'soFarReset': {
      const k = b.dataset.day;
      const edit = Object.assign({}, editFor(k) || {});
      delete edit.items;
      meta.dayEdits = meta.dayEdits || {};
      if (Object.keys(edit).length) meta.dayEdits[k] = edit; else delete meta.dayEdits[k];
      saveMeta(); dayEditing = null; toast('Back to the automatic list'); render();
      break;
    }
    case 'dayEditSave': {
      const k = b.dataset.day;
      const prev = editFor(k) || {};
      const auto = I.dayDigest(entriesOn(k), { pins: pinsFor(k), extra: closedOn(k), edit: prev.items ? { items: prev.items } : null });
      const shown = digestFor(k).summary; // what the box showed when it opened
      const summary = tidy($('#editSummary').value);
      const top3 = [0, 1, 2].map(i => tidy($('#editTop' + i).value).replace(/[.\s]+$/, '')).filter(Boolean);
      const edit = prev.items ? { items: prev.items } : {};
      // Only keep what really differs from the generated version, so later entries still update the rest.
      // A summary you didn't touch stays automatic, even if it shows your edited top 3.
      const untouched = !prev.summary && summary === tidy(shown);
      if (summary && summary !== auto.summary && !untouched) edit.summary = summary;
      if (top3.length && top3.join('|') !== auto.top3.map(t => t.text).join('|')) edit.top3 = top3;
      meta.dayEdits = meta.dayEdits || {};
      if (Object.keys(edit).length) meta.dayEdits[k] = edit; else delete meta.dayEdits[k];
      saveMeta();
      dayEditing = null;
      toast(edit.summary || edit.top3 ? 'Saved. Your video uses these words.' : 'No changes');
      render();
      break;
    }
    case 'dayEditReset':
      if (meta.dayEdits) delete meta.dayEdits[b.dataset.day];
      saveMeta(); dayEditing = null; toast('Back to the automatic summary'); render();
      break;
    case 'addFix':
      if (pendingFix) {
        const n = addFix(pendingFix);
        toast(`From now on “${pendingFix.from}” becomes “${pendingFix.to}”${n ? `. Fixed ${n} more entr${n === 1 ? 'y' : 'ies'}` : ''}.`);
        pendingFix = null; render();
      }
      break;
    case 'addFixManual': {
      const from = $('#fixFrom').value.trim(), to = $('#fixTo').value.trim();
      if (!from || !to) { toast('Fill in both words.'); break; }
      const n = addFix({ from, to });
      toast(n ? `Saved. Fixed ${n} entr${n === 1 ? 'y' : 'ies'}.` : 'Saved');
      renderSettings();
      break;
    }
    case 'dropFix':
      meta.fixes = fixesList().filter((f, i) => i !== Number(b.dataset.i)); saveMeta(); renderSettings();
      break;
    case 'nextIdea': {
      ideaTurn++;
      const el = $('#ideaText');
      const ideas = ideasFor(viewDate, entriesOn(viewDate));
      if (el && ideas.length) el.textContent = ideas[ideaTurn % ideas.length];
      break;
    }
    case 'setHints':
      meta.hints = b.dataset.v === '1'; saveMeta(); renderSettings();
      break;
    case 'tagOpen':
      tagOpen = tagOpen === b.dataset.tag ? null : b.dataset.tag; renderSettings();
      break;
    case 'tagOn':
      setTagOn(b.dataset.tag, true);
      break;
    case 'tagOff':
      setTagOn(b.dataset.tag, false);
      break;
    case 'tagWordAdd': {
      const inp = $('#tagWord');
      if (inp && addTagWord(b.dataset.tag, inp.value)) renderSettings();
      break;
    }
    case 'tagWordDrop':
      dropTagWord(b.dataset.tag, b.dataset.word);
      break;
    case 'tagSuggestWord': {
      const sel = $('#tagTo' + b.dataset.i);
      if (!sel) break;
      if (!sel.value) { toast('Pick a tag first'); sel.focus(); break; }
      if (sel.value === '__new') newTag(b.dataset.word, [b.dataset.word]);
      else if (addTagWord(sel.value, b.dataset.word)) renderSettings();
      break;
    }
    case 'tagNo':
      meta.tagNo = [...new Set((meta.tagNo || []).concat(b.dataset.key))].slice(-100); saveMeta(); renderSettings();
      break;
    case 'tagNew': {
      const n = $('#tagNewName'), w = $('#tagNewWords');
      if (n) newTag(n.value, String(w ? w.value : '').split(','));
      break;
    }
    case 'tagDelete':
      deleteTag(b.dataset.tag);
      break;
    case 'setCutoff':
      meta.cutoff = Number(b.dataset.v); saveMeta(); renderSettings();
      break;
    case 'loopDone':
      setLoop(b.dataset.key, 'done'); toast('Nice, done ✓', { label: 'Undo', act: 'loopUndo' }); lastLoop = b.dataset.key; render();
      break;
    case 'loopDrop':
      setLoop(b.dataset.key, 'dismissed'); toast('Removed from open loops', { label: 'Undo', act: 'loopUndo' }); lastLoop = b.dataset.key; render();
      break;
    case 'loopEdit':
      loopEditing = b.dataset.key; renderToday();
      { const inp = $('#loopEditText'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
      break;
    case 'loopEditCancel':
      loopEditing = null; renderToday();
      break;
    case 'loopEditSave': {
      const v = String(($('#loopEditText') || {}).value || '').replace(/\s+/g, ' ').trim().replace(/[.!\s]+$/, '');
      const key = b.dataset.key;
      meta.loopEdits = meta.loopEdits || {};
      const auto = (loopsIn(entries.filter(e => e.id === key.split('|')[0])).concat(intentLoops('')).find(l => l.key === key) || {}).auto;
      if (!v) { toast('Type the to-do, or tap ✕ to remove it'); break; }
      if (v === auto) delete meta.loopEdits[key]; else meta.loopEdits[key] = v.charAt(0).toUpperCase() + v.slice(1);
      saveMeta(); loopEditing = null; toast('To-do updated'); renderToday();
      break;
    }
    case 'loopUndo':
      if (lastLoop) { setLoop(lastLoop, ''); lastLoop = null; render(); }
      break;
    case 'intentSkip':
      meta.intentSkip = todayKey(); saveMeta(); renderToday();
      break;
    case 'intentEdit':
      intentEditing = true; renderToday();
      { const inp = $('#intentInput'); if (inp) inp.focus(); }
      break;
    case 'intentCancel':
      intentEditing = false; renderToday();
      break;
    case 'intentDone':
      answerIntent('done'); toast('Nice, you did it ☀️'); render();
      break;
    case 'intentYes':
      answerIntent('done'); renderWrap(); render();
      break;
    case 'intentNotYet':
      answerIntent('notyet'); toast('Moved to your open loops'); renderWrap(); render();
      break;
    case 'setIntentOn':
      meta.intentOn = b.dataset.v === '1'; saveMeta(); renderSettings();
      break;
    case 'wrapStart':
      openWrap();
      break;
    case 'wrapClose':
      closeWrap();
      break;
    case 'wrapNext':
      closeWrap();
      viewDate = todayKey();
      { const due = callbacksDue()[0]; followQ = null;
        wrapQ = due ? Object.assign(callbackQ(due), { day: todayKey() }) : { day: todayKey(), q: wrapQuestion(todayKey()) }; }
      renderToday();
      window.scrollTo(0, 0);
      break;
    case 'wrapSkip':
      if (wrapQ && wrapQ.cb) { closeCallback(wrapQ.cb, 'skipped'); saveMeta(); }
      finishWrap();
      break;
    case 'followSkip':
      if (followQ && followQ.cb) { closeCallback(followQ.cb, 'skipped'); saveMeta(); }
      followQ = null; renderToday();
      break;
    case 'cbTell': {
      const c = callbacksDue().find(x => x.key === b.dataset.key);
      if (c) { viewDate = todayKey(); followQ = callbackQ(c); renderToday(); window.scrollTo(0, 0); const d = $('#draft'); if (d) d.focus(); }
      break;
    }
    case 'cbDrop':
      closeCallback(b.dataset.key, 'dropped'); saveMeta(); renderToday();
      break;
    case 'openWrapped':
      openWrapped(Number(b.dataset.year));
      break;
    case 'wrappedDismiss':
      meta.wrappedSeen = Number(b.dataset.year); saveMeta(); renderToday();
      break;
    case 'wrappedShare':
      shareWrapped();
      break;
    case 'wrappedVideo': {
      const st = story;
      closeStory();
      if (st) openReel(st.start, periodMaker(st.start, st.end, 'year'));
      break;
    }
    case 'setFollow':
      meta.followUps = b.dataset.v === '1'; if (!followOn()) followQ = null; saveMeta(); renderSettings();
      break;
    case 'openStory':
      openStory(b.dataset.day);
      break;
    case 'liftDismiss':
      meta.liftSeen = b.dataset.day; saveMeta(); renderToday();
      break;
    case 'setQuickOpen':
      meta.quickOpen = b.dataset.v === '1'; saveMeta(); renderSettings();
      break;
    case 'storyDismiss':
      meta.storySeen = b.dataset.day; saveMeta(); renderToday();
      break;
    case 'storyNext':
      storyGo(1);
      break;
    case 'storyPrev':
      storyGo(-1);
      break;
    case 'storyClose':
      closeStory();
      break;
    case 'storyVideo': {
      const st = story;
      closeStory();
      if (st) openReel(st.start, periodMaker(st.start, st.end, 'week'));
      break;
    }
    case 'openReel':
      openReel(b.dataset.day);
      break;
    case 'periodVideo':
      openReel(b.dataset.start, periodMaker(b.dataset.start, b.dataset.end, b.dataset.kind));
      break;
    case 'reelVibe':
      if (reel && !reel.busy) { meta.reelVibe = b.dataset.v; saveMeta(); reelRebuild(); }
      break;
    case 'reelKind':
      if (reel && !reel.busy) { meta.reelKind = b.dataset.v === 'cartoon' ? 'cartoon' : 'stick'; saveMeta(); reelRebuild(); }
      break;
    case 'castWho':
      castSel = b.dataset.id; renderSettings();
      break;
    case 'setAvatar': {
      const id = castSel || 'me';
      const look = avatarOf(id);
      if (!look) break;
      const k = b.dataset.k, v = b.dataset.v;
      if (k === 'glasses' || k === 'beard') look[k] = v === '1';
      else if (k === 'skin') look.skin = Number(v);
      else look[k] = v;
      const keep = window.Cartoon.cleanLook(look);
      if (/^kid\d$/.test(id)) { delete keep.years; keep.age = 'kid'; }
      meta.avatars = Object.assign({}, meta.avatars, { [id]: keep });
      saveMeta(); renderSettings();
      break;
    }
    case 'kidCount': {
      const kids = kidsList().map(k => Object.assign({}, k));
      if (+b.dataset.v > 0 && kids.length < 4) kids.push({ age: 5 });
      else if (+b.dataset.v < 0 && kids.length) { kids.pop(); if (meta.avatars) delete meta.avatars['kid' + kids.length]; }
      meta.kids = kids; saveMeta(); renderSettings();
      break;
    }
    case 'kidAge':
    case 'kidGender': {
      const i = +String(castSel).slice(3);
      const kids = kidsList().map(k => Object.assign({}, k));
      if (!kids[i]) break;
      if (b.dataset.act === 'kidAge') kids[i].age = Math.max(1, Math.min(17, kids[i].age + Number(b.dataset.v)));
      else kids[i].gender = kids[i].gender === b.dataset.v ? undefined : b.dataset.v;
      meta.kids = kids; saveMeta(); renderSettings();
      break;
    }
    case 'resetAvatar':
      if (meta.avatars) { delete meta.avatars[castSel || 'me']; saveMeta(); renderSettings(); }
      break;
    case 'reelLen':
      if (reel && !reel.busy) { reel.short = b.dataset.v === 'short'; reelRebuild(); }
      break;
    case 'reelPriv':
      if (reel && !reel.busy) { meta.reelPriv = !meta.reelPriv; saveMeta(); reelRebuild(); }
      break;
    case 'reelCover':
      reelCover();
      break;
    case 'setLook': {
      const look = lookOf();
      if (b.dataset.k === 'glasses') look.glasses = b.dataset.v === '1'; else look[b.dataset.k] = b.dataset.v;
      meta.look = look; saveMeta(); renderSettings();
      break;
    }
    case 'reelPlay':
      reelPlay(false);
      break;
    case 'reelSave':
      reelPlay(true);
      break;
    case 'reelShare':
      reelShare();
      break;
    case 'reelClose':
      closeReel();
      break;
    case 'openTheme':
      openSheet('theme', b.dataset.id);
      break;
    case 'openPerson':
      openSheet('person', b.dataset.id);
      break;
    case 'sheetClose':
      closeSheet();
      break;
    case 'sheetOpenDay':
      closeSheet(); setTab('today', b.dataset.day);
      break;
    case 'personAdd':
      addPerson(b.dataset.name, b.dataset.rel || ''); render();
      break;
    case 'personNo':
      meta.peopleNo = (meta.peopleNo || []).concat(b.dataset.name).slice(-200); saveMeta(); render();
      break;
    case 'personRemove': {
      const p = personById(b.dataset.id);
      meta.people = peopleList().filter(x => x.id !== b.dataset.id);
      if (meta.avatars) delete meta.avatars[b.dataset.id];
      if (p) meta.peopleNo = (meta.peopleNo || []).concat(p.rel ? 'rel:' + p.rel : p.name);
      saveMeta(); closeSheet(); toast(p ? `Removed ${p.name}` : 'Removed'); render();
      break;
    }
    case 'askExample':
      runAsk(b.dataset.q);
      break;
    case 'askClear':
      askQ = ''; askResult = null; renderHistory();
      break;
    case 'copyClaude':
      copyForClaude(b.dataset.kind, b.dataset.day);
      break;
    case 'insKind':
      insightsKind = b.dataset.kind; renderInsights();
      break;
    case 'insPrev':
      insightsAnchor = I.shiftPeriod(insightsKind, I.periodRange(insightsKind, insightsAnchor, weekStart()).start, -1); renderInsights();
      break;
    case 'insNext': {
      const next = I.shiftPeriod(insightsKind, I.periodRange(insightsKind, insightsAnchor, weekStart()).start, 1);
      insightsAnchor = next > todayKey() ? todayKey() : next; renderInsights();
      break;
    }
    case 'setWeekStart':
      meta.weekStart = Number(b.dataset.v); saveMeta(); renderSettings();
      break;
    case 'backup':
      saveBackup();
      break;
    case 'checkUpdate':
      checkForUpdate(true);
      break;
    case 'restore':
      $('#restoreFile').click();
      break;
    case 'csv':
      if (!entries.length) { toast('No entries to export yet.'); return; }
      exportCSV();
      break;
    case 'askWipe':
      confirmWipe = true; renderSettings();
      break;
    case 'cancelWipe':
      confirmWipe = false; renderSettings();
      break;
    case 'doWipe':
      entries = [];
      delete meta.pins; delete meta.dayEdits; delete meta.wraps; delete meta.loops; delete meta.loopEdits; delete meta.storySeen; delete meta.liftSeen; delete meta.asked; delete meta.callbacks; delete meta.wrappedSeen; delete meta.missedSkip;
      delete meta.intents; delete meta.intentSkip; delete meta.people; delete meta.peopleNo; delete meta.tagNo; delete meta.avatars; delete meta.kids;
      wrapQ = null; followQ = null;
      saveMeta();
      saveEntries();
      setDraft('');
      confirmWipe = false;
      toast('All entries deleted');
      renderSettings();
      break;
  }
});

// Return on the keyboard asks the question.
document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('form');
  if (!f) return;
  ev.preventDefault();
  if (f.dataset.form === 'ask') runAsk(($('#askInput') || {}).value);
  else if (f.dataset.form === 'intent') setIntention();
  else if (f.dataset.form === 'addPerson') addPersonFromInput();
  else if (f.dataset.form === 'alias') {
    const p = personById(f.dataset.id);
    if (p) {
      const list = String(($('#aliasInput') || {}).value || '').split(',').map(X.cleanName).filter(Boolean).slice(0, 5);
      if (list.length) p.aliases = list; else delete p.aliases;
      saveMeta(); toast('Saved'); renderSheet(); render();
    }
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'draft') {
    // Typing while listening: keep what's in the box and stop the mic, so words aren't doubled.
    if (voice.want) cancelListening();
    voice.base = ev.target.value;
    setDraft(ev.target.value);
    updateDraftButtons();
  } else if (ev.target.id === 'search') {
    searchQuery = ev.target.value;
    renderHistoryResults();
  }
});

document.addEventListener('change', (ev) => {
  if (ev.target.id === 'restoreFile') onRestoreFile(ev);
  else if (ev.target.id === 'pickDate') { if (ev.target.value) goToDay(ev.target.value); }
  else if (ev.target.id === 'fTag') { filters.tag = ev.target.value; renderHistoryResults(); }
  else if (ev.target.id === 'fMood') { filters.mood = ev.target.value; renderHistoryResults(); }
  else if (ev.target.id === 'fRange') { filters.range = ev.target.value; renderHistoryResults(); }
});

// Stop the mic if the app goes to the background. When it comes back on a new day,
// move from the old "today" to the real today so entries don't land on yesterday.
// Also refresh when the evening cutoff passes, so "Your day so far" turns into "Your day"
// and the wrap-up shows without reopening the app.
let lastToday = todayKey();
let lastFinal = false;
let needsRender = false;
let booted = false;
function checkNewDay() {
  if (!booted) return;
  const t = todayKey();
  if (t !== lastToday) {
    if (viewDate === lastToday) viewDate = t;
    // A wrap-up left open last night belongs to that day; don't carry it into the new one.
    if (wrapQ && wrapQ.day !== t) wrapQ = null;
    if (followQ && followQ.day !== t) followQ = null;
    closeWrap();
    lastToday = t;
    needsRender = true;
  }
  const fin = isFinal(t);
  if (fin !== lastFinal) { lastFinal = fin; needsRender = true; }
  // Don't redraw under someone who is typing or talking; try again on the next check.
  if (!needsRender || editingId || dayEditing || loopEditing || voice.want || !['today', 'insights'].includes(currentTab)) return;
  needsRender = false;
  render();
}
function backToToday() {
  const t = todayKey();
  if (viewDate !== t && !editingId && !dayEditing && !voice.want && !draftText().trim()) { viewDate = t; needsRender = true; }
  checkNewDay();
}
// Quick capture (F4): after 10+ minutes away, come back to Today, ready to talk.
const quickOpen = () => meta.quickOpen !== false;
let hiddenAt = 0;
function quickCapture(focus) {
  if (!booted || !idleForReload()) return false;
  viewDate = todayKey();
  if (currentTab !== 'today') setTab('today'); else renderToday();
  window.scrollTo(0, 0);
  if (focus) { const d = $('#draft'); if (d) d.focus({ preventScroll: true }); }
  return true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (voice.want) stopListening(); }
  else {
    if (hiddenAt && quickOpen() && Date.now() - hiddenAt >= 10 * 60000 && currentTab !== 'today') quickCapture(false);
    hiddenAt = 0;
    ideaTurn++;
    backToToday(); checkForUpdate();
  }
});
window.addEventListener('pageshow', backToToday);
setInterval(checkNewDay, 60000);

// ---------- Day video ----------
let reel = null;
let lastLoop = null;
const VIBE_NAMES = { fun: 'Fun', sitcom: 'Sitcom', trailer: 'Trailer', doc: 'Nature' };
// make(short) builds the plan for a week, month or year video; without it, the day video for that day.
function openReel(day, make) {
  if (voice.want) stopListening();
  const box = document.createElement('div');
  box.className = 'reel-overlay';
  box.setAttribute('role', 'dialog');
  box.innerHTML = `<div class="reel-box">
      <canvas id="reelCanvas" aria-label="Animated video of your day"></canvas>
      <div class="reel-bar"><span id="reelFill"></span></div>
      <p class="small reel-status" id="reelStatus" role="status"></p>
      <div class="reel-opts" id="reelOpts"></div>
      <div class="row between">
        <button class="btn link" data-act="reelClose">Close</button>
        <div class="row">
          <button class="btn secondary" data-act="reelPlay">▶ Play</button>
          <button class="btn" data-act="reelSave">Save video</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(box);
  reel = { box, day, make: make || ((short) => videoLib().plan(entries, day, I, reelOpts(day, short))), period: !!make, short: false, busy: false };
  reelRebuild();
}
// Makes the plan again with the current style (vibe, length, private) and redraws the controls.
function reelRebuild() {
  const r = reel;
  if (!r) return;
  if (r.player) r.player.stop();
  const plan = r.make(r.short);
  const preview = !r.period && !isFinal(r.day);
  const unit = r.period ? (plan.kind || 'week') : 'day';
  r.plan = plan;
  r.file = null;
  r.box.setAttribute('aria-label', unit.charAt(0).toUpperCase() + unit.slice(1) + ' video');
  const n = plan.beats.length;
  const track = (window.Reel.TRACKS[plan.track] || {}).label || '';
  $('#reelCanvas', r.box).setAttribute('aria-label', plan.cartoon ? 'Cartoon video of your ' + unit : 'Stick-figure video of your ' + unit);
  $('#reelStatus', r.box).textContent = n
    ? `${plan.cartoon ? 'Cartoon: ' : ''}${n} scene${n === 1 ? '' : 's'} from your ${r.period ? unit : preview ? 'day so far' : 'day'}, ${Math.round(plan.duration)} seconds with ${track.toLowerCase()} music. Tap Play.` +
      (plan.priv ? ' Private: none of your words or names are shown.' : '') +
      (preview ? ` The full day video is ready after ${cutoffLabel()}.` : '') +
      (/iPhone|iPad/.test(navigator.userAgent) && !navigator.audioSession ? ' No sound? Turn the silent switch off.' : '')
    : 'Nothing to animate yet. Say what you did today, like "took the kid to the bus stop".';
  const vibe = plan.vibe;
  const toon = !!plan.cartoon;
  $('#reelOpts', r.box).innerHTML = `
    ${window.Cartoon ? `<div class="segs kind" role="group" aria-label="Kind of video">
      <button class="seg${!toon ? ' on' : ''}" data-act="reelKind" data-v="stick" aria-pressed="${!toon}">Stick figures</button>
      <button class="seg${toon ? ' on' : ''}" data-act="reelKind" data-v="cartoon" aria-pressed="${toon}">✨ Cartoon</button>
    </div>` : ''}
    <div class="segs" role="group" aria-label="Video style">${window.Reel.VIBES.map(v =>
      `<button class="seg${vibe === v ? ' on' : ''}" data-act="reelVibe" data-v="${v}" aria-pressed="${vibe === v}">${VIBE_NAMES[v]}</button>`).join('')}</div>
    <div class="row between">
      <div class="segs inline" role="group" aria-label="Length">
        <button class="seg${!r.short ? ' on' : ''}" data-act="reelLen" data-v="full" aria-pressed="${!r.short}">Full</button>
        <button class="seg${r.short ? ' on' : ''}" data-act="reelLen" data-v="short" aria-pressed="${r.short}">15 s</button>
      </div>
      <div class="row">
        <button class="seg chip${plan.priv ? ' on' : ''}" data-act="reelPriv" aria-pressed="${plan.priv}">🔒 Private</button>
        <button class="seg chip" data-act="reelCover" ${n ? '' : 'disabled'}>🖼 Cover</button>
      </div>
    </div>`;
  const play = r.box.querySelector('[data-act="reelPlay"]');
  const save = r.box.querySelector('[data-act="reelSave"],[data-act="reelShare"]');
  save.dataset.act = 'reelSave'; save.textContent = 'Save video';
  play.disabled = !n;
  save.disabled = !(n && window.Reel.canRecord());
  $('#reelFill', r.box).style.width = '0';
  r.player = window.Reel.player($('#reelCanvas', r.box), plan);
}
// A still cover picture for sharing with the video. Made and shared within the tap, as iPhone needs.
function reelCover() {
  if (!reel || !reel.plan.beats.length || reel.busy) return;
  const url = window.Reel.coverDataURL(reel.plan);
  const bin = atob(url.split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File([bytes], `daily-voice-cover-${reel.plan.day}.png`, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'My ' + (reel.plan.week ? (reel.plan.kind || 'week') : 'day') }).catch(err => { if (!err || err.name !== 'AbortError') downloadFile(file); });
  } else downloadFile(file);
  $('#reelStatus', reel.box).textContent = 'Cover picture ready. Save Image puts it in Photos.';
}
function closeReel() {
  if (!reel) return;
  reel.player.stop();
  reel.box.remove();
  reel = null;
}
async function reelPlay(record) {
  if (!reel || reel.busy) return;
  const r = reel;
  r.busy = true;
  r.box.querySelectorAll('[data-act="reelPlay"],[data-act="reelSave"],[data-act="reelShare"],[data-act="reelCover"],.reel-opts button').forEach(x => { x.disabled = true; });
  const status = $('#reelStatus', r.box), fill = $('#reelFill', r.box);
  status.textContent = record ? `Recording your video. Keep this screen open for about ${Math.round(r.plan.duration)} seconds.` : 'Playing…';
  const res = await r.player.play({ record, onProgress: (q) => { fill.style.width = (q * 100).toFixed(1) + '%'; } });
  if (reel !== r) return; // closed meanwhile
  r.busy = false;
  r.box.querySelectorAll('[data-act="reelPlay"],[data-act="reelSave"],[data-act="reelShare"],[data-act="reelCover"],.reel-opts button').forEach(x => { x.disabled = false; });
  if (record) { const sb = r.box.querySelector('[data-act="reelShare"]'); if (sb) { sb.dataset.act = 'reelSave'; sb.textContent = 'Save video'; } }
  if (res.error) { status.textContent = res.error; return; }
  if (!record) { status.textContent = 'Want to keep it? Tap Save video.'; return; }
  if (!res.blob || !res.blob.size) { status.textContent = "The recording came out empty. Try again."; return; }
  const ext = res.type.includes('mp4') ? 'mp4' : 'webm';
  r.file = new File([res.blob], `daily-voice-${r.plan.week ? 'week-' : ''}${r.plan.day}.${ext}`, { type: res.type });
  // iPhone only opens the share sheet straight after a tap, so the recording ends with a button to tap.
  if (navigator.canShare && navigator.canShare({ files: [r.file] })) {
    status.textContent = 'Your video is ready. Tap Save to Photos, then Save Video.';
    const btn = r.box.querySelector('[data-act="reelSave"]');
    btn.dataset.act = 'reelShare';
    btn.textContent = 'Save to Photos';
  } else {
    downloadFile(r.file);
    status.textContent = 'Video downloaded.';
  }
  // Check the saved video really has sound, and say so if it doesn't.
  const sound = await window.Reel.hasSound(res.blob);
  r.sound = sound;
  if (sound === false && reel === r) status.textContent += ' Heads up: this video came out without sound. Turn the silent switch off, keep the screen open, and tap Save video again.';
}
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function reelShare() {
  if (!reel || !reel.file) return;
  try {
    await navigator.share({ files: [reel.file], title: reel.plan.week ? 'My ' + (reel.plan.kind || 'week') : 'My day' });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    downloadFile(reel.file);
  }
}
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { closeReel(); closeWrap(); closeStory(); closeSheet(); }
  else if (story && ev.key === 'ArrowRight') storyGo(1);
  else if (story && ev.key === 'ArrowLeft') storyGo(-1);
});

// ---------- Week story (I3) ----------
let story = null;
function storySlides(p, st) {
  const fmt = (k) => I.parseKey(k).toLocaleDateString(undefined, { weekday: 'long' });
  const slides = [];
  slides.push(`<div class="slide title"><p class="eyebrow">Your week</p><h2>${esc(periodTitle(p))}</h2>
    <p class="big">${p.entries} update${p.entries === 1 ? '' : 's'} on ${p.days.length} day${p.days.length === 1 ? '' : 's'}</p>
    <p class="muted small">Tap the right side to go on.</p></div>`);
  slides.push(`<div class="slide"><p class="eyebrow">In 3 lines</p>${p.summary.map(l => `<p>${esc(l)}</p>`).join('')}</div>`);
  const best = p.best || p.days[0];
  const bd = digestFor(best.day);
  slides.push(`<div class="slide"><p class="eyebrow">Best moment</p><h2>${MOOD_EMOJI[Math.round(best.mood.avg)]} ${esc(fmt(best.day))}</h2>
    <p>${esc(bd.top3.length ? bd.top3.map(t => t.text).join(', ') : bd.summary)}</p></div>`);
  if (p.worst && p.worst.day !== best.day && p.worst.mood.avg < best.mood.avg) {
    const wd = digestFor(p.worst.day);
    slides.push(`<div class="slide"><p class="eyebrow">Toughest day</p><h2>${MOOD_EMOJI[Math.round(p.worst.mood.avg)]} ${esc(fmt(p.worst.day))}</h2>
      <p>${esc(wd.summary)}</p><p class="muted small">You got through it.</p></div>`);
  }
  if (p.themes && p.themes.length) slides.push(`<div class="slide"><p class="eyebrow">Where your week went</p><ol class="top3">${p.themes.map(t => `<li><b>${t.emoji} ${esc(t.name)}</b> <span class="muted small">${t.days} day${t.days === 1 ? '' : 's'}</span></li>`).join('')}</ol></div>`);
  const wk = [];
  for (let k = p.start; k <= p.end; k = addDays(k, 1)) wk.push(moodTile(I.parseKey(k).toLocaleDateString(undefined, { weekday: 'short' }), p.moodByDay[k], p.moodByDay[k] != null ? I.moodLabel(p.moodByDay[k]) : '', null));
  slides.push(`<div class="slide"><p class="eyebrow">Mood, day by day</p><div class="mgrid week">${wk.join('')}</div>${MOOD_LEGEND}</div>`);
  const habits = habitsHTML(p);
  if (habits) slides.push(`<div class="slide"><p class="eyebrow">Habits</p>${habits}</div>`);
  if (st.total) slides.push(`<div class="slide"><p class="eyebrow">Open loops</p><h2>${st.done} of ${st.total} closed</h2>
    ${st.open.length ? `<p class="muted">Still open: ${esc(st.open.slice(0, 4).map(l => l.text).join(', '))}</p>` : '<p>All done. 🎉</p>'}</div>`);
  slides.push(`<div class="slide title"><p class="eyebrow">The end</p><h2>Watch your week</h2>
    <p class="muted">A stick-figure video with the best moment of each day.</p>
    <button class="btn" data-act="storyVideo">🎬 Week video</button></div>`);
  return slides;
}
function openStory(anchor) {
  const p = I.periodDigest(entries, 'week', anchor, { weekStart: weekStart(), pins: meta.pins || {}, edits: meta.dayEdits || {} });
  if (!p.days.length) { toast('No entries that week.'); return; }
  if (voice.want) stopListening();
  closeStory();
  meta.storySeen = p.start; saveMeta();
  const box = document.createElement('div');
  box.className = 'reel-overlay';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Your week story');
  document.body.appendChild(box);
  story = { box, slides: storySlides(p, loopStats(p)), i: 0, start: p.start, end: p.end };
  box.addEventListener('click', (ev) => {
    if (ev.target.closest('button')) return;
    const r = box.querySelector('.reel-box').getBoundingClientRect();
    if (ev.target.closest('.reel-box')) storyGo(ev.clientX > r.left + r.width / 3 ? 1 : -1);
  });
  renderStory();
}
// ---------- Year Wrapped (K1) ----------
function wrappedSlides(w) {
  const p = w.p;
  const mName = (m) => new Date(2000, m, 1).toLocaleDateString(undefined, { month: 'long' });
  const fmt = (k) => I.parseKey(k).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  const slides = [];
  slides.push(`<div class="slide title wrapped"><p class="eyebrow">Daily Voice</p><h2>Your ${w.year} Wrapped</h2>
    <p class="big">${w.daysLogged} day${w.daysLogged === 1 ? '' : 's'} in your own words</p>
    <p class="muted small">Tap the right side to go on.</p></div>`);
  slides.push(`<div class="slide"><p class="eyebrow">By the numbers</p>
    <ul class="bignums"><li><b>${p.entries}</b> updates</li><li><b>${w.words.toLocaleString()}</b> words said</li>
    <li><b>${w.things}</b> things done</li><li><b>${w.longestRun}</b> day${w.longestRun === 1 ? '' : 's'} in a row, your longest run</li></ul></div>`);
  slides.push(`<div class="slide wrapped"><p class="eyebrow">You were…</p><h2>${esc(w.persona.name)}</h2><p>${esc(w.persona.line)}</p></div>`);
  if (p.themes.length) slides.push(`<div class="slide"><p class="eyebrow">Where your year went</p><ol class="top3">${p.themes.map(t => `<li><b>${t.emoji} ${esc(t.name)}</b> <span class="muted small">${t.days} day${t.days === 1 ? '' : 's'}</span></li>`).join('')}</ol></div>`);
  const tm = w.themeByMonth.filter(x => x.top);
  if (tm.length > 1) slides.push(`<div class="slide"><p class="eyebrow">Month by month</p><ul class="habits">${tm.map(x => `<li><b>${esc(mName(x.month))}</b> ${x.top.emoji} ${esc(x.top.name.toLowerCase())}</li>`).join('')}</ul></div>`);
  slides.push(`<div class="slide"><p class="eyebrow">Your year in moods</p><div class="mgrid year">${p.byMonth.map(m => moodTile(new Date(2000, m.month, 1).toLocaleDateString(undefined, { month: 'short' }), m.mood, m.days ? `${m.days} d` : '', null)).join('')}</div>${MOOD_LEGEND}
    ${w.happiest ? `<p>Happiest month: <b>${esc(mName(w.happiest.month))}</b> ${MOOD_EMOJI[Math.round(w.happiest.mood)]}</p>` : ''}</div>`);
  if (p.best) {
    const bd = digestFor(p.best.day);
    slides.push(`<div class="slide"><p class="eyebrow">Best day</p><h2>${MOOD_EMOJI[Math.round(p.best.mood.avg)]} ${esc(fmt(p.best.day))}</h2>
      <p>${esc(bd.top3.length ? bd.top3.map(t => t.text).join(', ') : bd.summary)}</p></div>`);
  }
  if (w.quotes.length) slides.push(`<div class="slide"><p class="eyebrow">In your words</p>${w.quotes.slice(-6).map(q => `<blockquote class="quote">“${esc(q.text)}”<cite>${esc(mName(q.month))}</cite></blockquote>`).join('')}</div>`);
  if (w.first && w.last && w.first.id !== w.last.id) slides.push(`<div class="slide"><p class="eyebrow">First and latest</p>
    <p class="small muted">${esc(fmt(entryDay(w.first)))}</p><blockquote class="quote">“${esc(w.first.text.length > 160 ? w.first.text.slice(0, 157) + '…' : w.first.text)}”</blockquote>
    <p class="small muted">${esc(fmt(entryDay(w.last)))}</p><blockquote class="quote">“${esc(w.last.text.length > 160 ? w.last.text.slice(0, 157) + '…' : w.last.text)}”</blockquote></div>`);
  slides.push(`<div class="slide title"><p class="eyebrow">The end</p><h2>Watch your year</h2>
    <p class="muted">A stick-figure video with the best day of each month.</p>
    <button class="btn" data-act="wrappedVideo">🎬 Year video</button></div>`);
  return slides;
}
function openWrapped(year) {
  const w = I.yearWrapped(entries, `${year}-06-01`, { weekStart: weekStart(), pins: meta.pins || {}, edits: meta.dayEdits || {} });
  if (!w) { toast(`No entries in ${year}.`); return; }
  if (voice.want) stopListening();
  closeStory();
  meta.wrappedSeen = year; saveMeta();
  const box = document.createElement('div');
  box.className = 'reel-overlay';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', `Your ${year} Wrapped`);
  document.body.appendChild(box);
  story = { box, slides: wrappedSlides(w), i: 0, start: w.p.start, end: w.p.end, kind: 'year', w };
  box.addEventListener('click', (ev) => {
    if (ev.target.closest('button')) return;
    const r = box.querySelector('.reel-box').getBoundingClientRect();
    if (ev.target.closest('.reel-box')) storyGo(ev.clientX > r.left + r.width / 3 ? 1 : -1);
  });
  renderStory();
}
function renderStory() {
  if (!story) return;
  const { slides, i } = story;
  story.box.innerHTML = `<div class="reel-box sheet storybox">
    <div class="dots-row" aria-hidden="true">${slides.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>
    ${slides[i]}
    <div class="row between">
      <span class="row"><button class="btn link" data-act="storyClose">Close</button>
      ${story.kind === 'year' ? '<button class="btn link" data-act="wrappedShare">📤 Share image</button>' : ''}</span>
      <div class="row">
        <button class="btn secondary" data-act="storyPrev" ${i === 0 ? 'disabled' : ''} aria-label="Back">‹</button>
        <button class="btn" data-act="storyNext" ${i === slides.length - 1 ? 'disabled' : ''} aria-label="Next">›</button>
      </div>
    </div>
  </div>`;
}
function storyGo(n) {
  if (!story) return;
  story.i = Math.max(0, Math.min(story.slides.length - 1, story.i + n));
  renderStory();
}
function closeStory() {
  if (story) { story.box.remove(); story = null; }
}

// Share Year Wrapped as one picture (a phone-sized poster), drawn on the phone.
function wrappedImage(w) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2b1f6b'); bg.addColorStop(0.55, '#5b4fc7'); bg.addColorStop(1, '#e0679a');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,0.08)';
  [[880, 260, 260], [140, 1500, 320], [960, 1700, 180]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
  const font = (size, weight) => `${weight || 400} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  let y = 110;
  const text = (t, size, opts) => {
    opts = opts || {};
    g.font = font(size, opts.weight);
    g.fillStyle = opts.color || '#fff';
    g.textAlign = 'left';
    const maxW = W - 160, lines = [];
    let line = '';
    String(t).split(/\s+/).forEach(word => {
      const tryL = line ? line + ' ' + word : word;
      if (g.measureText(tryL).width > maxW && line) { lines.push(line); line = word; } else line = tryL;
    });
    if (line) lines.push(line);
    // y is the top of the line; text is drawn on its baseline.
    lines.slice(0, opts.max || 4).forEach(l => { g.fillText(l, 80, y + size); y += size * 1.3; });
    y += opts.gap || 0;
  };
  const p = w.p;
  text('DAILY VOICE', 34, { weight: 700, color: 'rgba(255,255,255,0.75)', gap: 16 });
  text(`My ${w.year} Wrapped`, 92, { weight: 800, gap: 50 });
  text(w.persona.name, 70, { weight: 800, color: '#ffe08a', gap: 0 });
  text(w.persona.line, 40, { color: 'rgba(255,255,255,0.9)', gap: 50 });
  // Numbers in a row
  const nums = [[w.daysLogged, 'days'], [p.entries, 'updates'], [w.things, 'things done'], [w.longestRun, 'day run']];
  nums.forEach(([n, l], i) => {
    const x = 80 + i * 235;
    g.textAlign = 'left';
    g.font = font(72, 800); g.fillStyle = '#fff'; g.fillText(Number(n).toLocaleString(), x, y + 60);
    g.font = font(30, 500); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(l, x, y + 105);
  });
  y += 190;
  if (p.themes.length) {
    text('Where my year went', 40, { weight: 700, color: 'rgba(255,255,255,0.8)', gap: 6 });
    p.themes.slice(0, 5).forEach((t, i) => text(`${i + 1}. ${t.emoji} ${t.name}`, 48, { weight: 600, max: 1, gap: 4 }));
    y += 50;
  }
  const faces = p.byMonth.map(m => (m.mood == null ? '·' : MOOD_EMOJI[Math.round(m.mood)]));
  text('My year in moods', 40, { weight: 700, color: 'rgba(255,255,255,0.8)', gap: 20 });
  g.font = font(62); g.textAlign = 'center';
  faces.forEach((f, i) => {
    const x = 80 + 40 + (i % 6) * 150, yy = y + 50 + Math.floor(i / 6) * 120;
    g.fillStyle = '#fff'; g.fillText(f, x, yy);
    g.font = font(26, 500); g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillText(new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }), x, yy + 42);
    g.font = font(62);
  });
  y += 300;
  if (w.happiest) text(`Happiest month: ${new Date(2000, w.happiest.month, 1).toLocaleDateString(undefined, { month: 'long' })}`, 44, { weight: 700, gap: 30 });
  // No quotes from your entries here: a picture you share shouldn't carry private words by surprise.
  if (p.best) text(`Best day: ${I.parseKey(p.best.day).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}`, 44, { weight: 700, gap: 20 });
  g.textAlign = 'left'; g.font = font(30, 500); g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText('Made on my phone with Daily Voice', 80, H - 90);
  return new Promise(resolve => c.toBlob(b => resolve(b), 'image/png'));
}
async function shareWrapped() {
  if (!story || !story.w) return;
  const blob = await wrappedImage(story.w);
  if (!blob) { toast("Couldn't make the picture on this phone."); return; }
  const file = new File([blob], `daily-voice-${story.w.year}-wrapped.png`, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: `My ${story.w.year} Wrapped` });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  downloadFile(file);
  toast('Picture saved');
}

// ---------- Copy for Claude ----------
async function copyForClaude(kind, day) {
  const text = I.claudePrompt(kind, entries, day, { weekStart: weekStart(), pins: meta.pins || {}, edits: meta.dayEdits || {} });
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into Claude.');
  } catch (e) {
    // Older iPhones can refuse the clipboard; the share sheet still works.
    try { await navigator.share({ text }); } catch (err) { toast("Couldn't copy on this phone."); }
  }
}

// ---------- Keep the journal from being cleared ----------
// Safari can clear website data that isn't used for a while. Asking for persistent storage lowers that risk.
let persisted = null;
async function askPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return;
    persisted = await navigator.storage.persisted();
    if (!persisted && entries.length) persisted = await navigator.storage.persist();
    const n = $('#persistNote');
    if (n) n.textContent = storageNote();
  } catch (e) { /* not supported: backups still protect you */ }
}
function storageNote() {
  const where = storageKind === 'idb' ? "Your journal is kept in the phone's app database, with room for years of entries. " : '';
  return where + persistNote();
}
function persistNote() {
  if (persisted === true) return 'This phone is keeping your journal as persistent storage.';
  if (persisted === false) return "Safari hasn't marked this journal as persistent yet. Adding the app to your home screen and saving backups keeps it safe.";
  return '';
}

// ---------- Updates ----------
// A home-screen app on iPhone is usually resumed, not restarted, so it can keep showing an old version.
// Each time it opens, ask the server for the latest version number; refresh when nothing is in progress,
// otherwise show a small "New version ready" bar.
const APP_VERSION = window.DV_VERSION || 'dev';
let updateReady = null, checkingUpdate = false;
const idleForReload = () => !voice.want && !draftText().trim() && !editingId && !dayEditing && !loopEditing && !reel && !story && !wrapBox && !wrapQ && !followQ && !sheet && !intentEditing;
async function checkForUpdate(manual) {
  if (location.protocol === 'file:') return;
  if (checkingUpdate) return;
  checkingUpdate = true;
  try {
    const r = await fetch('version.js?t=' + Date.now(), { cache: 'no-store' });
    const m = r.ok && (await r.text()).match(/DV_VERSION\s*=\s*'([^']+)'/);
    if (!m || m[1] === APP_VERSION) { if (manual) toast(`You're on the latest version (${APP_VERSION}).`); return; }
    updateReady = m[1];
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(g => g && g.update()).catch(() => {});
    // Refresh straight away if nothing is in progress, but never twice for the same version.
    if (idleForReload() && sessionStorage.getItem('dv.updating') !== updateReady) { applyUpdate(); return; }
    showUpdateBar();
  } catch (e) { if (manual) toast("Couldn't check for updates. Are you online?"); }
  finally { checkingUpdate = false; }
}
function applyUpdate() {
  try { sessionStorage.setItem('dv.updating', updateReady || ''); } catch (e) { /* private mode */ }
  location.reload();
}
function showUpdateBar() {
  if (document.getElementById('updbar')) return;
  const bar = document.createElement('div');
  bar.id = 'updbar';
  bar.className = 'updbar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>✨ A new version of Daily Voice is ready.</span><button class="btn" id="updNow">Update now</button>';
  document.body.appendChild(bar);
  bar.querySelector('#updNow').addEventListener('click', () => {
    if (draftText().trim()) toast('Your unsaved words are kept.');
    applyUpdate();
  });
}
function updatedToast() {
  let was = null;
  try { was = sessionStorage.getItem('dv.updating'); } catch (e) { /* ignore */ }
  if (was && was === APP_VERSION) { sessionStorage.removeItem('dv.updating'); setTimeout(() => toast(`Updated to the latest version ✨ (${APP_VERSION})`), 300); }
}

// ---------- Start ----------
loadJournal().then(() => {
  applyTagPrefs();
  booted = true;
  lastToday = todayKey();
  lastFinal = isFinal(lastToday);
  viewDate = todayKey();
  setTab('today');
  // Quick capture link (F4): ?new=1 (or #new) opens straight to the text box.
  if (/[?&]new(=|&|$)/.test(location.search) || location.hash === '#new') {
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    quickCapture(true);
  }
  updatedToast();
  setTimeout(checkForUpdate, 1500);
  askPersist();
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
