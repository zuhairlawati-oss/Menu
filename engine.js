// Choosing dishes and writing the message. No screen code here, so it can be tested on its own.
(function (root) {
  const DAY = 864e5;
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const at = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
  const between = (a, b) => Math.round((at(b) - at(a)) / DAY);
  const isRest = (S, date) => (S.settings.restDays || []).includes(at(date).getDay());
  const fixedDish = (S, date, meal) => { const x = (S.settings.fixed || []).find(x => x.day === at(date).getDay() && x.meal === meal); return x && S.dishes.find(d => d.id === x.dish) || null; };
  const lastCooked = (S, id, date) => S.history.filter(h => h.dish === id && h.date <= date).map(h => h.date).sort().pop() || null;
  const isNew = (S, d) => !d.tried && !S.history.some(h => h.dish === d.id);
  const resting = (S, d, date) => S.history.some(h => h.dish === d.id && Math.abs(between(h.date, date)) < 7);

  // S.plan holds meals planned but not sent yet: { '2026-12-24-lunch': { who: [ids], picks: { keto, other } } }. slot is the meal being chosen now.
  const planned = (S, d, date, slot) => Object.entries(S.plan || {}).some(([k, x]) => k !== slot && !x.skip && Object.values(x.picks || {}).includes(d.id) && Math.abs(between(k.slice(0, 10), date)) < 7);

  // Strength of each kind of learning. Checked with tests/learning.test.js.
  const tune = { taste: 3, other: .25, person: 3, ridge: 3, half: 90 };
  // 1 to 5, or 0 when not rated. Before version 5 it was "liked" or "bad".
  const stars = h => { const r = h && h.rating; return r === 'liked' ? 4 : r === 'bad' ? 2 : r >= 1 && r <= 5 ? Math.round(r) : 0; };
  const ratings = (S, d, date) => S.history.filter(h => h.dish === d.id && stars(h) && h.date <= date).sort((a, b) => a.date < b.date ? 1 : -1);
  const rated = (S, d, date) => ratings(S, d, date)[0];
  // What the kitchen can change next time. These reasons say nothing against the dish itself.
  const slow = d => ['curry', 'creamy', 'soup', 'rice'].includes(d.style);
  const FIX = {
    'Dry': () => 'keep it moist and do not overcook it',
    'Too spicy': () => 'no chilli and very little black pepper',
    'Too salty': () => 'use half the salt and half of any salty sauce',
    'Too much tomato': () => 'use half the tomato',
    'Hard meat': d => slow(d) ? 'cook the meat 15 minutes longer, until soft' : 'cut the meat smaller, cook it through but do not overcook it',
    'Too sweet': () => 'make it less sweet',
    'Not sweet enough': () => 'make it a little sweeter',
  };
  const fixText = (d, reasons) => (reasons || []).filter(r => FIX[r]).map(r => FIX[r](d)).join('; ');
  // The newest rating decides, also when the dish was liked: 4 stars and "Too salty" still asks for less salt.
  // A change that is already part of the recipe ("Our way") is not repeated.
  const fixes = (S, d, date) => { const h = rated(S, d, date); return h ? fixText(d, h.reasons).split('; ').filter(x => x && !(d.ours || '').includes(x)).join('; ') : ''; };
  // A score of 3 or less with a reason is about the cooking or the repetition, not about the dish, unless she says it is the taste.
  const fair = h => stars(h) > 3 || !(h.reasons || []).length || h.reasons.includes('Not our taste');
  // The newest rating counts: tired of it rests 60 days, 1 star 60, 2 stars 30, or 14 for a cooking problem.
  const rest = h => (h.reasons || []).includes('Tired of it') || stars(h) === 1 ? 60 : stars(h) > 2 ? 0 : fair(h) ? 30 : 14;
  const cooling = (S, d, date) => { const h = rated(S, d, date); return !!h && between(h.date, date) < rest(h); };
  // The last two ratings are both 4 or 5.
  const proven = (S, d, date) => { const l = ratings(S, d, date).slice(0, 2); return l.length === 2 && l.every(h => stars(h) > 3); };

  // ----- learning -----
  const FLAVOURS = { cream: /\bcream\b/, coconut: /coconut/, yogurt: /yogh?urt|laban/, tomato: /tomato/, cheese: /cheese|mozzarella|cheddar|parmesan|feta|paneer/, lemon: /lemon|lime/, soy: /soy/, spinach: /spinach/, mushroom: /mushroom/, tahini: /tahini/, nuts: /almonds?\b(?! flour)|cashew|peanut|walnut|pistachio|pine nut/, honey: /honey/, ginger: /ginger/, potato: /potato/, aubergine: /aubergine|eggplant/, cumin: /cumin/, cinnamon: /cinnamon/, butter: /\bbutter\b/, mustard: /mustard/ };
  const known = new WeakMap();
  // What a dish is made of, for learning: style, cuisine, meat, and flavours read from its ingredients.
  function traits(d) {
    const key = d.ingredients || d; let f = known.get(key);
    if (!f) { const s = (d.ingredients || []).join('\n').toLowerCase().replace(/coconut (cream|milk)/g, 'coconut').replace(/cream cheese/g, 'cheese').replace(/peanut butter/g, 'peanut'); f = Object.keys(FLAVOURS).filter(k => FLAVOURS[k].test(s)); known.set(key, f); }
    return [...['style', 'cuisine', 'meat'].filter(k => d[k] && d[k] !== 'other').map(k => k + ' ' + d[k]), ...f.map(k => 'flavour ' + k)];
  }
  // Ridge regression: finds how much each trait adds to or takes from the score, all at once, so coconut is not mixed up with curry. rows: [{ d, y, w }]
  function fit(rows) {
    const ix = {}; for (const r of rows) for (const t of r.t = traits(r.d)) ix[t] ??= Object.keys(ix).length;
    const n = Object.keys(ix).length, M = Array.from({ length: n }, (_, i) => { const a = new Float64Array(n + 1); a[i] = tune.ridge; return a; });
    for (const r of rows) for (const a of r.t) { M[ix[a]][n] += r.w * r.y; for (const b of r.t) M[ix[a]][ix[b]] += r.w; }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; if (f) for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    const b = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * b[k]; b[i] = s / M[i][i]; }
    return d => traits(d).reduce((a, t) => a + (t in ix ? b[ix[t]] : 0), 0);
  }
  const age = (h, date) => .5 ** (between(h.date, date) / tune.half);
  // Everything learned until this date for one group (keto or family) and the people eating.
  function learn(S, c) {
    const dishes = new Map(S.dishes.filter(d => !!d.keto === (c.group === 'keto')).map(d => [d.id, d])), hs = S.history.filter(h => stars(h) && h.date <= c.date && dishes.has(h.dish));
    const ok = hs.filter(fair), mean = (15 + ok.reduce((a, h) => a + stars(h), 0)) / (5 + ok.length);
    const row = y => h => ({ d: dishes.get(h.dish), w: age(h, c.date), y: y(h) });
    const L = { own: new Set(ok.map(h => h.dish)), taste: ok.length ? fit(ok.map(row(h => (stars(h) - mean) / 2))) : null, people: [] };
    for (const p of c.people || []) { const l = hs.filter(h => (h.people || []).includes(p.name)); if (l.some(h => (h.against || []).includes(p.name))) L.people.push({ name: p.name, taste: fit(l.map(row(h => (h.against || []).includes(p.name) ? -1 : 0))) }); }
    return L;
  }
  // How much a dish moves up or down, always between half and double. Its own stars are counted in weight(), so here only for dishes not rated yet.
  function nudge(L, d, part = 1) {
    let x = L.taste && !L.own.has(d.id) ? tune.taste * part * L.taste(d) : 0;
    for (const p of L.people) x += Math.min(0, tune.person * p.taste(d));
    return Math.min(2, Math.max(.5, Math.exp(x)));
  }
  const dislikes = (S, d, c) => c.people.some(p => { const h = ratings(S, d, c.date).find(h => (h.people || []).includes(p.name)); return !!h && (h.against || []).includes(p.name); });
  // For the summary: average stars for each trait with at least 3 rated dishes, compared with the average of that group.
  function learned(S, date) {
    const out = { count: S.history.filter(h => stars(h)).length, groups: [], favourites: S.dishes.filter(d => !d.hidden && proven(S, d, date)).map(d => d.name) };
    for (const keto of [true, false]) {
      const by = {}, all = []; for (const d of S.dishes) if (!!d.keto === keto && d.meals !== 'dessert') { const l = ratings(S, d, date).filter(fair); if (!l.length) continue; const v = l.reduce((a, h) => a + stars(h), 0) / l.length; all.push(v); for (const t of traits(d)) (by[t] ||= []).push(v); }
      const avg = l => l.reduce((a, b) => a + b, 0) / l.length, mean = all.length ? avg(all) : 0, l = Object.entries(by).filter(x => x[1].length >= 3).map(([t, v]) => ({ kind: t.split(' ')[0], name: t.slice(t.indexOf(' ') + 1), stars: avg(v), dishes: v.length })).sort((a, b) => b.stars - a.stars);
      out.groups.push({ keto, dishes: all.length, best: l.filter(x => x.stars >= mean + .3).slice(0, 4), weak: l.filter(x => x.stars <= mean - .3).reverse().slice(0, 4) });
    }
    return out;
  }
  // Keto dishes with a sauce go well with cauliflower rice, unless they already have cauliflower.
  const cauli = d => !!d.keto && ['curry', 'creamy', 'stirfry'].includes(d.style) && !/cauliflower/i.test(d.name + d.ingredients.join());

  // Hard rules: a dish that fails one of these is never suggested.
  function allowed(S, d, c) {
    if (d.hidden || d.meals === 'fixed' || d.meals === 'dessert' || d.meat === 'fish') return false;
    if (d.meals === 'lunch' && c.meal !== 'lunch' || d.meals === 'dinner' && c.meal !== 'dinner') return false;
    if (c.group === 'keto' ? !d.keto : d.keto) return false;
    if ((d.meat === 'mutton' || d.meat === 'beef') && !S.settings.mutton) return false;
    if (d.rice && !d.night && c.meal === 'dinner') return false; // night: light East Asian rice
    if (d.dry && c.people.some(p => p.noDry)) return false;
    if ((c.not || []).includes(d.id)) return false;
    return true;
  }
  function weight(S, d, c, part) {
    let w = 1;
    if (d.near && isNew(S, d)) w *= .25;
    if (d.rare) w *= .12;
    if (d.style === 'soup') w *= .5;
    if (d.tomato >= 2 && c.people.some(p => p.lowTomato)) w *= .3;
    if (d.fav) w *= 1.3;
    const h = rated(S, d, c.date);
    if (h) w *= fair(h) ? [0, .15, .5, .8, 1.5, 2][stars(h)] : .9;
    if (dislikes(S, d, c)) w *= .4;
    return c.learned ? w * nudge(c.learned, d, part) : w;
  }
  function draw(S, list, c, rnd, part) {
    const w = list.map(d => weight(S, d, c, part)); let t = w.reduce((a, b) => a + b, 0) * rnd();
    for (const [i, d] of list.entries()) if ((t -= w[i]) <= 0) return d;
    return list[list.length - 1];
  }
  // Three dishes: one known, two new, each in a different style when possible. Keto: at most one creamy or cheesy.
  // The family dish with the same base as the chosen keto dish (c.pair) comes first. Lunch for people who do not eat keto is rice.
  function pick(S, c, seen, rnd = Math.random) {
    c = { ...c, learned: learn(S, c) };
    const all = S.dishes.filter(d => allowed(S, d, c)), rice = c.meal === 'lunch' && c.group !== 'keto', free = all.filter(d => !resting(S, d, c.date) && !planned(S, d, c.date, c.slot) && !cooling(S, d, c.date));
    let ok = rice ? free.filter(d => d.rice) : free;
    const fill = l => { ok = ok.concat(l.filter(d => !ok.includes(d)).slice(0, Math.max(0, 3 - ok.length))); };
    if (ok.length < 3) {
      const old = all.filter(d => !free.includes(d)).map(d => [planned(S, d, c.date, c.slot) ? '9999' : lastCooked(S, d.id, '9999-12-31') || '', d]).sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x[1]);
      fill(free.map(d => [rnd(), d]).sort((a, b) => a[0] - b[0]).map(x => x[1])); fill(old.filter(d => !rice || d.rice)); fill(old);
    }
    const out = [];
    const take = (test, anyRich, part) => {
      let l = ok.filter(d => !out.includes(d) && test(d) && (anyRich || c.group !== 'keto' || !d.rich || !out.some(o => o.rich))); if (!l.length) return false;
      const fresh = l.filter(d => !seen.includes(d.id)); if (fresh.length) l = fresh;
      const other = l.filter(d => !out.some(o => o.style === d.style)); if (other.length) l = other;
      const place = l.filter(d => !d.cuisine || !out.some(o => o.cuisine === d.cuisine)); if (place.length) l = place;
      out.push(draw(S, l, c, rnd, part)); return true;
    };
    const old = d => !isNew(S, d), fresh = d => isNew(S, d);
    if (c.pair) take(d => d.pair === c.pair && !seen.includes(d.id));
    // One new dish is drawn before the known one. Otherwise a liked known dish takes its style, and new dishes of a style she likes are shown less, not more.
    if (!out.length) take(fresh);
    if (!out.some(old)) take(old);
    // The other new dish mostly ignores her taste, so the app keeps finding out new things.
    while (out.length < 3 && take(fresh, false, tune.other));
    while (out.length < 3 && (take(() => true) || take(() => true, true)));
    const first = d => c.pair && d.pair === c.pair ? 0 : old(d) ? 1 : 2;
    return out.sort((a, b) => first(a) - first(b)).map(d => d.id);
  }
  // One dish, for days when she does not want to decide. Same base as the keto dish if possible; else a known dish and a new one take turns.
  function choose(S, c, seen = [], rnd = Math.random) {
    const l = pick(S, c, seen, rnd).map(id => S.dishes.find(d => d.id === id)); if (!l.length) return null;
    if (c.pair && l[0].pair === c.pair) return l[0].id;
    const order = m => m === 'lunch' ? 0 : 1, now = c.date + order(c.meal), mine = id => { const d = S.dishes.find(d => d.id === id); return d && !!d.keto === (c.group === 'keto') && d.meals !== 'fixed' && d.meals !== 'dessert' ? d : null; };
    const before = [...S.history.filter(h => h.meal !== 'dessert').map(h => [h.date + order(h.meal), h.dish]), ...Object.entries(S.plan || {}).filter(x => !x[1].skip).flatMap(([k, x]) => Object.values(x.picks || {}).map(id => [k.slice(0, 10) + order(k.slice(11)), id]))].filter(x => x[0] < now && mine(x[1])).sort((a, b) => a[0] < b[0] ? 1 : -1)[0];
    const last = before && mine(before[1]), wasNew = !last || !last.tried && S.history.filter(h => h.dish === last.id && h.date < before[0].slice(0, 10)).length === 0;
    return (l.find(d => isNew(S, d) !== wasNew) || l[0]).id;
  }
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const clock = t => { let [h, m] = t.split(':').map(Number); const p = h < 12 ? 'am' : 'pm'; h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')} ${p}`; };
  const dot = s => (s = s.trim()) && !/[.!?]$/.test(s) ? s + '.' : s;

  function rules(items) {
    if (items.every(x => x.dish.meals === 'dessert')) return [];
    const r = ['No chilli and no sugar. Less salt, oil and ghee.'];
    const m = [...new Set(items.map(x => x.dish.meat))], word = m.includes('mutton') ? (m.includes('chicken') ? 'chicken and mutton' : 'mutton') : m.includes('chicken') ? 'chicken' : m.includes('beef') ? 'meat' : m.includes('fish') ? 'fish' : '';
    if (word === 'fish') r.push('Wash the fish well.'); else if (word) r.push(`Wash the ${word} well, make small pieces and cook until soft, not dry.`);
    return r;
  }
  function dishRules(x) {
    const r = [];
    if (x.dish.keto && x.dish.meals === 'dessert') r.push('Keto: no sugar, honey, normal flour or normal chocolate. Use only our sweetener.');
    else if (x.group === 'keto' && x.dish.keto) r.push('Keto: no flour, bread, rice, potato, corn or honey.');
    if (x.cauli) r.push('Serve it with a little cauliflower rice, about half a cup each, with very little salt.');
    if (x.dish.note) r.push(dot(x.dish.note));
    if (x.dish.ours) r.push(`Our way: ${dot(x.dish.ours)}`);
    if (x.fix) r.push(`Change from last time: ${dot(x.fix)}`);
    const low = x.people.filter(p => p.lowTomato);
    if (x.dish.tomato && low.length) r.push(`${x.dish.tomato > 1 ? 'Use very little tomato and add' : 'Easy on the tomato and add'} 1 teaspoon baking soda to the sauce for ${list(low.map(p => p.name))}.`);
    return r;
  }
  // How many it feeds, as a number. 0 when not known, or counted in pieces.
  // A fingerprint of the recipe text, the same as in the build script
  const sig = d => { let h = 2166136261; for (const c of d.ingredients.join('\n') + '\n\n' + d.steps.join('\n')) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };
  const feeds = d => /piece|cookie|ball|slice|bite|cup/i.test(d.serves || '') ? 0 : +((d.serves || '').match(/\d+/) || [0])[0];
  const eaters = people => people.reduce((a, p) => a + (p.age && p.age < 8 ? .5 : 1), 0);
  const hasRecipe = d => !!(d.steps.length || d.ingredients.length || d.video);
  function recipe(d) {
    const r = [`*Recipe: ${d.name}*`];
    if (d.serves) r.push(`Enough for ${d.serves}.`);
    if (d.ingredients.length) r.push('You need:', ...d.ingredients.map(x => '- ' + x));
    if (d.steps.length) r.push('Steps:', ...d.steps.map((s, i) => `${i + 1}. ${s}`));
    if (d.video) r.push(`${/youtu/.test(d.video) ? 'Video' : 'Link'}: ${d.video}`);
    return r.join('\n');
  }
  // items: [{dish, people, group, recipe, cauli, fix}]
  function message(maid, items, meal, date, today, time) {
    const n = between(today, date), when = n === 0 ? '' : n === 1 ? ' tomorrow' : ' on ' + at(date).toLocaleDateString('en-GB', { weekday: 'long' });
    const names = x => list(x.people.map(p => p.name)), end = `Please have it ready by ${clock(time)}. Thank you.`;
    let t = meal === 'dessert' ? `Hi ${maid}, please make this dessert${when}: ` : `Hi ${maid}, for ${meal}${when} please make `;
    if (items.length === 1) t += `*${items[0].dish.name}* for ${names(items[0])}. ${[...rules(items), ...dishRules(items[0])].join(' ')} ${end}`;
    else t += `${items.length} dishes.\n\n` + items.map((x, i) => `${i + 1}. *${x.dish.name}* for ${names(x)}. ${dishRules(x).join(' ')}`.trim()).join('\n\n') + `\n\nFor both: ${rules(items).join(' ')}${items[0].dish.pair && items[0].dish.pair === items[1].dish.pair ? ` These two start the same way. Prepare the ${items[0].dish.meat === 'chicken' ? 'chicken' : 'meat'} once with no flour and no sugar, then finish each dish.` : ''} ${end}`;
    for (const x of items) if (x.recipe && hasRecipe(x.dish)) t += '\n\n' + recipe(x.dish);
    return t;
  }
  root.Engine = { iso, sig, at, addDays, between, isRest, fixedDish, lastCooked, isNew, resting, cooling, proven, tune, stars, traits, learn, nudge, learned, fixText, fixes, cauli, allowed, pick, choose, planned, feeds, sig, eaters, list, clock, message, recipe, hasRecipe };
})(typeof window === 'undefined' ? module.exports : window);
