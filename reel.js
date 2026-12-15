/* Daily Voice "Day reel": a funny 30-second stick-figure video of your day.
 * Everything happens on the phone: scenes are drawn on a canvas, music and jingles are
 * made with Web Audio, and MediaRecorder turns it into a video you can save to Photos.
 * Nothing is uploaded.
 *
 * The day is told as a story: Morning, Afternoon and Evening chapters under a sky that moves
 * from sunrise to night, your people as a cast, music picked by your mood, and an ending with
 * your line of the day and your top 3. Vibes (Fun, Sitcom, Trailer, Documentary), a 15-second
 * cut and a private mode (no words of yours on screen) are options of the plan.
 */
(function (root) {
  'use strict';
  // Drawing happens in a 540 x 960 space; the canvas is SCALE times that (1080 x 1920, full HD).
  const W = 540, H = 960, FPS = 30, SCALE = 2;
  const TARGET = 36; // a full day: about 30 seconds of scenes plus the ending

  // ---------- Scene library ----------
  // Matched against each "thing done" (and its sentence). First match wins, so order matters.
  // name: a plain label, used in private mode and in the Trailer and Documentary captions.
  // At least 10 jokes each, so the same joke never comes back within 10 days.
  const LIB = [
    { id: 'pickup', name: 'school pickup', re: /pick(ed|ing)? up (the |my |our )?(kids?|son|daughter|children|little one)|school pick-?up|collected the kids?/i, bg: '#ffe9a8', sfx: 'tada',
      quips: ['Small human retrieved. Backpack heavier than the kid.', 'The pickup line: a test of patience.', '"How was school?" "Fine." Riveting.', 'Reunited. Snack demanded within 4 seconds.', 'Pickup achieved. Debrief: one word answers.',
        'Parking lot chess: grandmaster level.', 'Kid recovered. Lunchbox: mysterious.', 'The car became a snack bar.', 'Hug received. Day improved.', 'Mission: bring them home. Complete.'] },
    { id: 'homework', name: 'homework', re: /homework|assignment|spelling|worksheet|math practice|science project|helped (him|her|them|the kids?) (with|study)/i, bg: '#f4ecd8', sfx: 'ding',
      quips: ['Homework: harder than it looks. For the parent.', 'New math: confusing grown-ups since forever.', '"Just show your work." Showed confusion.', 'Pencil sharpened. Patience sharpened more.', 'Did we learn this? We did not learn this.',
        'Teacher mode: activated. Coffee: required.', 'Eraser worked harder than anyone.', 'Homework done. Nobody cried. Mostly.', 'A+ for effort. From me. To me.', 'Brain cells: borrowed from tomorrow.'] },
    { id: 'doctor', name: 'doctor visit', re: /doctor|dentist|clinic|hospital|check-?up|vaccin|pharmacy|physio|appointment with/i, bg: '#e3f4f7', sfx: 'ding',
      quips: ['Waiting room magazine: from 2009.', 'Said "ahh". Nailed it.', 'The doctor said I\'ll live. Bonus.', 'Paperwork: 40 forms. Visit: 4 minutes.', 'Brave patient. Sticker earned.',
        'Health: checked. Box: ticked.', 'The cold stethoscope. Nature\'s jump scare.', 'Took care of the body. It noticed.', 'Adulting level: booked AND showed up.', 'Lollipop for the patient. Obviously.'] },
    { id: 'sick', name: 'sick day', re: /\bsick\b|fever|cough|headache|migraine|\bflu\b|not feeling well|unwell|sore throat|\bcold\b and/i, bg: '#e6ecf2', sfx: 'wahwah',
      quips: ['Tissue count: concerning.', 'Blanket fort: medical grade.', 'Soup: the original medicine.', 'Body said "nope". Listened.', 'Rest is productive too. Science.',
        'Sneezed. Bless me.', 'Couch prescribed. Taken as directed.', 'Healing in progress. Do not disturb.', 'Tea, honey, and dramatic sighs.', 'Tomorrow: back to legend status.'] },
    { id: 'party', name: 'party', re: /birthday|party|celebrat|\bcake\b|anniversary|wedding|festival|diwali|christmas|new year|graduation/i, bg: '#ffe0f0', sfx: 'tada',
      quips: ['Cake: first priority. Speeches: second.', 'Danced. Like nobody was watching. They were.', 'Balloons up. Mood up.', 'Party mode: engaged.', 'Ate cake. No regrets. Some crumbs.',
        'Sang "Happy Birthday". Off key. With heart.', 'Confetti found for weeks to come.', 'Celebrated. Hard.', 'Photos: 200. Good ones: 3.', 'Best part of the party: the cake. Fight me.'] },
    { id: 'trip', name: 'trip', re: /airport|flight|\bflew\b|\bfly(ing)?\b|\btrip\b|travel|vacation|holiday|hotel|packed (the |my )?(bags?|suitcase)/i, bg: '#dff1ff', sfx: 'whoosh',
      quips: ['Packed 6 outfits. Wore 1.', 'Airport security: shoes off, dignity off.', 'Window seat secured. Life complete.', 'Adventure: loading.', 'Suitcase closed by sitting on it.',
        'Out of office. Into the world.', 'Snacks for the trip: eaten before the trip.', 'Travel day: 20% travel, 80% waiting.', 'New place, same tired face.', 'Passport: still a terrible photo.'] },
    { id: 'pray', name: 'quiet time', re: /pray|prayer|temple|church|mosque|puja|pooja|meditat|\bmass\b|gratitude|grateful/i, bg: '#efe6ff', sfx: 'chime',
      quips: ['Inner peace: located.', 'Deep breath in. Chaos out.', 'Quiet minute. Big reset.', 'Gratitude: unlocked.', 'Calm level: monk-ish.',
        'Soul: recharged.', 'Still. Present. Slightly hungry.', 'Peace found between the chaos.', 'Counted blessings. Lost count.', 'Mind: decluttered.'] },
    { id: 'sport', name: 'game', re: /cricket|soccer|football|tennis|badminton|basketball|baseball|golf|\bswim|pickleball|volleyball|hockey|(soccer|cricket|swim|dance|piano) (practice|class|lesson)/i, bg: '#dff5d8', sfx: 'whack',
      quips: ['Hit it. Somewhere.', 'Sporty spice: activated.', 'Coach of the year. Self-nominated.', 'Score: unclear. Fun: certain.', 'Athletic. For a while.',
        'Played like a pro. A tired pro.', 'The ball had other plans.', 'Cheered louder than the crowd.', 'Legs: not consulted.', 'Victory dance: rehearsed.'] },
    { id: 'bus', name: 'school run', re: /\bbus\b|school|drop(ped)?( off)? the kids?|took the (kid|kids|son|daughter)/i, bg: '#ffe9a8', sfx: 'honk',
      quips: ['Kid delivered. Bus: 1, parent: 0.', 'Mission: get small human on big yellow thing. Complete.', 'The bus waits for no one. Except today. Barely.', 'Shoes on. Bag packed. Miracle confirmed.', 'Morning sprint: personal best.',
        'Lunch packed. Hair brushed. Ish.', 'Waved until the bus was a dot.', '"Did you brush your teeth?" Classic.', 'School run: the daily marathon.', 'Delivered with 3 seconds to spare.'] },
    { id: 'laundry', name: 'laundry', re: /laundry|washing machine|wash(ed)? (the )?clothes|folded|ironed/i, bg: '#cdeffd', sfx: 'boing', noun: 'Laundry load',
      quips: ['The laundry is never done. It is only paused.', 'Where do the socks go? Nobody knows.', 'Spin cycle: machine 1, human 1.', 'Folded. Sort of. Rolled, really.', 'Clean clothes mountain: now a hill.',
        'One sock missing. As tradition demands.', 'Smells like victory. And detergent.', 'Washed, dried, will fold "later".', 'The chair of clothes: defeated.', 'Laundry: the boss level of chores.'] },
    { id: 'dishes', name: 'dishes', re: /dish/i, bg: '#d9f5e5', sfx: 'ding', noun: 'Dish round',
      quips: ['The plates multiply when nobody is looking.', 'Dishwasher: loaded like a game of Tetris.', 'Sparkling. For about four hours.', 'Sink: empty. Briefly.', 'Scrubbed like a champion.',
        'Who used 9 spoons? Investigation ongoing.', 'The pan soaked. Overnight. Classic.', 'Bubbles everywhere. Dignity intact.', 'Dishes done. Kitchen applauds.', 'Hands: pruney. Spirit: strong.'] },
    { id: 'garden', name: 'gardening', re: /garden|\bplant(ed|s|ing)?\b|\bmow(ed|ing)?\b|lawn|weed(ed|ing)|\brake(d)?\b|watered/i, bg: '#dff5d8', sfx: 'tweet',
      quips: ['Plants watered. Plants unimpressed.', 'Green thumb: getting greener.', 'Weeds: 0. Human: 1.', 'Talked to the plants. They listened.', 'Grew something. Feels powerful.',
        'Dirt under the nails. Joy in the heart.', 'The lawn looks like a magazine. A small one.', 'Garden goals: in progress.', 'Photosynthesis: supervised.', 'Nature: arranged by you.'] },
    { id: 'clean', name: 'cleaning', re: /clean|vacuum|tid(y|ied)|mop|sweep|swept|trash|garbage|declutter|organi[sz]ed/i, bg: '#efe3ff', sfx: 'whoosh', noun: 'Cleaning round',
      quips: ['Dust bunnies: evicted.', 'Clean enough for surprise guests. Almost.', 'Sweeping it under the rug was considered. Rejected.', 'Floors: shiny. Back: tired.', 'Found 3 coins and a mystery key.',
        'Declutter level: expert.', 'Vacuum: louder than the kids. Barely.', 'Trash out. Bad vibes out.', 'Tidy house, tidy mind. Allegedly.', 'Clean. Do not touch anything.'] },
    { id: 'meeting', name: 'meeting', re: /meeting|stand-?up|interview|presentation|presented|call with (the )?(team|client|boss|manager)|1:1|one on one|workshop/i, bg: '#e4e7ff', sfx: 'blah', noun: 'Meeting',
      quips: ['This meeting could have been an email.', 'Nodded wisely. Understood 60%.', 'Said "let\'s take this offline". Felt powerful.', '"Can everyone see my screen?" No.', 'You\'re on mute. Still on mute.',
        'Action items: many. Actions: pending.', 'Camera on. Pajama bottoms on.', 'Synergy was mentioned. Twice.', 'Meeting ran over. As foretold.', 'Survived the meeting. Barely.'] },
    { id: 'coffee', name: 'coffee break', re: /coffee|latte|espresso|cappuccino|\bchai\b|starbucks|caf[eé]/i, bg: '#f3e3d3', sfx: 'sip', noun: 'Coffee',
      quips: ['Coffee first. Personality second.', 'Brain: booting up. Please wait.', 'Caffeine level: rising.', 'Sip. Sigh. Ready.', 'This cup is load-bearing.',
        'Decaf? Never heard of it.', 'Powered by beans.', 'Warm mug, warm heart.', 'One more cup. For science.', 'Espresso yourself.'] },
    { id: 'desk', name: 'work', re: /work|report|e-?mail|cod(e|ing)|bug|deck|spreadsheet|project|deploy|fixed|ship|submit|review|draft|design|slides|ticket|plan(ned|ning)?\b/i, bg: '#dfe8f1', sfx: 'type', noun: 'Task',
      quips: ['Typing speed: legendary.', 'Ctrl+S. Ctrl+S. Ctrl+S. Just in case.', 'Productivity level: suspiciously high.', '37 tabs open. All important.', 'Inbox: tamed. For now.',
        'Fixed one thing. Broke nothing. Wow.', 'Spreadsheet wizard at work.', 'Focus mode: do not disturb.', 'Sent. No typos. Probably.', 'Work done. Brain: fried, lightly.'] },
    { id: 'gym', name: 'workout', re: /gym|workout|weights|lift|yoga|push-?ups|exercise|pilates|crossfit|stretch/i, bg: '#ffd9d2', sfx: 'grunt', noun: 'Workout',
      quips: ['Muscles: confused but trying.', 'Lifted things. Put them down. Repeat.', 'Tomorrow\'s soreness is today\'s problem.', 'Sweat: earned.', 'One more rep. Okay, half.',
        'Stronger than yesterday. Slightly.', 'Gym selfie: skipped. Gains: real.', 'Yoga pose: "the pretzel".', 'Heart rate: impressive.', 'Strong body, strong mood.'] },
    { id: 'run', name: 'run', re: /\bran\b|\brun\b|running|jog/i, bg: '#ffe3c2', sfx: 'whoosh', noun: 'Run',
      quips: ['Running from responsibilities. Literally.', 'Fast. Ish.', 'Cardio: complete. Lungs: filing a complaint.', 'Wind in the hair. Sweat in the eyes.', 'Personal best: showing up.',
        'Legs: noodles. Spirit: soaring.', 'Ran like the ice cream truck was leaving.', 'Miles: logged. Snacks: earned.', 'Pace: steady. Vibes: great.', 'Every step counts. Most of them, anyway.'] },
    { id: 'walk', name: 'walk', re: /walk|hike|hiked|stroll|dog/i, bg: '#d8f3d0', sfx: 'tweet', noun: 'Walk',
      quips: ['Touching grass: confirmed.', 'Step count going up. Stress going down.', 'A walk: the original reset button.', 'Fresh air: 10 out of 10.', 'Waved at a dog. Dog waved back. Probably.',
        'Strolled like a movie montage.', 'Birds sang. Mood improved.', 'Walking meeting with myself.', 'Out the door, out of my head.', 'Sunshine and steps.'] },
    { id: 'cook', name: 'cooking', re: /cook|dinner|lunch|breakfast|bake|baked|meal|pancake|made (the )?food|recipe/i, bg: '#ffe6cf', sfx: 'sizzle', noun: 'Meal',
      quips: ['Chef mode: activated. Smoke alarm: on standby.', 'Gordon would be... mildly okay with it.', 'Made food. Ate food. Circle of life.', 'Recipe followed. Loosely.', 'Taste test: passed.',
        'Kitchen: chaotic. Food: delicious.', 'Salt bae energy.', 'Nobody got food poisoning. Win.', 'Chopped. Stirred. Conquered.', 'Five-star kitchen. One-star cleanup.'] },
    { id: 'couch', name: 'couch time', re: /movie|tv|netflix|relax|nap|chill|watched|video game|gaming|show/i, bg: '#e7dcff', sfx: 'crunch', noun: 'Episode',
      quips: ['Couch: occupied. Do not disturb.', 'Just one more episode. (Narrator: it was not one.)', 'Recharging. Please wait.', 'Snack within arm\'s reach. Perfect.', 'Blanket burrito: achieved.',
        'Scrolled for 20 minutes. Watched 5.', 'Nap: champion level.', 'Remote control: secured.', 'Doing nothing, beautifully.', 'Rest day. Earned it.'] },
    { id: 'shop', name: 'errands', re: /shop|grocer|bought|store|costco|target|errand|picked up/i, bg: '#d4f1f4', sfx: 'ding', noun: 'Errand',
      quips: ['Came for milk. Left with 37 items.', 'Cart has one wobbly wheel. Obviously.', 'Errands: run. Wallet: lighter.', 'Free samples: all of them.', 'List: ignored. Snacks: acquired.',
        'Bag-for-life: forgot it. Again.', 'Self-checkout: unexpected item. Me.', 'Found everything. Except the thing.', 'Parking spot: legendary.', 'Shopping: cardio for the wallet.'] },
    { id: 'drive', name: 'drive', re: /drove|drive|commute|traffic|\bcar\b/i, bg: '#e6eef6', sfx: 'honk', noun: 'Drive',
      quips: ['Traffic: a test of character.', 'Sang loudly at red lights.', 'Vroom vroom, responsibly.', 'GPS said turn. I did not turn.', 'Car concert: sold out.',
        'Every light green. Miracle.', 'Podcast: halfway. Destination: reached.', 'Seat warmer on. Life good.', 'Merge like a pro.', 'Parked first try. Nobody saw.'] },
    { id: 'phone', name: 'phone call', re: /called|phone|texted|chat(ted)?|facetime|video call/i, bg: '#fde2ec', sfx: 'ring', noun: 'Call',
      quips: ['Talked a lot. Listened some. Nailed it.', '"I\'ll be quick." Was not quick.', 'Phone battery: sacrificed for a good cause.', 'Catch-up: caught up.', 'Laughed so loud the neighbors heard.',
        'Voice notes: a novel.', 'Hung up. Called back. Forgot a thing.', 'Good chat. Good heart.', 'Talked for an hour. Felt like 5 minutes.', 'Connection: strong.'] },
    { id: 'read', name: 'learning', re: /read|book|stud(y|ied)|learn|course|class|podcast|lecture/i, bg: '#f4ecd8', sfx: 'ding', noun: 'Lesson',
      quips: ['Brain: slightly bigger now.', 'Learned a thing. Will tell everyone.', 'Page turned. Lightbulb on.', 'Smart level: +1.', 'Bookmark: moved. Progress: real.',
        'Highlighted everything. Classic.', 'One more chapter. Okay, two.', 'Knowledge: absorbed.', 'Big brain moment.', 'Curious mind: well fed.'] },
    { id: 'generic', name: 'thing', re: /.*/, bg: '#f1effa', sfx: 'boing', noun: 'Win',
      quips: ['Did a thing. Nailed the thing.', 'Another box checked. Look at you go.', 'Small win. Victory dance mandatory.', 'Done and dusted.', 'Look at you, getting stuff done.',
        'Ticked off. In the good way.', 'Progress: real.', 'One more for the list.', 'Not a big deal. Still a deal.', 'Crushed it. Gently.'] }
  ];
  const MOOD_SCENES = {
    low: { id: 'rain', name: 'rough patch', bg: '#d6dbe4', sfx: 'wahwah', quips: ['Cloudy with a chance of meh.', 'Not every day is a banger. That\'s fine.', 'Brought an umbrella. Emotionally.', 'Rough patch. Still standing.', 'Tough bit. You got through it.',
      'Storm clouds pass. They always do.', 'Low battery. Charging soon.', 'Meh happens.', 'Tomorrow is a new episode.', 'Even heroes have rainy days.'] },
    high: { id: 'sun', name: 'good vibes', bg: '#fff3b0', sfx: 'tada', quips: ['Mood: main character energy.', 'Good vibes detected.', 'Peak day unlocked.', 'Happy dance: mandatory.', 'Sunshine on the inside.',
      'Feeling great. Bottle this.', 'Smiling for no reason. Every reason.', 'Joy level: maximum.', 'Today said yes.', 'Heart: full.'] }
  };
  const SCENE_BY_ID = Object.fromEntries(LIB.concat([MOOD_SCENES.low, MOOD_SCENES.high]).map(s => [s.id, s]));
  // Second and later times the same kind of scene comes up in a day.
  const COUNT_QUIPS = ['{Noun} #{k}. Still smiling.', 'Round {k}. Ding ding.', '{Noun} #{k}. A pattern is forming.', 'Back for {noun} #{k}. Brave.', '{Noun} #{k}. Unstoppable.', 'And again: {noun} #{k}.'];
  const VIBE_QUIPS = {
    trailer: ['In a world where the {name} never ends...', 'One human. One {name}. No turning back.', 'This {when}... {name}.', 'They said it couldn\'t be done. {Name}.', 'Coming soon: {Name}. Rated PG for drama.',
      'When the {name} calls... one hero answers.', 'No plan. No backup. Just {name}.', 'The {name} that changed everything.', 'Based on a true {when}.', 'This time... it\'s personal.'],
    doc: ['Here we observe the human in its natural habitat.', 'Few have witnessed this ritual: the {name}.', 'Patient. Determined. Slightly tired.', 'The rare {name}, captured on film.', 'Nature is beautiful. And a bit chaotic.',
      'Our subject approaches the {name} with caution.', 'A remarkable display of {name}.', 'Scientists are baffled. The human keeps going.', 'In the wild, every {name} counts.', 'And so the {when} moves on, as {when}s do.']
  };
  const VIBES = ['fun', 'sitcom', 'trailer', 'doc'];

  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const dayNum = (k) => Math.round(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 86400000);
  const chapterOf = (h) => (h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');
  const CHAPTERS = { morning: { title: 'MORNING', emoji: '☀️', hour: 8 }, afternoon: { title: 'AFTERNOON', emoji: '🌤️', hour: 14 }, evening: { title: 'EVENING', emoji: '🌙', hour: 20 } };
  const fill = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));

  // The joke for a scene. The first of its kind in a day rotates by date, so with 10 or more jokes a scene
  // never repeats one within 10 days. The second meeting of the day gets "Meeting #2", and so on.
  function quipFor(scene, dayKey, k, vibe, when, idx) {
    const d = dayNum(dayKey);
    const v = { name: scene.name, Name: cap(scene.name), when, noun: (scene.noun || cap(scene.name)).toLowerCase(), Noun: scene.noun || cap(scene.name), k: k + 1 };
    // Trailer and Documentary lines go in order through the day, so no two scenes share one.
    if (VIBE_QUIPS[vibe]) { const list = VIBE_QUIPS[vibe]; return fill(list[(d * 3 + (idx || 0)) % list.length], v); }
    if (k > 0) return fill(COUNT_QUIPS[(d + k) % COUNT_QUIPS.length], v);
    return scene.quips[(d + hash(scene.id)) % scene.quips.length];
  }

  // Your people in a scene: who you named in that update, plus a dog if one came up.
  const DOG_RE = /\b(dog|puppy|pup|doggo)\b/i;
  // Kids: cast entries carry which of your kids they are (slot) and ages; "the kids" already covers "my son",
  // so a scene never shows more kids than you have.
  function castIn(text, cast, ages) {
    const out = [];
    ages = Array.isArray(ages) && ages.length ? ages : [12, 7];
    const kidSlots = new Set();
    (cast || []).forEach(p => {
      if (out.length >= 2 || !p.test || !p.test(text)) return;
      const kind = p.kind || 'adult';
      if (kind === 'kids') {
        if (ages.every((a, i) => kidSlots.has(i))) return;
        for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'kid') out.splice(i, 1);
        ages.forEach((a, i) => kidSlots.add(i));
        out.push({ name: p.name, kind: ages.length > 1 ? 'kids' : 'kid', ages });
        return;
      }
      if (kind === 'kid') {
        const slot = Number.isInteger(p.slot) ? Math.min(p.slot, ages.length - 1) : ages.length - 1;
        if (kidSlots.has(slot)) return;
        kidSlots.add(slot);
        out.push({ name: p.name, kind, age: ages[slot] });
        return;
      }
      out.push({ name: p.name, kind });
    });
    if (out.length < 2 && DOG_RE.test(text)) out.push({ name: '', kind: 'dog' });
    return out;
  }

  // The best line of the day, in your words: a sentence from your happiest update.
  function bestLine(list, I) {
    let best = null;
    list.forEach(e => {
      const a = I.analyze(e);
      String(e.text).split(/[.!?]+\s+|\n+/).forEach(s => {
        const words = s.trim().split(/\s+/).filter(Boolean);
        if (words.length < 4) return;
        const score = a.mood * 3 + Math.min(words.length, 14) / 7 + (/\b(love|proud|happy|grateful|fun|laugh|great|best|amazing)\b/i.test(s) ? 2 : 0);
        if (!best || score > best.score) best = { score, text: words.slice(0, 18).join(' ').replace(/[,;:]$/, '') + (words.length > 18 ? '…' : ''), ts: e.ts };
      });
    });
    return best;
  }

  // ---------- Music ----------
  // Picked by the day's mood (or the vibe). bpm sets the length of every scene, so cuts land on the beat.
  const TRACKS = {
    bounce: { bpm: 120, label: 'Upbeat' },
    lofi: { bpm: 90, label: 'Chill' },
    gentle: { bpm: 76, label: 'Gentle' },
    epic: { bpm: 100, label: 'Epic' },
    doc: { bpm: 80, label: 'Nature' }
  };
  function pickTrack(vibe, avg) {
    if (vibe === 'trailer') return 'epic';
    if (vibe === 'doc') return 'doc';
    if (avg < -0.5) return 'gentle';
    if (avg > 0.3 || vibe === 'sitcom') return 'bounce';
    return 'lofi';
  }

  // ---------- Plan the reel ----------
  // Covers what you said from midnight until 11 PM on that day, in the phone's own time zone.
  // opts.edit: your own summary and top 3 for the day. Your top 3 wording goes on screen.
  // opts.vibe: fun | sitcom | trailer | doc. opts.short: a 15-second cut. opts.priv: none of your words on screen.
  // opts.cast: [{ name, kind: kid | kids | adult | group, test(text) }]. opts.look: how your figure looks.
  function plan(allEntries, dayKey, I, opts) {
    opts = opts || {};
    const vibe = VIBES.includes(opts.vibe) ? opts.vibe : 'fun';
    const list = allEntries
      .filter(e => I.dateKey(new Date(e.ts)) === dayKey && new Date(e.ts).getHours() < 23)
      .sort((a, b) => a.ts.localeCompare(b.ts));
    const digest = list.length ? I.dayDigest(list, { pins: opts.pins, edit: opts.edit }) : null;
    const autoTop = digest ? digest.autoTop3 : [];
    const topKeys = new Set(autoTop.map(t => I.itemKey(t.text)));
    // Generated top item i is shown with your words for item i.
    const rename = new Map();
    if (digest && digest.edited.top3) autoTop.forEach((t, i) => { if (digest.top3[i]) rename.set(I.itemKey(t.text), digest.top3[i].text); });
    let beats = [];
    const used = new Set();
    const mk = (scene, item, e, mood, top) => ({ scene, item, text: e.text || item, ts: e.ts || e, mood, top, day: dayKey, cast: castIn(e.text || '', opts.cast, opts.kidAges) });
    list.forEach(e => {
      const a = I.analyze(e);
      a.items.forEach(item => {
        const scene = LIB.find(s => s.re.test(item)) || LIB[LIB.length - 1];
        const key = I.itemKey(item);
        if (used.has(key)) return;
        used.add(key);
        const shown = rename.get(key) || item;
        const sc = rename.has(key) ? (LIB.find(s => s.re.test(shown)) || scene) : scene;
        beats.push(mk(sc, shown, e, a.mood, topKeys.has(key)));
      });
      // No action words, but it clearly mentions a scene ("long meeting with the client").
      // opts.textScene(text): the cartoon video knows more activities, so it can ask for a scene here too.
      const sceneByText = !a.items.length && (LIB.slice(0, -1).find(s => s.re.test(e.text)) || (opts.textScene && opts.textScene(e.text) ? LIB[LIB.length - 1] : null));
      if (sceneByText) {
        const text = (e.text.split(/[.!?,]/)[0] || e.text).split(/\s+/).slice(0, 8).join(' ');
        const key = I.itemKey(text);
        if (!used.has(key)) {
          used.add(key);
          beats.push(Object.assign(mk(sceneByText, text, e, a.mood, false), { fromText: true }));
        }
      } else if (!a.items.length && Math.abs(a.mood) >= 1) {
        // A strong feeling with no action becomes its own scene.
        const ms = a.mood < 0 ? MOOD_SCENES.low : MOOD_SCENES.high;
        const text = (e.text.split(/[.!?]/)[0] || e.text).split(/\s+/).slice(0, 8).join(' ');
        beats.push(mk(ms, text, e, a.mood, false));
      }
    });
    // Your top 3 items that weren't in the generated list still get a scene, at the end of the day.
    if (digest && digest.edited.top3) {
      const have = new Set(beats.filter(b => b.top).map(b => I.itemKey(b.item)));
      const last = list[list.length - 1];
      digest.top3.forEach(t => {
        if (have.has(I.itemKey(t.text))) return;
        const sc = LIB.find(s => s.re.test(t.text)) || LIB[LIB.length - 1];
        beats.push(Object.assign(mk(sc, t.text, last, digest.mood.end, true), { cast: [] }));
      });
    }
    // Same scene twice in a row is dull: keep the first unless it's a top-3 item.
    // opts.kindOf(beat) lets the cartoon video tell finer kinds apart (volleyball and cricket are both "game" here).
    const kindOf = typeof opts.kindOf === 'function' ? opts.kindOf : (b) => b.scene.id;
    beats.forEach(b => { b.kind = kindOf(b); });
    beats = beats.filter((b, i) => i === 0 || b.kind !== beats[i - 1].kind || b.top);
    // How many times each kind of scene came up today, before trimming ("Meeting #3").
    const seenKind = {};
    beats.forEach(b => { b.k = seenKind[b.kind] = (seenKind[b.kind] == null ? 0 : seenKind[b.kind] + 1); });
    // Keep at most 6 scenes (3 in the short cut): the top 3 always, then fill in the rest of the day; stay in time order.
    const maxN = opts.short ? 3 : 6;
    if (beats.length > maxN) {
      const keep = new Set(beats.filter(b => b.top).slice(0, Math.min(3, maxN)));
      const rest = beats.filter(b => !keep.has(b));
      const step = rest.length / Math.max(1, maxN - keep.size);
      for (let i = 0; keep.size < maxN && i < rest.length; i++) keep.add(rest[Math.floor(i * step)]);
      beats = beats.filter(b => keep.has(b));
    }
    beats.forEach((b, i) => {
      b.hour = new Date(b.ts).getHours();
      b.chapter = chapterOf(b.hour);
      b.quip = quipFor(b.scene, dayKey, b.k, vibe, b.chapter, i);
    });
    const avg = digest ? digest.mood.avg : 0;
    const p = {
      day: dayKey, beats, avg, vibe, short: !!opts.short, priv: !!opts.priv, look: opts.look || null,
      stars: Math.max(1, Math.min(5, Math.round(avg + 3))), entries: list.length,
      top3: digest ? digest.top3.map(t => t.text).slice(0, 3) : [],
      line: list.length && !opts.priv ? bestLine(list, I) : null
    };
    // Starring: the people who came up most today.
    const counts = new Map();
    beats.forEach(b => b.cast.forEach(c => { if (c.name) counts.set(c.name, (counts.get(c.name) || 0) + 1); }));
    p.starring = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
    if (opts.priv) {
      // Private: scene labels instead of your words, and no names.
      p.top3 = beats.filter(b => b.top).slice(0, 3).map(b => cap(b.scene.name));
      p.starring = [];
    }
    return timeline(p, TARGET);
  }

  // Lays the plan out in time: title, chapter cards, scenes, then the ending. Every cut is on a beat.
  function timeline(p, target) {
    const track = pickTrack(p.vibe, p.avg);
    const beat = 60 / TRACKS[track].bpm;
    const snap = (sec, min) => Math.max(min || 1, Math.round(sec / beat)) * beat;
    const segs = [];
    let t = 0;
    const add = (type, dur, extra) => { segs.push(Object.assign({ type, start: t, dur }, extra)); t += dur; };
    const n = p.beats.length;
    const short = p.short;
    add('title', snap(short ? 1.6 : 3, 2));
    // Chapters: only for a full day video that spans more than one part of the day.
    const chapters = !p.week && !short && n >= 3 && new Set(p.beats.map(b => b.chapter)).size > 1;
    const chapterDur = chapters ? snap(1.4, 2) : 0;
    const nCh = chapters ? new Set(p.beats.map(b => b.chapter)).size : 0;
    const endParts = [];
    if (n && !p.week && !short && p.line) endParts.push(['line', snap(2.8, 4)]);
    if (n && !p.week && !short && p.top3.length) endParts.push(['top3', snap(3, 4)]);
    endParts.push(['score', snap(short ? 2.4 : 3.4, 4)]);
    const endDur = endParts.reduce((s, x) => s + x[1], 0);
    const room = (short ? 15 : target) - t - endDur - nCh * chapterDur;
    // Each scene stays on screen at least 3 seconds, so the joke can be read.
    const per = n ? Math.max(snap(short ? 3.4 : 3, 4), Math.min(snap(6), snap(room / n, 4))) : 0;
    let last = null;
    p.beats.forEach((b, i) => {
      if (chapters && b.chapter !== last) {
        add('chapter', chapterDur, { chapter: b.chapter, count: p.beats.filter(x => x.chapter === b.chapter).length });
        last = b.chapter;
      }
      add('scene', per, { beat: b, i });
    });
    endParts.forEach(([type, dur]) => add(type, dur));
    p.track = track; p.bpm = TRACKS[track].bpm; p.segs = segs; p.per = per; p.duration = t;
    p.TITLE = segs[0].dur;
    return p;
  }

  // ---------- Drawing helpers ----------
  const INK = '#1f1d2b';
  // Your figure's look (Settings): body color, hair, glasses. Set for each frame from the plan.
  const LOOK_COLORS = { ink: INK, blue: '#2a5bd7', red: '#d23a4a', green: '#23885a', purple: '#6a3fc1', orange: '#d9661c' };
  const HAIRS = ['none', 'short', 'long', 'bun', 'curly', 'spiky'];
  let LOOK = null;
  function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function limb(c, x, y, a1, a2, len) {
    const x1 = x + Math.sin(a1) * len, y1 = y + Math.cos(a1) * len;
    const x2 = x1 + Math.sin(a1 + a2) * len, y2 = y1 + Math.cos(a1 + a2) * len;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    return [x2, y2];
  }
  function hair(c, hx, hy, hr, style, color) {
    if (!style || style === 'none') return;
    c.save();
    c.strokeStyle = color; c.fillStyle = color; c.lineCap = 'round';
    const top = () => { c.lineWidth = hr * 0.38; c.beginPath(); c.arc(hx, hy, hr * 1.02, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); };
    if (style === 'short') top();
    else if (style === 'long') { top(); c.lineWidth = hr * 0.3; line(c, hx - hr * 0.98, hy - hr * 0.2, hx - hr * 1.05, hy + hr * 1.5); line(c, hx + hr * 0.98, hy - hr * 0.2, hx + hr * 1.05, hy + hr * 1.5); }
    else if (style === 'bun') { top(); c.beginPath(); c.arc(hx, hy - hr * 1.32, hr * 0.42, 0, 7); c.fill(); }
    else if (style === 'curly') { for (let i = 0; i < 7; i++) { const a = Math.PI * (1.0 + i / 6); c.beginPath(); c.arc(hx + Math.cos(a) * hr * 1.05, hy + Math.sin(a) * hr * 1.05, hr * 0.3, 0, 7); c.fill(); } }
    else if (style === 'spiky') {
      c.beginPath(); c.moveTo(hx - hr, hy - hr * 0.3);
      for (let i = 0; i <= 5; i++) { const x = hx - hr + (i / 5) * hr * 2; c.lineTo(x - hr * 0.2, hy - hr * (1.55 - Math.abs(i - 2.5) * 0.12)); c.lineTo(x, hy - hr * 0.85); }
      c.closePath(); c.fill();
    }
    c.restore();
  }
  // Stick figure standing with feet at (x, y). s = height. Angles in radians from straight down.
  // It's you unless p.other is set, so it wears your look.
  function figure(c, x, y, s, p) {
    const mine = !p || !p.other;
    const look = mine && LOOK ? LOOK : null;
    const lookColor = look && LOOK_COLORS[look.color];
    p = Object.assign({ la: 0.3, la2: 0, ra: -0.3, ra2: 0, ll: 0.15, ll2: 0, rl: -0.15, rl2: 0, lean: 0, face: 'smile', rot: 0, color: lookColor || INK }, p);
    c.save();
    c.translate(x, y); c.rotate(p.rot); c.translate(-x, -y);
    c.strokeStyle = p.color; c.fillStyle = p.color; c.lineWidth = Math.max(3, s * 0.035); c.lineCap = 'round'; c.lineJoin = 'round';
    const seg = s * 0.24;
    const hipX = x, hipY = y - seg * 2;
    const shX = hipX + Math.sin(p.lean) * s * 0.34, shY = hipY - Math.cos(p.lean) * s * 0.34;
    limb(c, hipX, hipY, p.ll, p.ll2, seg);
    limb(c, hipX, hipY, p.rl, p.rl2, seg);
    line(c, hipX, hipY, shX, shY);
    const hands = [limb(c, shX, shY, Math.PI * 0 + p.la, p.la2, seg * 0.85), limb(c, shX, shY, p.ra, p.ra2, seg * 0.85)];
    const hr = s * 0.1;
    const hx = shX + Math.sin(p.lean) * hr * 1.3, hy = shY - Math.cos(p.lean) * hr * 1.3;
    if (look && look.hair === 'long') hair(c, hx, hy, hr, 'long', p.hairColor || (p.color === '#fff' ? '#ffe680' : p.color));
    c.fillStyle = p.skin || '#fff';
    c.beginPath(); c.arc(hx, hy, hr, 0, Math.PI * 2); c.fill(); c.stroke();
    if (look && look.hair !== 'long') hair(c, hx, hy, hr, look.hair, p.hairColor || (p.color === '#fff' ? '#ffe680' : p.color));
    if (look && look.hair === 'long') { c.save(); c.strokeStyle = p.color === '#fff' ? '#ffe680' : p.color; c.lineWidth = hr * 0.38; c.beginPath(); c.arc(hx, hy, hr * 1.02, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); c.restore(); }
    c.fillStyle = INK; c.strokeStyle = INK;
    const e = hr * 0.35;
    c.beginPath(); c.arc(hx - e, hy - e * 0.3, hr * 0.09, 0, 7); c.arc(hx + e, hy - e * 0.3, hr * 0.09, 0, 7); c.fill();
    if (look && look.glasses) {
      c.lineWidth = Math.max(1.5, s * 0.012);
      c.beginPath(); c.arc(hx - e, hy - e * 0.3, hr * 0.26, 0, 7); c.stroke();
      c.beginPath(); c.arc(hx + e, hy - e * 0.3, hr * 0.26, 0, 7); c.stroke();
      line(c, hx - e + hr * 0.26, hy - e * 0.3, hx + e - hr * 0.26, hy - e * 0.3);
    }
    c.lineWidth = Math.max(2, s * 0.018);
    c.beginPath();
    if (p.face === 'smile') c.arc(hx, hy + e * 0.2, hr * 0.45, 0.2 * Math.PI, 0.8 * Math.PI);
    else if (p.face === 'sad') c.arc(hx, hy + hr * 0.7, hr * 0.4, 1.2 * Math.PI, 1.8 * Math.PI);
    else if (p.face === 'wow') { c.arc(hx, hy + hr * 0.4, hr * 0.18, 0, 7); }
    else if (p.face === 'strain') { c.moveTo(hx - hr * 0.4, hy + hr * 0.4); c.lineTo(hx + hr * 0.4, hy + hr * 0.4); }
    else if (p.face === 'sleep') { c.moveTo(hx - e - hr * 0.15, hy - e * 0.3); c.lineTo(hx - e + hr * 0.15, hy - e * 0.3); c.moveTo(hx + e - hr * 0.15, hy - e * 0.3); c.lineTo(hx + e + hr * 0.15, hy - e * 0.3); c.moveTo(hx - hr * 0.2, hy + hr * 0.45); c.lineTo(hx + hr * 0.2, hy + hr * 0.45); }
    else { c.moveTo(hx - hr * 0.3, hy + hr * 0.45); c.lineTo(hx + hr * 0.3, hy + hr * 0.45); }
    c.stroke();
    c.restore();
    return { head: [hx, hy, hr], hands, shoulder: [shX, shY], hip: [hipX, hipY] };
  }
  function walkPose(ph, amt) {
    const sw = Math.sin(ph) * amt;
    return { ll: sw, rl: -sw, ll2: Math.max(0, -sw) * 0.8, rl2: Math.max(0, sw) * 0.8, la: -sw * 0.9, ra: sw * 0.9, la2: -0.4, ra2: -0.4 };
  }
  function ground(c, y, color) { c.fillStyle = color || 'rgba(0,0,0,.08)'; c.fillRect(0, y, W, H - y); c.strokeStyle = INK; c.lineWidth = 3; line(c, 0, y, W, y); }
  function rrect(c, x, y, w, h, r, fill, stroke) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke !== false) { c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
  }
  const FONT = 'system-ui, -apple-system, sans-serif';
  function text(c, s, x, y, size, opts) {
    opts = opts || {};
    c.font = `${opts.italic ? 'italic ' : ''}${opts.weight || 800} ${size}px ${opts.font || FONT}`;
    c.textAlign = opts.align || 'center'; c.textBaseline = 'middle';
    if (opts.stroke) { c.lineWidth = size / 5; c.strokeStyle = opts.stroke; c.strokeText(s, x, y); }
    c.fillStyle = opts.color || INK; c.fillText(s, x, y);
  }
  function wrap(c, s, maxW, size, weight, font, italic) {
    c.font = `${italic ? 'italic ' : ''}${weight || 700} ${size}px ${font || FONT}`;
    const words = String(s).split(/\s+/); const lines = []; let cur = '';
    words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  function stars(c, x, y, n, t) {
    for (let i = 0; i < n; i++) {
      const a = t * 4 + i * (Math.PI * 2 / n);
      text(c, '✦', x + Math.cos(a) * 40, y + Math.sin(a) * 14, 22, { color: '#f5b400' });
    }
  }
  function speed(c, x, y, n) { c.strokeStyle = INK; c.lineWidth = 3; for (let i = 0; i < n; i++) line(c, x, y + i * 18, x + 50 + i * 10, y + i * 18); }
  const ease = (p) => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  // Overshoots a little, then settles: for text that pops in.
  const backOut = (p) => { p = clamp01(p); const s = 1.9; return 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2); };

  // ---------- Sky: sunrise to night, from the time of each update ----------
  const SKIES = [
    { to: 6, top: '#141a45', bottom: '#3d4687', a: 0.62, body: 'moon' },
    { to: 9, top: '#ff9e7a', bottom: '#ffe2b8', a: 0.5, body: 'sunrise' },
    { to: 17, top: '#7fc8ff', bottom: '#e6f6ff', a: 0.42, body: 'sun' },
    { to: 20, top: '#ff7f5c', bottom: '#8e6bbf', a: 0.5, body: 'sunset' },
    { to: 24, top: '#141a45', bottom: '#3d4687', a: 0.62, body: 'moon' }
  ];
  const skyAt = (h) => SKIES.find(s => h < s.to) || SKIES[0];
  const OWN_SKY = new Set(['walk', 'run', 'sun', 'rain', 'trip']);
  function sky(c, hour, sceneId, t, alpha) {
    const s = skyAt(hour);
    c.save();
    c.globalAlpha = (alpha == null ? s.a : alpha);
    const g = c.createLinearGradient(0, 0, 0, GY);
    g.addColorStop(0, s.top); g.addColorStop(1, s.bottom);
    c.fillStyle = g; c.fillRect(0, 0, W, GY);
    c.restore();
    if (OWN_SKY.has(sceneId)) return;
    c.save();
    if (s.body === 'moon') {
      c.fillStyle = '#fff6c8'; c.beginPath(); c.arc(450, 250, 36, 0, 7); c.fill();
      c.fillStyle = s.bottom; c.globalAlpha = 0.9; c.beginPath(); c.arc(466, 240, 32, 0, 7); c.fill(); c.globalAlpha = 1;
      for (let i = 0; i < 9; i++) { c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + i); text(c, '✦', (i * 97 + 40) % W, 220 + (i * 53) % 200, 14, { color: '#fff' }); }
    } else {
      const pos = s.body === 'sunrise' ? [90, 330] : s.body === 'sunset' ? [450, 330] : [460, 240];
      c.fillStyle = s.body === 'sun' ? '#ffd23f' : '#ffb347'; c.globalAlpha = 0.85;
      c.beginPath(); c.arc(pos[0], pos[1], 40, 0, 7); c.fill();
    }
    c.restore();
  }

  // ---------- Your cast ----------
  const CAST_COLORS = ['#d23a4a', '#2a7de1', '#23885a', '#c27a00'];
  function dog(c, x, y, t) {
    const wag = Math.sin(t * 16) * 0.5, hop = Math.abs(Math.sin(t * 8)) * 8;
    c.save(); c.translate(x, y - hop);
    c.strokeStyle = INK; c.lineWidth = 3; c.fillStyle = '#c98b4f';
    rrect(c, -36, -46, 64, 28, 12, '#c98b4f');
    [-28, -10, 8, 20].forEach((lx, i) => line(c, lx, -20, lx + (i % 2 ? 3 : -3), 0));
    c.beginPath(); c.arc(36, -54, 16, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#8a5a2b'; c.beginPath(); c.ellipse(30, -62, 6, 12, -0.5, 0, 7); c.fill();
    c.fillStyle = INK; c.beginPath(); c.arc(40, -57, 2.5, 0, 7); c.fill(); c.beginPath(); c.arc(51, -52, 3.5, 0, 7); c.fill();
    c.lineWidth = 4; c.beginPath(); c.moveTo(-36, -40); c.lineTo(-52, -58 + wag * 14); c.stroke();
    c.restore();
  }
  function nameTag(c, s, x, y) {
    c.font = `800 18px ${FONT}`;
    const w = c.measureText(s).width + 20;
    rrect(c, x - w / 2, y - 15, w, 28, 14, 'rgba(255,255,255,.92)');
    text(c, s, x, y, 18, { weight: 800 });
  }
  // A kid's height next to an adult's 156: about 107 at 7 years old, 137 at 12.
  const kidHeight = (age) => Math.round(156 * Math.min(0.95, 0.42 + (Number.isInteger(age) ? age : 7) * 0.038));
  // Up to two of your people stand at the sides of a scene, with name tags.
  function drawCast(c, cast, t, priv, p) {
    if (!cast || !cast.length) return;
    const slide = backOut(p * 5);
    cast.slice(0, 2).forEach((m, i) => {
      const left = i === 0;
      const x = left ? 52 - (1 - slide) * 120 : W - 52 + (1 - slide) * 120;
      const bounce = Math.abs(Math.sin(t * 5 + i)) * 10;
      const col = CAST_COLORS[(hash(m.name || m.kind) + i) % CAST_COLORS.length];
      let headY = GY - 120;
      if (m.kind === 'dog') { dog(c, left ? x + 6 : x - 30, GY, t); headY = GY - 80; }
      else if (m.kind === 'kids') {
        const a = m.ages || [12, 7];
        const h0 = kidHeight(a[0]), h1 = kidHeight(a[1] != null ? a[1] : a[0]);
        figure(c, x - 16, GY - bounce, h0, { other: true, color: col, ra: -2.4 + Math.sin(t * 9) * 0.3, face: 'smile' });
        figure(c, x + 18, GY - Math.abs(Math.sin(t * 5 + 2)) * 10, h1, { other: true, color: CAST_COLORS[(i + 2) % 4], la: 2.4, face: 'smile' });
        headY = GY - Math.max(h0, h1) - 20;
      } else if (m.kind === 'group') {
        figure(c, x - 14, GY - bounce * 0.5, 130, { other: true, color: col, face: 'smile', ra: -2.3 });
        figure(c, x + 16, GY, 120, { other: true, color: CAST_COLORS[(i + 1) % 4], face: 'smile' });
        headY = GY - 150;
      } else {
        const kid = m.kind === 'kid';
        const f = figure(c, x, GY - bounce, kid ? kidHeight(m.age) : 156, { other: true, color: col, ra: left ? -2.5 + Math.sin(t * 8) * 0.35 : -0.3, la: left ? 0.3 : 2.5 - Math.sin(t * 8) * 0.35, face: 'smile' });
        headY = f.head[1] - f.head[2] - 22;
      }
      if (!priv && m.name) nameTag(c, m.name.length > 12 ? m.name.slice(0, 11) + '…' : m.name, Math.max(60, Math.min(W - 60, x)), headY);
    });
  }

  // ---------- Scenes ----------
  // Each draws one frame. p = 0..1 through the scene, t = seconds into it. Ground line at GY.
  const GY = 700;
  const SCENES = {
    bus(c, p, t) {
      ground(c, GY, '#e8dcc0');
      // bus stop sign
      c.strokeStyle = INK; c.lineWidth = 4; line(c, 90, GY, 90, GY - 230);
      rrect(c, 55, GY - 280, 70, 54, 8, '#4f8cff'); text(c, 'BUS', 90, GY - 253, 22, { color: '#fff' });
      const busX = p < 0.3 ? W + 20 - ease(p / 0.3) * (W - 120) : p < 0.62 ? 140 : 140 - ease((p - 0.62) / 0.38) * 900;
      const kidIn = p > 0.45;
      if (!kidIn) {
        const hop = p > 0.32 ? Math.abs(Math.sin(t * 12)) * 30 : 0;
        const kx = 230 + clamp01((p - 0.32) / 0.13) * 60;
        figure(c, kx, GY - hop, 120, Object.assign(walkPose(t * 10, p > 0.32 ? 0.5 : 0.1), { face: 'smile', other: true }));
      }
      // the bus
      c.save(); c.translate(busX, 0);
      if (p > 0.62) speed(c, 380, GY - 200, 5);
      rrect(c, 0, GY - 250, 360, 200, 22, '#ffc700');
      for (let i = 0; i < 4; i++) rrect(c, 20 + i * 80, GY - 225, 60, 60, 8, '#bfe6ff');
      if (kidIn) { c.save(); c.beginPath(); c.rect(100, GY - 225, 60, 60); c.clip(); figure(c, 130, GY - 140, 110, { other: true, face: 'smile', la: 2.6, ra: -2.6 }); c.restore(); }
      text(c, 'SCHOOL BUS', 180, GY - 125, 26);
      c.fillStyle = INK; [70, 290].forEach(wx => { c.beginPath(); c.arc(wx, GY - 50, 32, 0, 7); c.fill(); });
      c.restore();
      // parent: waves, then fist pumps
      const wave = p > 0.62 ? -2.6 + Math.sin(t * 14) * 0.35 : -0.5;
      const jump = p > 0.8 ? Math.abs(Math.sin(t * 9)) * 40 : 0;
      figure(c, 420, GY - jump, 190, { ra: wave, ra2: -0.3, la: 0.3, face: p > 0.8 ? 'wow' : 'smile' });
      if (p > 0.8) stars(c, 420, GY - 260 - jump, 5, t);
    },
    laundry(c, p, t) {
      ground(c, GY, '#d4e4ee');
      const shake = p > 0.4 ? Math.sin(t * 50) * 6 : 0;
      c.save(); c.translate(shake, 0);
      rrect(c, 70, GY - 260, 220, 260, 18, '#ffffff');
      c.fillStyle = '#9fd3ff'; c.beginPath(); c.arc(180, GY - 120, 80, 0, 7); c.fill(); c.stroke();
      const spin = t * (p > 0.4 ? 22 : 8);
      ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff'].forEach((col, i) => {
        const a = spin + i * Math.PI / 2;
        c.fillStyle = col; c.beginPath(); c.arc(180 + Math.cos(a) * 40, GY - 120 + Math.sin(a) * 40, 18, 0, 7); c.fill();
      });
      c.restore();
      // a sock escapes
      if (p > 0.55) { const q = (p - 0.55) / 0.45; text(c, '🧦', 180 + q * 200, GY - 220 - Math.sin(q * Math.PI) * 300, 54); }
      const dizzy = p > 0.6;
      figure(c, 400, GY, 190, { rot: dizzy ? Math.sin(t * 6) * 0.25 : 0, la: dizzy ? 1.8 : 0.4, ra: dizzy ? -1.8 : -0.4, face: dizzy ? 'wow' : 'meh' });
      if (dizzy) for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; text(c, '★', 400 + Math.cos(a) * 45, GY - 215 + Math.sin(a) * 12, 24, { color: '#f5b400' }); }
    },
    dishes(c, p, t) {
      ground(c, GY, '#cfe9d9');
      const scrub = Math.sin(t * 18) * 0.35;
      figure(c, 370, GY, 270, { la: -1.5 + scrub, la2: -0.4, ra: -1.2 - scrub, ra2: -0.5, face: p > 0.8 ? 'smile' : 'strain' });
      rrect(c, 40, GY - 150, 460, 150, 10, '#ffffff');
      const n = 2 + Math.floor(p * 9);
      const wob = Math.sin(t * 7) * (0.02 + p * 0.05);
      c.save(); c.translate(170, GY - 150); c.rotate(wob);
      for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? '#e8f4ff' : '#fff'; c.beginPath(); c.ellipse(0, -i * 22 - 10, 70, 12, 0, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
      c.restore();
      for (let i = 0; i < 6; i++) { const q = (t * 0.8 + i / 6) % 1; c.strokeStyle = '#7cc4ff'; c.lineWidth = 3; c.beginPath(); c.arc(280 + Math.sin(i * 7) * 50, GY - 180 - q * 160, 6 + i % 3 * 4, 0, 7); c.stroke(); }
      if (p > 0.8) stars(c, 170, GY - 400, 6, t);
    },
    clean(c, p, t) {
      ground(c, GY, '#e5d8f5');
      const x = 120 + ease(p) * 260;
      const sw = Math.sin(t * 12) * 0.4;
      const f = figure(c, x, GY, 190, { la: 0.9 + sw, ra: 0.6 + sw, la2: 0.2, face: 'smile' });
      c.strokeStyle = '#8a5a2b'; c.lineWidth = 7; line(c, f.hands[0][0], f.hands[0][1], f.hands[0][0] + 60 + sw * 40, GY - 10);
      c.fillStyle = '#d9a441'; c.fillRect(f.hands[0][0] + 40 + sw * 40, GY - 24, 50, 24);
      for (let i = 0; i < 5; i++) { const q = (t * 1.5 + i / 5) % 1; c.fillStyle = `rgba(120,110,100,${0.5 * (1 - q)})`; c.beginPath(); c.arc(x + 110 + i * 15, GY - 20 - q * 90, 12 + q * 20, 0, 7); c.fill(); }
      if (p > 0.75) stars(c, 120, GY - 60, 4, t);
    },
    meeting(c, p, t) {
      ground(c, GY, '#d6dbf7');
      rrect(c, 110, GY - 140, 320, 26, 8, '#b98b5e');
      c.strokeStyle = INK; line(c, 140, GY - 114, 140, GY); line(c, 400, GY - 114, 400, GY);
      figure(c, 110, GY, 170, { other: true, color: '#2a7de1', face: 'smile', ra: -1.2 + Math.sin(t * 5) * 0.5 });
      figure(c, 430, GY, 170, { other: true, color: '#d23a4a', face: 'smile', la: 1.2 + Math.sin(t * 4) * 0.5 });
      const nod = p > 0.45 && p < 0.8;
      figure(c, 270, GY, 170, { lean: nod ? 0.45 : 0, face: nod ? 'meh' : 'wow', la: 0.2, ra: -0.2 });
      const bubble = (x, y, s) => { rrect(c, x - 75, y - 34, 150, 60, 20, '#fff'); text(c, s, x, y - 4, 26); };
      const k = Math.floor(t * 2.5) % 3;
      if (k === 0) bubble(120, GY - 300, 'blah blah');
      if (k === 1) bubble(420, GY - 300, 'synergy!');
      if (k === 2) bubble(140, GY - 330, 'circle back');
      if (nod) text(c, 'Z z z', 340, GY - 330 - (t % 1) * 30, 34, { color: '#5b4fc7' });
      if (p >= 0.8) text(c, '!!', 270, GY - 330, 54, { color: '#d63a4a' });
    },
    desk(c, p, t) {
      ground(c, GY, '#cfdbe8');
      rrect(c, 120, GY - 190, 330, 24, 6, '#b98b5e');
      c.strokeStyle = INK; line(c, 150, GY - 166, 150, GY); line(c, 420, GY - 166, 420, GY);
      rrect(c, 250, GY - 300, 150, 100, 10, '#2b2a3a'); rrect(c, 235, GY - 205, 180, 15, 4, '#55536b');
      c.fillStyle = '#7cf0a8'; for (let i = 0; i < 4; i++) c.fillRect(265, GY - 285 + i * 18, ((t * 90 + i * 37) % 110), 7);
      const type = Math.sin(t * 40) * 0.25;
      rrect(c, 120, GY - 125, 90, 16, 4, '#6b6880'); c.strokeStyle = INK; line(c, 165, GY - 109, 165, GY); line(c, 125, GY - 125, 125, GY - 230);
      figure(c, 170, GY - 125 + 2 * 0.24 * 190, 190, { lean: 0.3, ra: 1.3 + type, ra2: 0.5, la: 1.6 - type, la2: 0.3, face: p > 0.85 ? 'smile' : 'strain', ll: 1.5, ll2: -1.5, rl: 1.4, rl2: -1.4 });
      // papers fly
      for (let i = 0; i < 5; i++) {
        const q = (t * 0.7 + i / 5) % 1;
        c.save(); c.translate(330 + Math.sin(i * 3 + q * 5) * 120, GY - 320 - q * 300); c.rotate(q * 6 + i);
        rrect(c, -20, -26, 40, 52, 3, '#fff'); c.restore();
      }
      // steam from head
      for (let i = 0; i < 3; i++) { const q = (t * 1.2 + i / 3) % 1; c.strokeStyle = `rgba(80,80,90,${1 - q})`; c.lineWidth = 4; c.beginPath(); c.arc(215 + Math.sin(q * 9) * 10, GY - 330 - q * 70, 10, 0, 7); c.stroke(); }
      if (p > 0.85) { rrect(c, 300, GY - 460, 180, 70, 16, '#7cf0a8'); text(c, 'SENT ✓', 390, GY - 425, 34); }
    },
    walk(c, p, t, run) {
      // scrolling scenery
      ground(c, GY, run ? '#f2d3a6' : '#bfe5b0');
      c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(440, 150, 50, 0, 7); c.fill();
      const off = (t * (run ? 420 : 160)) % 260;
      for (let i = -1; i < 4; i++) {
        const x = i * 260 - off + 60;
        c.fillStyle = '#7b5230'; c.fillRect(x - 8, GY - 120, 16, 120);
        c.fillStyle = '#3fae5a'; c.beginPath(); c.arc(x, GY - 160, 60, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
      }
      const bob = Math.abs(Math.sin(t * (run ? 14 : 7))) * (run ? 18 : 6);
      figure(c, 250, GY - bob, 200, Object.assign(walkPose(t * (run ? 14 : 7), run ? 0.9 : 0.5), { lean: run ? 0.25 : 0.05, face: 'smile' }));
      if (run) for (let i = 0; i < 3; i++) { const q = (t * 2 + i / 3) % 1; text(c, '💧', 290 + q * 50, GY - 360 + q * 80, 22); }
      else { const q = (t * 0.5) % 1; text(c, '🐦', W - q * (W + 60), 260 + Math.sin(t * 6) * 20, 40); }
    },
    run(c, p, t) { SCENES.walk(c, p, t, true); },
    gym(c, p, t) {
      ground(c, GY, '#f0c4bb');
      const up = (Math.sin(t * 5) + 1) / 2;
      const top = p > 0.8;
      const lift = top ? 1 : up;
      const f = figure(c, 270, GY, 210, { la: Math.PI - 0.3 - (1 - lift) * 1.6, ra: -(Math.PI - 0.3) + (1 - lift) * 1.6, la2: (1 - lift) * 1.2, ra2: -(1 - lift) * 1.2, ll: 0.35, rl: -0.35, face: top ? 'wow' : 'strain' });
      const by = Math.min(f.hands[0][1], f.hands[1][1]);
      c.strokeStyle = INK; c.lineWidth = 8; line(c, 110, by, 430, by);
      c.fillStyle = INK; rrect(c, 90, by - 50, 30, 100, 6, INK); rrect(c, 420, by - 50, 30, 100, 6, INK);
      if (!top) for (let i = 0; i < 2; i++) text(c, '💦', 200 + i * 140, GY - 290 + Math.sin(t * 9 + i) * 8, 26);
      if (top) { stars(c, 270, by - 70, 6, t); text(c, '💪', 270, by - 130, 60); }
    },
    cook(c, p, t) {
      ground(c, GY, '#f2d7bf');
      const flips = 3, q = (p * flips) % 1, n = Math.floor(p * flips);
      const last = n === flips - 1;
      const f = figure(c, 360, GY, 260, { la: -1.6, la2: -0.3, ra: 0.4, face: last && q > 0.6 ? 'wow' : 'smile' });
      rrect(c, 40, GY - 150, 460, 150, 10, '#ffffff');
      c.fillStyle = '#444'; c.fillRect(110, GY - 162, 150, 12);
      // pan in left hand
      const px = f.hands[0][0] - 90, py = f.hands[0][1];
      c.fillStyle = '#333'; c.beginPath(); c.ellipse(px, py, 60, 14, 0, 0, 7); c.fill(); c.strokeStyle = '#333'; c.lineWidth = 8; line(c, px + 55, py, f.hands[0][0], f.hands[0][1]);
      // pancake arcs; on the last flip it lands on the head
      let cx = px, cy = py - 16 - Math.sin(q * Math.PI) * 300;
      if (last && q > 0.5) { cx = px + (f.head[0] - px) * ((q - 0.5) / 0.5); cy = Math.min(cy, f.head[1] - f.head[2] - 8 + (1 - (q - 0.5) / 0.5) * -200); if (q > 0.85) { cx = f.head[0]; cy = f.head[1] - f.head[2] - 6; } }
      c.save(); c.translate(cx, cy); c.rotate(last && q > 0.85 ? 0 : q * Math.PI * 4);
      c.fillStyle = '#e8b04f'; c.beginPath(); c.ellipse(0, 0, 46, 12, 0, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.restore();
      for (let i = 0; i < 3; i++) { const s = (t * 1.3 + i / 3) % 1; c.strokeStyle = `rgba(120,120,120,${1 - s})`; c.lineWidth = 3; c.beginPath(); c.arc(200 + i * 30, GY - 190 - s * 80, 8, 0, 7); c.stroke(); }
    },
    couch(c, p, t) {
      ground(c, GY, '#d9ccf2');
      rrect(c, 360, GY - 330, 150, 110, 10, '#2b2a3a');
      c.fillStyle = `rgba(140,220,255,${0.6 + Math.sin(t * 9) * 0.3})`; c.fillRect(372, GY - 318, 126, 86);
      c.strokeStyle = INK; line(c, 435, GY - 220, 435, GY);
      rrect(c, 40, GY - 270, 280, 120, 26, '#ff7590');
      rrect(c, 40, GY - 170, 280, 110, 26, '#ff8fa3'); rrect(c, 40, GY - 220, 50, 160, 20, '#ff8fa3'); rrect(c, 270, GY - 220, 50, 160, 20, '#ff8fa3');
      const munch = Math.sin(t * 8);
      const f = figure(c, 150, GY - 170 + 2 * 0.24 * 180, 180, { lean: -0.15, ll: 1.5, ll2: -1.5, rl: 1.4, rl2: -1.4, la: 2.4 + munch * 0.4, la2: 1.0, ra: 0.9, ra2: -0.4, face: 'smile' });
      rrect(c, f.hands[1][0] - 22, f.hands[1][1] - 20, 44, 46, 6, '#ff5252');
      for (let i = 0; i < 4; i++) { const q = (t * 1.4 + i / 4) % 1; text(c, '🍿', f.hands[1][0] + (f.head[0] - f.hands[1][0]) * q, f.hands[1][1] - 30 - Math.sin(q * Math.PI) * 90, 22); }
      if (p > 0.6) text(c, 'just one more episode…', 270, 200, 30, { color: '#5b4fc7' });
    },
    shop(c, p, t) {
      ground(c, GY, '#c4e7eb');
      const x = 60 + ease(p) * 260;
      const f = figure(c, x, GY, 190, Object.assign(walkPose(t * 8, 0.45), { la: -1.4, ra: -1.2, la2: 0, ra2: 0, lean: 0.15, face: 'smile' }));
      const cx = f.hands[0][0] + 10;
      c.strokeStyle = INK; c.lineWidth = 4; rrect(c, cx, GY - 150, 150, 90, 6, 'rgba(255,255,255,.7)');
      c.fillStyle = INK; c.beginPath(); c.arc(cx + 30, GY - 20, 14, 0, 7); c.arc(cx + 125 + Math.sin(t * 30) * 4, GY - 20, 14, 0, 7); c.fill();
      const items = ['🥛', '🍞', '🍌', '🧀', '🍫', '🧻', '🍪'];
      const n = Math.floor(p * items.length);
      for (let i = 0; i < n; i++) text(c, items[i], cx + 25 + (i % 4) * 32, GY - 125 - Math.floor(i / 4) * 30 + Math.abs(Math.sin(t * 6 + i)) * -6, 32);
      if (p > 0.8) text(c, 'only came for milk', cx + 75, GY - 260, 26, { color: '#5b4fc7' });
    },
    drive(c, p, t) {
      ground(c, GY, '#777');
      c.fillStyle = '#fff'; const off = (t * 500) % 120; for (let x = -off; x < W; x += 120) c.fillRect(x, GY + 60, 60, 10);
      const bounce = Math.abs(Math.sin(t * 10)) * 5;
      c.save(); c.translate(130, -bounce);
      rrect(c, 0, GY - 150, 300, 110, 24, '#4f8cff'); rrect(c, 60, GY - 220, 170, 80, 20, '#bfe6ff');
      c.save(); c.beginPath(); c.rect(60, GY - 220, 170, 80); c.clip(); figure(c, 150, GY - 55, 130, { ra: -2.2 + Math.sin(t * 6) * 0.4, face: 'smile' }); c.restore();
      c.fillStyle = INK; [60, 240].forEach(wx => { c.beginPath(); c.arc(wx, GY - 40, 30, 0, 7); c.fill(); });
      c.restore();
      speed(c, 30, GY - 140, 4);
      if (Math.floor(t * 2) % 2) text(c, '♪ ♫', 300, GY - 300, 44, { color: '#5b4fc7' });
    },
    phone(c, p, t) {
      ground(c, GY, '#f6cfdc');
      c.strokeStyle = INK; c.lineWidth = 3; line(c, W / 2, 120, W / 2, GY);
      const f1 = figure(c, 140, GY, 180, { ra: -2.6, ra2: -0.9, face: Math.floor(t * 3) % 2 ? 'wow' : 'smile' });
      rrect(c, f1.hands[1][0] - 10, f1.hands[1][1] - 30, 22, 44, 5, '#333');
      const f2 = figure(c, 400, GY, 180, { other: true, color: '#2a7de1', la: 2.6, la2: 0.9, face: 'smile' });
      rrect(c, f2.hands[0][0] - 12, f2.hands[0][1] - 30, 22, 44, 5, '#333');
      for (let i = 0; i < 3; i++) { const q = (t * 1.5 + i / 3) % 1; c.strokeStyle = `rgba(91,79,199,${1 - q})`; c.lineWidth = 4; c.beginPath(); c.arc(170, GY - 290, 20 + q * 60, -0.6, 0.6); c.stroke(); }
      text(c, 'yap yap', 140, GY - 400, 30, { color: '#5b4fc7' });
      if (p > 0.5) text(c, 'mhm', 400, GY - 400, 30, { color: '#5b4fc7' });
    },
    read(c, p, t) {
      ground(c, GY, '#e7dcc0');
      const f = figure(c, 240, GY, 200, { la: 1.1, la2: 0.9, ra: 1.3, ra2: 0.5, face: p > 0.6 ? 'wow' : 'meh' });
      c.save(); c.translate(f.hands[0][0] + 10, f.hands[0][1] - 20); c.rotate(-0.25 + Math.sin(t * 2) * 0.05);
      rrect(c, -10, -45, 90, 64, 4, '#ff7a59'); c.strokeStyle = INK; line(c, 35, -45, 35, 19); c.restore();
      if (p > 0.6) { const s = 1 + Math.sin(t * 10) * 0.08; c.save(); c.translate(260, GY - 330); c.scale(s, s); text(c, '💡', 0, 0, 70); c.restore(); }
      else text(c, '?', 300, GY - 330, 50, { color: '#5b4fc7' });
    },
    generic(c, p, t) {
      ground(c, GY, '#ded9f3');
      const d = Math.sin(t * 8);
      figure(c, 270, GY - Math.abs(d) * 30, 210, { la: 2.4 + d * 0.5, ra: -2.4 + d * 0.5, ll: 0.3 + d * 0.3, rl: -0.3 + d * 0.3, lean: d * 0.15, face: 'smile' });
      for (let i = 0; i < 14; i++) { const q = (t * 0.6 + i / 14) % 1; c.fillStyle = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#b388ff'][i % 5]; c.fillRect(40 + (i * 37) % (W - 80), 60 + q * 560, 12, 18); }
    },
    rain(c, p, t) {
      ground(c, GY, '#c7cdd8');
      const brolly = p > 0.6;
      figure(c, 270, GY, 200, { lean: brolly ? 0 : 0.25, la: 0.1, ra: brolly ? -2.3 : -0.1, ra2: brolly ? -0.6 : 0, face: brolly ? 'meh' : 'sad' });
      c.fillStyle = '#8b93a5'; [[220, 300], [270, 280], [320, 300]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 50, 0, 7); c.fill(); });
      c.strokeStyle = '#5c8fd6'; c.lineWidth = 3;
      for (let i = 0; i < 12; i++) { const q = (t * 2 + i / 12) % 1; const x = 190 + (i * 23) % 170, y = 330 + q * 250; if (!(brolly && y > 430)) line(c, x, y, x - 4, y + 18); }
      if (brolly) { c.fillStyle = '#ff5c8a'; c.beginPath(); c.arc(300, GY - 330, 110, Math.PI, 0); c.fill(); c.strokeStyle = INK; c.stroke(); line(c, 300, GY - 330, 300, GY - 230); }
    },
    sun(c, p, t) {
      ground(c, GY, '#ffe680');
      c.fillStyle = '#ffb703'; c.beginPath(); c.arc(270, 250, 80, 0, 7); c.fill();
      c.strokeStyle = '#ffb703'; c.lineWidth = 8; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + t; line(c, 270 + Math.cos(a) * 100, 250 + Math.sin(a) * 100, 270 + Math.cos(a) * 135, 250 + Math.sin(a) * 135); }
      text(c, '😎', 270, 255, 80);
      const j = Math.abs(Math.sin(t * 6)) * 80;
      figure(c, 270, GY - j, 210, { la: 2.6, ra: -2.6, ll: 0.5, rl: -0.5, face: 'smile' });
      stars(c, 270, GY - 260 - j, 6, t);
    },
    pickup(c, p, t) {
      ground(c, GY, '#e8dcc0');
      // the school
      rrect(c, 20, GY - 300, 230, 300, 6, '#f6b38e');
      c.fillStyle = '#d9534f'; c.beginPath(); c.moveTo(0, GY - 300); c.lineTo(135, GY - 390); c.lineTo(270, GY - 300); c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
      text(c, 'SCHOOL', 135, GY - 255, 28, { color: INK });
      rrect(c, 95, GY - 140, 80, 140, 6, '#8a5a2b');
      [40, 190].forEach(x => rrect(c, x, GY - 220, 44, 44, 4, '#bfe6ff'));
      // the kid runs out to you; you meet in the middle with a hug
      const run = clamp01((p - 0.15) / 0.5);
      const kx = 135 + ease(run) * 200;
      const hug = p > 0.65;
      figure(c, kx, GY - (hug ? 0 : Math.abs(Math.sin(t * 12)) * 16), 110, Object.assign(hug ? { la: 2.0, ra: 1.6, face: 'smile' } : walkPose(t * 12, 0.8), { other: true, color: '#2a7de1', face: 'smile' }));
      if (!hug) rrect(c, kx - 34, GY - 92, 22, 30, 5, '#ff7a59');
      figure(c, 410, GY, 200, hug ? { la: 1.9, ra: 1.4, lean: -0.15, face: 'smile' } : { ra: -2.6 + Math.sin(t * 14) * 0.35, face: 'wow' });
      if (hug) for (let i = 0; i < 3; i++) { const q = (t * 0.9 + i / 3) % 1; text(c, '❤', 360 + i * 30, GY - 230 - q * 120, 26 + i * 4, { color: '#e63950' }); }
    },
    homework(c, p, t) {
      ground(c, GY, '#e7dcc0');
      rrect(c, 60, GY - 170, 420, 22, 6, '#b98b5e');
      c.strokeStyle = INK; line(c, 90, GY - 148, 90, GY); line(c, 450, GY - 148, 450, GY);
      // the kid at the table, pencil scribbling
      const scrib = Math.sin(t * 22) * 0.2;
      figure(c, 170, GY - 30, 130, { other: true, color: '#2a7de1', ra: 1.4 + scrib, ra2: 0.6, la: 0.4, face: p > 0.7 ? 'smile' : 'strain', ll: 1.4, ll2: -1.4, rl: 1.3, rl2: -1.3 });
      c.save(); c.translate(240, GY - 185); c.rotate(-0.06); rrect(c, 0, 0, 120, 14, 2, '#fff'); c.restore();
      // you, leaning in, thinking hard
      const f = figure(c, 380, GY, 210, { lean: -0.25, la: 0.8, la2: 1.6, ra: -0.3, face: p > 0.7 ? 'smile' : 'meh' });
      const bx = 300, by = GY - 440;
      rrect(c, bx - 120, by - 40, 240, 76, 22, '#fff');
      text(c, p < 0.35 ? '7 × 8 = ?' : p < 0.7 ? '🤔 …' : '56! ✓', bx, by - 2, 36);
      if (p > 0.7) { const s = backOut((p - 0.7) * 6); c.save(); c.translate(f.head[0] + 70, f.head[1] - 60); c.scale(s, s); text(c, 'A+', 0, 0, 54, { color: '#d63a4a' }); c.restore(); }
    },
    doctor(c, p, t) {
      ground(c, GY, '#cfe3e8');
      // exam bed
      rrect(c, 40, GY - 150, 240, 40, 8, '#ffffff'); c.strokeStyle = INK; line(c, 60, GY - 110, 60, GY); line(c, 260, GY - 110, 260, GY);
      const ahh = p > 0.3 && p < 0.7;
      figure(c, 160, GY - 150 + 2 * 0.24 * 170, 170, { ll: 1.5, ll2: -1.5, rl: 1.4, rl2: -1.4, la: 0.3, ra: -0.3, face: ahh ? 'wow' : 'smile' });
      // the doctor, in a white coat with a head mirror
      const d = figure(c, 400, GY, 210, { other: true, color: '#2a7de1', la: 1.6 + Math.sin(t * 3) * 0.1, la2: 0.2, face: 'smile' });
      c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.arc(d.head[0], d.head[1] - d.head[2] * 0.9, d.head[2] * 0.4, 0, 7); c.fill(); c.stroke();
      c.strokeStyle = '#555'; c.lineWidth = 3; c.beginPath(); c.moveTo(d.shoulder[0] - 12, d.shoulder[1]); c.quadraticCurveTo(d.hands[0][0] + 40, d.hands[0][1] + 40, d.hands[0][0], d.hands[0][1]); c.stroke();
      if (ahh) { rrect(c, 70, GY - 470, 170, 66, 22, '#fff'); text(c, 'Ahhhh', 155, GY - 437, 34); }
      if (p > 0.72) { const s = backOut((p - 0.72) * 5); c.save(); c.translate(250, GY - 420); c.scale(s, s); text(c, '🍭', 0, 0, 64); c.restore(); text(c, 'All good!', 400, GY - 330, 30, { color: '#23885a' }); }
    },
    sick(c, p, t) {
      ground(c, GY, '#d6dde6');
      // bed with you under a blanket
      rrect(c, 40, GY - 160, 460, 60, 12, '#ffffff');
      c.strokeStyle = INK; line(c, 60, GY - 100, 60, GY); line(c, 480, GY - 100, 480, GY);
      figure(c, 120, GY - 190, 200, { rot: -Math.PI / 2, face: p > 0.75 ? 'smile' : 'sleep', la: 0.2, ra: -0.2 });
      rrect(c, 150, GY - 215, 340, 70, 20, '#9ec9ff');
      c.save(); c.globalAlpha = 0.25; for (let i = 0; i < 6; i++) { c.fillStyle = '#fff'; c.beginPath(); c.arc(190 + i * 55, GY - 180, 9, 0, 7); c.fill(); } c.restore();
      // thermometer, tissues and Zzz
      c.save(); c.translate(70, GY - 236); c.rotate(-0.4); rrect(c, -4, -30, 8, 40, 4, '#fff'); c.fillStyle = '#e63950'; c.beginPath(); c.arc(0, 12, 6, 0, 7); c.fill(); c.restore();
      text(c, 'Z', 150 + (t * 40) % 60, GY - 300 - (t * 50) % 90, 30 + ((t * 10) % 10), { color: '#5b4fc7' });
      if (p > 0.3 && p < 0.55) text(c, 'ACHOO!', 300, GY - 380, 50, { color: '#d63a4a' });
      if (p > 0.4) { const q = clamp01((p - 0.4) * 2.5); text(c, '🤧', 300 + q * 80, GY - 300 - q * 60, 40); }
      if (p > 0.75) { text(c, '🍵', 420, GY - 270, 50); for (let i = 0; i < 3; i++) { const q = (t * 0.8 + i / 3) % 1; text(c, '❤', 260 + i * 50, GY - 300 - q * 100, 24, { color: '#e63950' }); } }
    },
    party(c, p, t) {
      ground(c, GY, '#f5cde0');
      // bunting
      c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 220); c.quadraticCurveTo(W / 2, 290, W, 220); c.stroke();
      for (let i = 0; i < 9; i++) { const x = 30 + i * 60, y = 228 + Math.sin((x / W) * Math.PI) * 34; c.fillStyle = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff'][i % 4]; c.beginPath(); c.moveTo(x - 18, y); c.lineTo(x + 18, y); c.lineTo(x, y + 34); c.closePath(); c.fill(); }
      // cake with candles
      rrect(c, 60, GY - 120, 170, 120, 10, '#ffd6e6'); rrect(c, 60, GY - 120, 170, 30, 10, '#ff8fb8');
      for (let i = 0; i < 4; i++) { const x = 90 + i * 38; c.fillStyle = '#fff'; c.fillRect(x - 4, GY - 160, 8, 40); if (p < 0.6) text(c, '🔥', x, GY - 172 + Math.sin(t * 20 + i) * 2, 20); }
      // you dancing
      const d = Math.sin(t * 9);
      figure(c, 380, GY - Math.abs(d) * 26, 210, { la: 2.4 + d * 0.5, ra: -2.4 + d * 0.5, ll: 0.3 + d * 0.3, rl: -0.3 + d * 0.3, lean: d * 0.15, face: 'smile' });
      // balloons drift up
      for (let i = 0; i < 3; i++) { const q = (t * 0.25 + i / 3) % 1; const x = 290 + i * 70 + Math.sin(t * 2 + i) * 14, y = 600 - q * 520; c.fillStyle = ['#ff6b6b', '#4d96ff', '#ffd93d'][i]; c.beginPath(); c.ellipse(x, y, 26, 32, 0, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 2; line(c, x, y + 32, x, y + 80); }
      if (p > 0.6) { for (let i = 0; i < 18; i++) { const q = (t * 0.7 + i / 18) % 1; c.fillStyle = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#b388ff'][i % 5]; c.fillRect(20 + (i * 53) % (W - 40), 300 + q * 380, 10, 14); } text(c, 'WOOO!', 160, GY - 260, 46, { color: '#d63a4a' }); }
    },
    trip(c, p, t) {
      ground(c, GY, '#d2d8de');
      // clouds and a plane taking off
      c.fillStyle = '#fff'; [[90, 210], [380, 300], [200, 420]].forEach(([x, y], i) => { const ox = (x - t * 30 * (i + 1)) % (W + 160); const cx = ox < -80 ? ox + W + 160 : ox; [0, 30, 60].forEach(d => { c.beginPath(); c.arc(cx + d, y - (d === 30 ? 14 : 0), 30, 0, 7); c.fill(); }); });
      const q = clamp01((p - 0.2) / 0.7);
      const px = -100 + q * (W + 220), py = 520 - q * 380;
      c.save(); c.translate(px, py); c.rotate(-0.38);
      rrect(c, -70, -16, 140, 32, 16, '#fff'); c.fillStyle = '#4d96ff'; c.beginPath(); c.moveTo(-10, 0); c.lineTo(-40, 50); c.lineTo(10, 0); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-60, -10); c.lineTo(-80, -44); c.lineTo(-50, -10); c.closePath(); c.fill(); c.stroke();
      for (let i = 0; i < 4; i++) { c.fillStyle = '#bfe6ff'; c.beginPath(); c.arc(-20 + i * 22, -4, 5, 0, 7); c.fill(); }
      c.restore();
      if (q > 0) { c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 6; line(c, px - 90, py + 36, px - 260, py + 100); }
      // you with a suitcase, waving it off
      const f = figure(c, 300, GY, 200, Object.assign(p < 0.25 ? walkPose(t * 8, 0.4) : {}, { ra: p > 0.25 ? -2.6 + Math.sin(t * 12) * 0.35 : -0.2, la: 0.15, face: 'smile' }));
      rrect(c, f.hands[0][0] - 40, GY - 90, 60, 80, 10, '#ff7a59'); c.strokeStyle = INK; c.lineWidth = 4; line(c, f.hands[0][0] - 10, GY - 90, f.hands[0][0] - 10, f.hands[0][1]);
      if (p > 0.6) text(c, 'Bon voyage!', 330, GY - 300, 34, { color: '#5b4fc7' });
    },
    pray(c, p, t) {
      ground(c, GY, '#ddd2f3');
      // soft glow that breathes
      const br = (Math.sin(t * 1.6) + 1) / 2;
      const g = c.createRadialGradient(270, GY - 160, 20, 270, GY - 160, 240 + br * 40);
      g.addColorStop(0, 'rgba(255,240,180,.85)'); g.addColorStop(1, 'rgba(255,240,180,0)');
      c.fillStyle = g; c.fillRect(0, GY - 460, W, 460);
      // sitting cross-legged, hands together
      const f = figure(c, 270, GY - 4 + 2 * 0.24 * 210 - 30, 210, { ll: 1.75, ll2: -2.6, rl: -1.75, rl2: 2.6, la: 2.4, la2: 0.95, ra: -2.4, ra2: -0.95, face: p > 0.5 ? 'smile' : 'sleep' });
      void f;
      for (let i = 0; i < 6; i++) { const q = (t * 0.4 + i / 6) % 1; c.globalAlpha = 1 - q; text(c, '✨', 120 + (i * 61) % 300, GY - 200 - q * 260, 22); }
      c.globalAlpha = 1;
      if (p > 0.6) text(c, 'ahhh, peace', 270, GY - 400, 32, { color: '#6a3fc1', weight: 700, italic: true });
    },
    sport(c, p, t) {
      ground(c, GY, '#b9e2a8');
      c.strokeStyle = '#fff'; c.lineWidth = 4; line(c, 0, GY + 50, W, GY + 50);
      // a ball comes in, you swing, it flies off
      const swing = p > 0.42 && p < 0.6;
      const after = p >= 0.6;
      const ang = swing ? -2.2 + ((p - 0.42) / 0.18) * 3.2 : after ? 1.0 : -2.2;
      const f = figure(c, 190, GY, 220, { ra: ang, ra2: -0.2, la: ang + 0.2, la2: -0.2, lean: swing ? 0.2 : 0, face: after ? 'wow' : 'strain', ll: 0.35, rl: -0.25 });
      const hx = f.hands[1][0], hy = f.hands[1][1];
      const bx2 = hx + Math.sin(ang) * 90, by2 = hy + Math.cos(ang) * 90;
      c.strokeStyle = '#8a5a2b'; c.lineWidth = 12; line(c, hx, hy, bx2, by2);
      let bx, by;
      if (p < 0.5) { const q = p / 0.5; bx = W + 20 - q * (W + 20 - 260); by = GY - 300 + Math.sin(q * Math.PI) * -60 + q * 120; }
      else { const q = (p - 0.5) / 0.5; bx = 260 + q * 500; by = GY - 180 - Math.sin(q * Math.PI * 0.8) * 500; }
      c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, by, 16, 0, 7); c.fill(); c.strokeStyle = '#d63a4a'; c.lineWidth = 3; c.stroke();
      if (p > 0.5 && p < 0.7) { const s = backOut((p - 0.5) * 8); c.save(); c.translate(300, GY - 360); c.scale(s, s); text(c, 'WHACK!', 0, 0, 56, { color: '#d63a4a', stroke: '#fff' }); c.restore(); }
      if (after) stars(c, 190, GY - 300, 5, t);
    },
    garden(c, p, t) {
      ground(c, GY, '#a9774e');
      // plants that grow as you water them
      for (let i = 0; i < 4; i++) {
        const x = 70 + i * 80, g = clamp01(p * 1.6 - i * 0.15), h = 30 + g * 150;
        c.strokeStyle = '#2e8b3e'; c.lineWidth = 5; line(c, x, GY, x, GY - h);
        c.fillStyle = '#3fae5a'; c.beginPath(); c.ellipse(x - 16, GY - h * 0.5, 16, 7, -0.5, 0, 7); c.ellipse(x + 16, GY - h * 0.6, 16, 7, 0.5, 0, 7); c.fill();
        if (g > 0.7) { const s = (g - 0.7) / 0.3; c.fillStyle = ['#ff6b6b', '#ffd93d', '#b388ff', '#ff8fb8'][i]; for (let k = 0; k < 5; k++) { const a = k * 1.256 + t; c.beginPath(); c.arc(x + Math.cos(a) * 12 * s, GY - h + Math.sin(a) * 12 * s, 9 * s, 0, 7); c.fill(); } c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(x, GY - h, 7 * s, 0, 7); c.fill(); }
      }
      // you with a watering can
      const tilt = 0.4 + Math.sin(t * 3) * 0.15;
      const f = figure(c, 430, GY, 210, { la: 1.3 + tilt, la2: -0.2, ra: -0.3, face: 'smile' });
      c.save(); c.translate(f.hands[0][0] - 20, f.hands[0][1]); c.rotate(tilt);
      rrect(c, -40, -20, 60, 44, 8, '#4d96ff'); c.strokeStyle = '#4d96ff'; c.lineWidth = 8; line(c, -40, -6, -80, -26); c.restore();
      c.strokeStyle = '#7cc4ff'; c.lineWidth = 3;
      for (let i = 0; i < 8; i++) { const q = (t * 2 + i / 8) % 1; const x = f.hands[0][0] - 110 - q * 70 + i * 6, y = f.hands[0][1] - 30 + q * (GY - f.hands[0][1] + 20); line(c, x, y, x - 2, y + 12); }
    },
    coffee(c, p, t) {
      ground(c, GY, '#e2cdb8');
      rrect(c, 80, GY - 150, 380, 22, 6, '#8a5a2b');
      c.strokeStyle = INK; line(c, 110, GY - 128, 110, GY); line(c, 430, GY - 128, 430, GY);
      // energy rises with each sip
      const sips = Math.floor(p * 3);
      const awake = p > 0.66;
      const jitter = awake ? Math.sin(t * 60) * 3 : 0;
      const sip = (p * 3) % 1 < 0.35;
      const f = figure(c, 300 + jitter, GY, 220, { la: sip ? 2.6 : 1.2, la2: sip ? 0.9 : 0.6, ra: -0.3, lean: awake ? 0 : 0.18, face: awake ? 'wow' : sips ? 'meh' : 'sleep' });
      const mx = sip ? f.head[0] - 36 : f.hands[0][0] - 10, my = sip ? f.head[1] + 22 : f.hands[0][1];
      rrect(c, mx - 22, my - 24, 44, 44, 6, '#fff'); c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.arc(mx - 26, my - 2, 10, 0.5 * Math.PI, 1.5 * Math.PI); c.stroke();
      for (let i = 0; i < 3; i++) { const q = (t * 1.1 + i / 3) % 1; c.strokeStyle = `rgba(120,100,90,${1 - q})`; c.lineWidth = 3; c.beginPath(); c.moveTo(mx - 8 + i * 8, my - 30 - q * 50); c.quadraticCurveTo(mx + 6 + i * 8, my - 45 - q * 50, mx - 8 + i * 8, my - 60 - q * 50); c.stroke(); }
      // battery meter
      rrect(c, 60, 230, 150, 60, 10, '#fff'); c.fillStyle = INK; c.fillRect(210, 248, 10, 24);
      c.fillStyle = p < 0.33 ? '#e63950' : p < 0.66 ? '#ffb703' : '#2fbf71'; c.fillRect(68, 238, 134 * Math.min(1, 0.15 + p), 44);
      if (awake) text(c, 'READY.', 330, 260, 40, { color: '#d63a4a' });
    }
  };

  function fmtTime(iso) { return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  const SERIF = 'Georgia, "Times New Roman", serif';
  const VIBE_STYLE = {
    fun: { title: '#5b4fc7', wipe: '#5b4fc7', end: '#1f1d2b', bye: 'Same time tomorrow?' },
    sitcom: { title: '#ff7a59', wipe: '#ffb703', end: '#2b1d3a', bye: 'Thanks for watching! 👏' },
    trailer: { title: '#000000', wipe: '#000000', end: '#000000', bye: 'COMING TOMORROW' },
    doc: { title: '#24452d', wipe: '#2e5e3a', end: '#1b2a1f', bye: 'And so, the human rests.' }
  };
  const styleOf = (plan) => VIBE_STYLE[plan.vibe] || VIBE_STYLE.fun;

  // The joke at the top pops in; what you said (or, in private mode, just the kind of scene) slides up at the bottom.
  function captions(c, plan, beat, t, dur) {
    const p = t / dur;
    const fade = clamp01(Math.min(1, (1 - p) * 8));
    const pop = backOut(t / 0.35);
    c.save();
    c.globalAlpha = fade;
    const vibe = plan.vibe;
    if (vibe === 'trailer') {
      const ql = wrap(c, beat.quip.toUpperCase(), W - 70, 32, 700, SERIF);
      c.globalAlpha = fade * clamp01(t / 0.5);
      const band = c.createLinearGradient(0, 30, 0, 90 + ql.length * 44);
      band.addColorStop(0, 'rgba(0,0,0,.75)'); band.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = band; c.fillRect(0, 30, W, 70 + ql.length * 44);
      ql.forEach((l, i) => text(c, l, W / 2, 82 + i * 42, 32, { weight: 700, font: SERIF, color: '#fff' }));
    } else {
      const doc = vibe === 'doc';
      const ql = wrap(c, beat.quip, W - 80, 34, doc ? 600 : 800, null, doc);
      const bh = 40 + ql.length * 42;
      c.save(); c.translate(W / 2, 40 + bh / 2); c.scale(pop, pop); c.translate(-W / 2, -(40 + bh / 2));
      rrect(c, 24, 40, W - 48, bh, 22, doc ? 'rgba(20,40,26,.82)' : 'rgba(255,255,255,.94)', !doc);
      ql.forEach((l, i) => text(c, l, W / 2, 80 + i * 42, 34, { weight: doc ? 600 : 800, italic: doc, color: doc ? '#f2f7ee' : INK }));
      c.restore();
    }
    const slide = (1 - backOut(t / 0.45)) * 80;
    c.translate(0, slide);
    rrect(c, 24, H - 210, W - 48, 160, 22, vibe === 'trailer' ? 'rgba(0,0,0,.8)' : INK, false);
    const when = plan.week ? new Date(beat.ts).toLocaleDateString(undefined, plan.kind === 'month' || plan.kind === 'year' ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'long' }) + ', ' + fmtTime(beat.ts) : fmtTime(beat.ts);
    text(c, when, 52, H - 175, 24, { align: 'left', color: '#b7afff' });
    const said = plan.priv ? cap(beat.scene.name) : beat.item;
    wrap(c, said, W - 100, 32, 700).slice(0, 2).forEach((l, i) => text(c, l, 52, H - 128 + i * 40, 32, { align: 'left', color: '#fff', weight: 700 }));
    c.restore();
  }

  function drawTitle(c, plan, t, dur, still) {
    const st = styleOf(plan);
    const vibe = plan.vibe;
    const p = t / dur;
    c.fillStyle = st.title; c.fillRect(0, 0, W, H);
    const d = new Date(plan.day + 'T12:00:00');
    const zoom = 1 + Math.max(0, 0.3 - p) * 2;
    const date = plan.subtitle || d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const withLine = plan.starring && plan.starring.length ? 'with ' + plan.starring.join(', ') : '';
    if (vibe === 'trailer') {
      c.globalAlpha = clamp01(t / 0.6);
      text(c, plan.week ? 'ONE ' + (plan.kind || 'week').toUpperCase() + '.' : 'ONE DAY.', W / 2, 250, 76, { font: SERIF, weight: 700, color: '#fff' });
      c.globalAlpha = clamp01((t - 0.5) / 0.6);
      text(c, date.toUpperCase(), W / 2, 340, 28, { font: SERIF, weight: 400, color: '#d9c27a' });
      c.globalAlpha = 1;
      figure(c, W / 2, 760, 240, { color: '#fff', face: 'strain', la: 0.2, ra: -0.2 });
      text(c, 'STARRING YOU', W / 2, 840, 32, { font: SERIF, weight: 700, color: '#fff' });
      if (withLine) text(c, withLine.toUpperCase(), W / 2, 885, 22, { font: SERIF, weight: 400, color: '#d9c27a' });
      return;
    }
    if (vibe === 'doc') {
      text(c, 'PLANET YOU', W / 2, 250, 72, { font: SERIF, weight: 700, color: '#f2f7ee' });
      text(c, date, W / 2, 330, 30, { font: SERIF, weight: 400, italic: true, color: '#c6dcb8' });
      // a little tree and our subject
      c.fillStyle = '#7b5230'; c.fillRect(392, 610, 18, 170); c.fillStyle = '#3fae5a'; c.beginPath(); c.arc(400, 590, 70, 0, 7); c.fill();
      figure(c, 220, 780, 220, Object.assign(walkPose(t * 6, 0.4), { color: '#fff' }));
      text(c, 'narrated by your own words', W / 2, 860, 28, { italic: true, weight: 600, color: '#f2f7ee' });
      if (withLine) text(c, 'featuring ' + plan.starring.join(', '), W / 2, 900, 22, { weight: 600, color: '#c6dcb8' });
      return;
    }
    c.save(); c.translate(W / 2, 260); c.scale(zoom, zoom); const ttl = plan.title || (plan.week ? 'THIS WEEK' : 'TODAY'); text(c, ttl, 0, 0, plan.week ? (ttl.length > 9 ? 64 : 84) : 110, { color: '#fff' }); c.restore();
    text(c, date, W / 2, 360, 34, { color: '#ffe680' });
    figure(c, W / 2, 760, 250, { ra: still ? -1.2 : -2.6 + Math.sin(t * 10) * 0.4, ra2: still ? -1.6 : 0, face: 'smile', color: '#fff' });
    text(c, 'starring: you', W / 2, 835, 36, { color: '#fff' });
    text(c, withLine || (vibe === 'sitcom' ? 'filmed before a live studio audience' : '(stick edition)'), W / 2, 880, withLine ? 28 : 24, { color: '#fff3c4', weight: 600 });
  }

  function drawChapter(c, plan, seg, t) {
    const ch = CHAPTERS[seg.chapter];
    const s = skyAt(ch.hour);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, s.top); g.addColorStop(1, s.bottom);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    sky(c, ch.hour, 'chapter', t, 0);
    const n = Object.keys(CHAPTERS).indexOf(seg.chapter) + 1;
    const pop = backOut(t / 0.4);
    const dark = s.body === 'moon';
    const col = dark ? '#fff' : INK;
    text(c, plan.vibe === 'doc' ? 'Part ' + n : 'Chapter ' + n, W / 2, 330, 30, { color: col, weight: 700, font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    c.save(); c.translate(W / 2, 410); c.scale(pop, pop);
    text(c, ch.title, 0, 0, 78, { color: col, font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    c.restore();
    text(c, `${ch.emoji}  ${seg.count} scene${seg.count === 1 ? '' : 's'}`, W / 2, 490, 30, { color: col, weight: 700 });
    ground(c, 760, dark ? '#2b2f5c' : 'rgba(255,255,255,.45)');
    const x = -40 + (t / seg.dur) * (W + 80);
    figure(c, x, 760, 150, Object.assign(walkPose(t * 10, 0.6), { face: 'smile', color: dark ? '#fff' : undefined }));
  }

  function drawLine(c, plan, t) {
    const st = styleOf(plan);
    c.fillStyle = plan.vibe === 'fun' ? '#5b4fc7' : st.title; c.fillRect(0, 0, W, H);
    const serif = plan.vibe === 'trailer' || plan.vibe === 'doc';
    text(c, 'LINE OF THE DAY', W / 2, 180, 30, { color: '#ffe680', weight: 800 });
    text(c, '“', 70, 270, 120, { color: 'rgba(255,255,255,.35)', font: SERIF });
    const lines = wrap(c, plan.line.text, W - 110, 40, 700, serif ? SERIF : null).slice(0, 6);
    const shown = Math.ceil(clamp01(t / 0.9) * lines.length);
    lines.slice(0, shown).forEach((l, i) => text(c, l, W / 2, 330 + i * 52, 40, { color: '#fff', weight: 700, font: serif ? SERIF : FONT }));
    text(c, 'You, at ' + fmtTime(plan.line.ts), W / 2, 360 + lines.length * 52, 26, { color: '#d7d2ff', weight: 600 });
    figure(c, W / 2, 860, 180, { ra: -2.4, ra2: -0.6, la: 0.3, face: 'smile', color: '#fff' });
  }

  function drawTop3(c, plan, t) {
    const st = styleOf(plan);
    c.fillStyle = st.end; c.fillRect(0, 0, W, H);
    text(c, plan.priv ? 'TODAY IN 3' : 'YOUR TOP 3', W / 2, 200, 50, { color: '#fff', font: plan.vibe === 'trailer' || plan.vibe === 'doc' ? SERIF : FONT });
    const medals = ['🥇', '🥈', '🥉'];
    plan.top3.forEach((s, i) => {
      const k = backOut((t - 0.3 - i * 0.45) / 0.4);
      if (t < 0.3 + i * 0.45) return;
      c.save(); c.translate(W / 2, 330 + i * 150); c.scale(k, k); c.translate(-W / 2, -(330 + i * 150));
      rrect(c, 30, 280 + i * 150, W - 60, 110, 22, 'rgba(255,255,255,.1)', false);
      text(c, medals[i], 80, 335 + i * 150, 46);
      wrap(c, s, W - 170, 30, 700).slice(0, 2).forEach((l, j, arr) => text(c, l, 125, 335 + i * 150 + (j - (arr.length - 1) / 2) * 36, 30, { align: 'left', color: '#fff', weight: 700 }));
      c.restore();
    });
  }

  function drawScore(c, plan, t) {
    const st = styleOf(plan);
    c.fillStyle = st.end; c.fillRect(0, 0, W, H);
    const serif = plan.vibe === 'trailer' || plan.vibe === 'doc';
    text(c, 'Final score', W / 2, 200, 56, { color: '#fff', font: serif ? SERIF : FONT });
    const shown = Math.min(plan.stars, Math.floor(t * 4));
    text(c, '★'.repeat(shown) + '☆'.repeat(5 - shown), W / 2, 300, 70, { color: '#ffd23f' });
    const unit = plan.kind === 'year' ? 'year' : plan.kind === 'month' ? 'month' : plan.week ? 'week' : 'day';
    const verdict = ['Survived. That counts.', 'A solid "meh". Respect.', `Pretty decent ${unit}!`, `Great ${unit}. Frame it.`, 'Legendary. Do it again.'][plan.stars - 1];
    text(c, verdict, W / 2, 390, 36, { color: '#fff' });
    text(c, `${plan.beats.length} scene${plan.beats.length === 1 ? '' : 's'} · ${plan.entries} update${plan.entries === 1 ? '' : 's'}`, W / 2, 440, 26, { color: '#b7afff', weight: 600 });
    const bow = Math.min(1, t * 1.5);
    figure(c, W / 2, 800, 260, { lean: Math.sin(bow * Math.PI) * 0.8, la: 0.6, ra: -0.6, face: 'smile', color: '#fff' });
    if (t > 1.2) text(c, plan.week ? 'Here\'s to the next one!' : st.bye, W / 2, 880, 34, { color: '#ffe680', font: serif ? SERIF : FONT });
    text(c, 'Daily Voice', W / 2, 930, 22, { color: '#77748f', weight: 600 });
    if (plan.vibe === 'sitcom' && t > 0.4) { [70, 150, 390, 470].forEach((x, i) => text(c, '👏', x, 660 + Math.sin(t * 14 + i) * 10, 40)); }
  }

  function drawScene(c, plan, seg, t) {
    const beat = seg.beat;
    const p = t / seg.dur;
    c.fillStyle = beat.scene.bg; c.fillRect(0, 0, W, H);
    sky(c, beat.hour != null ? beat.hour : new Date(beat.ts).getHours(), beat.scene.id, t);
    (SCENES[beat.scene.id] || SCENES.generic)(c, p, t);
    drawCast(c, beat.cast, t, plan.priv, p);
    if (plan.vibe === 'trailer') { c.fillStyle = '#000'; c.fillRect(0, 0, W, 30); c.fillRect(0, H - 30, W, 30); }
    captions(c, plan, beat, t, seg.dur);
    text(c, `${seg.i + 1}/${plan.beats.length}`, W - 50, H - 22, 20, { color: plan.vibe === 'trailer' ? '#666' : '#9a97b0', weight: 700 });
  }

  // A quick diagonal wipe hides each cut.
  const WIPE = 0.22;
  function wipe(c, plan, q, out) {
    const x = -220 + q * (W + 440);
    c.save();
    c.fillStyle = styleOf(plan).wipe;
    c.beginPath();
    if (!out) { c.moveTo(-220, 0); c.lineTo(x, 0); c.lineTo(x - 220, H); c.lineTo(-220, H); }
    else { c.moveTo(x, 0); c.lineTo(W + 220, 0); c.lineTo(W + 220, H); c.lineTo(x - 220, H); }
    c.closePath(); c.fill();
    c.restore();
  }

  function segAt(plan, time) {
    const segs = plan.segs;
    let i = segs.length - 1;
    while (i > 0 && segs[i].start > time) i--;
    return i;
  }

  function drawFrame(c, plan, time) {
    LOOK = plan.look || null;
    c.save();
    const i = segAt(plan, time);
    const seg = plan.segs[i];
    const t = time - seg.start;
    if (seg.type === 'title') drawTitle(c, plan, t, seg.dur);
    else if (seg.type === 'chapter') drawChapter(c, plan, seg, t);
    else if (seg.type === 'scene') drawScene(c, plan, seg, t);
    else if (seg.type === 'line') drawLine(c, plan, t);
    else if (seg.type === 'top3') drawTop3(c, plan, t);
    else drawScore(c, plan, t);
    const left = seg.dur - t;
    if (i < plan.segs.length - 1 && left < WIPE) wipe(c, plan, 1 - left / WIPE, false);
    if (i > 0 && t < WIPE) wipe(c, plan, t / WIPE, true);
    c.restore();
  }

  // A still picture for sharing: the title card with the score.
  function drawCover(c, plan) {
    LOOK = plan.look || null;
    c.save();
    drawTitle(c, plan, plan.TITLE * 0.9, plan.TITLE, true);
    rrect(c, 80, 386, W - 160, 84, 22, 'rgba(0,0,0,.28)', false);
    text(c, '★'.repeat(plan.stars) + '☆'.repeat(5 - plan.stars), W / 2, 414, 40, { color: '#ffd23f' });
    text(c, `${plan.beats.length} scene${plan.beats.length === 1 ? '' : 's'} · Daily Voice`, W / 2, 450, 21, { color: '#fff', weight: 600 });
    c.restore();
  }

  // Settings preview: your figure with your look.
  function drawLook(canvas, look) {
    const c = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    const s = h / 260;
    c.setTransform(s, 0, 0, s, 0, 0);
    LOOK = look || null;
    figure(c, (w / s) / 2, 252, 168, { ra: -2.3, ra2: -0.3, face: 'smile' });
    LOOK = null;
  }

  // ---------- Sound: a soundtrack picked by mood or vibe, plus a jingle per scene ----------
  // Soft instruments (sine and triangle), a gentle filter and a little echo. Every cut lands on a beat.
  const PROGS = {
    bounce: { roots: [261.63, 196.0, 220.0, 174.61], chords: [[0, 4, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7]] },
    lofi: { roots: [146.83, 196.0, 130.81, 220.0], chords: [[0, 3, 7, 10], [0, 4, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10]] },
    gentle: { roots: [220.0, 174.61, 261.63, 196.0], chords: [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]] },
    epic: { roots: [220.0, 174.61, 130.81, 196.0], chords: [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]] },
    doc: { roots: [261.63, 220.0, 174.61, 196.0], chords: [[0, 4, 7, 11], [0, 3, 7, 10], [0, 4, 7, 11], [0, 4, 7]] }
  };
  const FILTER = { bounce: 6500, lofi: 2000, gentle: 3200, epic: 2400, doc: 2800 };

  function makeAudio(plan) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // iPhone: play like a video does, so the ring/silent switch doesn't mute the music (iOS 17 and later).
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older iOS */ }
    const ac = new AC();
    // Everything goes through a compressor and a makeup gain, so the video is loud enough on a phone speaker.
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    const out = ac.createGain(); out.gain.value = 1.9;
    comp.connect(out); out.connect(ac.destination);
    const master = ac.createGain(); master.gain.value = 0.6; master.connect(comp);
    // A short silent sound right away unlocks audio on iPhone inside the tap.
    try { const sb = ac.createBufferSource(); sb.buffer = ac.createBuffer(1, 1, 22050); sb.connect(ac.destination); sb.start(0); } catch (e) { /* ok */ }
    const track = plan.track || 'bounce';
    // Music goes through a soft filter and a short echo; jingles go straight to the master.
    const music = ac.createGain(); music.gain.value = 1;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = FILTER[track] || 4000;
    music.connect(lp); lp.connect(master);
    const delay = ac.createDelay(1); delay.delayTime.value = (60 / plan.bpm) * 0.75;
    const fb = ac.createGain(); fb.gain.value = 0.22; const wet = ac.createGain(); wet.gain.value = 0.16;
    lp.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(master);
    const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function tone(t, f, dur, type, vol, f2, dest, attack) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      const a = attack || 0.01;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.15, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.02));
      o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + Math.max(dur, a + 0.02) + 0.05);
    }
    function hiss(t, dur, vol, freq, dest, type) {
      const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
      s.buffer = noise; f.type = type || 'bandpass'; f.frequency.value = freq || 2000;
      g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || master); s.start(t); s.stop(t + dur);
    }
    const kick = (t, v) => tone(t, 150, 0.28, 'sine', v || 0.5, 45, music);
    const snare = (t, v) => { hiss(t, 0.14, v || 0.12, 1800, music); tone(t, 190, 0.08, 'triangle', (v || 0.12) * 0.6, null, music); };
    const hat = (t, v) => hiss(t, 0.035, v || 0.06, 8500, music, 'highpass');
    const SFX = {
      honk: (t) => { tone(t, 330, 0.18, 'sawtooth', 0.12); tone(t + 0.25, 330, 0.3, 'sawtooth', 0.12); },
      boing: (t) => tone(t, 180, 0.5, 'sine', 0.3, 720),
      ding: (t) => { tone(t, 1320, 0.6, 'sine', 0.2); tone(t + 0.12, 1760, 0.7, 'sine', 0.16); },
      chime: (t) => [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(t + i * 0.09, f, 1.2, 'sine', 0.09)),
      whoosh: (t) => hiss(t, 0.6, 0.3, 900),
      blah: (t) => { for (let i = 0; i < 6; i++) tone(t + i * 0.13, 220 + (i % 3) * 60, 0.1, 'triangle', 0.13); },
      type: (t) => { for (let i = 0; i < 14; i++) hiss(t + i * 0.07, 0.03, 0.22, 4000); },
      grunt: (t) => tone(t, 120, 0.4, 'sawtooth', 0.14, 90),
      tweet: (t) => { tone(t, 2400, 0.12, 'sine', 0.13, 3200); tone(t + 0.18, 2600, 0.12, 'sine', 0.13, 3400); },
      sizzle: (t) => hiss(t, 1.2, 0.15, 6000),
      crunch: (t) => { for (let i = 0; i < 4; i++) hiss(t + i * 0.15, 0.06, 0.26, 1500); },
      ring: (t) => { for (let i = 0; i < 6; i++) tone(t + i * 0.08, i % 2 ? 1300 : 1600, 0.07, 'triangle', 0.08); },
      sip: (t) => { tone(t, 600, 0.25, 'sine', 0.12, 300); hiss(t + 0.3, 0.25, 0.08, 1200); tone(t + 0.6, 500, 0.3, 'sine', 0.12, 900); },
      whack: (t) => { hiss(t + 0.4, 0.12, 0.5, 2500); tone(t + 0.4, 260, 0.12, 'triangle', 0.25, 120); },
      wahwah: (t) => [392, 370, 349, 330].forEach((f, i) => tone(t + i * 0.35, f, i === 3 ? 0.9 : 0.32, 'triangle', 0.16, i === 3 ? 300 : f)),
      tada: (t) => { tone(t, 523, 0.15, 'triangle', 0.18); tone(t + 0.15, 784, 0.6, 'triangle', 0.18); tone(t + 0.15, 659, 0.6, 'triangle', 0.14); tone(t + 0.15, 1046, 0.6, 'sine', 0.08); },
      braam: (t) => { [55, 82.4, 110].forEach(f => tone(t, f, 1.6, 'sawtooth', 0.12, f * 0.97, master, 0.05)); hiss(t, 0.8, 0.12, 200, master, 'lowpass'); },
      boom: (t) => tone(t, 90, 0.7, 'sine', 0.6, 38),
      // A cheesy studio laugh: a few "ha"s over a crowd murmur.
      laugh: (t) => { hiss(t, 1.4, 0.07, 700); for (let i = 0; i < 6; i++) { const f = 230 + (i % 3) * 30 + Math.random() * 20; tone(t + i * 0.16, f, 0.12, 'sawtooth', 0.05, f * 0.9); hiss(t + i * 0.16, 0.1, 0.06, 1100); } },
      drumroll: (t) => { for (let i = 0; i < 16; i++) hiss(t + i * 0.05, 0.05, 0.12 + i * 0.006, 300); }
    };

    function music8(t0, total) {
      const beat = 60 / plan.bpm;
      const prog = PROGS[track] || PROGS.bounce;
      const quiet = plan.avg < -0.5 ? 0.7 : 1;
      const nb = Math.ceil((total - 0.2) / beat);
      for (let b = 0; b < nb; b++) {
        const t = t0 + b * beat;
        const bar = Math.floor(b / 4) % 4, inBar = b % 4;
        // a rough day ends on a brighter chord
        const late = b >= nb - 8 && track === 'gentle';
        const root = late ? 261.63 : prog.roots[bar];
        const ch = late ? [0, 4, 7] : prog.chords[bar];
        const nf = (st, oct) => root * Math.pow(2, st / 12) * (oct || 1);
        if (plan.rich) {
          // The cartoon video adds a warm pad under each bar and a soft music-box line on top.
          if (inBar === 0) ch.slice(0, 3).forEach(st => { tone(t, nf(st), beat * 4.1, 'sine', 0.03 * quiet, null, music, 0.5); tone(t, nf(st) * 1.006, beat * 4.1, 'triangle', 0.012 * quiet, null, music, 0.5); });
          if (track !== 'epic') [0, 0.5].forEach((off, j) => tone(t + beat * off, nf(ch[(b * 2 + j + bar) % ch.length], 4), beat * 0.9, 'sine', (inBar === 0 && !j ? 0.035 : 0.022) * quiet, null, music, 0.005));
        }
        if (track === 'bounce') {
          tone(t, root / 2, beat * 0.9, 'triangle', 0.2 * quiet, null, music);
          tone(t, nf(ch[(b * 2) % ch.length], 2), beat * 0.4, 'sine', 0.07 * quiet, null, music);
          tone(t + beat / 2, nf(ch[(b * 2 + 1) % ch.length], 2), beat * 0.4, 'sine', 0.07 * quiet, null, music);
          if (inBar === 0 || inBar === 2) kick(t, 0.35 * quiet);
          if (inBar === 1 || inBar === 3) snare(t, 0.09 * quiet);
          hat(t + beat / 2, 0.05);
        } else if (track === 'lofi') {
          if (inBar === 0) ch.forEach(st => tone(t, nf(st), beat * 3.8, 'sine', 0.045 * quiet, null, music, 0.12));
          tone(t, root / 2, beat * 0.8, 'sine', 0.2 * quiet, null, music);
          if (inBar === 0) kick(t, 0.32); if (inBar === 2) kick(t + beat / 2, 0.25);
          if (inBar === 1 || inBar === 3) snare(t, 0.07);
          hat(t, 0.035); hat(t + beat * 0.62, 0.03);
          if (inBar === 3 && bar % 2) tone(t + beat / 2, nf(ch[ch.length - 1], 2), beat * 0.9, 'sine', 0.04, null, music);
        } else if (track === 'gentle') {
          tone(t, nf(ch[inBar % ch.length], 2), beat * 2.2, 'triangle', 0.07 * quiet, null, music);
          if (inBar === 0) tone(t, root / 2, beat * 4, 'sine', 0.16, null, music, 0.05);
        } else if (track === 'epic') {
          if (inBar === 0) { tone(t, root / 4, beat * 4, 'sawtooth', 0.07, null, music, 0.3); ch.forEach(st => tone(t, nf(st), beat * 4, 'sawtooth', 0.018, null, music, 0.4)); }
          if (inBar === 0 || inBar === 2) SFX.boom(t);
          if (inBar === 3) { kick(t, 0.25); kick(t + beat / 2, 0.3); }
          tone(t, nf(ch[inBar % ch.length], 2), beat * 0.25, 'triangle', 0.035, null, music);
          tone(t + beat / 2, nf(ch[(inBar + 1) % ch.length], 2), beat * 0.25, 'triangle', 0.035, null, music);
        } else {
          // doc: slow pads and a calm flute line
          if (inBar === 0) ch.forEach(st => { tone(t, nf(st), beat * 4.2, 'sine', 0.035, null, music, 0.6); tone(t, nf(st) * 1.004, beat * 4.2, 'sine', 0.02, null, music, 0.6); });
          if (inBar === 0) tone(t, root / 2, beat * 4, 'sine', 0.12, null, music, 0.3);
          if (b % 2 === 0) { const pent = [0, 2, 4, 7, 9]; tone(t, root * 2 * Math.pow(2, pent[(hash(plan.day) + b) % 5] / 12), beat * 1.8, 'sine', 0.05, null, music, 0.08); }
        }
      }
    }

    function schedule(t0) {
      const total = plan.duration;
      music8(t0, total);
      const vibe = plan.vibe;
      plan.segs.forEach((s, i) => {
        const at = t0 + s.start;
        if (i > 0 && vibe !== 'trailer' && vibe !== 'doc') hiss(at - 0.12, 0.25, 0.08, 1400);
        if (s.type === 'title') {
          if (vibe === 'trailer') SFX.braam(at + 0.2);
          else if (vibe === 'doc') SFX.chime(at + 0.3);
          else SFX.tada(at + 0.4);
          if (vibe === 'sitcom') SFX.laugh(at + 1.2);
        } else if (s.type === 'chapter') {
          SFX.chime(at + 0.1);
        } else if (s.type === 'scene') {
          if (vibe === 'trailer') SFX.braam(at);
          else if (vibe !== 'doc') tone(at, 880, 0.08, 'triangle', 0.08);
          const sfx = SFX[(s.beat.act && s.beat.act.sfx) || s.beat.scene.sfx] || SFX.boing;
          if (vibe !== 'doc') sfx(at + s.dur * 0.35);
          if (vibe === 'sitcom') SFX.laugh(at + s.dur * 0.55);
        } else if (s.type === 'line') {
          SFX.chime(at + 0.2);
        } else if (s.type === 'top3') {
          plan.top3.forEach((x, k) => SFX.ding(at + 0.3 + k * 0.45));
        } else if (s.type === 'score') {
          SFX.drumroll(at);
          SFX[plan.stars >= 3 ? 'tada' : 'wahwah'](at + 1.4);
          if (vibe === 'sitcom') SFX.laugh(at + 1.6);
        }
      });
    }
    return { ac, master: out, schedule };
  }

  // ---------- Player ----------
  function pickMime() {
    if (!window.MediaRecorder) return null;
    const opts = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    return opts.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || null;
  }

  function player(canvas, plan) {
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    const c = canvas.getContext('2d');
    // plan.draw: another way to draw the same plan (the cartoon video); same timeline, same music.
    const draw = plan.draw || drawFrame;
    const render = (time) => { c.setTransform(SCALE, 0, 0, SCALE, 0, 0); draw(c, plan, time); };
    let raf = 0, audio = null, stopped = false, rec = null;
    render(Math.min(plan.duration - 0.01, plan.TITLE * 0.6));

    function stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      // Closing mid-recording: end the recorder too, so it doesn't keep running in the background.
      if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (e) { /* already stopped */ } }
      if (audio) { try { audio.ac.close(); } catch (e) { /* already closed */ } audio = null; }
    }

    // Plays from the start. With record: true, resolves with { blob, type } when it ends.
    function play(opts) {
      opts = opts || {};
      stop(); stopped = false;
      audio = makeAudio(plan);
      rec = null;
      let chunks = [], mime = null;
      let done;
      const finished = new Promise(r => { done = r; });
      const startAt = () => (audio ? audio.ac.currentTime : performance.now() / 1000);
      let t0;
      const begin = () => {
        t0 = startAt() + 0.15;
        if (audio) audio.schedule(t0);
        if (opts.record) {
          mime = pickMime();
          if (!mime || !canvas.captureStream) { done({ error: 'This browser can\'t record video.' }); return; }
          const stream = canvas.captureStream(FPS);
          if (audio && audio.ac.createMediaStreamDestination) {
            const dest = audio.ac.createMediaStreamDestination();
            audio.master.connect(dest);
            dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
          }
          rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
          rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
          rec.onstop = () => done({ blob: new Blob(chunks, { type: mime.split(';')[0] }), type: mime.split(';')[0] });
          rec.start(500);
        }
        const tick = () => {
          if (stopped) { if (rec && rec.state !== 'inactive') rec.stop(); else done({ stopped: true }); return; }
          const time = Math.max(0, startAt() - t0);
          render(Math.min(time, plan.duration - 0.01));
          if (opts.onProgress) opts.onProgress(Math.min(1, time / plan.duration));
          if (time >= plan.duration) {
            if (rec && rec.state !== 'inactive') rec.stop(); else done({ ended: true });
            setTimeout(() => { if (audio) { try { audio.ac.close(); } catch (e) { /* ok */ } audio = null; } }, 300);
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      };
      if (audio && audio.ac.state === 'suspended') audio.ac.resume().then(begin, begin); else begin();
      return finished;
    }
    return { play, stop, drawAt: render };
  }

  // Checks that a saved video really has sound: decodes its audio and looks for anything above a whisper.
  // Resolves true or false, or null when this browser can't tell.
  async function hasSound(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !blob) return null;
    let ac = null;
    try {
      ac = new AC();
      const data = await blob.arrayBuffer();
      const buf = await new Promise((ok, no) => { const p = ac.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); });
      let peak = 0;
      for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i += 64) peak = Math.max(peak, Math.abs(d[i])); }
      return peak > 0.01;
    } catch (e) { return null; } finally { if (ac) try { ac.close(); } catch (e) { /* ok */ } }
  }

  // A cover picture as a PNG data URL (full HD), for sharing alongside the video.
  function coverDataURL(plan) {
    const cv = document.createElement('canvas');
    cv.width = W * SCALE; cv.height = H * SCALE;
    const c = cv.getContext('2d');
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    (plan.drawCover || drawCover)(c, plan);
    return cv.toDataURL('image/png');
  }

  // A week, month or year as one video: the best scene from each day.
  // Week: every day, about 45 s. Month: up to 10 days, about 50 s. Year: the best day of each month, about 60 s.
  // The 15-second cut keeps the 3 best days.
  function planPeriod(allEntries, startKey, endKey, I, opts) {
    opts = opts || {};
    const kind = opts.kind || 'week';
    let picks = [];
    let moodSum = 0, moodDays = 0, entriesN = 0;
    for (let k = startKey; k <= endKey; k = I.addDays(k, 1)) {
      const p = plan(allEntries, k, I, { pins: (opts.pins || {})[k], edit: (opts.edits || {})[k], vibe: opts.vibe, cast: opts.cast, priv: opts.priv, look: opts.look, kindOf: opts.kindOf, textScene: opts.textScene, kidAges: opts.kidAges });
      if (!p.entries) continue;
      entriesN += p.entries; moodSum += p.avg; moodDays++;
      const best = p.beats.find(b => b.top) || p.beats[0];
      if (best) picks.push({ beat: best, day: k, weight: p.entries + Math.abs(p.avg) * 2 + (p.avg > 0 ? 1 : 0) });
    }
    const capN = opts.short ? 3 : kind === 'year' ? 12 : kind === 'month' ? 10 : 7;
    if (kind === 'year') {
      const byMonth = new Map();
      picks.forEach(x => { const m = x.day.slice(0, 7); const b = byMonth.get(m); if (!b || x.weight > b.weight) byMonth.set(m, x); });
      picks = [...byMonth.values()];
    }
    if (picks.length > capN) {
      const keep = new Set(picks.slice().sort((a, b) => b.weight - a.weight).slice(0, capN));
      picks = picks.filter(x => keep.has(x));
    }
    const beats = picks.map(x => x.beat);
    const LEN = kind === 'year' ? 60 : kind === 'month' ? 50 : 45;
    const avg = moodDays ? moodSum / moodDays : 0;
    const d0 = new Date(startKey + 'T12:00:00');
    const f = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const title = kind === 'year' ? String(d0.getFullYear()) : kind === 'month' ? d0.toLocaleDateString(undefined, { month: 'long' }).toUpperCase() : 'THIS WEEK';
    const subtitle = kind === 'year' ? `${moodDays} days in your words` : kind === 'month' ? `${d0.getFullYear()}, ${moodDays} days` : `${f(startKey)} to ${f(endKey)}`;
    const counts = new Map();
    beats.forEach(b => (b.cast || []).forEach(c => { if (c.name) counts.set(c.name, (counts.get(c.name) || 0) + 1); }));
    const p = { day: startKey, week: true, kind, title, subtitle, beats, avg, vibe: VIBES.includes(opts.vibe) ? opts.vibe : 'fun', short: !!opts.short, priv: !!opts.priv,
      look: opts.look || null, top3: [], line: null, starring: opts.priv ? [] : [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]),
      stars: Math.max(1, Math.min(5, Math.round(avg + 3))), entries: entriesN };
    return timeline(p, LEN);
  }
  function planWeek(allEntries, startKey, endKey, I, opts) {
    return planPeriod(allEntries, startKey, endKey, I, Object.assign({}, opts, { kind: 'week' }));
  }

  const api = { planPeriod, planWeek, plan, player, hasSound, drawFrame, drawCover, drawLook, coverDataURL, LIB, SCENES, VIBES, HAIRS, LOOK_COLORS, TRACKS, W, H, SCALE,
    canRecord: () => !!pickMime() && !!HTMLCanvasElement.prototype.captureStream };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Reel = api;
})(typeof window !== 'undefined' ? window : this);
