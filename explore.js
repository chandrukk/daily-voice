/* Daily Voice explore engine: Ask your journal (K8), People (K7) and Theme threads (K10).
 * Everything is worked out on the phone from your own words.
 * Pure functions only: no storage, no DOM, no network.
 * Runs in the browser (window.Explore) and in Node for tests (module.exports).
 */
(function (root) {
  'use strict';
  const I = (typeof module !== 'undefined' && module.exports) ? require('./insights.js') : root.Insights;
  const { analyze, parseKey, addDays, dateKey, itemKey, moodLabel, words, stem, clauses, capFirst, isDup, trimTail, ROUTINE,
    THEMES, KID_RE, MONTHS, WEEKDAYS, dayOf } = I;

  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const avg = (a) => a.reduce((t, v) => t + v, 0) / a.length;
  const fmtDay = (k) => parseKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const fmtMonth = (k) => parseKey(k).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  function listJoin(a) {
    if (a.length <= 1) return a.join('');
    return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  }
  function ago(k, today) {
    const n = Math.round((parseKey(today) - parseKey(k)) / 864e5);
    return n === 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `${Math.round(n / 30)} months ago`;
  }
  // Mood of each day you journaled.
  function dayMoods(list) {
    const by = {};
    list.forEach(e => { (by[dayOf(e)] = by[dayOf(e)] || []).push(analyze(e).mood); });
    const out = {};
    Object.keys(by).forEach(k => { out[k] = avg(by[k]); });
    return out;
  }
  // The sentence that holds a match, kept short.
  function snippet(text, test) {
    const sentences = String(text).replace(/[’]/g, "'").split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
    let s = sentences.find(x => test(x)) || sentences[0] || String(text);
    if (s.length > 150) s = s.slice(0, 147).replace(/\s+\S*$/, '') + '…';
    return s;
  }

  // ---------- Ask your journal (K8) ----------
  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, few: 3, couple: 2 };
  const MON_RE = '(' + MONTHS.map(m => m === 'september' ? 'sept(?:ember)?|sep' : m.length > 3 ? m.slice(0, 3) + '(?:' + m.slice(3) + ')?' : m).join('|') + ')';
  const monthOf = (w) => MONTHS.findIndex(m => w.startsWith(m.slice(0, 3)));
  // Finds a time window in the question. Returns { start, end, label, cut } or null; cut is the matched text.
  function findPeriod(q, today, weekStart) {
    const t = today, d = parseKey(t);
    const wkStart = (k) => { const x = parseKey(k); const diff = (x.getDay() - (weekStart === 0 ? 0 : 1) + 7) % 7; return addDays(k, -diff); };
    const monthRange = (y, m) => ({ start: dateKey(new Date(y, m, 1)), end: dateKey(new Date(y, m + 1, 0)) });
    const lastWeekday = (wd, skipToday) => { for (let i = skipToday ? 1 : 0; i < 8; i++) { const k = addDays(t, -i); if (parseKey(k).getDay() === wd) return k; } return t; };
    const rules = [
      [/\b(?:in |over |during )?(?:the )?(?:last|past) (\d+|one|two|three|four|five|six|seven|eight|nine|ten|few|couple(?: of)?) (days?|weeks?|months?)\b/, (m) => {
        const n = parseInt(m[1], 10) || NUMW[m[1].split(' ')[0]] || 1;
        const days = /^d/.test(m[2]) ? n : /^w/.test(m[2]) ? n * 7 : n * 30;
        return { start: addDays(t, -(days - 1)), end: t, label: `in the last ${n} ${m[2].replace(/s$/, '')}${n === 1 ? '' : 's'}` };
      }],
      [/\b(?:today|this morning|this afternoon|this evening|tonight)\b/, () => ({ start: t, end: t, label: 'today' })],
      [/\byesterday\b/, () => { const y = addDays(t, -1); return { start: y, end: y, label: 'yesterday' }; }],
      [/\b(?:over |on )?(?:the )?last weekend\b/, () => { const sat = lastWeekday(6, true); const s = parseKey(t).getDay() === 0 ? addDays(sat, -7) : sat; return { start: s, end: addDays(s, 1), label: 'last weekend' }; }],
      [/\b(?:over |on )?(?:this|the) weekend\b/, () => { const sat = lastWeekday(6, false); return { start: sat, end: addDays(sat, 1) > t ? t : addDays(sat, 1), label: 'this weekend' }; }],
      [/\b(?:in |during )?(?:the )?past week\b/, () => ({ start: addDays(t, -6), end: t, label: 'in the past week' })],
      [/\b(?:in |during )?last week\b/, () => { const s = addDays(wkStart(t), -7); return { start: s, end: addDays(s, 6), label: 'last week' }; }],
      [/\bmy day\b/, () => ({ start: t, end: t, label: 'today' })],
      [/\b(?:in |during )?(?:this|my) week\b/, () => ({ start: wkStart(t), end: t, label: 'this week' })],
      [/\b(?:in |during )?last month\b/, () => Object.assign(monthRange(d.getFullYear(), d.getMonth() - 1), { label: 'last month' })],
      [/\b(?:in |during )?(?:this|my) month\b/, () => ({ start: dateKey(new Date(d.getFullYear(), d.getMonth(), 1)), end: t, label: 'this month' })],
      [/\b(?:in |during )?last year\b/, () => ({ start: `${d.getFullYear() - 1}-01-01`, end: `${d.getFullYear() - 1}-12-31`, label: 'last year' })],
      [/\b(?:in |during )?(?:this|my) year\b/, () => ({ start: `${d.getFullYear()}-01-01`, end: t, label: 'this year' })],
      [/\b(?:ever|all time)\b/, () => null],
      [new RegExp('\\bsince ' + MON_RE + '\\b'), (m) => {
        const mo = monthOf(m[1]); const y = mo > d.getMonth() ? d.getFullYear() - 1 : d.getFullYear();
        return { start: dateKey(new Date(y, mo, 1)), end: t, label: `since ${MONTHS[mo].charAt(0).toUpperCase() + MONTHS[mo].slice(1)}` };
      }],
      [new RegExp('\\b(?:on )?' + MON_RE + ' (\\d{1,2})(?:st|nd|rd|th)?\\b'), (m) => {
        const mo = monthOf(m[1]); const day = +m[2];
        let y = d.getFullYear(); if (dateKey(new Date(y, mo, day)) > t) y--;
        const k = dateKey(new Date(y, mo, day));
        return { start: k, end: k, label: `on ${fmtDay(k)}` };
      }],
      [new RegExp('\\b(?:in |during |for )?' + MON_RE + '(?: (\\d{4}))?\\b'), (m) => {
        const mo = monthOf(m[1]);
        const y = m[2] ? +m[2] : mo > d.getMonth() ? d.getFullYear() - 1 : d.getFullYear();
        const r = monthRange(y, mo);
        if (r.end > t) r.end = t;
        return Object.assign(r, { label: `in ${MONTHS[mo].charAt(0).toUpperCase() + MONTHS[mo].slice(1)}${y !== d.getFullYear() ? ' ' + y : ''}` });
      }],
      [/\b(?:on )?the (\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
        let k = dateKey(new Date(d.getFullYear(), d.getMonth(), +m[1]));
        if (k > t) k = dateKey(new Date(d.getFullYear(), d.getMonth() - 1, +m[1]));
        return { start: k, end: k, label: `on ${fmtDay(k)}` };
      }],
      [new RegExp('\\b(?:on |last )?(' + WEEKDAYS.join('|') + ')\\b'), (m, q2) => {
        const k = lastWeekday(WEEKDAYS.indexOf(m[1]), /\blast /.test(m[0]) || false);
        return { start: k, end: k, label: `on ${fmtDay(k)}` };
      }]
    ];
    for (const [re, fn] of rules) {
      const m = q.match(re);
      if (!m) continue;
      // "may" is also a plain word ("I may have"); only treat it as the month after in/during/since/on.
      if (/^may$/.test((m[1] || '').trim()) && !/\b(in|during|since|on|for) may\b/.test(q)) continue;
      const r = fn(m, q);
      return { period: r, cut: m[0] };
    }
    return { period: null, cut: '' };
  }

  // Words that carry no meaning for a search.
  const QSTOP = new Set(('i we me my our us you the a an to of on in at for with and or about from by into it its that this these those there ' +
    'is was were be been being am are do did does done doing have has had having get got go went going gone make made take took ' +
    'when what which who whom how often many much times time last first ever day days ago since any anything something some ' +
    'talk talked talking mention mentioned say said tell told show find search entries entry journal note notes about ' +
    'did dont didn t s really just also again still yet so up out over can could would should will shall may might than then ' +
    'see saw seen week month year today yesterday').split(/\s+/));
  // A few words that mean the same thing in a journal.
  const SYN = {
    kid: ['kid', 'kids', 'children', 'child', 'kiddo', 'son', 'daughter'], children: ['kid', 'children', 'child'],
    mom: ['mom', 'mum', 'mother', 'amma'], mother: ['mom', 'mum', 'mother'], dad: ['dad', 'father', 'appa'], father: ['dad', 'father'],
    gym: ['gym', 'workout'], workout: ['workout', 'gym', 'exercise'], exercise: ['exercise', 'workout', 'gym', 'walk', 'run', 'yoga', 'jog'],
    run: ['run', 'ran', 'jog'], walk: ['walk', 'walked'], doctor: ['doctor', 'dr', 'clinic'], sad: ['sad', 'down', 'low'],
    stressed: ['stress', 'stressed', 'stressful', 'anxious'], stress: ['stress', 'stressed', 'stressful', 'anxious'],
    happy: ['happy', 'great', 'good', 'joy'], friend: ['friend', 'friends'], movie: ['movie', 'film', 'netflix'],
    shopping: ['shop', 'shopping', 'groceries', 'grocery', 'store'], groceries: ['groceries', 'grocery', 'shopping']
  };
  function termsOf(topic) {
    const ws = words(topic).filter(w => w.length > 1 && !QSTOP.has(w));
    return [...new Set(ws)].map(w => ({ word: w, alts: [...new Set((SYN[w] || SYN[stem(w)] || [w]).concat(w).map(stem))] }));
  }
  function entryStems(e) { return new Set(words(e.text).map(stem)); }
  function hits(stems, term) { return term.alts.some(a => stems.has(a) || (a.length >= 5 && [...stems].some(s => s.startsWith(a)))); }
  function matchEntries(list, terms) {
    if (!terms.length) return { list: list.slice(), loose: false };
    const scored = list.map(e => { const st = entryStems(e); return { e, n: terms.filter(t => hits(st, t)).length }; });
    const all = scored.filter(x => x.n === terms.length).map(x => x.e);
    if (all.length || terms.length < 2) return { list: all, loose: false };
    const need = Math.ceil(terms.length / 2);
    return { list: scored.filter(x => x.n >= need).sort((a, b) => b.n - a.n).map(x => x.e), loose: true };
  }
  function rowsFor(list, terms, max) {
    const test = (s) => { const st = new Set(words(s).map(stem)); return !terms.length || terms.some(t => hits(st, t)); };
    return list.slice().sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, max || 8)
      .map(e => ({ id: e.id, day: dayOf(e), text: snippet(e.text, test) }));
  }

  const INTENTS = [
    ['loops', /\b(open loops?|to-?dos?|what(?: is|'s| are) (?:still )?(?:open|left|pending)|on my (?:list|plate)|still need to do)\b/],
    ['best', /\b(best|happiest|greatest|nicest) days?\b/],
    ['worst', /\b(worst|toughest|hardest|saddest|lowest|roughest) days?\b/],
    ['first', /\b(?:when (?:did|was|were|have) (?:i|we) first|first time (?:that )?(?:i|we)?|when did (?:i|we) start(?:ed)?)\s*(.*)$/],
    ['last', /\b(?:when (?:did|was|were|have) (?:i|we) last|when was the last time (?:that )?(?:i|we)?|last time (?:that )?(?:i|we)|when did (?:i|we)|when was (?:i|my|the)?)\s*(.*)$/],
    ['count', /\bhow (?:often|many times|many days|frequently|much)\s*(?:did|have|do|was|were|am)?\s*(?:i|we)?\s*(.*)$/],
    ['mood', /(?:\bmy mood\b|\bhow (?:was|were|is|am|has been|have been|did|have)(?: (?:i|my|we))?(?: (?:mood|feel|feeling|felt|doing|been|day|days|week|month|year|weekend|life))?\s*$)/],
    ['did', /\b(?:what (?:did|have) (?:i|we) (?:do|did|done|get done|been up to|work on|achieve|accomplish)|what (?:was|were) (?:i|we) (?:up to|doing)|what happened|what got done)\b/]
  ];
  const FIND_LEAD = /^(?:(?:can you |please )?(?:show me|find|search(?: for)?|look for|list)\s+)?(?:(?:all |every |my )?(?:entries|notes|times|days|updates|anything|everything|mentions)\s+(?:about|with|of|on|mentioning|where i)\s+)?(?:did i (?:ever )?(?:talk about|mention|say)\s+)?/;

  // Answers a plain question from your entries. opts: { today, weekStart, openLoops: [{text, day}] }
  function ask(question, allEntries, opts) {
    opts = opts || {};
    const today = opts.today || dateKey(new Date());
    let q = String(question || '').toLowerCase().replace(/[’]/g, "'").replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) return null;
    const found = findPeriod(q, today, opts.weekStart);
    let period = found.period;
    if (found.cut) q = q.replace(found.cut, ' ').replace(/\s+/g, ' ').trim();
    let kind = 'find', topic = q;
    for (const [k, re] of INTENTS) {
      const m = q.match(re);
      if (m) { kind = k; topic = (m[1] || '').trim(); break; }
    }
    if (kind === 'find') topic = q.replace(FIND_LEAD, '');
    const all = allEntries.filter(e => dayOf(e) <= today);
    const inP = (e) => !period || (dayOf(e) >= period.start && dayOf(e) <= period.end);
    const pool = all.filter(inP);
    const when = period ? period.label : '';
    const out = { kind, period, question: String(question).trim(), terms: [], answer: '', rows: [] };

    if (kind === 'loops') {
      const loops = (opts.openLoops || []).filter(l => !period || (l.day >= period.start && l.day <= period.end));
      out.answer = loops.length ? `${loops.length} thing${loops.length === 1 ? '' : 's'} still open.` : 'Nothing open right now. 🎉';
      out.rows = loops.slice(0, 10).map(l => ({ day: l.day, text: l.text }));
      return out;
    }
    if (kind === 'did') {
      if (!period) period = out.period = { start: addDays(today, -6), end: today, label: 'in the last 7 days' };
      const list = all.filter(e => dayOf(e) >= period.start && dayOf(e) <= period.end);
      const days = new Set(list.map(dayOf));
      if (!list.length) { out.answer = `Nothing in your journal ${period.label}.`; return out; }
      const counts = new Map();
      list.forEach(e => analyze(e).items.forEach(it => {
        if (ROUTINE.test(it)) return;
        const k = itemKey(it); const c = counts.get(k) || { text: it, days: new Set(), last: '' };
        c.days.add(dayOf(e)); if (dayOf(e) > c.last) c.last = dayOf(e); counts.set(k, c);
      }));
      const seen = new Set();
      const items = [...counts.entries()].sort((a, b) => b[1].days.size - a[1].days.size || b[1].last.localeCompare(a[1].last))
        .filter(([k]) => { if (isDup(k, seen)) return false; seen.add(k); return true; }).map(([, c]) => c);
      const themes = I.lifeThemes(list, 3);
      out.answer = period.start === period.end
        ? `${capFirst(period.label)}${themes.length ? `, mostly ${listJoin(themes.map(t => lower(t.name)))}` : ''}.`
        : `You journaled ${days.size} day${days.size === 1 ? '' : 's'} ${period.label}.` +
          (themes.length ? ` Most of your time went to ${listJoin(themes.map(t => lower(t.name)))}.` : '');
      out.rows = items.slice(0, 10).map(c => ({ day: c.last, text: c.text + (c.days.size > 1 ? ` (${c.days.size} days)` : '') }));
      return out;
    }
    if (kind === 'mood' || kind === 'best' || kind === 'worst') {
      if (!period) period = out.period = kind === 'mood'
        ? { start: dateKey(new Date(parseKey(today).getFullYear(), parseKey(today).getMonth(), 1)), end: today, label: 'this month' }
        : { start: `${parseKey(today).getFullYear()}-01-01`, end: today, label: 'this year' };
      const list = all.filter(e => dayOf(e) >= period.start && dayOf(e) <= period.end);
      const dm = dayMoods(list);
      const ks = Object.keys(dm).sort();
      if (!ks.length) { out.answer = `Nothing in your journal ${period.label}.`; return out; }
      const gist = (k) => { const dd = I.dayDigest(list.filter(e => dayOf(e) === k)); return dd.top3.length ? dd.top3.map(x => x.text).join(', ') : dd.summary; };
      const byMood = ks.slice().sort((a, b) => dm[b] - dm[a] || b.localeCompare(a));
      if (kind === 'mood') {
        const counts = {};
        ks.forEach(k => { const l = moodLabel(dm[k]); counts[l] = (counts[l] || 0) + 1; });
        const parts = ['Great', 'Good', 'Okay', 'Low', 'Rough'].filter(l => counts[l]).map(l => `${counts[l]} ${l.toLowerCase()} day${counts[l] === 1 ? '' : 's'}`);
        out.answer = `Mostly ${moodLabel(avg(ks.map(k => dm[k]))).toLowerCase()} ${period.label}: ${listJoin(parts)}.`;
        out.rows = [byMood[0], byMood[byMood.length - 1]].filter((k, i, a) => a.indexOf(k) === i)
          .map((k, i) => ({ day: k, text: `${i === 0 ? 'Best' : 'Toughest'}: ${gist(k)}` }));
      } else {
        const pick = kind === 'best' ? byMood.slice(0, 3) : byMood.slice().reverse().slice(0, 3);
        out.answer = `Your ${kind === 'best' ? 'best' : 'toughest'} day ${period.label} was ${fmtDay(pick[0])} (${moodLabel(dm[pick[0]]).toLowerCase()}).`;
        out.rows = pick.map(k => ({ day: k, text: `${moodLabel(dm[k])}: ${gist(k)}` }));
      }
      return out;
    }

    const terms = termsOf(topic);
    out.terms = terms.map(t => t.word);
    if (!terms.length && kind !== 'count') {
      out.answer = 'Try naming a thing, like “When did I last go to the gym?”';
      return out;
    }
    const m = matchEntries(pool, terms);
    const list = m.list;
    const what = terms.length ? `“${terms.map(t => t.word).join(' ')}”` : '';
    const loose = m.loose ? ' (closest matches)' : '';
    if (!list.length) {
      out.answer = `Nothing about ${what} ${when || 'in your journal'}.`.replace(/\s+\./, '.');
      return out;
    }
    const days = [...new Set(list.map(dayOf))].sort();
    if (kind === 'last' || kind === 'first') {
      const k = kind === 'last' ? days[days.length - 1] : days[0];
      out.answer = `${kind === 'last' ? 'Last' : 'First'} on ${fmtDay(k)} (${ago(k, today)})${loose}.` +
        (days.length > 1 ? ` It came up on ${days.length} days in all${when ? ' ' + when : ''}.` : '');
      out.rows = kind === 'last' ? rowsFor(list, terms, 6) : rowsFor(list, terms, 1000).slice(-6).reverse();
      return out;
    }
    if (kind === 'count') {
      const logged = new Set(pool.map(dayOf)).size;
      out.answer = terms.length
        ? `On ${days.length} day${days.length === 1 ? '' : 's'} ${when || 'so far'}${loose} (${list.length} update${list.length === 1 ? '' : 's'}), out of ${logged} day${logged === 1 ? '' : 's'} you journaled.`
        : `You journaled on ${days.length} day${days.length === 1 ? '' : 's'} ${when || 'so far'}, ${list.length} update${list.length === 1 ? '' : 's'} in all.`;
      out.rows = rowsFor(list, terms, 8);
      return out;
    }
    out.answer = `Found in ${list.length} update${list.length === 1 ? '' : 's'} on ${days.length} day${days.length === 1 ? '' : 's'}${when ? ' ' + when : ''}${loose}. Latest: ${fmtDay(days[days.length - 1])}.`;
    out.rows = rowsFor(list, terms, 10);
    return out;
  }

  // ---------- People (K7) ----------
  // People you mention. Names you say (Ravi, Priya) and the people in your life (my wife, the kids, Mom).
  const RELATIONS = [
    { rel: 'kids', name: 'The kids', re: /\b(kids|children|kiddos|the little ones)\b/i },
    { rel: 'wife', name: 'My wife', re: /\b(wife|wifey)\b/i },
    { rel: 'husband', name: 'My husband', re: /\bhusband\b/i },
    { rel: 'son', name: 'My son', re: /\b(my|our) son\b/i },
    { rel: 'daughter', name: 'My daughter', re: /\b(my|our) daughter\b/i },
    { rel: 'younger', name: 'The younger one', re: /\b(younger (kid|one|son|daughter|boy|girl))\b/i },
    { rel: 'older', name: 'The older one', re: /\b((older|elder) (kid|one|son|daughter|boy|girl))\b/i },
    { rel: 'mom', name: 'Mom', re: /\b(mom|mum|mother|amma|mommy)\b/i },
    { rel: 'dad', name: 'Dad', re: /\b(dad|father|appa|daddy)\b/i },
    { rel: 'parents', name: 'My parents', re: /\bparents\b/i },
    { rel: 'brother', name: 'My brother', re: /\bbrother\b/i },
    { rel: 'sister', name: 'My sister', re: /\bsister\b/i },
    { rel: 'inlaws', name: 'The in-laws', re: /\bin-?laws?\b/i },
    { rel: 'boss', name: 'My boss', re: /\b(boss|manager)\b/i },
    { rel: 'team', name: 'My team', re: /\bmy team\b/i },
    { rel: 'friends', name: 'Friends', re: /\bfriends?\b/i }
  ];
  const NOT_NAMES = new Set(('I Im Ive Ill Id OK Okay Ok God Lord Christmas Diwali Thanksgiving Halloween Easter Eid Pongal Holi Navratri ' +
    'Costco Target Amazon Walmart Netflix Jira Slack Teams Zoom Google Excel Word Outlook PowerPoint iPhone Apple Uber Lyft Starbucks ' +
    'YouTube Instagram Facebook WhatsApp LinkedIn English Hindi Tamil Telugu Kannada Indian American Mr Mrs Ms Dr TV PM AM USA US UK ' +
    'Kindle Spotify Chrome Claude ChatGPT AI Daily Voice Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February ' +
    'March April May June July August September October November December Mom Dad Mum Amma Appa The A An And But So Then Today Tomorrow ' +
    'Yesterday Also Just Still Yes No Oh Hey Wow Thanks Thank Good Great Nice Well Anyway Maybe Lol New Year Day Night Morning Evening ' +
    'Afternoon Office Home School Church Temple Hospital Park Mall Street Road Avenue Lake River North South East West Covid Wi Fi Wifi ' +
    'Lego Disney Pixar Marvel Barbie Pokemon Minecraft Roblox Fortnite Xbox PlayStation Nintendo Switch Uno Trader Joes Whole Foods ' +
    'Home Depot Lowes Best Buy Kroger Publix Aldi Ikea CVS Walgreens DMV IRS PTA HR IT QA PR UI UX API Q1 Q2 Q3 Q4').split(/\s+/).map(s => s.toLowerCase()));
  const NAME_RE = /(^|[^\w'’])([A-Z][a-z]{2,14})(?:['’]s)?(?=[^\w'’]|$)/g;
  // Capitalized words that aren't at the start of a sentence: the way dictation writes names.
  function nameCounts(list) {
    const total = new Map(), mid = new Map(), lowerCount = new Map();
    list.forEach(e => {
      const text = String(e.text);
      const seenHere = new Set();
      let m;
      NAME_RE.lastIndex = 0;
      while ((m = NAME_RE.exec(text)) !== null) {
        const w = m[2];
        if (NOT_NAMES.has(w.toLowerCase())) continue;
        const before = text.slice(0, m.index + m[1].length).trimEnd();
        if (before && !/[.!?:;\n"“]$/.test(before)) mid.set(w, (mid.get(w) || 0) + 1); // not at the start of a sentence
        if (!seenHere.has(w)) { total.set(w, (total.get(w) || 0) + 1); seenHere.add(w); }
      }
      words(text).forEach(w => lowerCount.set(w, (lowerCount.get(w) || 0) + 1));
      (text.match(/\b[A-Z][a-z]{2,14}\b/g) || []).forEach(w => { const l = w.toLowerCase(); lowerCount.set(l, (lowerCount.get(l) || 0) - 1); });
    });
    // A capitalized word counts once it also shows up mid-sentence (so it isn't just a sentence start),
    // and never if you also say it in lower case ("Will", "Mark"): then it's probably just a word.
    return [...total.entries()].filter(([w]) => mid.get(w) && (lowerCount.get(w.toLowerCase()) || 0) <= 0)
      .map(([name, count]) => ({ name, count }));
  }
  const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const sameName = (a, b) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
  // People you might want to add: mentioned in 2 or more updates, not added or dismissed yet.
  function suggestPeople(list, known, dismissed) {
    known = known || []; dismissed = dismissed || [];
    const taken = (name, rel) => known.some(p => (rel && p.rel === rel) || sameName(p.name, name) || (p.aliases || []).some(a => sameName(a, name))) ||
      dismissed.some(d => sameName(d, name) || (rel && d === 'rel:' + rel));
    const rels = RELATIONS.map(r => ({ name: r.name, rel: r.rel, count: list.filter(e => r.re.test(e.text)).length }))
      .filter(r => r.count >= 2 && !taken(r.name, r.rel));
    const names = nameCounts(list).filter(n => n.count >= 2 && !taken(n.name));
    return rels.concat(names).sort((a, b) => b.count - a.count);
  }
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // How to spot a person in text. Relations match in any case; names match as written (capitalized).
  function personTest(p) {
    const rel = p.rel && RELATIONS.find(r => r.rel === p.rel);
    const names = [p.rel ? '' : p.name].concat(p.aliases || []).map(cleanName).filter(Boolean);
    const nameRe = names.length ? new RegExp('(^|[^\\w])(' + names.map(n => reEsc(n.charAt(0).toUpperCase() + n.slice(1))).join('|') + ')(?![\\w])') : null;
    return (text) => !!((rel && rel.re.test(text)) || (nameRe && nameRe.test(String(text))));
  }
  // Everything about one person: how often, when, mood on those days, what you did together.
  function personStats(p, allEntries, opts) {
    opts = opts || {};
    const today = opts.today || dateKey(new Date());
    const test = personTest(p);
    const list = allEntries.filter(e => test(e.text)).sort((a, b) => a.ts.localeCompare(b.ts));
    const dm = dayMoods(allEntries);
    const withD = [...new Set(list.map(dayOf))].sort();
    const without = Object.keys(dm).filter(k => !withD.includes(k));
    const out = { name: p.name, mentions: list.length, days: withD.length, first: withD[0] || null, last: withD[withD.length - 1] || null,
      mood: withD.length ? avg(withD.map(k => dm[k])) : null, other: without.length ? avg(without.map(k => dm[k])) : null,
      sure: withD.length >= 3 && without.length >= 3, months: [], recent: [], together: [], themes: [], dayList: withD };
    // Last 6 months, oldest first.
    const t = parseKey(today);
    for (let i = 5; i >= 0; i--) {
      const s = dateKey(new Date(t.getFullYear(), t.getMonth() - i, 1)), e = dateKey(new Date(t.getFullYear(), t.getMonth() - i + 1, 0));
      out.months.push({ start: s, label: parseKey(s).toLocaleDateString('en-US', { month: 'short' }), n: new Set(list.filter(x => dayOf(x) >= s && dayOf(x) <= e).map(dayOf)).size });
    }
    out.recent = list.slice().reverse().slice(0, 8).map(e => ({ id: e.id, day: dayOf(e), text: snippet(e.text, test) }));
    // Things you did in the sentences about them (lunch with a friend counts, even though lunch alone is routine).
    const seen = new Set();
    list.slice().reverse().forEach(e => {
      String(e.text).split(/[.!?\n]+/).filter(test).forEach(s => I.thingsDone(s).forEach(it => {
        const k = itemKey(it);
        if (out.together.length < 6 && !isDup(k, seen)) { seen.add(k); out.together.push({ text: it, day: dayOf(e) }); }
      }));
    });
    out.themes = I.lifeThemes(list, 3).map(t => ({ id: t.id, name: t.name, emoji: t.emoji }));
    return out;
  }
  // People mentioned in a set of entries (for a week, month or year view).
  function peopleIn(people, list) {
    return (people || []).map(p => {
      const test = personTest(p);
      const hit = list.filter(e => test(e.text));
      return { p, mentions: hit.length, days: new Set(hit.map(dayOf)).size };
    }).filter(x => x.mentions).sort((a, b) => b.days - a.days || b.mentions - a.mentions);
  }

  // ---------- Theme threads (K10) ----------
  // The story of one life theme over time: when it started, what got done, month by month.
  function themeThread(id, allEntries, opts) {
    opts = opts || {};
    const theme = THEMES.find(t => t.id === id);
    if (!theme) return null;
    const bits = [];
    let kidsEvents = 0, events = 0;
    allEntries.slice().sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => {
      const seenHere = new Set();
      clauses(e.text).forEach(c => {
        if (ROUTINE.test(c) || !theme.re.test(c) || (c.match(/\S+/g) || []).length < 2) return;
        if (id === 'events') { events++; if (KID_RE.test(c) || KID_RE.test(e.text)) kidsEvents++; }
        const done = I.thingsDone(c)[0];
        const text = done || capFirst(trimTail(c.split(/\s+/).slice(0, 10)));
        const k = itemKey(text);
        if (!k || seenHere.has(k)) return;
        seenHere.add(k);
        bits.push({ id: e.id, day: dayOf(e), text, done: !!done, mood: analyze(e).mood });
      });
    });
    const name = id === 'events' && events && kidsEvents / events >= 0.5 ? "Planning the kids' events" : theme.name;
    const out = { id, name, emoji: theme.emoji, count: bits.length, days: 0, first: null, last: null, mood: null, months: [], done: [] };
    if (!bits.length) return out;
    const dayList = [...new Set(bits.map(b => b.day))].sort();
    out.days = dayList.length;
    out.first = bits[0];
    out.last = bits[bits.length - 1];
    const dm = dayMoods(allEntries);
    out.mood = avg(dayList.map(k => dm[k]));
    // Month by month, newest first, up to 12 months and 6 things each.
    const byMonth = new Map();
    bits.forEach(b => { const mk = b.day.slice(0, 7); (byMonth.get(mk) || byMonth.set(mk, []).get(mk)).push(b); });
    out.months = [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, opts.months || 12).map(([mk, list]) => {
      const seen = new Set();
      const items = list.slice().reverse().filter(b => { const k = itemKey(b.text); if (isDup(k, seen)) return false; seen.add(k); return true; });
      return { month: mk, label: fmtMonth(mk + '-01'), days: new Set(list.map(b => b.day)).size, items: items.slice(0, 6), more: Math.max(0, items.length - 6) };
    });
    const seen = new Set();
    out.done = bits.filter(b => b.done).reverse().filter(b => { const k = itemKey(b.text); if (isDup(k, seen)) return false; seen.add(k); return true; }).slice(0, 8);
    out.test = (text) => theme.re.test(text);
    return out;
  }

  const api = { ask, findPeriod, termsOf, suggestPeople, personTest, personStats, peopleIn, themeThread, RELATIONS, sameName, cleanName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Explore = api;
})(typeof window !== 'undefined' ? window : this);
