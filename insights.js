/* Daily Voice insights engine.
 * Works out tags, mood and "things done" from what you said, and builds day, week,
 * month and year digests. Pure functions only: no storage, no DOM, no network.
 * Runs in the browser (window.Insights) and in Node for tests (module.exports).
 */
(function (root) {
  'use strict';

  // ---------- Tags ----------
  // Order matters only for display. Each tag is a list of word patterns (matched on word boundaries).
  const CORE_TAGS = [
    { name: 'Work', words: ['work\\w*', 'job', 'office', 'meeting\\w*', 'boss', 'manager', 'client\\w*', 'project\\w*', 'deadline\\w*',
      'e-?mails?', 'report\\w*', 'presentation\\w*', 'team', 'colleague\\w*', 'co-?workers?', 'stand-?up', 'deploy\\w*', 'cod(e|ed|ing)',
      'interview\\w*', 'slack', 'jira', 'sprint', 'deck', 'spreadsheet\\w*', 'stakeholder\\w*', 'release\\w*', 'customer\\w*', 'shift'] },
    { name: 'Chores', words: ['dish\\w*', 'dishwasher', 'laundry', 'clean\\w*', 'vacuum\\w*', 'trash', 'garbage', 'recycling', 'mow\\w*',
      'tid(y|ied|ying)', 'chores?', 'mopp?\\w*', 'iron(ed|ing)', 'fold(ed|ing)', 'bathroom', 'yard', 'garden\\w*', 'sweep\\w*', 'swept',
      'dust(ed|ing)', 'bed ?sheets', 'organi[sz]\\w*', 'declutter\\w*'] },
    { name: 'Family', words: ['kids?', 'son', 'daughter', 'wife', 'husband', 'mom', 'mum', 'dad', 'mother', 'father', 'family', 'parents?',
      'bus stop', 'school', 'baby', 'brother', 'sister', 'grand\\w*', 'children', 'child', 'spouse', 'partner', 'in-?laws?', 'toddler'] },
    { name: 'Exercise', words: ['walk\\w*', 'run', 'ran', 'running', 'jog\\w*', 'gym', 'work ?out', 'workout\\w*', 'yoga', 'swim\\w*', 'swam',
      'bike', 'biked', 'biking', 'cycl\\w*', 'hik\\w*', 'steps', 'exercis\\w*', 'stretch\\w*', 'lift(ed|ing)? weights', 'pilates',
      'tennis', 'pickleball', 'cricket', 'soccer', 'football', 'basketball', 'badminton', 'treadmill', 'push-?ups'] },
    { name: 'Health', words: ['doctor', 'sick', 'headache', 'medicine', 'meds', 'dentist', 'pain', 'fever', 'cold', 'flu', 'clinic',
      'hospital', 'therapy', 'therapist', 'blood pressure', 'vitamins?', 'injur\\w*', 'checkup', 'check-up', 'back pain', 'allerg\\w*'] },
    { name: 'Social', words: ['friends?', 'party', 'parties', 'met up', 'meet ?up', 'hang(ing)? out', 'hung out', 'neighbou?rs?', 'guests?',
      'visitors?', 'catch(ing)? up', 'caught up', 'birthday', 'wedding', 'game night', 'get-?together'] },
    { name: 'Food', words: ['breakfast', 'lunch', 'dinner', 'cook\\w*', 'ate', 'eat\\w*', 'meals?', 'recipe\\w*', 'coffee', 'tea', 'restaurant\\w*',
      'snack\\w*', 'bak(e|ed|ing)', 'pizza', 'salad', 'takeout', 'take-?away'] },
    { name: 'Errands', words: ['groceries', 'grocery', 'store', 'shopping', 'shop', 'bank', 'post office', 'pharmacy', 'gas', 'car wash',
      'bought', 'buy\\w*', 'picked up', 'pick up', 'appointment\\w*', 'bills?', 'paid', 'pay', 'dmv', 'returned', 'costco', 'target', 'amazon',
      'mail(ed)?', 'package\\w*', 'oil change', 'haircut'] },
    { name: 'Learning', words: ['read', 'reading', 'book\\w*', 'course\\w*', 'learn\\w*', 'stud(y|ied|ying)', 'class\\w*', 'podcast\\w*',
      'tutorial\\w*', 'practi[cs]\\w*', 'lecture\\w*', 'certification\\w*', 'homework', 'lesson\\w*', 'article\\w*'] },
    { name: 'Rest', words: ['relax\\w*', 'nap\\w*', 'sleep\\w*', 'slept', 'tv', 'movie\\w*', 'netflix', 'rest(ed|ing)?', 'chill\\w*',
      'vacation', 'holiday', 'day off', 'lazy', 'video games?', 'gaming', 'meditat\\w*', 'bath'] },
    { name: 'Feelings', words: ['feel\\w*', 'felt', 'mood', 'happy', 'sad', 'stress\\w*', 'anxious', 'anxiety', 'grateful', 'thankful',
      'angry', 'upset', 'frustrat\\w*', 'lonely', 'excited', 'worried', 'overwhelm\\w*', 'proud', 'calm', 'motivated', 'emotional', 'cry\\w*', 'cried'] }
  ];
  // Extra tags you can turn on in Settings. takeFrom moves those words out of a core tag, so
  // "kids" lands in Kids instead of Family once Kids is on. Words shared with the core tag are
  // written exactly the same way so they can be taken over.
  const EXTRA_TAGS = [
    { name: 'Kids', takeFrom: 'Family', words: ['kids?', 'son', 'daughter', 'children', 'child', 'baby', 'toddler', 'school', 'bus stop',
      'sons', 'daughters', 'daycare', 'preschool', 'playground', 'playdate\\w*', 'diapers?', 'bedtime story'] },
    { name: 'Sports', takeFrom: 'Exercise', words: ['tennis', 'pickleball', 'cricket', 'soccer', 'football', 'basketball', 'badminton',
      'volleyball', 'golf', 'baseball', 'hockey', 'squash', 'table tennis', 'match(es)?', 'tournaments?', 'league', 'innings', 'scored'] },
    { name: 'Travel', words: ['trips?', 'travel\\w*', 'flights?', 'flew', 'airport', 'hotel\\w*', 'road trip', 'pack(ed|ing)', 'luggage', 'passport'] },
    { name: 'Money', words: ['budget\\w*', 'money', 'savings', 'invest\\w*', 'tax(es)?', 'expenses?', 'salary', 'mortgage', 'insurance',
      'stocks?', 'credit card', 'loan'] },
    { name: 'Hobbies', words: ['guitar', 'piano', 'music', 'sing(ing)?', 'paint(ed|ing)', 'drawing', 'drew', 'photograph\\w*', 'craft\\w*',
      'knit\\w*', 'chess', 'puzzles?', 'lego', 'side project'] },
    { name: 'Faith', words: ['temple', 'church', 'mosque', 'pray(ed|ing|er|ers)?', 'pooja', 'puja', 'worship\\w*', 'bible', 'gita'] }
  ];
  const RESERVED = ['Reflection', 'Other'];
  // The live lists. They are changed in place by configureTags so everything holding them sees the change.
  // Reflection is only set by the evening wrap-up, never guessed.
  const TAG_NAMES = [];
  const TAG_RE = [];
  const memo = new Map(); // analyze() results, cleared when tags change
  const reOf = (ws) => new RegExp('\\b(' + ws.join('|') + ')\\b', 'i');
  // A word you typed, matched as itself (plus a plural).
  const literal = (w) => w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(s|es)?';
  const cleanWord = (w) => String(w || '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
  const cleanTagName = (n) => String(n || '').replace(/[^A-Za-z0-9 &'-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20)
    .replace(/^./, c => c.toUpperCase());
  const BUILT_IN = () => CORE_TAGS.concat(EXTRA_TAGS).map(t => t.name).concat(RESERVED);
  // Your tag choices, tidied: { on: extra tags turned on, off: core tags turned off,
  // custom: your own tag names, words: { tag: [your own words] } }.
  function cleanTagPrefs(p) {
    p = p && typeof p === 'object' ? p : {};
    const names = (a, allowed) => [...new Set((Array.isArray(a) ? a : []).filter(x => allowed.includes(x)))];
    const lower = BUILT_IN().map(x => x.toLowerCase());
    const custom = [];
    (Array.isArray(p.custom) ? p.custom : []).forEach(n => {
      const c = cleanTagName(n);
      if (c && !lower.includes(c.toLowerCase()) && !custom.some(x => x.toLowerCase() === c.toLowerCase()) && custom.length < 12) custom.push(c);
    });
    const known = CORE_TAGS.concat(EXTRA_TAGS).map(t => t.name).concat(custom);
    const words = {};
    if (p.words && typeof p.words === 'object') {
      Object.keys(p.words).forEach(k => {
        if (!known.includes(k) || !Array.isArray(p.words[k])) return;
        const ws = [...new Set(p.words[k].map(cleanWord).filter(w => w.length >= 2))].slice(0, 40);
        if (ws.length) words[k] = ws;
      });
    }
    return { on: names(p.on, EXTRA_TAGS.map(t => t.name)), off: names(p.off, CORE_TAGS.map(t => t.name)), custom, words };
  }
  // Turns your tag choices into the live tag lists. Call with nothing for the defaults.
  function configureTags(prefs) {
    const p = cleanTagPrefs(prefs);
    const extras = EXTRA_TAGS.filter(t => p.on.includes(t.name));
    const order = [];
    CORE_TAGS.forEach(t => {
      if (!p.off.includes(t.name)) order.push(t);
      extras.filter(x => x.takeFrom === t.name).forEach(x => order.push(x));
    });
    extras.filter(x => !x.takeFrom).forEach(x => order.push(x));
    p.custom.forEach(n => order.push({ name: n, words: [] }));
    const taken = {};
    extras.forEach(x => { if (x.takeFrom) taken[x.takeFrom] = new Set(x.words); });
    TAG_RE.length = 0;
    order.forEach(t => {
      const ws = t.words.filter(w => !(taken[t.name] && taken[t.name].has(w))).concat((p.words[t.name] || []).map(literal));
      if (ws.length) TAG_RE.push({ name: t.name, re: reOf(ws) });
    });
    TAG_NAMES.length = 0;
    order.forEach(t => TAG_NAMES.push(t.name));
    RESERVED.forEach(n => TAG_NAMES.push(n));
    memo.clear();
    return p;
  }
  configureTags();
  // A few plain words a tag listens for, for Settings.
  function tagWords(name, n) {
    const t = CORE_TAGS.concat(EXTRA_TAGS).find(x => x.name === name);
    if (!t) return [];
    return t.words.map(w => w.replace(/\\w\*/g, '').replace(/\?$/, '')).filter(w => /^[a-z ]+$/.test(w)).slice(0, n || 8);
  }

  function autoTags(text) {
    const t = String(text || '');
    const out = TAG_RE.filter(x => x.re.test(t)).map(x => x.name);
    return out.length ? out : ['Other'];
  }

  // ---------- Mood ----------
  // Word weights: positive above zero, negative below. Phrases are checked before single words.
  const MOOD_PHRASES = [
    ['hard day', -1.5], ['tough day', -1.5], ['long day', -1], ['rough day', -2], ['bad day', -2], ['good day', 1.5], ['great day', 2],
    ['fell asleep', 0], ['not much', 0], ['no energy', -1.5], ['fed up', -1.5], ['burned out', -2], ['burnt out', -2],
    ['on top of', 1], ['in a good mood', 2], ['in a bad mood', -2], ['went well', 1.5], ['did not go well', -1.5], ["didn't go well", -1.5],
    ['so so', 0], ['so-so', 0], ['could be better', -1], ['looking forward', 1], ['peace of mind', 1.5], ['under the weather', -1.5]
  ];
  const MOOD_WORDS = {
    // strong positive
    amazing: 2, awesome: 2, fantastic: 2, wonderful: 2, excellent: 2, great: 2, brilliant: 2, thrilled: 2, love: 2, loved: 2,
    ecstatic: 2, joyful: 2, best: 2, incredible: 2, blessed: 2,
    // mild positive
    good: 1, nice: 1, happy: 1.5, glad: 1, fun: 1, enjoyed: 1.5, enjoy: 1, relaxed: 1, relaxing: 1, calm: 1, productive: 1.5,
    proud: 1.5, grateful: 1.5, thankful: 1.5, excited: 1.5, energized: 1.5, motivated: 1, accomplished: 1.5, pleasant: 1,
    peaceful: 1, refreshed: 1, satisfied: 1, fine: 0.5, okay: 0.3, ok: 0.3, better: 0.8, smooth: 1, finally: 0.5, cheerful: 1.5,
    beautiful: 1, lovely: 1.5, rewarding: 1.5, content: 1, rested: 1, laughed: 1, win: 1, won: 1,
    // mild negative
    tired: -1, bored: -1, boring: -1, meh: -0.8, busy: -0.3, hectic: -1, annoyed: -1, annoying: -1, worried: -1, nervous: -1,
    stressed: -1.5, stress: -1.2, stressful: -1.5, anxious: -1.5, frustrated: -1.5, frustrating: -1.5, sad: -1.5, lonely: -1.5,
    upset: -1.5, sick: -1, headache: -1, hard: -0.8, difficult: -1, tough: -1, slow: -0.5, late: -0.3, rushed: -0.8, bad: -1.2,
    disappointed: -1.5, disappointing: -1.5, overwhelmed: -1.5, struggled: -1, struggle: -1, sore: -0.5, pain: -1, problem: -0.5,
    problems: -0.7, issue: -0.4, issues: -0.6, angry: -1.5, mad: -1.2, cranky: -1, grumpy: -1, unproductive: -1.2, drained: -1.5,
    // strong negative
    terrible: -2, awful: -2, horrible: -2, exhausted: -1.8, miserable: -2, worst: -2, hate: -2, hated: -2, depressed: -2,
    furious: -2, devastated: -2, crying: -1.5, cried: -1.5, disaster: -2, nightmare: -2
  };
  const NEGATORS = new Set(['not', 'no', 'never', "didn't", 'didnt', "wasn't", 'wasnt', "isn't", 'isnt', "don't", 'dont', "doesn't",
    "won't", "couldn't", "haven't", "hasn't", 'hardly', 'without', 'nothing', "aren't", "weren't"]);
  const BOOSTERS = { very: 1.5, so: 1.4, really: 1.4, super: 1.5, extremely: 1.7, totally: 1.4, incredibly: 1.6, quite: 1.2, pretty: 1.1, too: 1.2 };
  const MOOD_LABELS = { '-2': 'Rough', '-1': 'Low', '0': 'Okay', '1': 'Good', '2': 'Great' };

  function words(text) {
    return String(text || '').toLowerCase().replace(/[’]/g, "'").match(/[a-z']+/g) || [];
  }

  // Raw sentiment sum for some text. Exposed for tests.
  function moodRaw(text) {
    let t = ' ' + String(text || '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z' ]+/g, ' ') + ' ';
    let sum = 0;
    // Phrases first, then blank them out so their words aren't counted twice.
    for (const [p, w] of MOOD_PHRASES) {
      const re = new RegExp(' ' + p.replace(/ /g, ' +') + ' ', 'g');
      t = t.replace(re, (m) => {
        // A negator just before the phrase flips it.
        sum += w;
        return ' # ';
      });
    }
    const ws = t.split(/\s+/).filter(Boolean);
    for (let i = 0; i < ws.length; i++) {
      const w = MOOD_WORDS[ws[i]];
      if (w === undefined) continue;
      let v = w;
      let boost = 1;
      let negated = false;
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        const p = ws[j];
        if (p === '#' || MOOD_WORDS[p] !== undefined) break;
        if (NEGATORS.has(p)) { negated = true; break; }
        if (BOOSTERS[p] && j === i - 1) boost = BOOSTERS[p];
      }
      v *= boost;
      if (negated) v = -v * 0.5; // "not bad" is mildly fine, "not great" is mildly low
      sum += v;
    }
    return sum;
  }

  function moodScore(text) {
    const s = moodRaw(text);
    if (s >= 2.5) return 2;
    if (s >= 0.9) return 1;
    if (s <= -2.5) return -2;
    if (s <= -0.9) return -1;
    return 0;
  }
  const moodLabel = (score) => MOOD_LABELS[String(Math.max(-2, Math.min(2, Math.round(score))))];

  // ---------- Things done ----------
  const VERBS = ['did', 'done', 'finished', 'completed', 'went', 'called', 'cleaned', 'cooked', 'made', 'fixed', 'sent', 'met', 'bought',
    'walked', 'ran', 'paid', 'took', 'dropped', 'picked', 'washed', 'folded', 'wrote', 'read', 'watched', 'played', 'visited',
    'attended', 'submitted', 'shipped', 'helped', 'booked', 'ordered', 'emptied', 'vacuumed', 'mowed', 'prepared', 'drove',
    'started', 'organized', 'organised', 'packed', 'unpacked', 'replied', 'emailed', 'texted', 'baked', 'planned', 'presented',
    'delivered', 'launched', 'reviewed', 'built', 'learned', 'learnt', 'practiced', 'practised', 'swam', 'biked', 'hiked', 'jogged',
    'cleared', 'tidied', 'ironed', 'mopped', 'returned', 'renewed', 'scheduled', 'got', 'gave', 'fed', 'bathed', 'dressed', 'taught',
    'studied', 'wrapped', 'closed', 'solved', 'updated', 'migrated', 'deployed', 'interviewed', 'hosted', 'joined', 'signed', 'filed',
    'repaired', 'painted', 'planted', 'watered', 'sorted', 'answered', 'handled', 'managed', 'ate', 'had', 'spent', 'worked', 'chatted',
    'celebrated', 'meditated', 'stretched', 'lifted', 'shopped', 'mailed', 'posted', 'uploaded', 'designed', 'drafted', 'tested'];
  const VERB_SET = new Set(VERBS);
  const LEAD = new Set(['i', 'we', 'so', 'then', 'also', 'just', 'finally', 'and', 'after', 'that', 'later', 'today', 'tonight',
    'this', 'morning', 'evening', 'afternoon', 'night', 'first', 'next', 'actually', 'quickly', 'oh', 'um', 'uh', 'well', 'yeah',
    'already', 'me', 'my', 'wife', 'husband', 'both', 'all', 'of', 'us', 'in', 'the', 'at', 'around', 'early', 'eventually']);
  const PRONOUN_START = /^(it|this|that|he|she|they|there|which|who|but|because|though|although|while|when|if|was|is|felt|feel)\b/i;
  const HAD_OK = /^had (a |an |my |our |the )?(meeting|call|lunch|dinner|breakfast|chat|catch-?up|session|appointment|interview|class|workout|game|party|date|review|1:1|one on one)/i;
  const IMPORTANT = /\b(finally|big|important|proud|huge|major|first time|milestone|launched|shipped|promotion|promoted|deadline|interview|presentation|finished|completed|birthday|anniversary)\b/i;

  const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const itemKey = (s) => words(s).filter(w => !['the', 'a', 'an', 'my', 'our', 'some', 'to', 'for'].includes(w)).slice(0, 4).join(' ');

  const TAIL = new Set(['at', 'to', 'the', 'a', 'an', 'with', 'for', 'of', 'and', 'in', 'on', 'my', 'our', 'from', 'by', 'about', 'around', 'like', 'so', 'just', 'um', 'uh']);
  function trimTail(ws) {
    ws = ws.slice();
    while (ws.length > 1 && TAIL.has(ws[ws.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) ws.pop();
    return ws.join(' ').replace(/[,\s]+$/, '');
  }

  const DETERMINERS = new Set(['the', 'a', 'an', 'my', 'our', 'some', 'his', 'her', 'their', 'all', 'two', 'three']);
  // "called mom" and "called mom again later" are the same thing.
  function isDup(k, seen) {
    if (seen.has(k)) return true;
    for (const s of seen) {
      if (s.split(' ').length >= 2 && (k.startsWith(s + ' ') || s.startsWith(k + ' '))) return true;
    }
    return false;
  }

  function clauses(text) {
    return String(text || '')
      .replace(/[’]/g, "'")
      .split(/[.!?;\n]+|:(?!\d)|,\s*|\s+(?:and then|and also|and|then|after that|plus|but)\s+/i)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function thingsDone(text) {
    const out = [];
    const seen = new Set();
    let lastVerb = null;
    const sentences = String(text || '').replace(/[’]/g, "'").split(/[.!?;\n]+|:(?!\d)/);
    for (const sentence of sentences) {
    lastVerb = null; // never carry a verb across sentences
    for (const c of clauses(sentence)) {
      const ws = c.split(/\s+/);
      let i = 0;
      while (i < ws.length && LEAD.has(ws[i].toLowerCase().replace(/[^a-z']/g, '')) && !VERB_SET.has(ws[i].toLowerCase())) i++;
      const first = (ws[i] || '').toLowerCase().replace(/[^a-z']/g, '');
      let item = null;
      if (VERB_SET.has(first)) {
        const rest = ws.slice(i);
        const phrase = trimTail(rest.slice(0, 8));
        if (first === 'had' && !HAD_OK.test(phrase)) { lastVerb = null; continue; }
        if (first === 'got' && /^got (up|home|back|tired|sick|a bit|so|very|really)\b/i.test(phrase)) { lastVerb = null; continue; }
        if (rest.length < 2 && !['ran', 'swam', 'jogged', 'biked', 'hiked', 'meditated', 'stretched', 'shopped', 'worked'].includes(first)) {
          lastVerb = null; continue;
        }
        item = phrase;
        lastVerb = rest[0];
      } else if (lastVerb && i === 0 && ws.length <= 4 && !PRONOUN_START.test(c) && !/\b(was|is|were|felt|feel)\b/i.test(c) &&
        ((ws.length === 1 && MOOD_WORDS[ws[0].toLowerCase()] === undefined) || DETERMINERS.has(ws[0].toLowerCase()))) {
        // "did the dishwasher and laundry" -> "Did laundry"
        item = lastVerb + ' ' + trimTail(ws);
      } else {
        lastVerb = null;
      }
      if (!item) continue;
      item = capFirst(item.replace(/\s+/g, ' ').trim());
      const k = itemKey(item);
      if (!k || isDup(k, seen)) continue;
      seen.add(k);
      out.push(item);
    }
    }
    return out;
  }

  // ---------- Open loops: things you said you'd do ----------
  // "got to", "needs to" and "has to" are left out: "I got to wave to the bus driver" is something that happened,
  // and "she needs to" is someone else's job.
  const LOOP_RE = /\b(?:i\s+)?(?:really\s+|still\s+|also\s+)?(?:need to|have to|gotta|must|should|don't forget to|do not forget to|dont forget to|remember to|remind me to|plan to|planning to|i'll|i will|tomorrow i'll|tomorrow i will|i'm going to|i am going to)\s+([a-z][^.!?;,…]*)/gi;
  const NOT_TASK = /^(be|feel|go to (bed|sleep)|sleep|relax|rest|chill|take it easy|think|see|say|get some sleep|have|of|been)\b/i;
  // Words just before the phrase that turn it into the past: "I was going to", "I had to", "I would have".
  const PAST_BEFORE = /\b(was|were|had|would|could|wasn't|weren't|didn't|did)\s+(?:really\s+|still\s+|also\s+)?$/i;

  // Common things people do, in their plain form. A to-do starts with one of these.
  const TODO_VERBS = new Set(('accept add answer apply arrange ask attend back bake bathe book bring brush buy call cancel ' +
    'change charge check choose clean clear close collect come complete confirm contact cook copy cut deal decide ' +
    'delete deliver deposit do drop dust email empty file fill find finish fix fold follow get give go grab hand hang help ' +
    'hire install invite iron join keep learn leave let look mail make meet message mop move mow note open order organize ' +
    'organise pack paint pay phone pick plan plant post prepare print put read rebook record register remind renew repair ' +
    'replace reply report reschedule research return review ring run schedule sell send set share shop sign sort start ' +
    'study submit swap take talk teach tell test text tidy track transfer update upload vacuum visit wash watch water ' +
    'wrap write chase drive feed walk train practice practise prep sweep scrub refill restock top pull push apologize ' +
    'apologise thank arrange double look sort print scan fax ship return wire draft edit polish proofread rewrite ' +
    'present pitch hand cover handle settle claim file inspect measure service lock unlock load unload grocery'
  ).split(/\s+/));
  const FILLER = new Set(['um', 'uh', 'umm', 'hmm', 'er', 'erm', 'like', 'yeah', 'okay', 'ok', 'so', 'just', 'basically']);
  const DANGLING = new Set(['the', 'a', 'an', 'to', 'and', 'or', 'of', 'with', 'for', 'my', 'our', 'at', 'in', 'on', 'some', 'about', 'his', 'her', 'their', 'this', 'that', 'is', 'was']);
  // Does a to-do read as a real, sensible sentence? Anything that doesn't is left out rather than shown.
  function makesSense(item) {
    const raw = String(item || '');
    if (/\.\.\.|…|[#@*_=<>{}\[\]]/.test(raw)) return false;
    const ws = words(raw);
    if (ws.length < 2 || ws.length > 14) return false;
    if (!TODO_VERBS.has(ws[0])) return false;
    if (ws.filter(w => FILLER.has(w)).length > (ws.length > 6 ? 1 : 0)) return false;
    const last = raw.trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z0-9']/g, '');
    if (DANGLING.has(last)) return false;
    for (let i = 1; i < ws.length; i++) if (ws[i] === ws[i - 1]) return false; // "the the", "call call"
    // Something to act on besides the verb: "call the dentist", not "do it".
    if (!ws.slice(1).some(w => w.length > 2 && !STOP.has(w) && !FILLER.has(w) && !['it', 'that', 'this', 'something', 'stuff', 'things', 'thing'].includes(w))) return false;
    // Speech garbage often has long words with no vowels or odd letter runs.
    if (ws.some(w => w.length > 3 && !/[aeiouy]/.test(w))) return false;
    if (ws.some(w => /(.)\1\1/.test(w))) return false;
    return true;
  }
  function openLoops(text) {
    const out = [];
    const seen = new Set();
    const t = String(text || '').replace(/[’]/g, "'");
    let m;
    LOOP_RE.lastIndex = 0;
    while ((m = LOOP_RE.exec(t)) !== null) {
      if (PAST_BEFORE.test(t.slice(Math.max(0, m.index - 30), m.index))) continue;
      let phrase = m[1].split(/\s+(?:and then|then|but|because|so that|before|after|which)\s+/i)[0];
      const ws = phrase.trim().split(/\s+/);
      if (ws.length < 2 || NOT_TASK.test(phrase)) continue;
      while (ws.length > 1 && /^(tomorrow|today|tonight|later|soon|asap|morning|evening|week|weekend|next|this|first|thing)$/i.test(ws[ws.length - 1].replace(/[^a-z]/gi, ''))) ws.pop();
      phrase = trimTail(ws.slice(0, 8));
      if (!makesSense(phrase)) continue;
      const k = itemKey(phrase);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(capFirst(phrase));
    }
    return out;
  }
  // Does a thing you did ("Called the dentist") close a loop ("Call the dentist")?
  const STOP = new Set(['the', 'a', 'an', 'my', 'our', 'to', 'for', 'of', 'and', 'with', 'at', 'on', 'in', 'up', 'some', 'this', 'that', 'it', 'his', 'her', 'their']);
  const IRREG = { paid: 'pay', bought: 'buy', sent: 'send', made: 'make', took: 'take', went: 'go', wrote: 'write', ran: 'run',
    got: 'get', met: 'meet', did: 'do', done: 'do', gave: 'give', fed: 'feed', drove: 'drive', brought: 'bring', told: 'tell',
    found: 'find', left: 'leave', spoke: 'speak', taught: 'teach', built: 'build', kept: 'keep', ate: 'eat', swam: 'swim' };
  const stem = (w) => (IRREG[w] || w).replace(/(ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1');
  function contentWords(s) { return words(s).slice(1).filter(w => !STOP.has(w) && w.length > 2).map(stem); }
  function loopClosedBy(loop, item) {
    const a = contentWords(loop), b = new Set(contentWords(item));
    if (!a.length || !b.size) return false;
    const hit = a.filter(w => b.has(w)).length;
    const verbA = stem(words(loop)[0] || ''), verbB = stem(words(item)[0] || '');
    const verbOk = verbA === verbB || verbA.slice(0, 3) === verbB.slice(0, 3) || ['do', 'finish', 'complet', 'get', 'handl', 'sort'].includes(verbB);
    return hit / a.length >= 0.5 && (verbOk || hit / a.length === 1);
  }

  // ---------- Remembered corrections ----------
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function applyFixes(text, fixes) {
    let t = String(text || '');
    (fixes || []).forEach(f => {
      if (!f || !f.from || !f.to) return;
      t = t.replace(new RegExp('(^|[^\\w\'])' + reEsc(f.from).replace(/\s+/g, '\\s+') + '(?![\\w\'])', 'gi'), (m, pre) => pre + f.to);
    });
    return t;
  }
  // What changed between two versions of an entry? Returns { from, to } for one short phrase, or null.
  function findFix(before, after) {
    const a = String(before || '').replace(/[.!?]$/, '').split(/\s+/), b = String(after || '').replace(/[.!?]$/, '').split(/\s+/);
    const norm = (w) => w.toLowerCase().replace(/[^\w']/g, '');
    let i = 0;
    while (i < a.length && i < b.length && norm(a[i]) === norm(b[i])) i++;
    let j = 0;
    while (j < a.length - i && j < b.length - i && norm(a[a.length - 1 - j]) === norm(b[b.length - 1 - j])) j++;
    const from = a.slice(i, a.length - j).join(' ').replace(/^[^\w']+|[^\w']+$/g, '');
    const to = b.slice(i, b.length - j).join(' ').replace(/^[^\w']+|[^\w']+$/g, '');
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) return null;
    if (from.split(/\s+/).length > 4 || to.split(/\s+/).length > 4) return null;
    return { from, to };
  }

  // "You talked about family in 5 updates, work in 4 and chores in 1."
  function tagSentence(tags, max) {
    const list = tags.filter(t => t.tag !== 'Other').slice(0, max || 3);
    if (!list.length) return '';
    const parts = list.map((t, i) => `${t.tag.toLowerCase()} in ${t.count}${i === 0 ? ` update${t.count === 1 ? '' : 's'}` : ''}`);
    return `You talked about ${listJoin(parts)}.`;
  }

  // ---------- Entries ----------
  // An entry may carry the user's own choices: e.tags (array) and e.mood (-2..2). Those win.
  function analyze(e) {
    const key = e.id + '|' + e.text;
    let a = memo.get(key);
    if (!a) {
      a = { autoTags: autoTags(e.text), autoMood: moodScore(e.text), raw: moodRaw(e.text), items: thingsDone(e.text) };
      memo.set(key, a);
      if (memo.size > 20000) memo.clear();
    }
    const tags = Array.isArray(e.tags) && e.tags.length ? e.tags.slice() : a.autoTags;
    const mood = typeof e.mood === 'number' ? e.mood : a.autoMood;
    return {
      tags, mood, moodLabel: moodLabel(mood), items: a.items, raw: a.raw,
      tagsManual: Array.isArray(e.tags) && e.tags.length > 0, moodManual: typeof e.mood === 'number',
      words: (String(e.text).match(/\S+/g) || []).length
    };
  }

  // ---------- Dates ----------
  function dateKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
  const dayOf = (e) => dateKey(new Date(e.ts));

  // ---------- Day digest ----------
  function listJoin(a) {
    if (a.length <= 1) return a.join('');
    return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  }
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

  // Pick the top 3 of a day. pins: item texts the user chose; they come first.
  // extra: [{ text, why }] such as loops you closed that day; they rank like strong items.
  function topThree(dayEntries, pins, extra) {
    const cands = new Map();
    (extra || []).forEach(x => cands.set(itemKey(x.text), { text: x.text, score: 2.2, why: [x.why || 'you got it done'], times: 1, ts: x.ts || '', tags: [] }));
    const sorted = dayEntries.slice().sort((a, b) => a.ts.localeCompare(b.ts));
    sorted.forEach(e => {
      const a = analyze(e);
      const clauseList = clauses(e.text);
      a.items.forEach(item => {
        const k = itemKey(item);
        const clause = clauseList.find(c => itemKey(c).includes(k.split(' ')[1] || k)) || item;
        let score = 1;
        const why = [];
        if (IMPORTANT.test(item) || IMPORTANT.test(clause)) { score += 1.5; why.push('you called it out'); }
        if (Math.abs(a.mood) >= 1) { score += 0.5 * Math.abs(a.mood); why.push(a.mood > 0 ? 'felt good' : 'weighed on you'); }
        score += Math.min(1, a.words / 60);
        const prev = cands.get(k);
        if (prev) { prev.score += 1; prev.times++; if (!prev.why.includes('came up more than once')) prev.why.push('came up more than once'); }
        else cands.set(k, { text: item, score, why, times: 1, ts: e.ts, tags: a.tags });
      });
    });
    let list = [...cands.values()].sort((x, y) => y.score - x.score || x.ts.localeCompare(y.ts));
    const pinned = (pins || []).map(p => ({ text: p, why: ['you pinned it'], pinned: true }));
    const pinKeys = new Set(pinned.map(p => itemKey(p.text)));
    list = pinned.concat(list.filter(c => !pinKeys.has(itemKey(c.text))));
    // Not enough actions: fall back to the most emotional moments.
    if (list.length < 3) {
      const moments = sorted.map(e => ({ e, a: analyze(e) }))
        .filter(x => Math.abs(x.a.raw) >= 1.5)
        .sort((x, y) => Math.abs(y.a.raw) - Math.abs(x.a.raw))
        .map(x => {
          const c = clauses(x.e.text).sort((p, q) => Math.abs(moodRaw(q)) - Math.abs(moodRaw(p)))[0] || x.e.text;
          return { text: capFirst(c.split(/\s+/).slice(0, 10).join(' ')), why: [x.a.mood > 0 ? 'a high point' : 'a low point'] };
        });
      const have = new Set(list.map(c => itemKey(c.text)));
      for (const m of moments) {
        if (list.length >= 3) break;
        if (!have.has(itemKey(m.text))) { list.push(m); have.add(itemKey(m.text)); }
      }
    }
    return list.slice(0, 3).map(c => ({ text: c.text, why: (c.why || []).slice(0, 2).join(', ') || 'one of the main things you did', pinned: !!c.pinned }));
  }

  function countTags(list) {
    const counts = {};
    list.forEach(e => analyze(e).tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
    return Object.entries(counts).map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || TAG_NAMES.indexOf(a.tag) - TAG_NAMES.indexOf(b.tag));
  }

  function moodArcText(series) {
    if (!series.length) return '';
    if (series.length === 1) return `Mood: ${lower(moodLabel(series[0]))}.`;
    const start = series[0], end = series[series.length - 1];
    const avg = series.reduce((s, v) => s + v, 0) / series.length;
    if (start === end && series.every(v => v === start)) return `Mood stayed ${lower(moodLabel(start))} all day.`;
    if (start === end) return `Mood went up and down but ended ${lower(moodLabel(end))}.`;
    const dir = end > start ? 'and picked up to' : 'and slipped to';
    return `Mood started ${lower(moodLabel(start))} ${dir} ${lower(moodLabel(end))}${Math.abs(avg) >= 0.5 ? ` (mostly ${lower(moodLabel(avg))})` : ''}.`;
  }

  function cleanEdit(e) {
    const out = {};
    if (!e || typeof e !== 'object') return out;
    if (typeof e.summary === 'string' && e.summary.trim()) out.summary = e.summary.trim().slice(0, 600);
    if (Array.isArray(e.top3)) {
      const t = e.top3.filter(x => typeof x === 'string' && x.trim()).map(x => capFirst(x.trim().replace(/[.\s]+$/, '').slice(0, 80))).filter(Boolean).slice(0, 3);
      if (t.length) out.top3 = t;
    }
    // Your fixes to the "Done so far" list: fix = { key of the automatic item: your wording },
    // drop = keys you took out, add = things you added. Keyed by the automatic item, so a summary
    // that is worked out again after a new entry still finds and keeps your changes.
    if (e.items && typeof e.items === 'object') {
      const it = e.items, items = {};
      const line = (x) => capFirst(String(x).trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').slice(0, 80));
      if (it.fix && typeof it.fix === 'object') {
        const fix = {};
        Object.entries(it.fix).forEach(([k, v]) => { if (k && typeof v === 'string' && v.trim()) fix[k] = line(v); });
        if (Object.keys(fix).length) items.fix = fix;
      }
      if (Array.isArray(it.drop)) {
        const drop = [...new Set(it.drop.filter(k => typeof k === 'string' && k))].slice(0, 60);
        if (drop.length) items.drop = drop;
      }
      if (Array.isArray(it.add)) {
        const add = it.add.filter(x => typeof x === 'string' && x.trim()).map(line).filter(Boolean).slice(0, 12);
        if (add.length) items.add = add;
      }
      if (Object.keys(items).length) out.items = items;
    }
    return out;
  }

  // Put your fixes on a list of automatic items: drop the ones you took out, use your wording, add yours.
  function fixItems(items, fixes) {
    if (!fixes) return items.slice();
    const drop = new Set(fixes.drop || []), fix = fixes.fix || {};
    const out = [], seen = new Set();
    const put = (t) => { const k = itemKey(t); if (t && !seen.has(k)) { seen.add(k); out.push(t); } };
    items.forEach(t => { const k = itemKey(t); if (!drop.has(k)) put(fix[k] || t); });
    (fixes.add || []).forEach(put);
    return out;
  }

  function dayDigest(dayEntries, opts) {
    opts = opts || {};
    const list = dayEntries.slice().sort((a, b) => a.ts.localeCompare(b.ts));
    if (!list.length) return null;
    const analyzed = list.map(e => analyze(e));
    const tags = countTags(list).filter(t => t.tag !== 'Other' || list.length === 1);
    const series = analyzed.map(a => a.mood);
    const avg = series.reduce((s, v) => s + v, 0) / series.length;
    const wordsTotal = analyzed.reduce((s, a) => s + a.words, 0);
    const edit = cleanEdit(opts.edit);
    const autoItems = [];
    const seen = new Set();
    analyzed.forEach(a => a.items.forEach(i => { const k = itemKey(i); if (!seen.has(k)) { seen.add(k); autoItems.push(i); } }));
    (opts.extra || []).forEach(x => { const k = itemKey(x.text); if (!seen.has(k)) { seen.add(k); autoItems.push(x.text); } });
    const items = fixItems(autoItems, edit.items);
    let top3 = topThree(list, opts.pins, opts.extra);
    if (edit.items) {
      // The automatic top 3 follows your list fixes: your wording, nothing you took out, gaps filled from your list.
      const fixes = edit.items, drop = new Set(fixes.drop || []), fix = fixes.fix || {};
      top3 = top3.filter(t => t.pinned || !drop.has(itemKey(t.text)))
        .map(t => (!t.pinned && fix[itemKey(t.text)] ? Object.assign({}, t, { text: fix[itemKey(t.text)] }) : t));
      const have = new Set(top3.map(t => itemKey(t.text)));
      for (const i of items) {
        if (top3.length >= 3) break;
        if (!have.has(itemKey(i))) { top3.push({ text: i, why: 'on your list', pinned: false }); have.add(itemKey(i)); }
      }
    }

    // Crisp summary, built from the pieces above.
    const size = list.length >= 6 || wordsTotal >= 250 ? 'A full day' : list.length >= 3 ? 'A steady day' : 'A quiet day';
    const themeTags = tags.filter(t => !['Other', 'Feelings'].includes(t.tag)).slice(0, 3).map(t => t.tag.toLowerCase());
    const s1 = themeTags.length ? `${size}, mostly ${listJoin(themeTags)}.` : `${size}.`;
    const s2 = moodArcText(series);
    // Your own words win: opts.edit = { summary?, top3?: [text, text, text], items? } from editing the card.
    const finalTop = edit.top3 ? edit.top3.map(text => ({ text, why: 'your words', pinned: false, edited: true })) : top3;
    const s3 = finalTop.length ? `Main things: ${listJoin(finalTop.map(t => lower(t.text)))}.` : '';
    return {
      day: dayOf(list[0]), count: list.length, words: wordsTotal,
      first: list[0].ts, last: list[list.length - 1].ts,
      tags, mood: { avg, start: series[0], end: series[series.length - 1], series },
      items, autoItems, top3: finalTop, autoTop3: top3,
      summary: edit.summary || [s1, s2, s3].filter(Boolean).join(' '),
      edited: { summary: !!edit.summary, top3: !!edit.top3, items: !!edit.items },
      enough: list.length >= 2
    };
  }

  // ---------- Periods (week, month, year) ----------
  function periodRange(kind, anchorKey, weekStart) {
    const d = parseKey(anchorKey);
    if (kind === 'week') {
      const ws = weekStart === 0 ? 0 : 1; // 1 = Monday
      const diff = (d.getDay() - ws + 7) % 7;
      const start = addDays(anchorKey, -diff);
      return { start, end: addDays(start, 6) };
    }
    if (kind === 'month') {
      const start = dateKey(new Date(d.getFullYear(), d.getMonth(), 1));
      const end = dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      return { start, end };
    }
    return { start: `${d.getFullYear()}-01-01`, end: `${d.getFullYear()}-12-31` };
  }
  function shiftPeriod(kind, anchorKey, n) {
    const d = parseKey(anchorKey);
    if (kind === 'week') return addDays(anchorKey, 7 * n);
    if (kind === 'month') return dateKey(new Date(d.getFullYear(), d.getMonth() + n, 1));
    return dateKey(new Date(d.getFullYear() + n, 0, 1));
  }
  function daysIn(start, end) {
    const out = [];
    for (let k = start; k <= end; k = addDays(k, 1)) out.push(k);
    return out;
  }

  // ---------- Life themes (top 5 for a week, month or year) ----------
  // Each "bit" of what you said (a clause) is matched to life themes. Everyday routine (bath, tea, meals,
  // sleep, commute, dishes) is left out, so the themes show where your time and attention really went.
  const THEMES = [
    { id: 'kids', name: 'Caring for the kids', emoji: '🧒', re: /\b(kids?|kiddos?|son|sons|daughters?|children|child|toddler|baby|babies|school|bus stop|school bus|homework|daycare|preschool|playdate|bedtime|diapers?|teacher|tuition|pick(ed)?[ -]?up (the )?(kids?|son|daughter)|drop(ped)?[ -]?off|younger one|older one|little one)\b/i },
    { id: 'events', name: 'Planning events and outings', emoji: '🎉', re: /\b(events?|party|parties|birthday|celebrat\w*|recital|tournament|concert|festival|trip|vacation|holiday|wedding|invit(e|es|ed|ation|ations)|rsvp|tickets for|decorat\w*|gifts?|anniversary|outing|playdate|sleepover|halloween|thanksgiving|christmas|diwali|potluck|program|annual day|game day|match)\b/i },
    { id: 'work', name: 'Work', emoji: '💼', re: /\b(work(ed|ing)?|job|office|meetings?|boss|manager|clients?|projects?|deadlines?|e-?mails?|reports?|presentations?|team|colleagues?|co-?workers?|stand-?up|deploy\w*|cod(e|ed|ing)|interview\w*|slack|jira|sprint|deck|spreadsheets?|stakeholders?|release\w*|customers?|shift|tickets? (in|on) jira|demo|review(ed)? (the )?(doc|pr|code))\b/i },
    { id: 'family', name: 'Family and relationships', emoji: '❤️', re: /\b(wife|husband|spouse|partner|mom|mum|dad|mother|father|parents?|in-?laws?|brother|sister|grand\w*|family|relatives?|cousins?|aunt|uncle|date night)\b/i },
    { id: 'health', name: 'Health and fitness', emoji: '💪', re: /\b(walk(ed|ing)?|run|ran|running|jog\w*|gym|work ?out|workouts?|yoga|swim\w*|swam|bik(e|ed|ing)|cycl\w*|hik\w*|steps|exercis\w*|stretch\w*|weights|pilates|tennis|pickleball|cricket|soccer|football|basketball|badminton|treadmill|push-?ups|doctor|dentist|clinic|hospital|therapy|therapist|medicine|meds|sick|fever|headache|checkup|check-up|physio\w*)\b/i },
    { id: 'home', name: 'Home and projects', emoji: '🏠', re: /\b(clean(ed|ing)?|vacuum\w*|tid(y|ied|ying)|mopp?\w*|declutter\w*|organi[sz](e|ed|ing) the|garden\w*|yard|mow\w*|repair\w*|fix(ed|ing)? the|plumber|electrician|contractor|paint(ed|ing)? the|garage|furniture|assembl\w*|install(ed|ing)?|renovat\w*|bathroom|kitchen)\b/i },
    { id: 'social', name: 'Friends and social', emoji: '🧑‍🤝‍🧑', re: /\b(friends?|met up|meet ?up|hang(ing)? out|hung out|neighbou?rs?|guests?|visitors?|catch(ing)? up|caught up|game night|get-?together|potluck)\b/i },
    { id: 'errands', name: 'Errands and money', emoji: '🛒', re: /\b(groceries|grocery|store|shopping|shop(ped)?|bank|post office|pharmacy|car wash|bought|buy(ing)?|appointments?|bills?|paid|pay(ing)?|dmv|returned|costco|target|amazon|packages?|oil change|haircut|tax(es)?|insurance|budget|finances?)\b/i },
    { id: 'learning', name: 'Learning and growth', emoji: '📚', re: /\b(read(ing)?|books?|courses?|learn\w*|stud(y|ied|ying)|class(es)?|podcasts?|tutorials?|practi[cs]\w*|lectures?|certification\w*|lessons?|articles?|journal(ed|ing)?|meditat\w*)\b/i },
    { id: 'cooking', name: 'Cooking and food', emoji: '🍳', re: /\b(cook(ed|ing)?|bak(e|ed|ing)|recipes?|meal prep|made (the )?(dinner|lunch|breakfast|biryani|curry|pasta|pizza|cake|food)|restaurant|dinner out|ate out|takeout)\b/i },
    { id: 'fun', name: 'Fun and downtime', emoji: '🎈', re: /\b(movies?|netflix|tv|shows?|video games?|gaming|hobby|hobbies|music|guitar|piano|drawing|park|beach|relax(ed|ing)?|chill(ed|ing)?|day off|lazy)\b/i }
  ];
  // Everyday routine: never a "top thing" on its own.
  const ROUTINE = /\b(bath(ed)?|shower(ed)?|brush(ed)? (my )?teeth|woke up|wake up|got up|get up|got ready|get ready|went to (bed|sleep)|go to (bed|sleep)|slept|sleep|nap(ped)?|made (myself |me |some |a |the )?(cup of )?(tea|coffee|chai)|(tea|coffee|chai)\b|(had|have|having|ate|eat|eating|grabbed) (my |some |a |the |quick )?(breakfast|lunch|dinner|snack|meal)|\bate\b|dishwasher|dishes|laundry|(took|take) out the (trash|garbage|recycling)|made (the )?bed|got dressed|showered)\b/i;
  // Getting to work counts a little towards Work, but is never shown as a highlight.
  const COMMUTE = /\b((drove|drive|driving|went|go|going|got|came|reached|left|headed|commut\w*) (in )?(to |for |from )?(the )?(work|office)|commut\w*|went to (the )?office|reached (the )?office|parked)\b/i;
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, couple: 2, few: 3, half: 0.5 };
  // Rough hours you mentioned: "2 hours", "half an hour", "all day", "whole morning".
  function hoursIn(text) {
    let t = String(text || '').toLowerCase();
    let h = 0, m;
    if (/half an? hour/.test(t)) { h += 0.5; t = t.replace(/half an? hour/g, ' '); }
    const re = /\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|couple of|few)\s*(hours?|hrs?|minutes?|mins?)\b/g;
    while ((m = re.exec(t)) !== null) {
      const n = parseFloat(m[1]) || NUM[m[1].split(' ')[0]] || 1;
      h += /^h/.test(m[2]) ? n : n / 60;
    }
    if (/\b(all|whole|entire) day\b/.test(t)) h += 6;
    else if (/\b(all|whole|entire) (morning|afternoon|evening|night)\b/.test(t)) h += 3;
    return Math.min(h, 12);
  }
  const KID_RE = THEMES[0].re;

  // Rank life themes by time and emphasis. Returns up to `max` themes, each with examples you said.
  function lifeThemes(list, max) {
    max = max || 5;
    const stats = new Map();
    const dayCount = new Set(list.map(dayOf)).size;
    // Things you say almost every day are routine for you, even if they aren't on the list.
    const itemDays = new Map();
    list.forEach(e => analyze(e).items.forEach(i => {
      const k = itemKey(i); const s = itemDays.get(k) || new Set(); s.add(dayOf(e)); itemDays.set(k, s);
    }));
    const habitual = (k) => dayCount >= 4 && (itemDays.get(k) || new Set()).size / dayCount >= 0.6;
    let moodSum = 0;
    list.forEach(e => {
      const a = analyze(e);
      moodSum += a.mood;
      const seenHere = new Set();
      clauses(e.text).forEach(c => {
        const commute = COMMUTE.test(c);
        if (!commute && ROUTINE.test(c)) return;
        const ws = (c.match(/\S+/g) || []).length;
        if (ws < 2) return;
        const hrs = hoursIn(c);
        let score = commute ? 0.25 : 1 + Math.min(ws, 24) / 8 + hrs * 1.5 + (IMPORTANT.test(c) ? 1 : 0) + Math.abs(moodRaw(c)) * 0.3;
        const ids = commute ? ['work'] : THEMES.filter(t => t.re.test(c)).map(t => t.id);
        ids.forEach(id => {
          const s = stats.get(id) || { id, score: 0, hours: 0, mentions: 0, days: new Set(), entries: new Map(), examples: [], kidsEvents: 0, events: 0 };
          s.score += score / Math.max(1, ids.length * 0.75);
          s.hours += commute ? 0 : hrs;
          s.days.add(dayOf(e));
          s.entries.set(e.id, a.mood);
          if (!seenHere.has(id)) { s.mentions++; seenHere.add(id); }
          if (id === 'events') { s.events++; if (KID_RE.test(c) || KID_RE.test(e.text)) s.kidsEvents++; }
          if (!commute) {
            const done = thingsDone(c)[0];
            let ex = done || capFirst(trimTail(c.split(/\s+/).slice(0, 9)));
            const k = itemKey(ex);
            if (k && !ROUTINE.test(ex)) s.examples.push({ text: ex, k, score: habitual(k) ? score / 4 : score });
          }
          stats.set(id, s);
        });
      });
    });
    const overall = list.length ? moodSum / list.length : 0;
    const shownAbove = new Set(); // one example shows under one theme only
    return [...stats.values()].filter(s => s.score >= 1).sort((a, b) => b.score - a.score).slice(0, max).map(s => {
      const theme = THEMES.find(t => t.id === s.id);
      const seen = new Set();
      const ranked = s.examples.sort((a, b) => b.score - a.score).filter(x => {
        if (isDup(x.k, seen)) return false; seen.add(x.k); return true;
      });
      const fresh = ranked.filter(x => !shownAbove.has(x.k));
      const examples = (fresh.length ? fresh : ranked.slice(0, 1)).slice(0, 3).map(x => { shownAbove.add(x.k); return x.text; });
      const moods = [...s.entries.values()];
      const mood = moods.reduce((t, v) => t + v, 0) / moods.length;
      const name = s.id === 'events' && s.events && s.kidsEvents / s.events >= 0.5 ? "Planning the kids' events" : theme.name;
      return { id: s.id, name, emoji: theme.emoji, score: s.score, days: s.days.size, mentions: s.mentions,
        hours: Math.round(s.hours * 2) / 2, examples, mood, moodDiff: mood - overall, entries: moods.length, dayList: [...s.days].sort() };
    });
  }

  // Themes linked to a better or worse mood (K3).
  // With 3+ days that have the theme and 3+ days without it, compare those days (sure).
  // With less data, compare the theme's updates with your usual mood (early hint).
  function moodLinks(list) {
    if (list.length < 4) return { lifts: [], weighs: [] };
    const byDay = {};
    list.forEach(e => { (byDay[dayOf(e)] = byDay[dayOf(e)] || []).push(analyze(e).mood); });
    const dayMood = {};
    Object.keys(byDay).forEach(k => { dayMood[k] = byDay[k].reduce((t, v) => t + v, 0) / byDay[k].length; });
    const allDays = Object.keys(dayMood);
    const avg = (ks) => ks.reduce((t, k) => t + dayMood[k], 0) / ks.length;
    const rows = lifeThemes(list, THEMES.length).filter(t => t.entries >= 2 && t.entries < list.length).map(t => {
      const withD = t.dayList, without = allDays.filter(k => !withD.includes(k));
      if (withD.length >= 3 && without.length >= 3) {
        const a = avg(withD), b = avg(without);
        return { id: t.id, name: t.name, emoji: t.emoji, mood: a, other: b, diff: a - b, entries: t.entries,
          daysWith: withD.length, daysWithout: without.length, days: withD, sure: true };
      }
      return { id: t.id, name: t.name, emoji: t.emoji, mood: t.mood, other: null, diff: t.moodDiff, entries: t.entries,
        daysWith: withD.length, daysWithout: without.length, days: withD, sure: false };
    });
    return {
      lifts: rows.filter(t => t.diff >= 0.35).sort((a, b) => b.sure - a.sure || b.diff - a.diff).slice(0, 3),
      weighs: rows.filter(t => t.diff <= -0.35).sort((a, b) => b.sure - a.sure || a.diff - b.diff).slice(0, 3)
    };
  }

  // ---------- One more question (K2) ----------
  // One short follow-up, picked from what you just said. key lets the app avoid repeating itself.
  function followUp(e) {
    const text = String((e && e.text) || '');
    if ((text.match(/\S+/g) || []).length < 4) return null;
    const a = analyze(e);
    const has = (t) => a.tags.includes(t);
    const loop = openLoops(text).filter(makesSense)[0];
    const kids = KID_RE.test(text);
    const rules = [
      [loop, 'loop', `What's the first small step for “${loop && lower(loop)}”?`],
      [has('Work') && a.mood <= -1, 'work-low', 'What made work feel heavy?'],
      [kids && a.mood <= -1, 'kids-low', 'What would make things easier with the kids?'],
      [a.mood <= -1, 'low', 'What would help a little right now?'],
      [has('Work') && a.mood >= 1, 'work-high', 'What went well at work?'],
      [kids && a.mood >= 1, 'kids-high', 'What was the best moment with the kids?'],
      [(has('Family') || has('Kids')) && a.mood >= 1, 'family-high', 'What made that time together good?'],
      [a.mood >= 1.5, 'high', 'What made it so good?'],
      [has('Sports'), 'sports', 'How did the game go?'],
      [has('Exercise'), 'exercise', 'How did you feel afterwards?'],
      [has('Social'), 'social', 'What did you talk about?'],
      [has('Learning'), 'learning', "What's one thing you took away?"],
      [has('Health'), 'health', 'How are you feeling now?'],
      [kids, 'kids', 'How are the kids doing?'],
      [has('Work'), 'work', "What's the one work thing on your mind?"]
    ];
    const hit = rules.filter(r => r[0]).map(r => ({ key: r[1], q: r[2] }));
    return hit.length ? hit : null; // in order of fit; the app skips ones asked lately
  }

  // ---------- "How did it go?" callbacks (K4) ----------
  // Spots plans with a day attached: "dentist appointment tomorrow", "interview on Friday", "party on the 12th".
  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const PLAN_LEAD = /^(and |so |also |then |but )?(i|we)?\s*('ve|'m|'ll|have|has|had|got|will|am|are|is|need to|have to|gotta|plan to|planning to|going to|gonna)?\s*(got |have |a |an |my |our |the )*/i;
  const NOT_PLAN = /\b(was|were|went|did|had|yesterday|last)\b/i;
  function futureMentions(e) {
    const out = [];
    const day = dayOf(e);
    const base = parseKey(day);
    String(e.text || '').replace(/[’]/g, "'").split(/[.!?;\n]+/).forEach(sentence => {
      const s = sentence.trim();
      if (!s || NOT_PLAN.test(s)) return;
      let target = null, m;
      const low = s.toLowerCase();
      if (/\btomorrow\b/.test(low)) target = addDays(day, 1);
      else if ((m = low.match(/\b(?:on|this|next|coming)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
        const want = WEEKDAYS.indexOf(m[1]);
        let n = (want - base.getDay() + 7) % 7 || 7;
        target = addDays(day, n);
      } else if ((m = low.match(/\bon the (\d{1,2})(?:st|nd|rd|th)\b/)) || (m = low.match(new RegExp('\\bon (' + MONTHS.join('|') + ') (\\d{1,2})(?:st|nd|rd|th)?\\b')))) {
        let d, mo;
        if (m.length === 2) { d = +m[1]; mo = base.getMonth(); if (d <= base.getDate()) mo++; }
        else { mo = MONTHS.indexOf(m[1]); d = +m[2]; }
        const t = new Date(base.getFullYear() + (mo < base.getMonth() ? 1 : 0), mo, d);
        if (t.getDate() === d) target = dateKey(t);
      }
      if (!target || target <= day || target > addDays(day, 31)) return;
      // What's happening: the sentence without the time words and the lead-in.
      let what = s.replace(/\b(tomorrow( morning| afternoon| evening| night)?|(on|this|next|coming) (sunday|monday|tuesday|wednesday|thursday|friday|saturday)( morning| afternoon| evening| night)?|on the \d{1,2}(st|nd|rd|th)|on [a-z]+ \d{1,2}(st|nd|rd|th)?)\b/gi, ' ')
        .replace(/\s+/g, ' ').trim();
      what = what.split(/,\s*|\s+(?:and then|but|so)\s+/i).find(c => c.split(/\s+/).length >= 2) || what;
      what = what.replace(PLAN_LEAD, '').trim();
      const ws = trimTail(what.split(/\s+/).slice(0, 9));
      const words2 = words(ws);
      if (words2.length < 1 || !words2.some(w => w.length > 3 && !STOP.has(w))) return;
      if (/[^a-z0-9 '’&-]/i.test(ws)) return;
      out.push({ text: ws, day: target, from: day, key: e.id + '|' + itemKey(ws) });
    });
    return out;
  }

  const SLOTS = [
    { name: 'Night', from: 0, to: 6 }, { name: 'Early', from: 6, to: 9 }, { name: 'Morn', from: 9, to: 12 },
    { name: 'Aftn', from: 12, to: 17 }, { name: 'Eve', from: 17, to: 21 }, { name: 'Late', from: 21, to: 24 }
  ];

  function periodDigest(allEntries, kind, anchorKey, opts) {
    opts = opts || {};
    const { start, end } = periodRange(kind, anchorKey, opts.weekStart);
    const inRange = allEntries.filter(e => { const k = dayOf(e); return k >= start && k <= end; });
    const byDay = {};
    inRange.forEach(e => { (byDay[dayOf(e)] = byDay[dayOf(e)] || []).push(e); });
    const dayKeys = Object.keys(byDay).sort();
    const days = dayKeys.map(k => dayDigest(byDay[k], { pins: (opts.pins || {})[k], edit: (opts.edits || {})[k] }));
    const allDays = daysIn(start, end);
    const totalDays = allDays.length;

    // Mood per day and rolling 7-day average.
    const moodByDay = {};
    days.forEach(d => { moodByDay[d.day] = d.mood.avg; });
    const rolling = {};
    allDays.forEach(k => {
      const vals = [];
      for (let i = 0; i < 7; i++) { const v = moodByDay[addDays(k, -i)]; if (v !== undefined) vals.push(v); }
      if (vals.length && moodByDay[k] !== undefined) rolling[k] = vals.reduce((s, v) => s + v, 0) / vals.length;
    });

    // Top things: frequency first, then how often they made a day's top 3.
    const itemCounts = new Map();
    days.forEach(d => {
      d.items.forEach(i => {
        const k = itemKey(i);
        const c = itemCounts.get(k) || { text: i, n: 0, top: 0 };
        c.n++; itemCounts.set(k, c);
      });
      d.top3.forEach(t => {
        const k = itemKey(t.text);
        const c = itemCounts.get(k);
        if (c) c.top++;
        else if (t.edited) itemCounts.set(k, { text: t.text, n: 1, top: 1 }); // your own wording
      });
    });
    const topItems = [...itemCounts.values()].sort((a, b) => (b.n + b.top) - (a.n + a.top)).slice(0, 5);
    const themes = lifeThemes(inRange, 5);
    const links = moodLinks(inRange);

    // Days with each tag (habit view).
    const tagDays = {};
    days.forEach(d => d.tags.forEach(t => { tagDays[t.tag] = (tagDays[t.tag] || 0) + 1; }));
    const habits = Object.entries(tagDays).filter(([t]) => t !== 'Other')
      .map(([tag, n]) => ({ tag, days: n })).sort((a, b) => b.days - a.days);

    // Heatmap: weekday x time slot. weekday 0 = Monday.
    const heat = Array.from({ length: 7 }, () => SLOTS.map(() => ({ n: 0, mood: 0 })));
    inRange.forEach(e => {
      const d = new Date(e.ts);
      const wd = (d.getDay() + 6) % 7;
      const si = SLOTS.findIndex(s => d.getHours() >= s.from && d.getHours() < s.to);
      const cell = heat[wd][si];
      cell.n++; cell.mood += analyze(e).mood;
    });
    heat.forEach(r => r.forEach(c => { c.mood = c.n ? c.mood / c.n : 0; }));

    // Mood by month (for the year view).
    const byMonth = [];
    if (kind === 'year') {
      for (let m = 0; m < 12; m++) {
        const ds = days.filter(d => parseKey(d.day).getMonth() === m);
        byMonth.push({ month: m, days: ds.length, mood: ds.length ? ds.reduce((s, d) => s + d.mood.avg, 0) / ds.length : null,
          top: countTags(inRange.filter(e => parseKey(dayOf(e)).getMonth() === m)).filter(t => !['Other', 'Feelings'].includes(t.tag))[0] });
      }
    }

    const tags = countTags(inRange);
    const moodAvg = days.length ? days.reduce((s, d) => s + d.mood.avg, 0) / days.length : null;
    const best = days.length > 1 ? days.slice().sort((a, b) => b.mood.avg - a.mood.avg || b.count - a.count)[0] : null;
    const worst = days.length > 1 ? days.slice().sort((a, b) => a.mood.avg - b.mood.avg || b.count - a.count)[0] : null;

    // Compare with the period before.
    let compare = null;
    if (opts.compare !== false) {
      const prev = periodDigest(allEntries, kind, shiftPeriod(kind, start, -1), Object.assign({}, opts, { compare: false }));
      if (prev.days.length) {
        const prevTags = {}; prev.tags.forEach(t => { prevTags[t.tag] = t.count; });
        const nowTags = {}; tags.forEach(t => { nowTags[t.tag] = t.count; });
        const scale = days.length && prev.days.length ? days.length / prev.days.length : 1;
        const changes = TAG_NAMES.filter(t => t !== 'Other' && t !== 'Feelings').map(t => {
          const a = nowTags[t] || 0, b = (prevTags[t] || 0) * scale;
          return { tag: t, diff: a - b, now: a, before: prevTags[t] || 0 };
        }).filter(c => Math.abs(c.diff) >= 2 && (c.now + c.before) >= 3).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff)).slice(0, 3);
        compare = { moodDiff: moodAvg != null && prev.moodAvg != null ? moodAvg - prev.moodAvg : null, changes };
      }
    }

    const name = kind === 'week' ? 'week' : kind === 'month' ? 'month' : 'year';
    const lines = [];
    if (days.length) {
      const theme = tags.filter(t => !['Other', 'Feelings'].includes(t.tag)).slice(0, 3).map(t => t.tag.toLowerCase());
      lines.push(`You journaled ${days.length} of ${totalDays} days this ${name}${theme.length && !themes.length ? `, mostly about ${listJoin(theme)}` : ''}.`);
      if (moodAvg != null) {
        let m = `Overall mood was ${lower(moodLabel(moodAvg))}`;
        if (compare && compare.moodDiff != null && Math.abs(compare.moodDiff) >= 0.3) m += compare.moodDiff > 0 ? `, better than last ${name}` : `, lower than last ${name}`;
        if (best && worst && best.day !== worst.day && best.mood.avg - worst.mood.avg >= 0.5) {
          const fmt = (k) => parseKey(k).toLocaleDateString(undefined, kind === 'week' ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
          m += `. Best day: ${fmt(best.day)}; toughest: ${fmt(worst.day)}`;
        }
        lines.push(m + '.');
      }
      if (compare && compare.changes.length) {
        lines.push('Compared with last ' + name + ': ' + listJoin(compare.changes.map(c => `${c.diff > 0 ? 'more' : 'less'} ${c.tag.toLowerCase()}`)) + '.');
      } else if (themes.length) {
        lines.push(`Most of your time went to ${listJoin(themes.slice(0, 3).map(t => lower(t.name)))}.`);
      } else if (topItems.length) {
        lines.push(`Main things: ${listJoin(topItems.slice(0, 3).map(t => lower(t.text)))}.`);
      }
    }

    return { kind, start, end, totalDays, days, entries: inRange.length, tags, habits, topItems, themes, links, moodByDay, rolling,
      heat, slots: SLOTS.map(s => s.name), byMonth, moodAvg, best, worst, compare, summary: lines };
  }

  // ---------- Year Wrapped (K1) ----------
  const PERSONAS = [
    { when: ['kids', 'work'], name: 'The Juggler', line: 'Kids and work, kept in the air all year.' },
    { when: ['kids', 'events'], name: 'The Party Planner', line: 'Birthdays, recitals and outings: you made them happen.' },
    { when: ['kids'], name: 'The Family Captain', line: 'The kids were at the centre of your year.' },
    { when: ['work', 'learning'], name: 'The Builder', line: 'Heads down, getting better at things.' },
    { when: ['work'], name: 'The Steady Hand', line: 'Work got your attention, day after day.' },
    { when: ['health'], name: 'The Mover', line: 'You kept moving this year.' },
    { when: ['family'], name: 'The Heart of the Home', line: 'Family came first.' },
    { when: ['social'], name: 'The Connector', line: 'You kept your people close.' },
    { when: ['home'], name: 'The Fixer', line: 'The house got a lot of love.' }
  ];
  function yearWrapped(allEntries, anchorKey, opts) {
    const p = periodDigest(allEntries, 'year', anchorKey, Object.assign({}, opts, { compare: false }));
    if (!p.days.length) return null;
    const keys = p.days.map(d => d.day);
    let run = 1, best = 1;
    for (let i = 1; i < keys.length; i++) { run = addDays(keys[i - 1], 1) === keys[i] ? run + 1 : 1; best = Math.max(best, run); }
    const months = p.byMonth.filter(m => m.days);
    const happiest = months.length > 1 ? months.slice().sort((a, b) => b.mood - a.mood || b.days - a.days)[0] : null;
    const inRange = allEntries.filter(e => { const k = dayOf(e); return k >= p.start && k <= p.end; }).sort((a, b) => a.ts.localeCompare(b.ts));
    // One quote per month: the most heartfelt sentence you said, kept short.
    const quotes = [];
    for (let m = 0; m < 12; m++) {
      const cands = [];
      inRange.filter(e => parseKey(dayOf(e)).getMonth() === m).forEach(e => {
        String(e.text).split(/[.!?\n]+/).forEach(x => {
          const t = x.trim(); const n = (t.match(/\S+/g) || []).length;
          if (n >= 4 && n <= 18 && !ROUTINE.test(t)) cands.push({ text: capFirst(t), score: moodRaw(t) + (IMPORTANT.test(t) ? 1.5 : 0) + n / 20, day: dayOf(e) });
        });
      });
      if (cands.length) quotes.push(Object.assign({ month: m }, cands.sort((a, b) => b.score - a.score)[0]));
    }
    const ids = p.themes.slice(0, 2).map(t => t.id);
    const persona = PERSONAS.find(x => x.when.every(w => ids.includes(w))) || PERSONAS.find(x => x.when.length === 1 && x.when[0] === ids[0]) ||
      { name: 'The Storyteller', line: 'You showed up and said how it was.' };
    const words = inRange.reduce((t, e) => t + analyze(e).words, 0);
    const things = p.days.reduce((t, d) => t + d.items.length, 0);
    return { year: parseKey(p.start).getFullYear(), p, daysLogged: keys.length, longestRun: best, happiest, quotes, persona, words, things,
      first: inRange[0], last: inRange[inRange.length - 1], themeByMonth: months.map(m => ({ month: m.month, top: lifeThemes(inRange.filter(e => parseKey(dayOf(e)).getMonth() === m.month), 1)[0] || null })) };
  }

  // ---------- Copy for Claude ----------
  function claudePrompt(kind, allEntries, anchorKey, opts) {
    opts = opts || {};
    const fmtTime = (e) => new Date(e.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const fmtDay = (k) => parseKey(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    if (kind === 'day') {
      const list = allEntries.filter(e => dayOf(e) === anchorKey).sort((a, b) => a.ts.localeCompare(b.ts));
      return [
        `These are my voice-journal notes from ${fmtDay(anchorKey)}. Please:`,
        '1. Summarize my day in 2 to 3 plain sentences.',
        '2. List my top 3 things from the day, with one short reason each.',
        '3. Describe how my mood moved through the day.',
        'Only use what is in the notes.',
        '',
        ...list.map(e => `[${fmtTime(e)}] ${e.text}`)
      ].join('\n');
    }
    const p = periodDigest(allEntries, kind, anchorKey, opts);
    const raw = p.days.reduce((n, d) => n + d.words, 0);
    const head = [
      `These are my voice-journal notes for the ${kind} of ${fmtDay(p.start)} to ${fmtDay(p.end)}. Please:`,
      `1. Summarize my ${kind} in 3 to 4 plain sentences.`,
      `2. List the top 5 things I did or dealt with.`,
      '3. Point out any patterns in my mood, energy or habits, and anything worth changing next ' + kind + '.',
      'Only use what is in the notes.',
      ''
    ];
    if (raw <= 20000) {
      const body = [];
      p.days.forEach(d => {
        body.push(`## ${fmtDay(d.day)}`);
        allEntries.filter(e => dayOf(e) === d.day).sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => body.push(`[${fmtTime(e)}] ${e.text}`));
        body.push('');
      });
      return head.concat(body).join('\n').trim();
    }
    // Too long to paste comfortably: send day digests instead of every word.
    return head.concat(['(Daily summaries, made by the app from my notes.)', '']).concat(p.days.map(d =>
      `## ${fmtDay(d.day)}\n${d.summary}\nTags: ${d.tags.map(t => t.tag).join(', ')}. Mood: ${moodLabel(d.mood.avg)}.`)).join('\n');
  }


  // ---------- Forgiving streak (K6) ----------
  // A run of days where one missed day a week is a rest day, not a break. Today only counts once you log;
  // an empty today never breaks the run. Also counts days logged this month and spots a gap ("Welcome back").
  function rhythm(dayList, today, weekStart) {
    const days = new Set(dayList);
    const ws = weekStart === 0 ? 0 : 1;
    const weekOf = (k) => periodRange('week', k, ws).start;
    let k = days.has(today) ? today : addDays(today, -1);
    let run = 0, rests = 0, pending = null;
    const restWeeks = new Set();
    for (let i = 0; i < 4000; i++) {
      if (days.has(k)) { run++; if (pending) { rests++; restWeeks.add(pending); pending = null; } }
      else {
        const w = weekOf(k);
        if (pending || restWeeks.has(w)) break; // two missed days in a row, or a second one in the same week
        pending = w;
      }
      k = addDays(k, -1);
    }
    const monthStart = today.slice(0, 8) + '01';
    let monthDays = 0;
    days.forEach(d => { if (d >= monthStart && d <= today) monthDays++; });
    const before = [...days].filter(d => d < today).sort();
    const last = before.length ? before[before.length - 1] : null;
    const away = last ? Math.round((parseKey(today) - parseKey(last)) / 864e5) - 1 : 0; // whole days missed
    // Rest day still free this week?
    const restLeft = !restWeeks.has(weekOf(today)) && !(pending === weekOf(today));
    return { run, rests, restLeft, monthDays, monthLength: parseKey(today).getDate(), last, away,
      welcomeBack: !!last && away >= 2 };
  }

  // Missed days (catch-up): days in the last `lookback` days (not today) with no entry, oldest first.
  // Only counts days on or after the first day ever logged, so a new user isn't told they "missed" days.
  function missedDays(dayList, today, lookback) {
    const days = new Set(dayList);
    const first = [...days].sort()[0];
    if (!first) return [];
    const out = [];
    for (let i = Math.max(1, lookback || 7); i >= 1; i--) {
      const k = addDays(today, -i);
      if (k >= first && !days.has(k)) out.push(k);
    }
    return out;
  }

  // Average mood per logged day, from each entry's mood.
  function dayMoods(list, opt) {
    const by = {};
    const score = opt && opt.noSleep ? (e) => moodWithoutSleep(e) : (e) => analyze(e).mood;
    list.forEach(e => { (by[dayOf(e)] = by[dayOf(e)] || []).push(score(e)); });
    const out = {};
    Object.keys(by).forEach(k => { const v = by[k].filter(x => x != null); if (v.length) out[k] = v.reduce((t, x) => t + x, 0) / v.length; });
    return out;
  }

  // ---------- Best day of the week (K12) ----------
  // dayMood = { 'YYYY-MM-DD': avg }. 7 bars (0 = Sunday), and a plain line once there is enough data:
  // 10+ days, 4+ weekdays seen, the best weekday seen 2+ times and clearly above your usual mood.
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function weekdayMoods(dayMood) {
    const keys = Object.keys(dayMood);
    const bars = DAY_NAMES.map((name, dow) => ({ dow, name, n: 0, avg: null, sum: 0 }));
    keys.forEach(k => { const b = bars[parseKey(k).getDay()]; b.n++; b.sum += dayMood[k]; });
    bars.forEach(b => { b.avg = b.n ? b.sum / b.n : null; delete b.sum; });
    const all = keys.length ? keys.reduce((t, k) => t + dayMood[k], 0) / keys.length : null;
    const seen = bars.filter(b => b.n >= 2);
    let best = null, worst = null, line = '';
    const need = Math.max(0, 10 - keys.length);
    if (!need && bars.filter(b => b.n).length >= 4 && seen.length >= 2) {
      // Only call out a weekday that clearly stands apart from a typical weekday (the median).
      const sorted = seen.slice().sort((a, b) => b.avg - a.avg || b.n - a.n);
      const mids = sorted.map(b => b.avg);
      const mid = mids.length % 2 ? mids[(mids.length - 1) / 2] : (mids[mids.length / 2 - 1] + mids[mids.length / 2]) / 2;
      if (sorted[0].avg - mid >= 0.4 && sorted[0].avg - all >= 0.25) best = sorted[0];
      if (mid - sorted[sorted.length - 1].avg >= 0.4 && all - sorted[sorted.length - 1].avg >= 0.25) worst = sorted[sorted.length - 1];
      if (best && worst && best.dow === worst.dow) worst = null;
    }
    if (best && worst) line = `Your best days are usually ${best.name}s, and the toughest ${worst.name}s.`;
    else if (best) line = `Your best days are usually ${best.name}s.`;
    else if (worst) line = `Your toughest days are usually ${worst.name}s.`;
    if (!line && !need) line = 'No weekday stands out yet. Your mood is about the same across the week.';
    // Steadiness: how much your mood moves from day to day (spread of day moods).
    let steady = null;
    if (keys.length >= 7) {
      const sd = Math.sqrt(keys.reduce((t, k) => t + Math.pow(dayMood[k] - all, 2), 0) / keys.length);
      steady = sd < 0.5 ? 'steady' : sd < 1 ? 'some ups and downs' : 'big swings';
    }
    return { bars, all, best, worst, line, need, days: keys.length, steady };
  }

  // ---------- Sleep words (K14) ----------
  // Finds what you said about last night's sleep. Words win over hours ("slept well, 6 hours" is good).
  const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const SLEEP_POOR = /\b(slept (so |really |very |pretty )?(badly|poorly|terribly|awful(ly)?|bad|horribly|little|lightly)|(not|haven't|hadn't|didn't|did not|couldn't|could not|can't|cannot|barely|hardly|never|wasn't able to|unable to) (get to )?(sleep|slept|fall asleep)|(bad|poor|terrible|awful|rough|restless|sleepless|broken|horrible|short) (night'?s? sleep|nights?|sleep)|tossed and turned|insomnia|no sleep|woke up (at [0-9]\w*|in the middle of the night|several times|a lot|multiple times|so many times|tired)|kept waking( up)?|up all night|(short|low) on sleep|sleep[- ]deprived|lack of sleep|not enough sleep|need(ed)? more sleep|didn't get (much|enough) sleep)\b/i;
  const SLEEP_GOOD = /\b(slept (so |really |very |pretty )?(well|great|good|amazing(ly)?|soundly|deeply|in|like a (baby|log|rock))|(good|great|full|solid|restful|long|deep|decent|lovely|amazing) (night'?s? sleep|night of sleep|sleep)|well[- ]rested|woke up (refreshed|rested|feeling (great|good|fresh|rested))|caught up on sleep|got (a lot of|plenty of|enough) sleep)\b/i;
  const SLEEP_HOURS = /\b(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)( and a half)?\s*(?:hours?|hrs?)\s*(?:of\s+)?(?:sleep|shut-?eye)\b|\bslept\s+(?:for\s+)?(?:only\s+|just\s+|about\s+|around\s+|like\s+|maybe\s+)?(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)( and a half)?\s*(?:hours?|hrs?)\b/i;
  function sleepOf(text) {
    const t = String(text || '');
    const m = t.match(SLEEP_HOURS);
    let hours = null;
    if (m) {
      const raw = (m[1] || m[3]).toLowerCase();
      hours = (NUMW[raw] || parseFloat(raw)) + ((m[2] || m[4]) ? 0.5 : 0);
      if (!(hours > 0 && hours <= 14)) hours = null;
    }
    let q = null;
    if (SLEEP_POOR.test(t)) q = 'poor';
    else if (SLEEP_GOOD.test(t)) q = 'good';
    else if (hours != null) q = hours < 6 ? 'poor' : hours >= 7 ? 'good' : 'ok';
    if (!q) return null;
    return { q, hours };
  }
  // Mood of an entry with its sleep words left out, so "slept badly" doesn't count twice.
  function moodWithoutSleep(e) {
    if (e && typeof e.mood === 'number') return e.mood;
    const parts = clauses(String((e && e.text) || '')).filter(c => !sleepOf(c));
    if (!parts.length) return null;
    return moodScore(parts.join('. '));
  }
  // Sleep and mood over a list of entries: days after a poor night vs the other days.
  function sleepMood(list) {
    const nights = {};
    list.slice().sort((a, b) => a.ts.localeCompare(b.ts)).forEach(e => {
      const s = sleepOf(e.text);
      if (!s) return;
      const k = dayOf(e);
      const cur = nights[k];
      // The first thing you said about sleep that day wins, except a "poor" always beats an hours guess.
      if (!cur || (s.q === 'poor' && cur.q !== 'poor' && cur.fromHours)) nights[k] = { q: s.q, hours: s.hours, fromHours: !SLEEP_POOR.test(e.text) && !SLEEP_GOOD.test(e.text) };
      else if (cur.hours == null && s.hours != null) cur.hours = s.hours;
    });
    const mood = dayMoods(list, { noSleep: true });
    const keys = Object.keys(mood);
    const avg = (ks) => ks.length ? ks.reduce((t, k) => t + mood[k], 0) / ks.length : null;
    const poor = keys.filter(k => nights[k] && nights[k].q === 'poor');
    const good = keys.filter(k => nights[k] && nights[k].q === 'good');
    const others = keys.filter(k => !(nights[k] && nights[k].q === 'poor'));
    const hrs = Object.values(nights).map(n => n.hours).filter(h => h != null);
    return {
      mentions: Object.keys(nights).length,
      poor: { n: poor.length, mood: avg(poor), days: poor.sort() },
      good: { n: good.length, mood: avg(good), days: good.sort() },
      other: { n: others.length, mood: avg(others) },
      avgHours: hrs.length ? Math.round(hrs.reduce((t, h) => t + h, 0) / hrs.length * 2) / 2 : null,
      hoursN: hrs.length,
      sure: poor.length >= 3 && others.length >= 3,
      diff: poor.length && others.length ? avg(poor) - avg(others) : null,
      nights
    };
  }

  // ---------- Lift ideas on rough days (K13) ----------
  // From your own past: on low days that were followed by a better next day, what had you done that day?
  // Only things that came up on 2+ of those days, and more often than on low days that stayed low.
  const LIFTS = [
    { id: 'walk', label: 'a walk', re: /\b(walk(ed|ing|s)?|hik(e|ed|ing)|stroll(ed)?)\b/i },
    { id: 'exercise', label: 'some exercise', re: /\b(gym|work ?out|workout|worked out|yoga|run|ran|running|jog(ged|ging)?|swim(ming)?|swam|bike ride|biked|biking|cycl(ed|ing)|exercis\w*|pilates|tennis|pickleball|cricket|badminton|soccer|basketball|stretch(ed|ing))\b/i },
    { id: 'family', label: 'time with family', re: /\b(kids?|son|daughter|wife|husband|family|mom|mum|dad|mother|father|parents|brother|sister|children|spouse|partner)\b/i },
    { id: 'friends', label: 'time with friends', re: /\b(friends?|met up|hung out|hang(ing)? out|caught up|catch(ing)? up|called \w+|phone call with)\b/i },
    { id: 'outside', label: 'time outside', re: /\b(outside|outdoors|park|garden(ing)?|beach|fresh air|sunshine|nature|lake)\b/i },
    { id: 'rest', label: 'an early night or a rest', re: /\b(early night|(went|go|going) to (bed|sleep) early|slept early|nap(ped)?|rested|relax(ed|ing)?|took it easy)\b/i },
    { id: 'music', label: 'music', re: /\b(music|songs?|sang|singing|guitar|piano|playlist|concert)\b/i },
    { id: 'reading', label: 'reading', re: /\b(read (a|my|the)|reading|book)\b/i },
    { id: 'cooking', label: 'cooking something', re: /\b(cook(ed|ing)?|bak(ed|ing))\b/i },
    { id: 'calm', label: 'prayer or meditation', re: /\b(pray(ed|er|ing)?|meditat\w*|breathing|temple|church|mosque)\b/i }
  ];
  const isLow = (m) => m != null && m <= -0.5;
  function liftIdeas(list, today) {
    const past = list.filter(e => dayOf(e) < today);
    const mood = dayMoods(past);
    const textOf = {};
    past.forEach(e => { textOf[dayOf(e)] = (textOf[dayOf(e)] || '') + ' ' + e.text; });
    const lows = Object.keys(mood).filter(k => isLow(mood[k]) && mood[addDays(k, 1)] != null).sort();
    const up = lows.filter(k => mood[addDays(k, 1)] >= Math.max(0, mood[k] + 0.75));
    const stay = lows.filter(k => !up.includes(k));
    const ideas = LIFTS.map(l => {
      const u = up.filter(k => l.re.test(textOf[k]));
      const s = stay.filter(k => l.re.test(textOf[k]));
      return { id: l.id, label: l.label, n: u.length, of: up.length, days: u, rate: up.length ? u.length / up.length : 0, other: stay.length ? s.length / stay.length : 0 };
    }).filter(x => x.n >= 2 && x.rate > x.other).sort((a, b) => b.n - a.n || b.rate - a.rate).slice(0, 2);
    let line = '';
    if (ideas.length) {
      const days = [...new Set(ideas.flatMap(x => x.days))];
      line = `On past low days, ${listJoin(ideas.map(x => x.label)).replace(/ and /, ' or ')} came before a better next day (${days.length} of ${up.length} times).`;
      ideas.allDays = days.sort();
    }
    return { ideas, line, lows: lows.length, rebounds: up.length, days: ideas.allDays || [] };
  }


  // ---------- Tag check (Settings) ----------
  // Looks at your recent entries and suggests tag changes: extra tags that would catch a lot,
  // tags that never come up, and words that keep showing up in entries with no tag.
  const COMMON = new Set();
  ('about above after again against also always another anything around away back because been before being better big came come '
    + 'could day days does doing done down each even ever every feel feeling felt first from gave gets getting give going gone good '
    + 'got great have having here home into just keep kind know last later least left like little long look lot lots made make many '
    + 'maybe more morning most much need never next nice night nothing now okay once only other over pretty quite really right said '
    + 'same saw say says see seems should since some something still such sure take than thank that then there these they thing '
    + 'things think this those though thought through time today told tomorrow tonight took tried trying very want wanted was way '
    + 'week well went were what when where which while will with without would yeah year yesterday your afternoon evening finally '
    + 'actually almost already bit busy couple early else enough everything fine get guess hard let makes might mine must new off '
    + 'old own place put quick ready start started stuff talk talked tell them their yet gonna wanna kinda just also around until '
    + 'again whole minutes hours hour half while lunch dinner breakfast').split(' ').forEach(w => COMMON.add(w));
  function tagCheck(list, today, days) {
    days = days || 60;
    const from = addDays(today, -(days - 1));
    const recent = (list || []).filter(e => { const d = dayOf(e); return d >= from && d <= today; });
    const counts = {};
    let untagged = 0;
    const loose = [];
    recent.forEach(e => {
      const tags = analyze(e).tags;
      tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
      if (tags.length === 1 && tags[0] === 'Other') { untagged++; loose.push(e); }
    });
    const suggestions = [];
    if (recent.length >= 10) {
      // Extra tags that would catch a fair share of what you talk about.
      EXTRA_TAGS.filter(x => !TAG_NAMES.includes(x.name)).forEach(x => {
        const re = reOf(x.words);
        const n = recent.filter(e => re.test(e.text)).length;
        if (n >= Math.max(3, Math.ceil(recent.length * 0.08))) {
          const from = x.takeFrom && TAG_NAMES.includes(x.takeFrom) ? x.takeFrom : '';
          suggestions.push({ kind: 'extra', tag: x.name, n, from,
            text: from ? `${x.name} came up in ${n} entries. Give it its own tag instead of counting it as ${from}.`
              : `${x.name} came up in ${n} entries. Turn on a ${x.name} tag?` });
        }
      });
      // Words that keep showing up in entries with no tag.
      const wc = {}, seenIn = {};
      loose.forEach(e => new Set(words(e.text).filter(w => w.length >= 4 && !/'/.test(w) && !COMMON.has(w) && MOOD_WORDS[w] == null))
        .forEach(w => { wc[w] = (wc[w] || 0) + 1; seenIn[w] = (seenIn[w] || '') + e.id + ','; }));
      // One word per group of entries: "volunteered at the shelter with the dogs" gives one suggestion, not three.
      const groups = new Set();
      Object.keys(wc).filter(w => wc[w] >= 3).sort((a, b) => wc[b] - wc[a] || b.length - a.length || a.localeCompare(b))
        .filter(w => !groups.has(seenIn[w]) && groups.add(seenIn[w])).slice(0, 4)
        .forEach(w => suggestions.push({ kind: 'word', word: w, n: wc[w], text: `“${w}” came up in ${wc[w]} entries with no tag.` }));
    }
    if (recent.length >= 20) {
      // Core tags that never came up: offer to hide them so the lists stay short.
      CORE_TAGS.map(t => t.name).filter(t => TAG_NAMES.includes(t) && !counts[t])
        .forEach(t => suggestions.push({ kind: 'hide', tag: t, text: `${t} hasn't come up in ${days} days. Hide it to keep your tag lists short?` }));
    }
    return { days, entries: recent.length, untagged, counts, suggestions };
  }

  // ---------- Ideas under the mic (F5) ----------
  // A short list of things to talk about, best fit first: what's missing from today, then the time of day.
  const PROMPTS = {
    morning: ["What's the plan for today?", 'How did you sleep?', "What's one thing you want to get done today?", "How's your energy this morning?"],
    day: ['What have you got done so far?', "How's your energy right now?", 'Anything on your mind?', "What's taking most of your time today?",
      "What's one thing that went well so far?"],
    evening: ['What was the best part of today?', 'What did you get done today?', 'How did the day feel overall?',
      'Anything you want to remember from today?', 'What could have gone better today?'],
    past: ['What do you remember about that day?', 'What did you get done that day?', 'How did that day feel?', 'Who were you with that day?']
  };
  function micPrompts(todayList, hour, weekday, past) {
    if (past) return PROMPTS.past.slice();
    const list = todayList || [];
    const all = list.map(analyze);
    const has = (t) => all.some(a => a.tags.includes(t));
    const out = [];
    const part = hour >= 4 && hour < 12 ? 'morning' : hour < 17 && hour >= 12 ? 'day' : 'evening';
    if (list.length && all.every(a => a.raw === 0)) out.push('How are you feeling right now?');
    if (weekday >= 1 && weekday <= 5 && hour >= 12 && hour < 20 && TAG_NAMES.includes('Work') && !has('Work')) out.push('How did work go today?');
    if (part === 'evening' && !has('Family') && !has('Kids') && TAG_NAMES.includes('Family')) out.push('Any time with the family today?');
    if (part === 'evening' && !has('Exercise') && !has('Sports')) out.push('Did you get a chance to move today?');
    PROMPTS[part].forEach(q => out.push(q));
    return [...new Set(out)];
  }

  const api = { configureTags, cleanTagPrefs, tagWords, tagCheck, micPrompts, EXTRA_TAGS, CORE_TAGS, rhythm, missedDays, dayMoods, weekdayMoods, sleepOf, moodWithoutSleep, sleepMood, liftIdeas, LIFTS, DAY_NAMES, words, stem, clauses, capFirst, isDup, trimTail, ROUTINE, IMPORTANT, KID_RE, MONTHS, WEEKDAYS, dayOf, yearWrapped, followUp, futureMentions, lifeThemes, moodLinks, hoursIn, THEMES, cleanEdit, fixItems, openLoops, makesSense, loopClosedBy, applyFixes, findFix, tagSentence, TAG_NAMES, MOOD_LABELS, autoTags, moodRaw, moodScore, moodLabel, thingsDone, analyze, dayDigest, topThree,
    periodRange, shiftPeriod, periodDigest, claudePrompt, itemKey, dateKey, parseKey, addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Insights = api;
})(typeof window !== 'undefined' ? window : this);
