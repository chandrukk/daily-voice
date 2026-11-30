/* Daily Voice - a personal voice journal.
 * Talk, review the words, save. All data stays in this browser (localStorage).
 * No server, no accounts.
 */
'use strict';

// ---------- Storage ----------
const KEY_ENTRIES = 'dv.entries';
const KEY_META = 'dv.meta';
const KEY_DRAFT = 'dv.draft';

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

// Entry: { id, ts (ISO time), text, editedAt?, tags? (your own tags), mood? (your own mood, -2..2) }
// Tags, mood and "things done" are worked out by insights.js; tags/mood here are only set when you change them.
const I = window.Insights;
// Clean up an entry from storage or a backup file so odd values can't break the app.
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || typeof e.text !== 'string' || !e.text.trim()) return null;
  if (e.id == null || e.id === '' || e.ts == null || e.ts === '') return null;
  const d = new Date(e.ts);
  if (isNaN(d)) return null;
  const out = { id: String(e.id), ts: d.toISOString(), text: e.text };
  if (e.editedAt && !isNaN(new Date(e.editedAt))) out.editedAt = new Date(e.editedAt).toISOString();
  if (Array.isArray(e.tags)) {
    const tags = [...new Set(e.tags.filter(t => I.TAG_NAMES.includes(t)))];
    if (tags.length) out.tags = tags;
  }
  if (Number.isInteger(e.mood) && e.mood >= -2 && e.mood <= 2) out.mood = e.mood;
  return out;
}
function cleanList(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map(cleanEntry).filter(e => e && !seen.has(e.id) && seen.add(e.id));
}
let entries = cleanList(store.get(KEY_ENTRIES, []));
let meta = store.get(KEY_META, {});
const saveEntries = () => store.set(KEY_ENTRIES, entries);
const saveMeta = () => store.set(KEY_META, meta);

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

function streak() {
  const days = new Set(entries.map(entryDay));
  let k = todayKey();
  if (!days.has(k)) k = addDays(k, -1); // today isn't over yet
  let n = 0;
  while (days.has(k)) { n++; k = addDays(k, -1); }
  return n;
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
  if (save) save.disabled = !has;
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
  const text = tidy(ta ? ta.value : draftText());
  if (!text) return;
  const now = new Date();
  // Saving while looking at an earlier day files the entry on that day, at the current time.
  let ts = now;
  if (viewDate !== todayKey()) {
    const d = parseKey(viewDate);
    d.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
    ts = d;
  }
  entries.push({ id: newId(), ts: ts.toISOString(), text });
  if (!saveEntries()) { entries.pop(); return; }
  setDraft('');
  voice.base = '';
  toast('Saved');
  if (persisted === false && entries.length === 1) askPersist();
  renderToday();
}

// ---------- Backup, restore, export ----------
function backupDue() {
  if (entries.length < 3) return false;
  if (!meta.lastBackup) return true;
  return daysBetween(dateKey(new Date(meta.lastBackup)), todayKey()) >= 7;
}

