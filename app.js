{
  const E = Engine, $ = (s, r = document) => r.querySelector(s), app = $('#app'), sheet = $('#sheet');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const web = u => /^https:\/\/\S+$/.test((u || '').trim()) ? u.trim() : '';
  const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const plate = (d, c) => Art.plate(d.plate, d.id, c);
  const EMPTY = () => ({ app: 'family-menu', version: 1, people: [], maids: [], dishes: [], history: [], plan: {}, settings: { lunchTime: '14:00', dinnerTime: '18:30', mutton: false, restDays: [], fixed: [] } });
  const PLATES = { rice: 'rice', creamy: 'creamy-white', curry: 'curry-orange', crispy: 'crispy', baked: 'bake', stirfry: 'stirfry-dark', grill: 'grill', pasta: 'pasta-white', wrap: 'wrap', soup: 'soup', fish: 'curry-yellow', dessert: 'cookies' };
  const REASONS = ['Dry', 'Too spicy', 'Too salty', 'Too much tomato', 'Hard meat', 'Not our taste', 'Tired of it'];
  const STARS = ['', 'Never again', 'Not good', 'Okay', 'Good', 'Cook it often'];
  const SWEET_REASONS = ['Dry', 'Too sweet', 'Not sweet enough', 'Not our taste', 'Tired of it'];
  const STYLES = { creamy: 'Creamy', curry: 'Curry', crispy: 'Crispy', baked: 'Baked', stirfry: 'Stir fry', grill: 'Grilled', pasta: 'Pasta', wrap: 'Wrap or sandwich', rice: 'Rice dish', soup: 'Soup', fish: 'Fish', dessert: 'Dessert', other: 'Other' };
  const FILE = '<input type="file" id="file" accept=".json,application/json" class="hide">';
  let S = EMPTY(), pics = {}, ui = {}, canSave = true;

  // ---------- saving on the phone ----------
  let dbp;
  const db = () => dbp ||= new Promise((ok, no) => { const r = indexedDB.open('family-menu', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const put = async (k, v) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); };
  const get = async k => { const d = await db(); return new Promise((ok, no) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  const save = async withPics => { try { await put('state', S); if (withPics) await put('pics', pics); await touch(); canSave = true; } catch { canSave = false; toast('This phone did not save the change. Make a backup.'); } };
  const keepUi = () => put('ui', { ...ui, at: Date.now() }).catch(() => { });

  let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); };

  // ---------- small helpers ----------
  const today = () => E.iso(new Date());
  const dish = id => S.dishes.find(d => d.id === id);
  const dayName = d => E.at(d).toLocaleDateString('en-GB', { weekday: 'long' });
  const dayLabel = d => { const n = E.between(today(), d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : E.at(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const usual = meal => S.people.filter(p => (meal === 'dessert' ? p.keto : p[meal]) && !p.away).map(p => p.id);
  const chosen = () => S.people.filter(p => ui.who.includes(p.id));
  const sweet = () => ui.meal === 'dessert';
  const split = w => { const k = w.filter(p => p.keto), o = w.filter(p => !p.keto); return [k.length && { key: 'keto', people: k }, o.length && { key: 'other', people: o }].filter(Boolean); };
  const groups = () => sweet() ? [{ key: ui.picks.keto ? 'keto' : 'other', people: chosen() }] : split(chosen());
  const slotCtx = (slot, g, picks) => ({ meal: slot.slice(11), date: slot.slice(0, 10), slot, group: g.key, people: g.people, not: g.key === 'other' && picks.keto ? [picks.keto] : [], pair: g.key === 'other' && dish(picks.keto)?.pair });
  const slotOf = () => `${ui.date}-${ui.meal}`, ctx = g => slotCtx(slotOf(), g, ui.picks);

  // ---------- planned days ----------
  // Dishes for one meal: keeps the old ones that still fit, and chooses the rest.
  function fill(slot, who, old = {}, seen = []) {
    const picks = {};
    for (const g of split(S.people.filter(p => who.includes(p.id)))) { const c = slotCtx(slot, g, picks), o = dish(old[g.key]), id = o && (o.meals === 'fixed' || E.allowed(S, o, c)) ? o.id : E.choose(S, c, seen); if (id) picks[g.key] = id; }
    return { who, picks };
  }
  const planOf = slot => { const x = S.plan[slot]; return x && !x.skip && Object.keys(x.picks).length ? x : null; };
  const isSent = slot => S.history.some(h => h.date === slot.slice(0, 10) && h.meal === slot.slice(11));
  // The meals of the next days, from the next one that can still be planned.
  const slots = () => { const n = S.settings.days || 3, h = new Date().getHours(); return Array.from({ length: n }, (_, i) => E.addDays(today(), i)).map((d, i) => ({ date: d, rest: E.isRest(S, d), list: ['lunch', 'dinner'].filter(m => i || m === 'dinner' ? i || h < 19 : h < 13).map(m => `${d}-${m}`) })).filter(d => d.list.length); };
  function fillDays() {
    const l = slots(), last = l.length ? l[l.length - 1].date : today();
    for (const k of Object.keys(S.plan)) if (k.slice(0, 10) > last) delete S.plan[k];
    for (const d of l) if (!d.rest) for (const k of d.list) if (!S.plan[k] && !isSent(k) && !E.fixedDish(S, d.date, k.slice(11))) { const w = usual(k.slice(11)); if (w.length) S.plan[k] = fill(k, w); }
  }
  // Clears old meals, and replaces planned dishes that no longer fit or were just cooked. Returns the names replaced.
  function tidy(cooked = []) {
    const out = [];
    for (const [k, x] of Object.entries(S.plan).sort()) {
      if (k.slice(0, 10) < today() || isSent(k)) { delete S.plan[k]; continue; } if (x.skip) continue;
      const old = { ...x.picks }; for (const g of Object.keys(old)) if (cooked.some(id => id === old[g])) { out.push(dish(old[g])?.name); delete old[g]; }
      const y = fill(k, x.who.filter(id => S.people.some(p => p.id === id)), old); for (const g of Object.keys(old)) if (y.picks[g] && y.picks[g] !== old[g]) out.push(dish(old[g])?.name || 'A removed dish'); S.plan[k] = y;
    }
    return [...new Set(out.filter(Boolean))];
  }
  const replaced = l => l.length ? `Replaced in your plan: ${E.list(l)}.` : '';
  const time = () => ui.time || S.settings[ui.meal + 'Time'] || S.settings.dinnerTime;

  function fresh() {
    const h = new Date().getHours(), meal = h < 13 ? 'lunch' : h < 19 ? 'dinner' : 'lunch', date = h < 19 ? today() : E.addDays(today(), 1);
    ui = { screen: 'home', meal, date, who: S.plan[`${date}-${meal}`]?.who || usual(meal), step: 0, picks: {}, shown: {}, seen: {}, maid: {}, rec: {}, text: {}, sent: {}, tab: 'people' };
  }
  const pending = () => {
    const now = new Date(), l = S.history.filter(h => !h.rating && !h.skip && (h.date < today() || h.date === today() && now.toTimeString().slice(0, 5) > h.time)).sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
    return l.length && E.between(l[0].date, today()) <= 3 ? l.filter(h => h.date === l[0].date && h.meal === l[0].meal) : [];
  };
  const go = (screen, more) => { Object.assign(ui, { screen, qo: '' }, more); render(); scrollTo(0, 0); };

  // ---------- screens ----------
  const nav = on => `<nav>${[['home', 'Plan'], ['sweets', 'Desserts'], ['history', 'History'], ['lists', 'Lists']].map(([k, t]) => `<button data-a="nav" data-v="${k}" ${on === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
  const back = t => `<button class="back" data-a="back">${t || 'Back'}</button>`;
  const sw = (a, on, t, sub) => `<button class="sw" role="switch" aria-checked="${!!on}" data-a="${a}"><span>${t}${sub ? `<small class="soft small" style="display:block">${sub}</small>` : ''}</span><i></i></button>`;
  const HERO = { plate: 'curry-orange', id: 'hero' };
  const head = (h, sub, pic) => `<header class="head"><div><h1>${h}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${pic ? plate(pic) : ''}</header>`;
  const seg = (a, l, on) => `<div class="seg">${l.map(([k, t]) => `<button data-a="${a}" data-v="${k}" aria-pressed="${on === k}">${t}</button>`).join('')}</div>`;
  const tag = (t, red) => `<span class="tag${red ? ' r' : ''}">${t}</span>`;
  // One dish row, the same on every screen.
  const dishRow = (d, o = {}) => `<div class="row ${o.cls || ''}">${plate(d || HERO)}${o.a ? `<button class="hit" data-a="${o.a}" data-v="${esc(o.v)}" aria-label="${esc(o.name || d.name)}"></button>` : ''}<div class="txt">${o.tags ? `<div class="tags">${o.tags}</div>` : ''}<h3>${esc(o.name || d.name)}</h3>${o.line ? `<p class="one">${esc(o.line)}</p>` : ''}${o.extra || ''}</div></div>`;
  const names = (l, a, on, x = '') => `<div class="people">${l.map(p => `<button class="person" data-a="${a}" data-v="${esc(p.id)}"${x} aria-pressed="${on(p)}">${esc(p.name)}</button>`).join('')}</div>`;
  // People who are away stay behind a small link, unless one of them is eating.
  const whoList = () => {
    const here = S.people.filter(p => !p.away), away = S.people.filter(p => p.away), on = p => ui.who.includes(p.id), show = ui.away || away.some(on);
    return names(show ? [...here, ...away] : here, 'who', on) + (away.length && !show ? `<button class="link small" data-a="away">${away.length} away: show</button>` : '');
  };
  const sec = (t, b) => `<section class="sec">${t ? `<h2>${t}</h2>` : ''}${b}</section>`;
  const daySeg = () => seg('day', [0, 1].map(n => E.addDays(today(), n)).map(d => [d, dayLabel(d)]), ui.date);
  const seeRecipe = d => `<button class="link" data-a="recipe" data-v="${esc(d.id)}" aria-label="See recipe for ${esc(d.name)}">See recipe</button>`;
  const origin = (d, date, slot) => E.resting(S, d, date) ? tag('Cooked this week', 1) : slot && E.planned(S, d, date, slot) ? tag('Already planned', 1) : E.isNew(S, d) ? tag('New', 1) : d.fav || E.proven(S, d, date) ? tag('Favourite') : tag('From your recipes');

  const V = {
    welcome: () => `<div class="fb">${plate(HERO)}<h1>What to cook</h1><p>Pick who is eating, choose one of three dishes, and send the message to the kitchen.</p>
      <label class="go">Open my family file${FILE}</label>
      <p class="soft small">Your family's names and dishes come from this file and stay on this phone.</p>
      <button class="link" data-a="online">Open my online copy</button>
      <button class="link" data-a="blank">Start with empty lists</button></div>`,

    home() {
      const rest = E.isRest(S, ui.date) && !ui.anyway, fix = !rest && E.fixedDish(S, ui.date, ui.meal);
      const top = h => nav('home') + head(h, '', HERO), days = seg('day', [[today(), 'Today'], [E.addDays(today(), 1), 'Tomorrow'], ['more', 'More days']], ui.date), pl = !rest && planOf(slotOf());
      if (rest) return top('Nothing to cook') + days + `<p class="mt">${esc(dayName(ui.date))} is a day off from planning.</p><div class="foot"><button class="link" data-a="anyway">Plan a meal anyway</button></div>`;
      if (!S.people.length) return top('Who is eating?') + `<p>Add the people who eat with you first.</p><div class="foot"><button class="go" data-a="nav" data-v="lists">Add people</button></div>`;
      return top('Plan a meal') + cloudBox() + `${sec('When', days + seg('meal', [['lunch', 'Lunch'], ['dinner', 'Dinner']], ui.meal))}
        ${sec('Who is eating', whoList())}
        ${sec('', sw('mutton', S.settings.mutton, 'We have meat', 'Beef or mutton. Off means chicken only.'))}
        <div class="bar">${pl ? `<p class="center">Planned: <b>${esc(E.list(Object.values(pl.picks).map(i => dish(i)?.name).filter(Boolean)))}</b>. <button class="link" data-a="notfixed">Choose something else</button></p>` : fix ? `<p class="center">${esc(dayName(ui.date))} ${ui.meal} is <b>${esc(fix.name)}</b>. <button class="link" data-a="notfixed">Choose something else</button></p>` : ''}
        ${pl || fix ? `<button class="go" data-a="${pl ? 'useplan' : 'fixed'}" ${ui.who.length ? '' : 'disabled'}>Write the message</button>` : `<div class="duo"><button class="pill" data-a="auto" ${ui.who.length ? '' : 'disabled'}>Choose for me</button><button class="go" data-a="options" ${ui.who.length ? '' : 'disabled'}>Show me 3 dishes</button></div>`}</div>`;
    },

    // The next days, filled in already. Tap a meal to change it or to write its message.
    days() {
      const row = k => { const meal = k.slice(11) === 'lunch' ? 'Lunch' : 'Dinner', x = S.plan[k], h = S.history.filter(h => `${h.date}-${h.meal}` === k), fix = E.fixedDish(S, k.slice(0, 10), k.slice(11)), p = planOf(k), l = h.length ? h.map(h => h.name) : p ? Object.values(p.picks).map(i => dish(i)?.name) : x?.skip ? [] : fix ? [fix.name] : [];
        return `<button class="row plain slot" data-a="slot" data-v="${k}" ${h.length ? 'disabled' : ''}><div class="txt"><p>${meal}</p>${l.map(n => `<h3>${esc(n)}</h3>`).join('') || '<h3 class="soft">No meal</h3>'}</div>${h.length ? tag('Sent') : ''}</button>`; };
      return back() + head('The next days', 'Tap a meal to change it.') + seg('ndays', [['3', '3 days'], ['5', '5 days'], ['7', '7 days']], String(S.settings.days || 3)) + slots().map(d => sec(E.between(today(), d.date) < 2 ? `${dayLabel(d.date)}, ${dayName(d.date)}` : E.at(d.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), d.rest ? '<p class="soft">Day off</p>' : d.list.map(row).join(''))).join('') + `<div class="foot"><button class="go" data-a="back">Done</button><button class="link" data-a="noplan">Clear the plan</button></div>`;
    },

    options() {
      const gs = groups(), g = gs[ui.step]; if (!g) return V.home();
      if (!ui.shown[g.key]) draw(g);
      const ds = ui.shown[g.key].map(dish).filter(Boolean), names = E.list(g.people.map(p => p.name));
      return back() + head(gs.length > 1 ? (g.key === 'keto' ? 'The keto dish' : 'The family dish') : 'Pick a dish', 'For ' + esc(names)) + `<input type="search" id="qo" placeholder="Find a dish" aria-label="Find a dish or an ingredient" value="${esc(ui.qo || '')}" autocomplete="off">
        <div id="found" class="rows mt">${ui.qo ? dishRows(true, ui.qo) : ''}</div><div id="three" ${ui.qo ? 'hidden' : ''}>${ds.length ? `<div class="rows opts">${ds.map(d => dishRow(d, { cls: 'dish', a: 'pick', v: d.id, tags: (g.key === 'other' && d.pair && d.pair === dish(ui.picks.keto)?.pair ? tag('Same base') : '') + origin(d, ui.date, slotOf()), line: d.desc, extra: seeRecipe(d) })).join('')}</div>` : '<p class="mt">No dishes fit yet. Add a recipe below.</p>'}
        <div class="foot"><button class="pill" data-a="more">Show 3 others</button></div></div>
        <div class="foot">        <button class="link" data-a="dishedit" data-v="">Add a recipe</button>
        <button class="link" data-a="all">Choose from all ${g.key === 'keto' ? 'keto' : 'family'} dishes</button>
        ${gs.length > 1 ? `<button class="link" data-a="skipgroup">${g.key === 'keto' ? 'No keto dish today' : 'No family dish today'}</button>` : ''}</div>`;
    },

    sweets() {
      const l = S.dishes.filter(d => d.meals === 'dessert' && !d.hidden);
      return nav('sweets') + head('Desserts', l.length ? 'Tap one to write the message.' : '') + `<div class="rows opts">${l.map(d => dishRow(d, { cls: 'dish', a: 'sweet', v: d.id, tags: origin(d, today()) + (d.keto ? tag('Keto') : ''), line: d.desc, extra: seeRecipe(d) })).join('') || '<p class="soft">No desserts yet.</p>'}</div>
        <div class="foot"><button class="pill" data-a="dishedit" data-v="">Add a dessert</button></div>`;
    },

    message() {
      const it = items(); if (!it.length) return V.home();
      const by = byMaid(it), many = by.length > 1;
      return back() + head(many ? 'Two messages' : 'The message') + `<div class="stack">${sweet() ? daySeg() + `<div>${whoList()}</div>` : ''}
        ${it.map(x => `<div class="card">${dishRow(x.dish, { cls: 'in', extra: `<p class="soft small">For ${esc(E.list(x.people.map(p => p.name)))}</p>${x.dish.meals === 'fixed' || sweet() ? '' : `<button class="link" data-a="another" data-v="${x.key}">Another dish</button>`}` })}
          ${E.feeds(x.dish) && E.eaters(x.people) > E.feeds(x.dish) ? `<p class="soft small">The recipe is enough for ${esc(x.dish.serves)}. ${x.people.length} are eating.</p>` : ''}
          <div class="maids" role="group" aria-label="Who cooks ${esc(x.dish.name)}">${S.maids.map(m => `<button data-a="maid" data-g="${x.key}" data-v="${esc(m.id)}" aria-pressed="${x.maid?.id === m.id}">${esc(m.name)}</button>`).join('') || '<button class="link" data-a="nav" data-v="lists">Add who cooks first</button>'}</div>
          ${x.group === 'keto' && x.dish.keto && x.maid && !x.maid.keto ? `<p class="warn">${esc(x.maid.name)} is not marked as cooking keto.</p>` : ''}
          ${E.cauli(x.dish) ? sw('cauli', x.cauli, 'With a little cauliflower rice') : ''}
          ${E.hasRecipe(x.dish) ? sw('rec" data-g="' + x.key, x.recipe, 'Send the recipe too') : ''}</div>`).join('')}
        <label class="time"><span>Ready by</span><input type="time" id="time" value="${esc(time())}"></label></div>
        ${by.map(([m, xs]) => `<div class="mt"><h2>To ${esc(m.name)}</h2><textarea class="msg" data-m="${esc(m.id)}" aria-label="Message to ${esc(m.name)}">${esc(textFor(m, xs))}</textarea>
          <div class="foot"><button class="${many && ui.sent[m.id] ? 'pill' : 'go'}" data-a="copy" data-v="${esc(m.id)}">${many && ui.sent[m.id] ? 'Copied. Copy again' : 'Copy message'}</button></div></div>`).join('')}`;
    },

    done: () => `<div class="fb">${plate(items()[0]?.dish || HERO)}<h1>Copied</h1><p>Now paste it to ${esc(ui.last || 'the maid')}. The meal is saved in your history.</p>
      <button class="go" data-a="restart">Plan another meal</button><button class="link" data-a="tomsg">Back to the message</button></div>`,

    feedback() {
      const l = ui.rate.map(id => S.history.find(h => h.id === id)).filter(Boolean), h = l.find(h => !h.rating || h.id === ui.open) || null;
      if (!h) return V.home();
      return `<div class="fb"><p class="soft">${dayLabel(h.date)}, ${h.meal}</p>${plate(dish(h.dish) || HERO)}<h1>How was the ${esc(low(h.name))}?</h1>${vote(h)}
        ${E.stars(h) ? `<button class="go" data-a="fbdone">Done</button>` : `<button class="link" data-a="skip">Skip</button><button class="link" data-a="notcooked" data-v="${esc(h.id)}">We did not cook this</button>`}</div>`;
    },

    history() {
      const l = [...S.history].sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
      const row = h => dishRow(dish(h.dish), { a: 'rate', v: h.id, name: h.name, tags: (E.stars(h) ? tag(starText(h), E.stars(h) < 3) : tag('Rate')) + `<span class="soft small">${dayLabel(h.date)}, ${h.meal}</span>`, line: h.reasons?.length ? h.reasons.join(', ') : E.list(h.people) });
      return nav('history') + head('What you cooked') + `<div class="rows">${l.map(row).join('') || '<p class="soft">Nothing yet. A meal is saved here when you copy its message.</p>'}</div>`;
    },

    lists() {
      const t = ui.tab, arch = !!ui.arch, tabs = [['people', 'People'], ['dishes', 'Dishes'], ['maids', 'Maids'], ['more', 'More']];
      const row = (a, id, b, s, tags) => `<button class="row plain" data-a="${a}" data-v="${esc(id)}"><div class="txt"><h3>${esc(b)}</h3>${s ? `<p>${esc(s)}</p>` : ''}</div>${tags || ''}</button>`;
      let b = '';
      if (t === 'people') b = `<div class="rows">${S.people.map(p => row('person', p.id, `${p.name}${p.age ? ', ' + p.age : ''}`, [p.lunch && p.dinner ? 'Lunch and dinner' : p.lunch ? 'Lunch' : p.dinner ? 'Dinner' : 'Only when added', p.notes].filter(Boolean).join('. '), (p.away ? tag('Away', 1) : '') + (p.keto ? tag('Keto') : ''))).join('')}</div><div class="foot"><button class="pill" data-a="person" data-v="">Add a person</button></div>`;
      if (t === 'maids') b = `<div class="rows">${S.maids.map(m => row('maidedit', m.id, m.name, '', m.keto ? tag('Cooks keto') : '')).join('')}</div><div class="foot"><button class="pill" data-a="maidedit" data-v="">Add a maid</button></div>`;
      if (t === 'dishes') b = `<div class="stack"><button class="go" data-a="dishedit" data-v="">Add a recipe</button>${seg('arch', [['', 'In use'], ['1', 'Archive']], arch ? '1' : '')}<input type="search" id="q" placeholder="Find a dish" aria-label="Find a dish" value="${esc(ui.q || '')}" autocomplete="off"><div class="rows" id="dl">${dishRows()}</div></div>`;
      if (t === 'more') b = `<div class="stack"><label class="time"><span>Lunch ready by</span><input type="time" id="lunchTime" value="${esc(S.settings.lunchTime)}"></label><label class="time"><span>Dinner ready by</span><input type="time" id="dinnerTime" value="${esc(S.settings.dinnerTime)}"></label>
        ${learnedCard()}<h2>Save online</h2>${cloud ? cloudBox(true) : '<p class="soft">Saves every change to your own Google Drive, so nothing is lost if you change phones.</p><button class="go" data-a="online">Save online</button>'}
        <h2>Backup file</h2><p class="soft">${cloud ? 'Not needed while saving online works.' : 'Everything is saved only on this phone. Save a backup now and then.'}</p>
        <button class="pill" data-a="export">Save a backup</button><label class="pill">Open a backup or family file${FILE}</label>
        ${S.settings.lastBackup ? `<p class="soft small center">Last backup: ${dayLabel(S.settings.lastBackup)}</p>` : ''}</div>`;
      return nav('lists') + head('Your lists') + `<div class="stack">${seg('tab', tabs, t)}${b}</div>`;
    },
  };
  const low = s => s.charAt(0).toLowerCase() + s.slice(1);
  const fixOf = h => dish(h.dish) ? E.fixText(dish(h.dish), h.reasons) : '';
  const starText = h => { const n = E.stars(h); return n + (n === 1 ? ' star' : ' stars'); };
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z"/></svg>';
  const vote = h => {
    const n = E.stars(h), d = dish(h.dish), hid = `data-h="${esc(h.id)}"`, pick = (l, a, on) => `<div class="why">${l.map(r => `<button data-a="${a}" data-v="${esc(r)}" ${hid} aria-pressed="${(on || []).includes(r)}">${esc(r)}</button>`).join('')}</div>`;
    return `<div class="rate"><div class="stars" role="group" aria-label="Stars">${[1, 2, 3, 4, 5].map(i => `<button data-a="vote" data-v="${i}" ${hid} class="${i <= n ? 'on' : ''}" aria-pressed="${i === n}" aria-label="${i} out of 5, ${STARS[i]}">${STAR}</button>`).join('')}</div><p class="${n ? 'word' : 'soft'}" aria-live="polite">${STARS[n] || 'Tap a star'}</p></div>
    ${n > 3 && h.fix && d && (h.kept === 'yes' || !(d.ours || '').includes(h.fix)) && h.kept !== 'no' ? `<div class="ask keep">${h.kept ? `<p class="soft">Part of the recipe now: ${esc(d.ours)}.</p>` : `<p>Better this time. Keep this change?<br><span class="soft small">${esc(h.fix)}</span></p><div class="why"><button data-a="keep" data-v="yes" ${hid}>Yes, keep it</button><button data-a="keep" data-v="no" ${hid}>No</button></div>`}</div>` : ''}
    ${n && n < 5 ? `<div class="ask"><p class="soft">What would make it a 5? You can skip this.</p>${pick(h.meal === 'dessert' ? SWEET_REASONS : REASONS, 'why', h.reasons)}${fixOf(h) ? `<p class="soft small">The next message for this dish will say: ${esc(fixOf(h))}.</p>` : ''}</div>` : ''}
    ${n && n < 4 && h.people.length > 1 ? `<div class="ask"><p class="soft">Who did not enjoy it?</p>${pick(h.people, 'against', h.against).replace('class="why"', 'class="why names"')}</div>` : ''}
    ${n === 1 && d && !d.hidden && d.meals !== 'fixed' ? `<button class="link" data-a="archive" data-v="${esc(d.id)}">Archive this dish</button>` : ''}${n && d ? `<button class="link" data-a="ours" data-v="${esc(d.id)}">Write our own note</button>` : ''}`;
  };
  // What the ratings say so far.
  const learnedCard = () => {
    const L = E.learned(S, today()), word = x => x.kind === 'style' ? STYLES[x.name] || x.name : x.name.charAt(0).toUpperCase() + x.name.slice(1), line = (t, l) => l.length ? `<p><b>${t}</b> ${l.map(x => `${esc(word(x))} ${x.stars.toFixed(1)}`).join(', ')}</p>` : '';
    const g = L.groups.map(g => { const b = line('Best:', g.best) + line('Weakest:', g.weak); return b && `<div><h3>${g.keto ? 'Keto' : 'Family'}</h3>${b}</div>`; }).join('');
    return `<h2>What the app has learned</h2><div class="card learned"><p class="soft">${L.count ? `From ${L.count} rated ${L.count === 1 ? 'meal' : 'meals'}. Average stars out of 5.` : 'Nothing yet. Rate the meals and it will show here.'}</p>${g || (L.count ? '<p class="soft">It needs a few more ratings to see a pattern.</p>' : '')}${L.favourites.length ? `<p><b>Favourites:</b> ${esc(E.list(L.favourites))}</p>` : ''}</div>`;
  };
  // Found in the name comes before found in the ingredients.
  const dishRows = (pick, find = ui.q) => {
    const q = (find || '').toLowerCase().split(/\s+/).filter(Boolean), text = d => [d.name, d.desc, d.cuisine || '', ...d.ingredients].join(' ').toLowerCase(), keto = pick && groups()[ui.step]?.key === 'keto', date = pick ? ui.date : today();
    const far = d => { const n = d.name.toLowerCase(); return n.includes(q.join(' ')) ? 0 : q.every(w => n.includes(w)) ? 1 : 2; };
    const l = S.dishes.filter(d => (pick ? !d.hidden && d.meals !== 'dessert' && !!d.keto === keto : !!d.hidden === !!ui.arch) && (!q.length || q.every(w => text(d).includes(w)))).sort((a, b) => far(a) - far(b) || a.name.localeCompare(b.name));
    return l.map(d => dishRow(d, { a: pick ? 'pick' : 'recipe', v: d.id, tags: origin(d, date, pick && slotOf()) + (d.keto && !pick ? tag('Keto') : '') + (d.meals === 'dessert' ? tag('Dessert') : ''), line: d.desc, extra: pick ? seeRecipe(d) : '' })).join('') || `<p class="soft">${ui.arch && !q.length ? 'Nothing here. Open a recipe and tap Archive to put it here.' : 'No dish found.'}</p>`;
  };

  function render() { app.innerHTML = (V[ui.screen] || V.home)(); app.querySelectorAll('textarea').forEach(grow); keepUi(); }
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 4 + 'px'; };

  // ---------- planning ----------
  function draw(g) { const seen = ui.seen[g.key] ||= []; const ids = E.pick(S, ctx(g), seen); const again = ids.filter(i => seen.includes(i)).map(i => E.isNew(S, dish(i))); ui.seen[g.key] = [...new Set([...seen.filter(i => dish(i) && !again.includes(E.isNew(S, dish(i)))), ...ids])]; ui.shown[g.key] = ids; }
  function items() {
    const gs = groups(); let l = gs.filter(g => ui.picks[g.key] && dish(ui.picks[g.key])).map(g => ({ key: g.key, group: g.key, people: g.people, dish: dish(ui.picks[g.key]) }));
    if (l.length === 2 && l[0].dish.id === l[1].dish.id) l = [{ ...l[0], group: l[0].dish.keto ? 'keto' : 'other', people: chosen() }];
    return l.map(x => { const last = S.settings.lastMaid || {}, find = id => S.maids.find(m => m.id === id);
      const def = x.group === 'keto' ? [find(last.keto), S.maids.find(m => m.keto)].find(m => m?.keto) || S.maids[0] : find(last.other) || S.maids.find(m => !m.keto) || S.maids[0];
      return { ...x, fix: E.fixes(S, x.dish, ui.date), maid: find(ui.maid[x.key]) || def, cauli: E.cauli(x.dish) && S.settings.cauli !== false, recipe: E.hasRecipe(x.dish) && (ui.rec[x.key] ?? E.isNew(S, x.dish)) }; });
  }
  const byMaid = it => { const m = new Map(); it.forEach(x => x.maid && m.set(x.maid, [...(m.get(x.maid) || []), x])); return [...m]; };
  const textFor = (m, xs) => ui.text[m.id] ?? E.message(m.name, xs, ui.meal, ui.date, today(), time());
  const next = () => ui.step + 1 < groups().length ? go('options', { step: ui.step + 1 }) : ui.planning ? keepSlot() : items().length ? go('message', { text: {}, sent: {} }) : go('home');
  const clear = () => Object.assign(ui, { step: 0, picks: sweet() ? ui.picks : {}, shown: {}, seen: {}, maid: {}, rec: {}, text: {}, sent: {} });

  async function copy(id) {
    const [m, xs] = byMaid(items()).find(([m]) => m.id === id), box = app.querySelector(`textarea[data-m="${CSS.escape(id)}"]`), text = box.value;
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { box.focus(); box.select(); box.setSelectionRange(0, text.length); try { ok = document.execCommand('copy'); } catch { } }
    if (!ok) { toast('Hold the message and tap Copy.'); return; }
    sent(id, m, xs, text);
  }
  async function sent(id, m, xs, text) {
    const many = byMaid(items()).length > 1;
    if (!Object.keys(ui.sent).length) S.history = S.history.filter(h => !(h.date === ui.date && h.meal === ui.meal && (h.rating == null)));
    for (const x of xs) { const hid = `${ui.date}-${ui.meal}-${x.key}`; ui.rec[x.key] = x.recipe; S.history = S.history.filter(h => h.id !== hid); S.history.push({ id: hid, date: ui.date, meal: ui.meal, time: time(), dish: x.dish.id, name: x.dish.name, people: x.people.map(p => p.name), maid: m.name, rating: null, reasons: [], against: [], fix: x.fix }); (S.settings.lastMaid ||= {})[x.group] = m.id; }
    delete S.plan[slotOf()]; const gone = replaced(tidy(xs.map(x => x.dish.id)));
    ui.sent[id] = 1; ui.last = m.name; await save();
    if (byMaid(items()).every(([m]) => ui.sent[m.id])) { go('done'); if (gone) toast(gone); } else { ui.text[id] = text; render(); toast(`Copied. Paste it to ${m.name}, then come back for the next one.`); }
  }

  // ---------- sheets ----------
  let from;
  const open = html => { if (sheet.hidden) from = document.activeElement; sheet.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`; sheet.hidden = false; document.body.style.overflow = 'hidden'; sheet.querySelector('.x')?.focus({ preventScroll: true }); };
  const close = () => { sheet.hidden = true; sheet.innerHTML = ''; document.body.style.overflow = ''; if (from?.isConnected) from.focus({ preventScroll: true }); };
  const top = t => `<div class="top"><h2>${t}</h2><button class="x" data-a="close">Close</button></div>`;
  const inp = (id, t, v, x = '') => `<label class="f">${t}<input id="${id}" value="${esc(v)}" ${x}></label>`;
  const area = (id, t, v) => `<label class="f">${t}<textarea id="${id}" rows="4">${esc(v)}</textarea></label>`;
  const sel = (id, t, v, o) => `<label class="f">${t}<select id="${id}">${Object.entries(o).map(([k, n]) => `<option value="${k}" ${String(v) === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const chk = (id, t, v) => `<button class="sw" type="button" role="switch" id="${id}" aria-checked="${!!v}" data-a="flip"><span>${t}</span><i></i></button>`;
  const val = id => $('#' + id, sheet).value.trim(), on = id => $('#' + id, sheet).getAttribute('aria-checked') === 'true';
  const ends = (kind, id, noDel) => `<div class="foot"><button class="go" data-a="save${kind}" data-v="${esc(id)}">Save</button>${id && !noDel ? `<button class="link" data-a="del${kind}" data-v="${esc(id)}">Remove</button>` : ''}</div>`;

  const ARCHIVED = 'You archived this dish.';
  const recipe = d => {
    const h = [...S.history].filter(h => h.dish === d.id && h.rating).sort((a, b) => a.date < b.date ? 1 : -1)[0], ps = (d.pics || []).map(p => pics[p]).filter(p => /^data:image\//.test(p || ''));
    open(top('Recipe') + `<div class="hd">${plate(d)}<h2>${esc(d.name)}</h2><p class="soft">${esc(d.desc)}</p><div class="tags">${origin(d, today())}${d.keto ? tag('Keto') : ''}</div>${h ? `<p class="small">Last time: ${starText(h)}${h.reasons?.length ? ', ' + esc(h.reasons.join(', ').toLowerCase()) : ''}</p>` : ''}</div>
      ${d.hidden ? `<p class="warn">In the archive, so it is not suggested. ${d.hidden === ARCHIVED ? '' : esc(d.hidden)}</p>` : ''}${d.note ? `<p class="warn">${esc(d.note)}</p>` : ''}${d.ours ? `<p class="warn">Our way: ${esc(d.ours)}</p>` : ''}${d.serves ? `<p class="mt"><b>Enough for ${esc(d.serves)}</b></p>` : ''}
      ${d.ingredients.length ? `<h3>You need</h3><ul>${d.ingredients.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${d.steps.length ? `<h3>Steps</h3><ol>${d.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${web(d.video) ? `<p class="mt"><a class="pill" href="${esc(web(d.video))}" target="_blank" rel="noopener">${/youtu/.test(d.video) ? 'Watch the video' : 'Open the recipe link'}</a></p>` : ''}
      ${d.source ? `<p class="soft small mt">From: ${esc(d.source.replace(/https:\S+/, '')).replace(/[,\s]+$/, '')}${web((d.source.match(/https:\S+/) || [])[0]) ? ` <a href="${esc(d.source.match(/https:\S+/)[0])}" target="_blank" rel="noopener">Recipe page</a>` : ''}${typeof d.checked === 'boolean' ? `<br>${d.checked ? 'Checked with the recipe page' : 'Not checked with a recipe page'}` : ''}</p>` : ''}
      ${ps.length ? `<h3>Recipe picture</h3><p class="soft small">${d.ingredients.length || d.steps.length ? "The original. The steps above already have your family's changes." : ''}</p>${ps.map(p => `<img src="${esc(p)}" alt="Original recipe for ${esc(d.name)}">`).join('')}` : ''}
      <div class="foot">${ps.length && navigator.canShare ? `<button class="pill" data-a="sharepics" data-v="${esc(d.id)}">Send the picture</button>` : ''}<button class="pill" data-a="ours" data-v="${esc(d.id)}">Write our own note</button><button class="pill" data-a="dishedit" data-v="${esc(d.id)}">Edit this dish</button>${d.meals === 'fixed' ? '' : `<button class="pill" data-a="archive" data-v="${esc(d.id)}">${d.hidden ? 'Put back' : 'Archive'}</button>`}<button class="link" data-a="deldish" data-v="${esc(d.id)}">Remove</button></div>`);
  };
  const editDish = d => {
    const add = !d.id; ui.newPics = [...(d.pics || [])];
    open(top(add ? (d.meals === 'dessert' ? 'Add a dessert' : 'Add a recipe') : 'Edit dish') + `<div class="stack">${inp('n', 'Name of the dish', d.name)}
      ${chk('k', 'Keto', d.keto)}${chk('rice', 'Made with rice', d.rice)}${chk('night', 'Light East Asian rice, fine for dinner', d.night)}${chk('tr', 'We have cooked this before', d.tried)}
      ${sel('ml', 'Good for', d.meals === 'fixed' ? 'both' : d.meals || 'both', { both: 'Lunch and dinner', lunch: 'Lunch', dinner: 'Dinner', dessert: 'Dessert' })}
      <div id="np" class="stack">${picList()}</div><label class="pill">Add a photo of the recipe<input type="file" id="pic" accept="image/*" class="hide"></label>
      ${inp('vid', 'Link to the recipe or video', d.video, 'inputmode="url" placeholder="https://"')}${area('ing', 'Ingredients, one on each line', d.ingredients.join('\n'))}${area('steps', 'Steps, one on each line', d.steps.join('\n'))}
      <details><summary>More details</summary><div class="stack">${inp('ds', 'Short description', d.desc)}${sel('meat', 'Made with', d.meat, { chicken: 'Chicken', mutton: 'Mutton', beef: 'Beef', fish: 'Fish', veg: 'No meat' })}${sel('tom', 'Tomato', d.tomato, { 0: 'None', 1: 'A little', 2: 'A lot' })}${sel('st', 'Style', d.style, STYLES)}${sel('pl', 'Plate picture', d.plate, { ...(add ? { '': 'Choose for me' } : {}), ...Object.fromEntries(Art.kinds.map(k => [k, k.replace('-', ', ')])) })}
      ${chk('dry', 'Can be dry', d.dry)}${chk('fav', 'Favourite, shown a little more often', d.fav)}${chk('rare', 'Show rarely', d.rare)}${chk('rich', 'Creamy or cheesy', d.rich)}${area('note', 'Note for the maid', d.note)}${inp('src', 'Where the recipe is from', d.source)}</div></details></div>${ends('dish', d.id, true)}`);
    sheet.querySelectorAll('textarea').forEach(grow);
  };
  const picList = () => ui.newPics.filter(p => /^data:image\//.test(pics[p] || '')).map(p => `<div><img src="${esc(pics[p])}" alt="Recipe picture"><button class="link" type="button" data-a="rmpic" data-v="${esc(p)}">Remove this picture</button></div>`).join('');
  const editPerson = p => open(top(p.id ? 'Edit person' : 'Add a person') + `<div class="stack">${inp('n', 'Name', p.name)}${inp('age', 'Age', p.age ?? '', 'inputmode="numeric"')}${chk('l', 'Usually here for lunch', p.lunch)}${chk('dn', 'Usually here for dinner', p.dinner)}${chk('aw', 'Away now', p.away)}${chk('k', 'Eats keto', p.keto)}${chk('nd', 'Nothing dry', p.noDry)}${chk('lt', 'Easy on tomato', p.lowTomato)}${area('nt', 'Notes', p.notes)}</div>${ends('person', p.id)}`);
  const editMaid = m => open(top(m.id ? 'Edit maid' : 'Add a maid') + `<div class="stack">${inp('n', 'Name', m.name)}${chk('k', 'Cooks keto', m.keto)}</div>${ends('maid', m.id)}`);
  const noteSheet = d => { open(top('Our way') + `<div class="stack"><p class="soft">Added to every message for ${esc(d.name)}.</p>${area('ours', 'For example: add more lemon', d.ours)}</div>${ends('ours', d.id, true)}`); };
  const slotSheet = k => {
    const x = S.plan[k], p = planOf(k), fix = !x && E.fixedDish(S, k.slice(0, 10), k.slice(11)), on = p || fix;
    open(top(`${dayLabel(k.slice(0, 10))}, ${k.slice(11)}`) + `<div class="stack">${p ? Object.entries(p.picks).map(([g, i]) => dish(i) && dishRow(dish(i), { cls: 'dish', tags: origin(dish(i), k.slice(0, 10), k), extra: dish(i).meals === 'fixed' ? '' : `<button class="link" data-a="swap" data-v="${k}" data-g="${g}">Another dish</button>` })).join('') : fix ? dishRow(fix, { line: fix.desc }) : '<p class="soft">No meal planned.</p>'}
      ${p ? `<h3>Who is eating</h3><div>${names(S.people, 'slotwho', q => p.who.includes(q.id), ` data-k="${k}"`)}</div>` : ''}</div>
      <div class="foot">${on ? `<button class="go" data-a="slotmsg" data-v="${k}">Write the message now</button>` : ''}<button class="pill" data-a="slotpick" data-v="${k}">Choose the dishes myself</button><button class="link" data-a="slotskip" data-v="${k}">${on ? 'No meal here' : 'Choose for me'}</button></div>`);
  };
  const upsert = (list, id, v) => { const o = list.find(x => x.id === id); o ? Object.assign(o, v) : list.push({ id: uid(), ...v }); };
  const sure = (t, sub, yes, a) => open(top(t) + `<p>${sub}</p><div class="foot"><button class="go" data-a="${a}">${yes}</button><button class="pill" data-a="close">Cancel</button></div>`);

  // ---------- backup ----------
  async function exportAll() {
    S.settings.lastBackup = today(); await save();
    const name = `family-menu-backup-${today()}.json`, data = JSON.stringify({ ...S, pics }), file = new File([data], name, { type: 'application/json' });
    try { const d = window.claude?.use && await window.claude.use('downloads'); if (d) { await d.save({ filename: name, data }); render(); return; } } catch { }
    try { if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) { await navigator.share({ files: [file] }); render(); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); render();
  }
  // ---------- online copy: a script in the family's own Google Drive (online-copy/Code.gs). Its link is a password, so it is never in this code or in a backup file. ----------
  let cloud, sending, joining, ct;
  const LINK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const ask = async (url, q, again = true) => { let j; try { j = await (await fetch(url, { method: 'POST', body: JSON.stringify(q), signal: AbortSignal.timeout(6e4) })).json(); } catch (e) { if (again) return ask(url, q, false); throw e; } if (!j.ok && !j.other) throw Error(j.error); return j; };
  const keepCloud = () => put('cloud', cloud);
  const unsent = () => cloud && cloud.rev > cloud.sent;
  function touch() { if (!cloud) return; cloud.rev++; clearTimeout(ct); ct = setTimeout(push, 1500); return keepCloud(); }
  const picsLeft = () => Object.keys(pics).filter(k => !cloud.pics?.includes(k));
  const showCloud = () => { const el = $('#cloud'); if (el) el.outerHTML = cloudBox(ui.screen === 'lists'); };
  // The menu goes first, then the pictures in small groups: one big upload does not get through from a phone.
  async function push() {
    if (!cloud || cloud.other || sending || !S.people.length && !S.dishes.length) return;
    sending = true; const c = cloud, rev = c.rev; let ok; c.pics ||= [];
    const send = async (q, got) => { const j = await ask(c.url, { ...q, phone: c.phone }); if (c !== cloud) return; if (j.other) c.other = true; else got(j); await keepCloud(); showCloud(); };
    try {
      await send({ do: 'save', day: today(), state: JSON.stringify(S) }, j => Object.assign(c, { sent: rev, at: Date.now(), fresh: j.news }));
      while (c === cloud && !c.other && picsLeft().length) {
        const ids = []; let size = 0; for (const k of picsLeft()) { if (ids.length && size + pics[k].length > 4e5) break; ids.push(k); size += pics[k].length; }
        await send({ do: 'pics', pics: JSON.stringify(Object.fromEntries(ids.map(k => [k, pics[k]]))) }, () => c.pics.push(...ids));
      }
      ok = true;
    } catch { }
    sending = false; showCloud();
    if (c !== cloud || !c.other && (!ok || unsent())) { clearTimeout(ct); ct = setTimeout(push, ok || c !== cloud ? 0 : 3e4); }
  }
  function cloudBox(full) {
    if (!cloud) return '';
    const late = unsent() && Date.now() - cloud.at > 2592e5, at = new Date(cloud.at), when = `${dayLabel(E.iso(at))}, ${at.toTimeString().slice(0, 5)}`;
    return `<div id="cloud" class="stack">${cloud.other ? '<p class="warn">Another phone saves online now. Changes on this phone are not saved there.</p>' : late ? `<p class="warn">Not saved online since ${when}. Check the internet.</p>` : full ? `<p class="soft">${unsent() ? 'Waiting to save online.' : `Saved online: ${when}`}${!unsent() && picsLeft().length ? `<br>Pictures still to send: ${picsLeft().length}. Keep the app open.` : ''}</p>` : ''}${cloud.fresh && cloud.fresh !== cloud.news && !cloud.other ? '<button class="pill" data-a="news">New dishes are ready</button>' : ''}${full ? '<button class="link" data-a="online">Change the link</button>' : ''}</div>`;
  }
  const slow = async f => { if (joining?.busy) return; joining = { ...joining, busy: true }; toast('One moment…'); try { await f(); } catch (e) { toast(`No answer from the online copy. Check the link and the internet. (${e.message})`); } joining.busy = false; };
  const connect = url => slow(async () => {
    const j = await ask(url, { do: 'look' }), here = S.people.length || S.dishes.length; joining.url = url;
    if (!j.at) return join(false); if (!here) return join(true);
    open(top('There is a menu online') + `<p>It was saved ${dayLabel(E.iso(new Date(j.at)))}. Which one do you want to keep?</p><div class="foot"><button class="go" data-a="join" data-v="mine">Keep the menu on this phone</button><button class="pill" data-a="join" data-v="online">Use the online menu here</button><button class="link" data-a="close">Cancel</button></div><p class="soft small mt">The other one is replaced. Only one phone at a time can save online.</p>`);
  });
  async function join(online) {
    const url = joining.url, phone = uid(); let got;
    if (online) { const j = await ask(url, { do: 'get' }); got = check({ ...JSON.parse(j.state), pics: JSON.parse(j.pics) }); }
    await ask(url, { do: 'take', phone });
    cloud = { url, phone, rev: 1, sent: 0, pics: [], at: Date.now() }; await keepCloud();
    if (got) { incoming = got; await use(); } else { close(); render(); push(); toast('Connected. Saving now…'); }
  }
  const seen = () => { if (incoming.news) { cloud.news = incoming.news; return keepCloud(); } };
  let incoming;
  function check(j) {
    if (j?.app !== 'family-menu' || ![j.people, j.maids, j.dishes].every(Array.isArray)) throw 0;
    const str = v => v == null ? '' : String(v), arr = v => Array.isArray(v) ? v.map(str) : [], hm = (t, d) => /^\d\d:\d\d$/.test(t) ? t : d, b = EMPTY(), s = j.settings || {};
    const p = {}; for (const [k, v] of Object.entries(j.pics || {})) if (/^data:image\/(jpeg|png|webp);base64,/.test(v)) p[k] = v;
    return { S: { ...b, people: j.people.map(x => ({ ...x, id: str(x.id), name: str(x.name), notes: str(x.notes) })), maids: j.maids.map(x => ({ ...x, id: str(x.id), name: str(x.name), phone: undefined })),
      dishes: j.dishes.map(x => ({ ...x, id: str(x.id), name: str(x.name), desc: str(x.desc), note: str(x.note), source: str(x.source), video: str(x.video), hidden: str(x.hidden), ours: str(x.ours), serves: str(x.serves), checked: typeof x.checked === 'boolean' ? x.checked : undefined, night: typeof x.night === 'boolean' ? x.night : undefined, tomato: +x.tomato || 0, ingredients: arr(x.ingredients), steps: arr(x.steps), pics: arr(x.pics) })),
      history: (Array.isArray(j.history) ? j.history : []).filter(h => /^\d{4}-\d\d-\d\d$/.test(h.date)).map(h => ({ ...h, id: str(h.id), name: str(h.name), meal: ['lunch', 'dessert'].includes(h.meal) ? h.meal : 'dinner', time: hm(h.time, '18:30'), people: arr(h.people), reasons: arr(h.reasons), against: arr(h.against), fix: str(h.fix), rating: E.stars(h) || null })),
      plan: Object.fromEntries(Object.entries(j.plan || {}).filter(([k, x]) => /^\d{4}-\d\d-\d\d-(lunch|dinner)$/.test(k) && x).map(([k, x]) => [k, x.skip ? { skip: true, who: arr(x.who), picks: {} } : { who: arr(x.who), picks: Object.fromEntries(['keto', 'other'].filter(g => x.picks?.[g]).map(g => [g, str(x.picks[g])])) }])),
      settings: { ...b.settings, ...s, lunchTime: hm(s.lunchTime, '14:00'), dinnerTime: hm(s.dinnerTime, '18:30'), restDays: (s.restDays || []).map(Number), fixed: Array.isArray(s.fixed) ? s.fixed : [] } }, pics: p };
  }
  async function load(file, news) {
    try { incoming = check(JSON.parse(await file.text())); incoming.news = news; } catch { toast('This is not a menu file. Choose the family file or a backup.'); return; }
    if (!S.people.length && !S.dishes.length) return use();
    const n = extra().length, f = changed(), old = incoming.S.history.length, s = (k, t) => `${k} ${t}${k === 1 ? '' : 's'}`;
    const what = [n && s(n, 'new dish').replace('dishs', 'dishes'), f.fix.length && s(f.fix.length, 'better recipe'), f.info.length && `more details for ${f.info.length} dishes`, f.night.length && `${s(f.night.length, 'rice dish').replace('dishs', 'dishes')} now allowed at dinner`].filter(Boolean).join(', ');
    if (news && !what) { await seen(); render(); return toast('You already have these dishes.'); }
    open(top(news ? 'Add the new dishes?' : 'Open this file?') + `<p>${what ? `This file has ${what}. ` : 'This file has nothing new. '}${what ? 'Updating keeps your people, ratings, history and plan.' : ''}${f.kept.length ? ` ${s(f.kept.length, 'recipe')} you changed will stay as you wrote ${f.kept.length === 1 ? 'it' : 'them'}.` : ''}</p>
      <div class="foot">${what ? '<button class="go" data-a="merge">Update dishes, keep my changes</button>' : ''}${news ? '' : '<button class="pill" data-a="replace">Replace everything</button>'}<button class="link" data-a="close">Cancel</button></div>
      ${news ? '' : `<p class="soft small mt">Replacing puts the file's lists in place of the ones on this phone. ${old ? 'Your history will be replaced too.' : 'Your history will stay.'}</p>`}`);
  }
  const extra = () => { const ids = new Set([...S.dishes.map(d => d.id), ...(S.settings.removed || [])]), names = new Set(S.dishes.map(d => d.name.toLowerCase().trim())); return incoming.S.dishes.filter(d => !ids.has(d.id) && !names.has(d.name.toLowerCase().trim())); };
  // Dishes already here. fix: the old text was never touched, so it can be corrected. kept: changed on this phone. info: only details are missing. night: rice that may now be dinner.
  function changed() {
    const r = { fix: [], kept: [], info: [], night: [] };
    for (const x of incoming.S.dishes) {
      const o = dish(x.id); if (!o) continue;
      if (x.night && o.rice && o.night === undefined) r.night.push(o);
      const now = E.sig(o);
      if (now === E.sig(x)) { if (x.serves && !o.serves || x.checked != null && x.checked !== o.checked) r.info.push([o, x]); } else if (x.was && now === x.was) r.fix.push([o, x]); else if (x.was) r.kept.push(o);
    }
    return r;
  }
  async function merge() {
    const add = extra(), f = changed();
    f.night.forEach(o => o.night = true);
    for (const [o, x] of f.fix) { o.ingredients = x.ingredients; o.steps = x.steps; }
    for (const [o, x] of [...f.fix, ...f.info]) { o.serves ||= x.serves; if (x.checked != null) { o.checked = x.checked; o.source = x.source; } }
    for (const x of incoming.S.dishes) { const o = dish(x.id); if (!o) continue; if (x.near) o.near = true; if (x.prev && o.desc === x.prev) o.desc = x.desc; o.rich ??= x.rich; o.pair ??= x.pair; if (x.hidden && !o.hidden && !o.kept && E.isNew(S, o)) o.hidden = x.hidden; }
    for (const d of add) { S.dishes.push(d); d.pics.forEach(p => { if (incoming.pics[p]) pics[p] ??= incoming.pics[p]; }); }
    await seen(); close(); clear(); await save(true); render(); if (canSave) toast(`Updated. ${add.length ? add.length + ' new, ' : ''}${f.fix.length} corrected${f.kept.length ? `, ${f.kept.length} of yours kept` : ''}.`);
  }
  async function use() { if (!incoming.S.history.length) { incoming.S.history = S.history; incoming.S.plan = S.plan; } S = incoming.S; pics = incoming.pics; if (cloud) cloud.pics = []; tidy(); close(); fresh(); await save(true); render(); scrollTo(0, 0); if (canSave) toast('Ready. Everything is saved on this phone.'); navigator.storage?.persist?.().catch(() => { }); }

  // ---------- taps ----------
  const A = {
    online: () => open(top('Save online') + `<p>Paste the link of your Google script. Keep it private: anyone who has it can see this menu.</p><div class="stack mt">${inp('link', 'Link', '', 'type="url" autocomplete="off" placeholder="https://script.google.com/…"')}<button class="go" data-a="connect">Connect</button></div>`),
    connect: () => { const v = val('link'); LINK.test(v) ? connect(v) : toast('The link starts with https://script.google.com and ends with /exec.'); },
    join: v => slow(() => join(v === 'online')),
    news: () => slow(async () => { const j = await ask(cloud.url, { do: 'news' }); await load({ text: async () => j.file }, j.news); }),
    nav: v => { if (!sheet.hidden) close(); if (v === 'home' && ui.screen !== 'home') { const t = ui.tab; fresh(); ui.tab = t; } go(v); },
    back: () => { if (sweet()) go('sweets'); else if (ui.screen === 'options' && ui.step > 0) go('options', { step: ui.step - 1 }); else if (ui.screen === 'message' && !ui.wasFixed) go('options', { step: groups().length - 1 }); else if (ui.screen === 'options' && ui.planning) go('days', { planning: false }); else if (ui.screen === 'days') { fresh(); go('home'); } else { const w = ui.wasFixed; ui.wasFixed = false; go(w === 'days' ? 'days' : 'home'); } },
    blank: () => { S = EMPTY(); S.settings.started = true; save(true); fresh(); go('lists'); },
    meal: v => { ui.meal = v; ui.who = S.plan[slotOf()]?.who || usual(v); clear(); render(); },
    day: v => { if (v === 'more') { fillDays(); save(); return go('days'); } ui.date = v; if (!sweet()) ui.who = S.plan[slotOf()]?.who || usual(ui.meal); ui.anyway = ui.notfixed = false; clear(); render(); },
    anyway: () => { ui.anyway = true; render(); },
    who: v => { const w = ui.who.includes(v) ? ui.who.filter(x => x !== v) : [...ui.who, v]; if (sweet() && !w.length) return toast('Choose at least one person.'); ui.who = w; clear(); render(); },
    mutton: () => { S.settings.mutton = !S.settings.mutton; clear(); const l = tidy(); save(); render(); if (l.length) toast(replaced(l)); },
    auto: () => { clear(); for (const g of groups()) { const id = E.choose(S, ctx(g), []); if (id) { ui.picks[g.key] = id; ui.seen[g.key] = [id]; } } if (!items().length) return go('options'); ui.wasFixed = true; go('message'); },
    another: k => { const g = groups().find(g => g.key === k), seen = [...new Set([...(ui.seen[k] || []), ui.picks[k]])], id = E.choose(S, ctx(g), seen); ui.seen[k] = seen.includes(id) ? [id] : [...seen, id]; ui.picks[k] = id; delete ui.rec[k]; ui.text = {}; ui.sent = {}; render(); },
    useplan: () => { const p = fill(slotOf(), ui.who, planOf(slotOf()).picks); clear(); ui.picks = p.picks; ui.wasFixed = true; go('message'); },
    ndays: v => { S.settings.days = +v; fillDays(); save(); render(); },
    noplan: () => { S.plan = {}; save(); fresh(); go('home'); toast('The plan is cleared.'); },
    slot: v => slotSheet(v),
    swap: (v, b) => { const g = b.dataset.g, x = S.plan[v], key = v + g, seen = ui.swap?.key === key ? ui.swap.seen : [x.picks[g]], gr = split(S.people.filter(p => x.who.includes(p.id))).find(q => q.key === g), id = E.choose(S, slotCtx(v, gr, g === 'keto' ? {} : x.picks), seen); ui.swap = { key, seen: seen.includes(id) ? [id] : [...seen, id] }; x.picks[g] = id; save(); render(); slotSheet(v); },
    slotwho: (v, b) => { const k = b.dataset.k, x = S.plan[k], w = x.who.includes(v) ? x.who.filter(i => i !== v) : [...x.who, v]; if (!w.length) return toast('Choose at least one person.'); S.plan[k] = fill(k, w, x.picks); save(); render(); slotSheet(k); },
    slotskip: v => { const on = planOf(v) || !S.plan[v] && E.fixedDish(S, v.slice(0, 10), v.slice(11)); if (on) S.plan[v] = { skip: true, who: [], picks: {} }; else if (E.fixedDish(S, v.slice(0, 10), v.slice(11))) delete S.plan[v]; else S.plan[v] = fill(v, usual(v.slice(11))); save(); close(); render(); },
    slotpick: v => { close(); openSlot(v); ui.planning = true; go('options'); },
    slotmsg: v => { const p = planOf(v), f = E.fixedDish(S, v.slice(0, 10), v.slice(11)); close(); openSlot(v); if (p) ui.picks = { ...p.picks }; else groups().forEach(g => ui.picks[g.key] = f.id); ui.wasFixed = 'days'; go('message'); },
    ours: v => noteSheet(dish(v)),
    saveours: v => { dish(v).ours = val('ours').replace(/\s*\n\s*/g, '; '); save(); close(); render(); toast('Saved'); },
    keep: (v, b) => { const h = S.history.find(h => h.id === b.dataset.h), d = dish(h.dish); h.kept = v; if (v === 'yes') d.ours = [d.ours, h.fix].filter(Boolean).join('; '); save(); again(h); if (v === 'yes') toast('Added to the recipe.'); },
    cauli: () => { S.settings.cauli = S.settings.cauli === false; save(); ui.text = {}; render(); },
    sweet: v => {
      const d = dish(v), home = S.people.filter(p => !p.away); if (!S.people.length) return toast('Add the people first, in Lists.');
      let who = home.filter(p => !!p.keto === !!d.keto); if (!who.length) who = home.length ? home : S.people;
      fresh(); Object.assign(ui, { meal: 'dessert', date: today(), who: who.map(p => p.id), picks: { [d.keto ? 'keto' : 'other']: v } }); go('message');
    },
    arch: v => { ui.arch = v; render(); },
    archive: v => { const d = dish(v); d.kept = !!d.hidden; d.hidden = d.hidden ? '' : ARCHIVED; gone(d.hidden ? 'Archived. Find it in Lists, Dishes, Archive.' : 'Put back'); },
    options: () => { ui.wasFixed = false; go('options', { step: 0 }); },
    notfixed: () => { ui.wasFixed = false; go('options', { step: 0 }); },
    fixed: () => { const f = E.fixedDish(S, ui.date, ui.meal); clear(); ui.wasFixed = true; groups().forEach(g => ui.picks[g.key] = f.id); go('message'); },
    more: () => { ui.qo = ''; draw(groups()[ui.step]); render(); scrollTo({ top: 0, behavior: 'smooth' }); },
    pick: v => { if (!sheet.hidden) close(); const g = groups()[ui.step]; if (g.key === 'keto' && ui.picks.keto !== v) delete ui.shown.other; ui.picks[g.key] = v; next(); },
    skipgroup: () => { delete ui.picks[groups()[ui.step].key]; next(); },
    all: () => { ui.q = ''; open(top(groups()[ui.step].key === 'keto' ? 'All keto dishes' : 'All family dishes') + `<div class="stack"><input type="search" id="qa" placeholder="Find a dish" aria-label="Find a dish" autocomplete="off"><div class="rows" id="da">${dishRows(true)}</div></div>`); },
    recipe: v => recipe(dish(v)), close,
    maid: (v, b) => { ui.maid[b.dataset.g] = v; ui.text = {}; ui.sent = {}; render(); },
    rec: (v, b) => { const k = b.dataset.g; ui.rec[k] = !items().find(x => x.key === k).recipe; ui.text = {}; render(); },
    copy, restart: () => { fresh(); go('home'); }, tomsg: () => go('message', { sent: {} }),
    vote: (v, b) => { const h = S.history.find(h => h.id === b.dataset.h); h.rating = +v; if (h.rating > 4) h.reasons = []; if (h.rating > 3) h.against = []; save(); ui.open = h.id; again(h); $(`[data-a=vote][data-v="${v}"]`, sheet.hidden ? app : sheet)?.focus({ preventScroll: true }); },
    against: (v, b) => { const h = S.history.find(h => h.id === b.dataset.h), l = h.against || []; h.against = l.includes(v) ? l.filter(x => x !== v) : [...l, v]; save(); again(h); },
    away: () => { ui.away = true; render(); },
    why: (v, b) => { const h = S.history.find(h => h.id === b.dataset.h); h.reasons = (h.reasons || []).includes(v) ? h.reasons.filter(x => x !== v) : [...(h.reasons || []), v]; save(); again(h); },
    fbdone: () => { ui.open = null; toast('Thank you'); afterRate(); },
    skip: () => { ui.rate.forEach(id => { const h = S.history.find(h => h.id === id); if (h && !h.rating) h.skip = true; }); save(); fresh(); go('home'); },
    notcooked: v => { S.history = S.history.filter(h => h.id !== v); save(); sheet.hidden ? afterRate() : (close(), render()); },
    rate: v => rateSheet(S.history.find(h => h.id === v)),
    tab: v => { ui.tab = v; render(); },
    person: v => editPerson(S.people.find(p => p.id === v) || { lunch: true, dinner: true }),
    maidedit: v => editMaid(S.maids.find(m => m.id === v) || {}),
    dishedit: v => editDish(dish(v) || { ingredients: [], steps: [], meat: 'chicken', tomato: 0, style: 'other', plate: '', tried: true, meals: ui.screen === 'sweets' ? 'dessert' : 'both', keto: ui.screen === 'sweets' || ui.screen === 'options' && groups()[ui.step]?.key === 'keto', rice: ui.screen === 'options' && ui.meal === 'lunch' && groups()[ui.step]?.key === 'other' }),
    flip: (v, b) => b.setAttribute('aria-checked', b.getAttribute('aria-checked') !== 'true'),
    saveperson: v => { if (!val('n')) return toast('Write a name first.'); upsert(S.people, v, { name: val('n'), age: parseInt(val('age')) || null, lunch: on('l'), dinner: on('dn'), away: on('aw'), keto: on('k'), noDry: on('nd'), lowTomato: on('lt'), notes: val('nt') }); done(); },
    savemaid: v => { if (!val('n')) return toast('Write a name first.'); upsert(S.maids, v, { name: val('n'), keto: on('k') }); done(); },
    savedish: v => {
      if (!val('n')) return toast('Write a name first.'); if (val('vid') && !web(val('vid'))) return toast('The link must start with https://');
      if (on('rice') && on('k')) return toast('A keto dish has no rice. Turn one of them off.'); if (on('rice') && (val('ml') === 'dessert' || val('ml') === 'dinner' && !on('night'))) return toast('Rice is for lunch, unless it is light East Asian rice.');
      const old = dish(v), lines = id => val(id).split('\n').map(x => x.trim()).filter(Boolean), rice = on('rice'), style = val('st') !== 'other' ? val('st') : rice ? 'rice' : val('ml') === 'dessert' ? 'dessert' : 'other', id = v || uid();
      const o = { name: val('n'), desc: val('ds'), keto: on('k'), rice, night: on('night') || (old?.night === undefined ? undefined : false), dry: on('dry'), fav: on('fav'), rare: on('rare'), tried: on('tr'), hidden: old?.hidden || '', rich: on('rich'), meat: val('meat'), tomato: +val('tom'), style, plate: val('pl') || PLATES[style] || 'thighs', note: val('note'), ingredients: lines('ing'), steps: lines('steps'), checked: undefined, video: val('vid'), source: val('src'), pics: ui.newPics, meals: old?.meals === 'fixed' ? 'fixed' : val('ml') };
      old ? Object.assign(old, o) : S.dishes.push({ id, ...o });
      if (ui.screen !== 'options') return done(true); ui.qo = '';
      // Keep the three dishes on the screen, and show the added one among them when it fits.
      const g = groups()[ui.step], c = ctx(g), d = dish(id); let l = (ui.shown[g.key] || []).filter(i => E.allowed(S, dish(i), c));
      if (!old && E.allowed(S, d, c)) { const at = l.findIndex(i => E.isNew(S, dish(i)) === E.isNew(S, d)); l[at < 0 ? l.length : at] = id; }
      if (l.length < 3) delete ui.shown[g.key]; else ui.shown[g.key] = l;
      save(true); close(); render(); toast('Saved');
    },
    delperson: v => del('people', v), delmaid: v => del('maids', v), deldish: v => del('dishes', v),
    delyes: () => { const [l, id] = ui.del; if (l === 'dishes') (S.settings.removed ||= []).push(id); S[l] = S[l].filter(x => x.id !== id); l === 'dishes' ? gone('Removed') : done(); },
    rmpic: v => { ui.newPics = ui.newPics.filter(p => p !== v); $('#np').innerHTML = picList(); },
    export: exportAll, replace: use, merge,
    sharepics: async v => { const fs = await Promise.all((dish(v).pics || []).filter(p => pics[p]).map(async (p, i) => new File([await (await fetch(pics[p])).blob()], `recipe-${i + 1}.jpg`, { type: 'image/jpeg' }))); try { await navigator.share({ files: fs }); } catch (e) { if (e.name !== 'AbortError') toast('Hold the picture to copy or share it.'); } },
  };
  const del = (l, id) => { ui.del = [l, id]; sure(`Remove ${esc(S[l].find(x => x.id === id).name)}?`, l === 'dishes' ? 'It is deleted for good. Your history stays. To keep it for later, use Archive.' : 'Your history stays.', 'Remove', 'delyes'); };
  // A dish was archived, put back or removed: stay on the same screen, with three other dishes when planning.
  const gone = m => { if (ui.screen === 'options') delete ui.shown[groups()[ui.step]?.key]; const l = tidy(); save(); close(); render(); toast(replaced(l) || m); };
  const openSlot = k => { Object.assign(ui, { date: k.slice(0, 10), meal: k.slice(11), who: S.plan[k]?.who?.length ? S.plan[k].who : usual(k.slice(11)), planning: false }); clear(); };
  const keepSlot = () => { const l = Object.fromEntries(items().map(x => [x.key, x.dish.id])); S.plan[slotOf()] = Object.keys(l).length ? { who: ui.who, picks: l } : { skip: true, who: [], picks: {} }; save(); go('days', { planning: false }); };
  const done = p => { clear(); tidy(); ui.who = usual(ui.meal); save(p); close(); render(); toast('Saved'); };
  const afterRate = () => { if (ui.rate.some(id => S.history.some(h => h.id === id && !h.rating))) return go('feedback'); fresh(); go('home'); };
  const again = h => { if (sheet.hidden) return render(); const y = sheet.firstChild.scrollTop; rateSheet(h); sheet.firstChild.style.animation = 'none'; sheet.firstChild.scrollTop = y; };
  const rateSheet = h => open(top(esc(h.name)) + `<div class="fb"><p class="soft">${dayLabel(h.date)}, ${h.meal}. Cooked by ${esc(h.maid)}</p>${vote(h)}<button class="link" data-a="notcooked" data-v="${esc(h.id)}">We did not cook this</button></div>`);

  document.addEventListener('click', e => { if (e.target === sheet) return shut(); const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) A[b.dataset.a](b.dataset.v, b); });
  const shut = () => { close(); if (ui.screen === 'history') render(); };
  A.close = shut;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) shut(); });
  document.addEventListener('input', e => {
    const t = e.target; if (t.matches('textarea')) grow(t);
    if (t.dataset.m) { ui.text[t.dataset.m] = t.value; keepUi(); }
    if (t.id === 'q') { ui.q = t.value; $('#dl').innerHTML = dishRows(); }
    if (t.id === 'qo') { ui.qo = t.value.trim(); $('#found').innerHTML = ui.qo ? dishRows(true, ui.qo) : ''; $('#three').hidden = !!ui.qo; keepUi(); }
    if (t.id === 'qa') { ui.q = t.value; $('#da').innerHTML = dishRows(true); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'time' && t.value) { ui.time = t.value; ui.text = {}; render(); }
    if (/^(lunch|dinner)Time$/.test(t.id) && t.value) { S.settings[t.id] = t.value; save(); toast('Saved'); }
    if (t.id === 'file' && t.files[0]) { await load(t.files[0]); t.value = ''; }
    if (t.id === 'pic' && t.files[0]) try { const i = await createImageBitmap(t.files[0]), k = Math.min(1, 900 / i.width), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); const id = uid(); pics[id] = c.toDataURL('image/jpeg', .75); ui.newPics.push(id); $('#np').innerHTML = picList(); } catch { toast('This picture could not be opened.'); }
  });
  // Coming back later: start again, and ask about the last meal.
  let left = Date.now();
  document.addEventListener('visibilitychange', () => { if (unsent()) push(); if (document.hidden) left = Date.now(); else if (Date.now() - left > 72e5 && sheet.hidden) begin(); });
  addEventListener('online', () => { if (unsent()) push(); });
  function begin() { if (!S.people.length && !S.dishes.length && !S.settings.started) { ui = { screen: 'welcome' }; return render(); } const gone = replaced(tidy()); if (gone) { save(); toast(gone); } fresh(); const p = pending(); if (p.length) { ui.screen = 'feedback'; ui.rate = p.map(h => h.id); } render(); scrollTo(0, 0); }

  (async () => {
    let old; try { S = { ...S, ...(await get('state')) }; S.plan ||= {}; S.maids.forEach(m => delete m.phone); pics = await get('pics') || {}; old = await get('ui'); cloud = await get('cloud'); } catch { canSave = false; }
    if (old && Date.now() - old.at < 12e5 && old.who && V[old.screen] && S.people.length) { ui = old; render(); } else begin();
    push();
    if ('serviceWorker' in navigator && self === top_() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  })();
  function top_() { try { return window.top; } catch { return null; } }
}
