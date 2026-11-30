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

// Entry: { id, ts (ISO time), text, editedAt? }
// Clean up an entry from storage or a backup file so odd values can't break the app.
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || typeof e.text !== 'string' || !e.text.trim()) return null;
  if (e.id == null || e.id === '' || e.ts == null || e.ts === '') return null;
  const d = new Date(e.ts);
  if (isNaN(d)) return null;
  const out = { id: String(e.id), ts: d.toISOString(), text: e.text };
  if (e.editedAt && !isNaN(new Date(e.editedAt))) out.editedAt = new Date(e.editedAt).toISOString();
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

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2600);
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
  renderToday();
}

// ---------- Backup, restore, export ----------
function backupDue() {
  if (entries.length < 3) return false;
  if (!meta.lastBackup) return true;
  return daysBetween(dateKey(new Date(meta.lastBackup)), todayKey()) >= 7;
}

function backupJSON() {
  return JSON.stringify({ app: 'daily-voice', version: 1, exportedAt: new Date().toISOString(), entries }, null, 2);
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
  const rows = [['date', 'time', 'weekday', 'hour', 'words', 'text', 'id']];
  [...entries].sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => {
    const d = new Date(e.ts);
    rows.push([
      dateKey(d),
      d.toTimeString().slice(0, 5),
      d.toLocaleDateString('en-US', { weekday: 'short' }),
      d.getHours(),
      wordCount(e.text),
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

function setTab(tab) {
  if (voice.want && tab !== 'today') stopListening();
  currentTab = tab;
  editingId = null;
  confirmDeleteId = null;
  confirmWipe = false;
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
  else renderSettings();
}

function backupBanner() {
  if (!backupDue()) return '';
  const ago = meta.lastBackup ? ` (last one ${daysBetween(dateKey(new Date(meta.lastBackup)), todayKey())} days ago)` : '';
  return `<div class="banner warn row between"><span>Your journal lives only on this phone. Save a backup so you can't lose it${ago}.</span>
    <button class="btn" data-act="backup">Save backup</button></div>`;
}

function entryHTML(e, highlight) {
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
  const confirming = confirmDeleteId === e.id;
  return `<div class="entry" data-id="${esc(e.id)}">
    <div class="time">${esc(timeOf(e))}${e.editedAt ? ' <span class="muted small">(edited)</span>' : ''}</div>
    <p class="text">${body}</p>
    <div class="actions">
      ${confirming
        ? `<span class="muted small" style="align-self:center">Delete this entry?</span>
           <button class="btn link" data-act="cancelDelete">Keep</button>
           <button class="btn danger" data-act="doDelete" data-id="${esc(e.id)}">Delete</button>`
        : `<button class="btn link" data-act="edit" data-id="${esc(e.id)}">Edit</button>
           <button class="btn link" data-act="askDelete" data-id="${esc(e.id)}">Delete</button>`}
    </div></div>`;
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
      <p class="muted small" id="matchCount" role="status"></p>
    </div>
    <div id="results"></div>`;
  renderHistoryResults();
}

function renderHistoryResults() {
  const box = $('#results');
  if (!box) return;
  const q = searchQuery.trim().toLowerCase();
  const matches = q ? entries.filter(e => e.text.toLowerCase().includes(q)) : entries;
  const byDay = {};
  matches.forEach(e => { (byDay[entryDay(e)] = byDay[entryDay(e)] || []).push(e); });
  const days = Object.keys(byDay).sort().reverse();
  const count = $('#matchCount');
  count.textContent = q ? `${matches.length} match${matches.length === 1 ? '' : 'es'} for "${searchQuery.trim()}"` : '';
  count.hidden = !q;
  box.innerHTML = `${days.length ? days.map(k => {
      const list = byDay[k].sort((a, b) => b.ts.localeCompare(a.ts));
      return `<div class="card daygroup">
        <div class="row between">
          <h3>${esc(longDate(k))} <span class="count">· ${list.length}</span></h3>
          <button class="btn link" data-act="openDay" data-day="${k}">Open</button>
        </div>
        ${list.map(e => entryHTML(e, q)).join('')}
      </div>`;
    }).join('') : `<div class="card"><p class="muted center">${q ? 'No entries match that.' : 'Your saved entries will show up here.'}</p></div>`}`;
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
        CSV is for Excel or Python analysis.</p>
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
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
    <p class="muted small center">Daily Voice v1</p>`;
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
      entries = entries.filter(e => e.id !== id);
      saveEntries();
      confirmDeleteId = null;
      toast('Deleted');
      render();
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

// ---------- Start ----------
setTab('today');

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