function backupJSON() {
  return JSON.stringify({ app: 'daily-voice', version: 2, exportedAt: new Date().toISOString(), entries,
    pins: meta.pins || {} }, null, 2);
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
let lastDeleted = null;
const filters = { tag: '', mood: '', range: 'all' };
let insightsKind = 'week';
let insightsAnchor = todayKey();
const weekStart = () => (meta.weekStart === 0 ? 0 : 1);

function setTab(tab) {
  if (voice.want && tab !== 'today') stopListening();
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
      <div class="chips">${I.TAG_NAMES.map(t => `<button class="chip tag${a.tags.includes(t) ? ' on' : ''}" data-act="toggleTag" data-id="${esc(e.id)}" data-tag="${t}" aria-pressed="${a.tags.includes(t)}">${t}</button>`).join('')}</div>
      <p class="small muted">Mood</p>
      <div class="chips">${[-2, -1, 0, 1, 2].map(m => `<button class="chip mood ${moodClass(m)}${a.mood === m ? ' on' : ''}" data-act="setMood" data-id="${esc(e.id)}" data-mood="${m}" aria-pressed="${a.mood === m}">${MOOD_EMOJI[m]} ${I.moodLabel(m)}</button>`).join('')}</div>
      <div class="row between">
        <button class="btn link" data-act="resetTags" data-id="${esc(e.id)}" ${a.tagsManual || a.moodManual ? '' : 'disabled'}>Back to automatic</button>
        <button class="btn" data-act="doneTags">Done</button>
      </div>
    </div>` : '';
  return `<div class="entry" data-id="${esc(e.id)}">
    <div class="time">${esc(timeOf(e))}${e.editedAt ? ' <span class="muted small">(edited)</span>' : ''}</div>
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

// ---------- Small charts (plain SVG, no library) ----------
function sparkline(series) {
  if (series.length < 2) return '';
  const w = 120, h = 32, pad = 4;
  const x = (i) => pad + i * (w - 2 * pad) / (series.length - 1);
  const y = (v) => h / 2 - v * (h / 2 - pad) / 2;
  const pts = series.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Mood through the day: ${series.map(v => I.moodLabel(v)).join(', ')}">
    <line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" class="axis"/>
    <polyline points="${pts}" class="line"/>
    ${series.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6" class="dot ${moodClass(v)}"/>`).join('')}
  </svg>`;
}

function fmtTime(iso) { return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }

function dayCardHTML(k, list) {
  const d = I.dayDigest(list, { pins: pinsFor(k) });
  if (!d) return '';
  return `<div class="card daycard" aria-label="Day at a glance">
    <div class="row between"><h2>Day at a glance</h2><span class="source">On-device</span></div>
    <p class="summary">${esc(d.summary)}</p>
    ${d.top3.length ? `<h3 class="sub">Top 3</h3><ol class="top3">${d.top3.map(t => `<li><b>${t.pinned ? '★ ' : ''}${esc(t.text)}</b> <span class="muted small">${esc(t.why)}</span></li>`).join('')}</ol>` : ''}
    <div class="glance">
      <div><span class="k">Entries</span><span class="v">${d.count}</span></div>
      <div><span class="k">Time</span><span class="v small">${esc(fmtTime(d.first))}${d.count > 1 ? ' to ' + esc(fmtTime(d.last)) : ''}</span></div>
      <div><span class="k">Mood</span><span class="v small">${MOOD_EMOJI[Math.round(d.mood.avg)]} ${esc(I.moodLabel(d.mood.avg))}</span></div>
    </div>
    ${sparkline(d.mood.series)}
    <div class="chips">${d.tags.slice(0, 3).map(t => `<span class="chip tag static">${t.tag} · ${t.count}</span>`).join('')}</div>
    ${d.enough ? '' : '<p class="muted small">Add a few more updates for a fuller summary.</p>'}
    <div class="row between">
      <button class="btn secondary" data-act="openReel" data-day="${k}">🎬 Day video</button>
      <button class="btn link" data-act="copyClaude" data-kind="day" data-day="${k}">Copy for Claude</button>
    </div>
  </div>`;
}

function renderToday() {
  const t = todayKey();
  const k = viewDate;
  const list = entriesOn(k);
  $('#title').textContent = 'Daily Voice';
  const draft = voice.want ? joinText(voice.base, voice.final) : draftText();
  const hint = voice.supported && !meta.voiceFail
    ? (k === t ? 'Say what you did, how you feel, or how work went.' : `Saving now adds this entry to ${esc(k === addDays(t, -1) ? 'yesterday' : longDate(k))}.`)
    : (k === t ? 'Tap the mic, then the mic key on your keyboard, and talk.' : `Saving now adds this entry to ${esc(k === addDays(t, -1) ? 'yesterday' : longDate(k))}.`);

  app.innerHTML = `
    ${backupBanner()}
    <div class="card recorder">
      <button class="mic${voice.want ? ' on' : ''}" id="mic" data-act="mic" aria-label="${voice.want ? 'Stop listening' : (keyboardMode() ? 'Talk with the keyboard mic' : 'Start talking')}">${voice.want ? STOP_SVG : MIC_SVG}</button>
      <p class="mic-label" id="micLabel">${voice.want ? 'Listening. Tap to stop.' : (draft ? 'Tap to add more' : 'Tap and talk')}</p>
      <p class="muted small mic-hint">${hint}</p>
      ${voiceNoteHTML()}
      <div class="draft">
        <textarea id="draft" aria-label="Your entry" placeholder="Your words show up here. You can fix them before saving.">${esc(draft)}</textarea>
        <div class="interim small" id="interim"></div>
        <div class="row between">
          <button class="btn link" id="clearDraft" data-act="clearDraft">Clear</button>
          <button class="btn" id="saveEntry" data-act="saveEntry">Save entry</button>
        </div>
      </div>
    </div>

    ${dayCardHTML(k, list)}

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
    </div>`;
  updateDraftButtons();
}

function renderHistory() {
  $('#title').textContent = 'History';
  const totalDays = new Set(entries.map(entryDay)).size;
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(label)}</option>`;

  app.innerHTML = `
    ${backupBanner()}
    <div class="card">
      <div class="stats">
        <div class="stat"><div class="v">${entries.length}</div><div class="k">entries</div></div>
        <div class="stat"><div class="v">${totalDays}</div><div class="k">days journaled</div></div>
        <div class="stat"><div class="v">${streak()}</div><div class="k">day streak</div></div>
      </div>
    </div>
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
      const d = I.dayDigest(entriesOn(k), { pins: pinsFor(k) });
      return `<div class="card daygroup">
        <div class="row between">
          <h3>${esc(longDate(k))} <span class="count">· ${list.length}</span></h3>
          <button class="btn link" data-act="openDay" data-day="${k}">Open</button>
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

function moodChart(p) {
  const w = 320, h = 120, padL = 30, padR = 8, padT = 8, padB = 18;
  const y = (v) => padT + (2 - v) * (h - padT - padB) / 4;
  const labels = [2, 0, -2].map(v => `<text x="${padL - 4}" y="${y(v) + 4}" class="lbl" text-anchor="end">${MOOD_EMOJI[v]}</text>`).join('');
  const grid = [2, 1, 0, -1, -2].map(v => `<line x1="${padL}" x2="${w - padR}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'axis' : 'grid'}"/>`).join('');
  if (p.kind === 'year') {
    const bw = (w - padL - padR) / 12;
    const bars = p.byMonth.map((m, i) => {
      const x = padL + i * bw;
      const name = new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'narrow' });
      if (m.mood == null) return `<text x="${x + bw / 2}" y="${h - 4}" class="lbl" text-anchor="middle">${name}</text>`;
      const y0 = y(0), y1 = y(m.mood);
      return `<rect x="${x + 3}" y="${Math.min(y0, y1)}" width="${bw - 6}" height="${Math.max(2, Math.abs(y1 - y0))}" rx="2" class="bar ${moodClass(m.mood)}"><title>${esc(I.moodLabel(m.mood))}, ${m.days} days</title></rect>
        <text x="${x + bw / 2}" y="${h - 4}" class="lbl" text-anchor="middle">${name}</text>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average mood by month">${grid}${labels}${bars}</svg>`;
  }
  const days = [];
  for (let k = p.start; k <= p.end; k = addDays(k, 1)) days.push(k);
  const x = (i) => padL + (days.length === 1 ? 0 : i * (w - padL - padR) / (days.length - 1));
  const pts = days.map((k, i) => p.moodByDay[k] === undefined ? null : [x(i), y(p.moodByDay[k]), p.moodByDay[k]]).filter(Boolean);
  const roll = days.map((k, i) => p.rolling[k] === undefined ? null : `${x(i).toFixed(1)},${y(p.rolling[k]).toFixed(1)}`).filter(Boolean);
  const ticks = days.map((k, i) => {
    const d = I.parseKey(k);
    const show = p.kind === 'week' || d.getDate() === 1 || d.getDate() % 7 === 1;
    return show ? `<text x="${x(i)}" y="${h - 4}" class="lbl" text-anchor="middle">${p.kind === 'week' ? d.toLocaleDateString(undefined, { weekday: 'narrow' }) : d.getDate()}</text>` : '';
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Mood by day${p.kind === 'month' ? ', with 7-day average' : ''}">
    ${grid}${labels}${ticks}
    ${p.kind === 'month' && roll.length > 1 ? `<polyline points="${roll.join(' ')}" class="roll"/>` : ''}
    ${pts.length > 1 ? `<polyline points="${pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}" class="line"/>` : ''}
    ${pts.map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3.2" class="dot ${moodClass(q[2])}"/>`).join('')}
  </svg>`;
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

function renderInsights() {
  $('#title').textContent = 'Insights';
  const p = I.periodDigest(entries, insightsKind, insightsAnchor, { weekStart: weekStart(), pins: meta.pins || {} });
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
        <div class="row end"><button class="btn link" data-act="copyClaude" data-kind="${insightsKind}" data-day="${p.start}">Copy for Claude</button></div>`
      : `<p class="muted center empty">No entries in this ${insightsKind}${atEnd ? ' yet. Talk to Daily Voice a few times and come back.' : '.'}</p>`}
    </div>
    ${p.days.length ? `
    <div class="card"><h2>Mood</h2>${moodChart(p)}
      ${p.kind === 'month' ? '<p class="muted small">Dots are days; the soft line is the 7-day average.</p>' : ''}</div>
    ${p.topItems.length ? `<div class="card"><h2>Top things</h2><ol class="top3">${p.topItems.map(t => `<li><b>${esc(t.text)}</b>${t.n > 1 ? ` <span class="muted small">${t.n} times</span>` : ''}</li>`).join('')}</ol></div>` : ''}
    <div class="card"><h2>What you talked about</h2>${tagBars(p)}</div>
    <div class="card"><h2>Habits</h2>${habitsHTML(p) || '<p class="muted small">Nothing regular yet.</p>'}</div>
    ${p.kind !== 'year' ? `<div class="card"><h2>When you journal</h2>${heatHTML(p)}</div>` : `
    <div class="card"><h2>Month by month</h2><ul class="habits">${p.byMonth.filter(m => m.days).map(m => `<li><b>${new Date(2000, m.month, 1).toLocaleDateString(undefined, { month: 'long' })}</b> ${m.days} days, mood ${esc(I.moodLabel(m.mood))}${m.top ? `, mostly ${esc(m.top.tag.toLowerCase())}` : ''}</li>`).join('')}</ul></div>`}
    ` : ''}`;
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
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
    </div>

    <div class="card">
      <h2>Insights</h2>
      <p class="muted small">Tags, mood and summaries are worked out on this phone from what you say. Nothing is sent anywhere.</p>
      <div class="row">
        <span>Weeks start on</span>
        <div class="segs inline" role="group" aria-label="Week starts on">
          <button class="seg${weekStart() === 1 ? ' on' : ''}" data-act="setWeekStart" data-v="1" aria-pressed="${weekStart() === 1}">Monday</button>
          <button class="seg${weekStart() === 0 ? ' on' : ''}" data-act="setWeekStart" data-v="0" aria-pressed="${weekStart() === 0}">Sunday</button>
        </div>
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
    <p class="muted small center">Daily Voice v2</p>`;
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
    case 'prevDay':
      viewDate = addDays(viewDate, -1); editingId = null; renderToday();
      break;
    case 'nextDay':
      if (viewDate < todayKey()) { viewDate = addDays(viewDate, 1); editingId = null; renderToday(); }
      break;
    case 'goToday':
      viewDate = todayKey(); renderToday();
      break;
    case 'openDay':
      viewDate = b.dataset.day; setTab('today');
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
        if (text !== e.text) { e.text = text; e.editedAt = new Date().toISOString(); saveEntries(); toast('Updated'); }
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
      saveMeta(); render();
      break;
    }
    case 'openReel':
      openReel(b.dataset.day);
      break;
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
      delete meta.pins;
      saveMeta();
      saveEntries();
      setDraft('');
      confirmWipe = false;
      toast('All entries deleted');
      renderSettings();
      break;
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
  else if (ev.target.id === 'fTag') { filters.tag = ev.target.value; renderHistoryResults(); }
  else if (ev.target.id === 'fMood') { filters.mood = ev.target.value; renderHistoryResults(); }
  else if (ev.target.id === 'fRange') { filters.range = ev.target.value; renderHistoryResults(); }
});

// Stop the mic if the app goes to the background. When it comes back on a new day,
// move from the old "today" to the real today so entries don't land on yesterday.
let lastToday = todayKey();
function checkNewDay() {
  const t = todayKey();
  if (t === lastToday) return;
  if (viewDate === lastToday) viewDate = t;
  lastToday = t;
  if (!editingId && !voice.want) render();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (voice.want) stopListening(); }
  else checkNewDay();
});
window.addEventListener('pageshow', checkNewDay);
setInterval(checkNewDay, 60000);

// ---------- Day video ----------
let reel = null;
function openReel(day) {
  const plan = window.Reel.plan(entries, day, I);
  if (voice.want) stopListening();
  const box = document.createElement('div');
  box.className = 'reel-overlay';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Day video');
  box.innerHTML = `<div class="reel-box">
      <canvas id="reelCanvas" aria-label="Animated stick-figure video of your day"></canvas>
      <div class="reel-bar"><span id="reelFill"></span></div>
      <p class="small reel-status" id="reelStatus" role="status">${plan.beats.length
        ? `${plan.beats.length} scene${plan.beats.length === 1 ? '' : 's'} from your day, with sound. Tap Play.`
        : 'Nothing to animate yet. Say what you did today, like "took the kid to the bus stop".'}</p>
      <div class="row between">
        <button class="btn link" data-act="reelClose">Close</button>
        <div class="row">
          <button class="btn secondary" data-act="reelPlay" ${plan.beats.length ? '' : 'disabled'}>▶ Play</button>
          <button class="btn" data-act="reelSave" ${plan.beats.length && window.Reel.canRecord() ? '' : 'disabled'}>Save video</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(box);
  reel = { box, plan, player: window.Reel.player($('#reelCanvas', box), plan), busy: false };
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
  r.box.querySelectorAll('[data-act="reelPlay"],[data-act="reelSave"],[data-act="reelShare"]').forEach(x => { x.disabled = true; });
  const status = $('#reelStatus', r.box), fill = $('#reelFill', r.box);
  status.textContent = record ? 'Recording your video. Keep this screen open for about 30 seconds.' : 'Playing…';
  const res = await r.player.play({ record, onProgress: (q) => { fill.style.width = (q * 100).toFixed(1) + '%'; } });
  if (reel !== r) return; // closed meanwhile
  r.busy = false;
  r.box.querySelectorAll('[data-act="reelPlay"],[data-act="reelSave"],[data-act="reelShare"]').forEach(x => { x.disabled = false; });
  if (record) { const sb = r.box.querySelector('[data-act="reelShare"]'); if (sb) { sb.dataset.act = 'reelSave'; sb.textContent = 'Save video'; } }
  if (res.error) { status.textContent = res.error; return; }
  if (!record) { status.textContent = 'Want to keep it? Tap Save video.'; return; }
  if (!res.blob || !res.blob.size) { status.textContent = "The recording came out empty. Try again."; return; }
  const ext = res.type.includes('mp4') ? 'mp4' : 'webm';
  r.file = new File([res.blob], `daily-voice-${r.plan.day}.${ext}`, { type: res.type });
  // iPhone only opens the share sheet straight after a tap, so the recording ends with a button to tap.
  if (navigator.canShare && navigator.canShare({ files: [r.file] })) {
    status.textContent = 'Your video is ready. Tap Save to Photos, then Save Video.';
    const btn = r.box.querySelector('[data-act="reelSave"]');
    btn.dataset.act = 'reelShare';
    btn.textContent = 'Save to Photos';
    return;
  }
  downloadFile(r.file);
  status.textContent = 'Video downloaded.';
}
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function reelShare() {
  if (!reel || !reel.file) return;
  try {
    await navigator.share({ files: [reel.file], title: 'My day' });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    downloadFile(reel.file);
  }
}
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeReel(); });

// ---------- Copy for Claude ----------
async function copyForClaude(kind, day) {
  const text = I.claudePrompt(kind, entries, day, { weekStart: weekStart(), pins: meta.pins || {} });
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
  if (persisted === true) return 'This phone is keeping your journal as persistent storage.';
  if (persisted === false) return "Safari hasn't marked this journal as persistent yet. Adding the app to your home screen and saving backups keeps it safe.";
  return '';
}

// ---------- Start ----------
setTab('today');
askPersist();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
