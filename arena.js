// Free-for-all matches: solo against computer rivals, or live with other people through the page's room.
// The host's presence carries the whole match state; guests only ever publish their own move.
import { GAMES, pigDie, slotHit, dashQ, lockHint, LOCKS, cardValue } from './arena-games.js';
import { latin, fa, m, rng, shuffle, round, sum, evaluate } from './tools.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cleanNick = s => String(s ?? '').replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14);
const LEVELS = { easy: ['آسان', .3], mid: ['متوسط', .6], hard: ['سخت', .9] };
const BOTS = ['رایانهٔ آبی', 'رایانهٔ سرخ', 'رایانهٔ سبز', 'رایانهٔ زرد', 'رایانهٔ سفید', 'رایانهٔ سیاه'];
const MAX = 8;

export function createArena({ show, city, plaza, home, onDone, store, save, chime }) {
  let A = null, room = undefined, clock = 0, notice = '';
  const $ = id => document.getElementById(id), body = () => $('arena');
  // undefined: still connecting, null: this view cannot connect
  if (window.claude?.use) window.claude.use('room').then(r => { room = r; if (!A && body()) lobby(); }, () => { room = null; if (!A && body()) lobby(); }); else room = null;

  // ---------- lobby ----------
  function lobby(focus) {
    stop(); const o = store();
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">نبرد همگانی</h2>
      <p class="story">همه علیه همه. هر مرحله یک بازی جدا با قانون خودش است و هر کس فقط برای خودش امتیاز جمع می‌کند.</p>${notice ? `<p class="say bad" role="status">${notice}</p>` : ''}
      <label for="a-nick">نام شما در بازی</label><input id="a-nick" maxlength="14" autocomplete="off" value="${esc(o.nick)}">
      <label for="a-len">طول مسابقه</label><select id="a-len"><option value="5">۵ مرحلهٔ تصادفی</option><option value="8">۸ مرحلهٔ تصادفی</option><option value="14">هر ۱۴ مرحله</option></select>
      <div class="two"><div><label for="a-bots">رقیب رایانه‌ای</label><select id="a-bots">${[0, 1, 2, 3, 4, 5].map(n => `<option value="${n}">${n ? fa(n) + ' رقیب' : 'هیچ'}</option>`).join('')}</select></div>
      <div><label for="a-lvl">مهارت رقیب</label><select id="a-lvl">${Object.entries(LEVELS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></div></div>
      <div class="row"><button class="main" id="a-solo">شروع مسابقه</button></div><p class="live" id="a-msg" role="status"></p>
      <h3>با دوستان، هم‌زمان</h3>
      ${room ? `<p class="note">یک نفر اتاق می‌سازد و کد را به بقیه می‌دهد. هر کس این صفحه را باز کرده باشد می‌تواند وارد شود.</p><div class="row"><button id="a-make">ساختن اتاق</button></div>
        <form id="a-join"><label for="a-code">کد اتاق</label><div class="row" style="margin-top:4px"><input id="a-code" inputmode="numeric" maxlength="4" autocomplete="off"><button>ورود</button></div></form>`
        : `<p class="note">${room === undefined ? 'در حال وصل شدن به بازی آنلاین…' : 'بازی آنلاین در این نما وصل نشد. برای بازی با دوستان، صفحه را در claude.ai با حساب خودتان باز کنید. مسابقه با رایانه همین‌جا کار می‌کند.'}</p>`}
      <h3>یک مرحله را تکی تمرین کنید</h3>
      <div class="games">${GAMES.map((g, i) => `<button data-g="${i}">${g.name}</button>`).join('')}</div>
      <div class="row"><button id="a-out">بازگشت به شهر</button></div></div>`, 'arena');
    notice = ''; $('a-len').value = o.len; $('a-bots').value = o.bots; $('a-lvl').value = o.lvl;
    const read = () => { const s = { nick: cleanNick($('a-nick').value) || 'بازیکن', len: +$('a-len').value, bots: +$('a-bots').value, lvl: $('a-lvl').value }; save(s); return s; };
    $('a-solo').onclick = () => { const s = read(); if (!s.bots) return void ($('a-msg').textContent = 'برای مسابقه دست‌کم یک رقیب انتخاب کنید، یا یک مرحله را تکی تمرین کنید.'); solo(s); };
    $('a-out').onclick = home; body().querySelectorAll('[data-g]').forEach(b => b.onclick = () => solo({ ...read(), bots: 0 }, [+b.dataset.g]));
    if (room) { $('a-make').onclick = () => enter(read(), String(1000 + Math.floor(Math.random() * 9000)), true); $('a-join').onsubmit = e => { e.preventDefault(); const c = latin($('a-code').value).trim(); /^\d{4}$/.test(c) ? enter(read(), c, false) : $('a-msg').textContent = 'کد اتاق چهار رقم است.'; }; }
    if (focus) body().querySelector('h2').focus({ preventScroll: true });
  }
  const botList = s => BOTS.slice(0, s.bots).map((n, i) => ({ p: 'bot' + i, n, b: 1 }));
  const makeOrder = len => shuffle(Math.random, GAMES.map((_, i) => i)).slice(0, len);

  function solo(cfg, order) {
    stop(); A = { host: true, me: 'me', cfg, order: order || makeOrder(cfg.len), got: {} };
    A.S = { v: 0, i: -1, players: [{ p: 'me', n: cfg.nick }, ...botList(cfg)], tot: [] }; A.S.tot = A.S.players.map(() => 0); next();
  }

  // ---------- online room ----------
  async function enter(cfg, code, host) {
    $('a-msg').textContent = 'در حال ورود به اتاق…'; let R;
    try { R = await room.join('city-' + code); } catch { if ($('a-msg')) $('a-msg').textContent = 'ورود به اتاق انجام نشد. کمی بعد دوباره امتحان کنید.'; return; }
    if (!body()) return R.leave().catch(() => {});
    stop(); A = { host, room: R, code, cfg, got: {}, S: null, born: Date.now(), seenHost: 0 }; const mine = A;
    R.presence({ n: cfg.nick, h: host ? mine.born : null, s: null, m: null }).catch(() => {});
    const lost = () => { if (A === mine) { notice = 'ارتباط با اتاق قطع شد.'; lobby(true); } };
    R.onPeers(({ peers }) => { if (A === mine) onPeers(peers); }, lost); wait();
  }
  const people = () => (A.room?.peers() || []).filter(p => p.kind === 'viewer' && !(p.isMe && !p.sameTab && p.presence.n == null));
  const hostOf = ps => ps.filter(p => Number.isFinite(p.presence.h)).sort((a, b) => a.presence.h - b.presence.h || (a.peer < b.peer ? -1 : 1))[0];
  function onPeers() {
    const ps = people(), self = ps.find(p => p.sameTab); if (self) A.me = self.peer; const h = hostOf(ps);
    if (h) { A.seenHost = Date.now(); A.hostPeer = h.peer; }
    if (A.host) { if (h && !h.sameTab) { notice = 'این کد همین حالا در یک اتاق دیگر استفاده می‌شود. دوباره اتاق بسازید.'; return lobby(true); }
      if (A.S?.phase === 'play') { for (const p of ps) { const mv = p.presence.m; if (mv && mv.v === A.S.v && A.S.players.some(x => x.p === p.peer) && !(p.peer in A.got) && !p.sameTab) A.got[p.peer] = GAMES[A.S.g].clean(A.q, mv.d) ?? null; } ready(); maybeClose(); } }
    else if (h) { const s = validState(h.presence.s); if (s && (!A.S || s.v !== A.S.v || s.phase !== A.S.phase)) { A.S = s; draw(); } }
    if (!A.S) wait();
  }
  // Whatever arrives from another screen is checked before use.
  function validState(s) {
    const okI = (x, b) => Number.isInteger(x) && x >= 0 && x < b;
    if (!s || !Number.isInteger(s.v) || !['play', 'show', 'end'].includes(s.phase) || !okI(s.g, GAMES.length) || !Number.isInteger(s.seed) || !okI(s.i, 99) || !okI(s.n, 99) || !Array.isArray(s.players) || !s.players.length || s.players.length > MAX) return null;
    const players = s.players.map(p => ({ p: String(p?.p).slice(0, 64), n: cleanNick(p?.n) || 'بازیکن', b: p?.b ? 1 : 0 })), tot = players.map((_, i) => Number.isFinite(s.tot?.[i]) ? Math.max(0, Math.min(1e5, Math.round(s.tot[i]))) : 0);
    const out = { v: s.v, i: s.i, n: s.n, g: s.g, seed: s.seed, phase: s.phase, players, tot };
    if (s.phase === 'show') { const q = GAMES[s.g].gen(rng(s.seed)); out.moves = players.map((_, i) => { try { return GAMES[s.g].clean(q, s.moves?.[i]) ?? null; } catch { return null; } }); }
    return out;
  }
  function wait() {
    if (A.S) return; const ps = people().filter(p => p.presence.n != null), late = !A.host && !hostOf(ps) && Date.now() - A.born > 6000;
    // Redraw only when something visible changed, so keyboard focus is not lost.
    const key = JSON.stringify([late, ps.map(p => [p.peer, p.presence.n, p.presence.h])]); if (key === A.shown) return; A.shown = key;
    if (!A.host) { clearInterval(clock); clock = setInterval(wait, 2000); }
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">اتاق ${esc(A.code.replace(/\d/g, d => fa(+d)))}</h2>
      <p class="story">${A.host ? 'این کد چهاررقمی را به دوستانتان بدهید تا از بخش «نبرد همگانی» وارد شوند.' : late ? 'هنوز میزبانی در این اتاق نیست. کد را دوباره بررسی کنید.' : 'منتظر بمانید تا میزبان مسابقه را شروع کند.'}</p>
      <h3>${fa(ps.length)} نفر در اتاق</h3><ul class="who">${ps.slice(0, MAX).map(p => `<li>${esc(cleanNick(p.presence.n) || 'بازیکن')}${p.sameTab ? ' (شما)' : ''}${Number.isFinite(p.presence.h) ? '، میزبان' : ''}</li>`).join('')}</ul>
      ${A.host ? `<p class="note">${A.cfg.bots ? `تا جا هست، ${fa(A.cfg.bots)} رقیب رایانه‌ای (${LEVELS[A.cfg.lvl][0]}) هم اضافه می‌شود.` : 'بدون رقیب رایانه‌ای.'} حداکثر ${fa(MAX)} بازیکن.</p><div class="row"><button class="main" id="a-go">شروع مسابقه</button></div><p class="live" id="a-msg" role="status"></p>` : ''}
      <div class="row"><button id="a-leave">ترک اتاق</button></div></div>`, 'arena');
    $('a-leave').onclick = () => lobby(true);
    if (A.host) $('a-go').onclick = () => { const n = people().length + A.cfg.bots; if (n < 2) return void ($('a-msg').textContent = 'هنوز کسی وارد نشده است. منتظر یک نفر بمانید یا اتاق را ترک کنید و رقیب رایانه‌ای بگذارید.'); start(); };
  }
  function start() { A.order = makeOrder(A.cfg.len); A.S = { v: A.S?.v ?? 0, i: -1, players: [], tot: [] }; next(); }
  // Newcomers join between stages with zero points; people who left drop out.
  function roster() {
    const S = A.S, old = new Map(S.players.map((p, i) => [p.p, S.tot[i]])), ps = people().filter(p => p.presence.n != null).slice(0, MAX).map(p => ({ p: p.peer, n: cleanNick(p.presence.n) || 'بازیکن' }));
    S.players = [...ps, ...botList(A.cfg).slice(0, MAX - ps.length)]; S.tot = S.players.map(p => old.get(p.p) || 0);
  }
  const publish = () => A.room?.presence({ s: { ...A.S } }).catch(() => {});

  // ---------- match flow (host) ----------
  function next() {
    const S = A.S; if (S.i + 1 >= A.order.length) { S.phase = 'end'; S.v++; delete S.moves; publish(); return draw(); }
    if (A.room) roster(); S.i++; S.v++; S.n = A.order.length; S.g = A.order[S.i]; S.seed = Math.floor(Math.random() * 2 ** 31); S.phase = 'play'; delete S.moves; A.got = {}; publish(); draw();
  }
  function maybeClose(force) {
    const S = A.S; if (!A.host || S.phase !== 'play') return;
    const here = A.room ? new Set(people().map(p => p.peer)) : null, waiting = S.players.filter(p => !p.b && !(p.p in A.got) && (!here || here.has(p.p))); if (waiting.length && !force) return;
    const g = GAMES[S.g], r = rng(S.seed + 77), skill = LEVELS[A.cfg.lvl][1];
    S.moves = S.players.map(p => p.b ? g.clean(A.q, g.bot(A.q, r, skill)) : A.got[p.p] ?? null); const pts = g.score(A.q, S.moves); S.tot = S.tot.map((t, i) => t + pts[i]); S.phase = 'show'; S.v++; publish(); draw();
  }

  // ---------- screens ----------
  const meIn = () => A.S.players.findIndex(p => p.p === A.me);
  const exhibit = prop => { const S = A.S; A.ex = city.setExhibit(plaza, { type: 'arena', players: S.players.map((p, i) => ({ name: p.n, score: S.tot[i], me: p.p === A.me })), prop }); return A.ex.prop; };
  const table = (rows, extra) => `<ol class="rank">${rows.map(x => `<li class="${x.me ? 'me' : ''}"><span class="no">${fa(x.rank)}</span><span><b>${esc(x.n)}${x.me ? ' (شما)' : ''}</b>${extra?.(x) || ''}</span><strong>${fa(x.t)}</strong></li>`).join('')}</ol>`;
  const ranking = v => { const rows = A.S.players.map((p, i) => ({ i, n: p.n, me: p.p === A.me, t: v[i] })).sort((a, b) => b.t - a.t); rows.forEach((x, k) => x.rank = k && rows[k - 1].t === x.t ? rows[k - 1].rank : k + 1); return rows; };
  function draw() { clearInterval(clock); ({ play, show: result, end: finale })[A.S.phase](); city.visit(plaza); body()?.querySelector('h2')?.focus({ preventScroll: true }); }

  // The rules get their own screen, so reading them never costs playing time.
  function play() {
    const S = A.S, g = GAMES[S.g]; A.q = g.gen(rng(S.seed)); exhibit(null);
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">${g.name}</h2><div class="steps"><span>مرحلهٔ ${fa(S.i + 1)} از ${fa(S.n)}</span><span>${fa(g.secs)} ثانیه وقت</span></div>
      <p class="story">${g.scene}</p><p class="story"><b>قانون:</b> ${g.rule}</p>
      <div class="row">${A.room ? '<p class="ask" id="a-sec"></p>' : '<button class="main" id="a-begin">آماده‌ام، شروع</button>'}<button id="a-leave">ترک مسابقه</button></div></div>`, 'arena');
    $('a-leave').onclick = () => lobby(true); if (!A.room) return void ($('a-begin').onclick = playRound);
    const end = performance.now() + 9000, tick = () => { const left = (end - performance.now()) / 1000; if (left <= 0) return playRound(); if (!hostGone()) $('a-sec').textContent = `شروع تا ${fa(Math.ceil(left))} ثانیهٔ دیگر`; }; tick(); clock = setInterval(tick, 200);
  }
  function hostGone() {
    if (A.host || !A.room) return false; if (hostOf(people())) { A.seenHost = Date.now(); return false; } if (Date.now() - A.seenHost < 5000) return false;
    notice = 'میزبان اتاق را ترک کرد و مسابقه تمام شد.'; lobby(true); return true;
  }
  function playRound() {
    clearInterval(clock); const S = A.S, g = GAMES[S.g]; A.sent = false; const inGame = meIn() >= 0;
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">${g.name}</h2><div class="steps"><span>مرحلهٔ ${fa(S.i + 1)} از ${fa(S.n)}</span><span id="a-ready"></span></div>
      <div class="time" role="timer" aria-label="زمان باقی‌مانده"><i id="a-bar"></i><b id="a-sec"></b></div>
      ${inGame ? `<p class="ask">${A.q.ask}</p><div id="a-ui"></div><div class="row"><button class="main" id="a-send">ثبت و پایان نوبت</button></div>` : '<p class="say">مسابقه در جریان است. از مرحلهٔ بعد وارد بازی می‌شوید.</p>'}
      <p id="a-state" role="status" class="live"></p><details><summary>قانون</summary><p>${g.rule}</p></details><div class="row"><button id="a-leave">ترک مسابقه</button></div></div>`, 'arena');
    body().querySelector('h2').focus({ preventScroll: true });
    $('a-leave').onclick = () => lobby(true); const ui = UI[g.id], prop = exhibit(ui.prop(A.q)); let h;
    const submit = () => { if (A.sent) return; A.sent = true; A.cut?.(); let mv = h.get(); mv = mv === undefined ? null : g.clean(A.q, mv); body().querySelectorAll('#a-ui input,#a-ui button,#a-send').forEach(x => x.disabled = true); if (A.S.players.length > 1 && A.room) $('a-state').textContent = 'ثبت شد. منتظر بقیهٔ بازیکن‌ها…'; A.room?.presence({ m: { v: S.v, d: mv } }).catch(() => {}); if (A.host) { A.got[A.me] = mv; ready(); maybeClose(); } };
    A.cut = null; if (inGame) { h = ui.build($('a-ui'), A.q, { prop, submit, rebuild: exhibit, onEnd: f => A.cut = f }); $('a-send').onclick = submit; }
    const end = performance.now() + g.secs * 1000, tick = () => { const left = Math.max(0, (end - performance.now()) / 1000); if (!$('a-sec') || hostGone()) return; $('a-sec').textContent = fa(Math.ceil(left)); $('a-bar').style.width = left / g.secs * 100 + '%'; if (!left) { if (inGame) submit(); if (A.host && performance.now() > end + 2500) maybeClose(true); } };
    tick(); clock = setInterval(tick, 200); ready();
  }
  function ready() { const S = A.S, humans = S.players.filter(p => !p.b); if ($('a-ready') && A.host && humans.length > 1) $('a-ready').textContent = `${fa(humans.filter(p => p.p in A.got).length)} از ${fa(humans.length)} نفر ثبت کرده‌اند`; }

  function result() {
    const S = A.S, g = GAMES[S.g]; A.q = g.gen(rng(S.seed)); const pts = g.score(A.q, S.moves), me = meIn(), rows = ranking(pts), ans = g.answer(A.q, S.moves), mine = rows.find(x => x.me), last = S.i + 1 >= S.n; if (me >= 0) chime(mine.rank === 1);
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">${g.name}</h2><div class="steps"><span>نتیجهٔ مرحلهٔ ${fa(S.i + 1)} از ${fa(S.n)}</span></div>
      ${mine && S.players.length > 1 ? `<p class="ask">${mine.t > 0 && mine.rank === 1 ? 'این مرحله را بردید' : `رتبهٔ ${fa(mine.rank)} این مرحله`}، ${fa(mine.t)} امتیاز</p>` : ''}
      ${table(rows, x => `<small>${S.moves[x.i] == null ? 'پاسخی ثبت نشد' : g.fmt(A.q, S.moves[x.i])}</small>`)}${ans ? `<div class="say"><div class="sol">${ans}</div></div>` : ''}
      ${S.players.length > 1 ? `<h3>جدول مسابقه</h3>${table(ranking(S.tot))}` : ''}
      <div class="row">${A.host ? `<button class="main" id="a-next">${S.n === 1 ? 'یک دور دیگر' : last ? 'دیدن نتیجهٔ نهایی' : 'مرحلهٔ بعد'}</button>` : `<p class="live">${last ? 'میزبان نتیجهٔ نهایی را باز می‌کند.' : 'میزبان مرحلهٔ بعد را شروع می‌کند.'}</p>`}<button id="a-leave">${S.n === 1 ? 'بازگشت به میدان' : 'ترک مسابقه'}</button></div></div>`, 'arena');
    if (A.host) $('a-next').onclick = () => S.n === 1 ? solo(A.cfg, A.order) : next(); $('a-leave').onclick = () => lobby(true);
    const prop = exhibit(UI[g.id].prop(A.q, true)); UI[g.id].reveal?.(prop, A.q, S.moves); if (S.n === 1 || last) onDone(); city.wave(plaza); watchHost();
  }
  function finale() {
    const rows = ranking(A.S.tot), mine = rows.find(x => x.me); chime(mine?.rank === 1);
    show(`<div id="arena"><h2 class="plaque" tabindex="-1">پایان مسابقه</h2><p class="ask">${rows.filter(x => x.rank === 1).length > 1 ? 'مساوی در صدر جدول' : `${esc(rows[0].n)} برنده شد`}</p>${mine ? `<p class="story">شما با ${fa(mine.t)} امتیاز نفر ${fa(mine.rank)} شدید.</p>` : ''}${table(rows)}
      <div class="row">${A.host ? '<button class="main" id="a-again">مسابقهٔ دوباره</button>' : '<p class="live">میزبان می‌تواند مسابقهٔ دوباره بگذارد.</p>'}<button id="a-leave">بازگشت به میدان</button></div></div>`, 'arena');
    if (A.host) $('a-again').onclick = () => A.room ? start() : solo(A.cfg); $('a-leave').onclick = () => lobby(true); exhibit(null); city.wave(plaza); watchHost();
  }
  function watchHost() { if (A.host || !A.room) return; clock = setInterval(hostGone, 1000); }
  function stop() { clearInterval(clock); A?.cut?.(); if (A?.room) A.room.leave().catch(() => {}); A = null; }

  // ---------- one interface per game ----------
  const tiles = (el, items, on) => { const sel = []; el.insertAdjacentHTML('beforeend', `<div class="tiles">${items.map((t, i) => `<button type="button" data-t="${i}" aria-pressed="false">${t}</button>`).join('')}</div>`); el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const i = +b.dataset.t, k = sel.indexOf(i); k < 0 ? sel.push(i) : sel.splice(k, 1); b.setAttribute('aria-pressed', k < 0); on(i, k < 0, sel, b); }); return sel; };
  const numBox = (el, label) => { el.insertAdjacentHTML('beforeend', `<label for="a-num">${label}</label><div class="answer"><input id="a-num" autocomplete="off" inputmode="decimal"></div>`); return $('a-num'); };
  const enterKey = (x, f) => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); f(); } };
  const lit = (items, ids) => ({ type: 'tiles', items: items.map((t, i) => ({ ...t, on: ids?.includes(i) })) });
  const UI = {
    hunt: { prop: (q, end) => lit(q.n.map(n => ({ t: fa(n), h: .7 })), end && q.good), build(el, q, c) { const s = tiles(el, q.n.map(n => fa(n)), (i, on) => c.prop.set(i, { on })); return { get: () => s }; } },
    look: { prop: (q, end) => ({ type: 'cols', vals: q.v, plane: end ? q.mean : null }), build(el, q, c) {
      el.innerHTML = '<p class="say" id="a-look">خوب نگاه کنید…</p>'; const x = numBox(el, 'حدس شما'); enterKey(x, c.submit); let dark = false;
      const off = () => { if (dark) return; dark = true; c.rebuild({ type: 'tiles', items: q.v.map(() => ({ t: '؟', h: .6 })) }); if ($('a-look')) $('a-look').textContent = 'برق رفت. میانگین را بنویسید.'; }, t = setTimeout(off, 5000); c.onEnd(() => clearTimeout(t));
      return { get: () => { const v = evaluate(x.value); return Number.isNaN(v) ? undefined : v; } }; } },
    pig: { prop: () => ({ type: 'dice', ok: [], n: 1 }), build(el, q, c) {
      const done = []; let k = 0, bank = 0, pot = 0; el.innerHTML = '<p class="count" id="a-pot"></p><div class="row"><button type="button" id="a-roll">بریز</button><button type="button" id="a-hold">بایست</button></div><p class="live" id="a-log" role="status"></p>';
      const draw = t => { $('a-pot').innerHTML = `نوبت ${fa(Math.min(3, done.length + 1))} از ۳، جیب <b>${fa(pot)}</b>، صندوق <b>${fa(bank)}</b>`; if (t) $('a-log').textContent = t; }, end = t => { done.push(k); bank += pot; k = pot = 0; draw(t); if (done.length === 3) $('a-roll').disabled = $('a-hold').disabled = true; };
      $('a-roll').onclick = () => { const d = pigDie(q, done.length, k++); c.prop.put([d]); if (d === 1) { pot = 0; end('یک آمد و جیب این نوبت خالی شد.'); } else { pot += d; draw(`${fa(d)} آمد.`); } }; $('a-hold').onclick = () => { if (k) end(`${fa(pot)} خال به صندوق رفت.`); else draw('اول یک بار تاس بریزید.'); }; draw();
      // Points still in the pocket count when time runs out, as if the player had stopped.
      return { get: () => k ? [...done, k] : done }; } },
    cards: { prop: q => lit(q.cards.map(n => ({ t: fa(n) }))), build(el, q, c) {
      let tok = []; el.innerHTML = `<output class="expr" id="a-expr" dir="ltr"></output><p class="live" id="a-val" role="status"></p><div class="tiles five">${q.cards.map((n, i) => `<button type="button" data-c="${i}">${fa(n)}</button>`).join('')}</div><div class="tiles seven">${['+', '-', '*', '/', '(', ')'].map(o => `<button type="button" data-o="${o}" dir="ltr">${{ '*': '×', '/': '÷', '-': '−' }[o] || o}</button>`).join('')}<button type="button" data-o="del" aria-label="پاک کردن آخرین">حذف</button></div>`;
      const str = () => tok.map(t => typeof t === 'number' ? q.cards[t] : t).join(' '), draw = () => { const v = cardValue(q, str()); $('a-expr').innerHTML = tok.length ? m(str().replace(/\//g, '÷')) : ''; $('a-val').textContent = !tok.length ? 'روی قطعه‌ها و عمل‌ها بزنید.' : v == null ? 'عبارت هنوز کامل نیست.' : `حاصل: ${fa(v, 2)}، هدف: ${fa(q.target)}`; q.cards.forEach((_, i) => { const u = tok.includes(i); el.querySelector(`[data-c="${i}"]`).disabled = u; c.prop.set(i, { on: u }); }); };
      el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { tok.push(+b.dataset.c); draw(); }); el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { b.dataset.o === 'del' ? tok.pop() : tok.length < 24 && tok.push(b.dataset.o); draw(); }); draw(); return { get: () => str() }; } },
    rain: { prop: () => ({ type: 'rain' }), reveal: (p, q) => p.drop(q.bins, q.path), build(el, q, c) {
      const v = Array(9).fill(0); el.innerHTML = `<p class="live" id="a-left" role="status"></p><div class="bins" dir="ltr">${v.map((_, i) => `<div><button type="button" data-u="${i}" aria-label="یک سکه به خانهٔ ${fa(i + 1)}">+</button><b id="b${i}"></b><button type="button" data-d="${i}" aria-label="برداشتن سکه از خانهٔ ${fa(i + 1)}">−</button><small>${fa(i + 1)}</small></div>`).join('')}</div>`;
      const draw = () => { v.forEach((x, i) => { $('b' + i).textContent = fa(x); el.querySelector(`[data-d="${i}"]`).disabled = !x; }); const l = 10 - sum(v); el.querySelectorAll('[data-u]').forEach(b => b.disabled = !l); $('a-left').textContent = `${fa(l)} سکه باقی مانده`; c.prop.coins(v); };
      el.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { if (sum(v) < 10) v[b.dataset.u]++; draw(); }); el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { if (v[b.dataset.d]) v[b.dataset.d]--; draw(); }); draw(); return { get: () => v }; } },
    low: { prop: () => lit(Array.from({ length: 12 }, (_, i) => ({ t: fa(i + 1), h: .5 + i * .22 }))), build(el, q, c) {
      const v = [1, 1, 1]; el.innerHTML = v.map((_, k) => `<label for="x${k}">صندوق ${fa(k + 1)}: <b id="xv${k}">۱</b></label><input type="range" id="x${k}" min="1" max="12" value="1">`).join(''); const draw = () => { for (let i = 0; i < 12; i++) c.prop.set(i, { on: v.includes(i + 1) }); };
      v.forEach((_, k) => $('x' + k).oninput = () => { v[k] = +$('x' + k).value; $('xv' + k).textContent = fa(v[k]); draw(); }); draw(); return { get: () => v }; } },
    rail: { prop: (q, end) => ({ type: 'scatter', pts: q.pts, line: end ? [q.f.b, q.f.a] : [0, 7], fixed: true }), build(el, q, c) { el.innerHTML = '<label for="x0">شیب ریل</label><input type="range" id="x0" min="-2" max="2" step="0.01" value="0"><label for="x1">ارتفاع شروع ریل</label><input type="range" id="x1" min="-3" max="15" step="0.05" value="7">'; const get = () => [round(+$('x0').value), round(+$('x1').value)]; $('x0').oninput = $('x1').oninput = () => c.prop.set(get()); return { get }; } },
    crowd: { prop: () => ({ type: 'cols', vals: [null], max: 100 }), build(el, q, c) { el.innerHTML = '<label for="x0">عدد شما: <b id="xv">۵۰</b></label><input type="range" id="x0" min="0" max="100" value="50">'; const f = () => { $('xv').textContent = fa(+$('x0').value); c.prop.set(+$('x0').value); }; $('x0').oninput = f; f(); return { get: () => +$('x0').value }; } },
    bag: { prop: (q, end) => lit(q.it.map((x, i) => ({ t: fa(i + 1), h: x[0] * .55 })), end && q.best), build(el, q, c) { const out = document.createElement('p'); out.className = 'count'; const draw = s => { const w = sum(s.map(i => q.it[i][0])); out.innerHTML = `وزن <b>${fa(w)}</b> از ${fa(q.cap)}، ارزش <b>${fa(sum(s.map(i => q.it[i][1])))}</b>${w > q.cap ? '. کوله پاره می‌شود!' : ''}`; }; el.append(out); const s = tiles(el, q.it.map(([w, v], i) => `<b>${fa(i + 1)}</b><small>${fa(w)} کیلو، ارزش ${fa(v)}</small>`), (i, on, sel) => { c.prop.set(i, { on }); draw(sel); }); el.querySelector('.tiles').classList.add('wide'); draw(s); return { get: () => s }; } },
    order: { prop: q => lit(q.e.map((_, i) => ({ t: '؟', h: 1 }))), reveal: (p, q) => q.right.forEach((i, k) => p.set(k, { t: fa(q.v[i], 1), h: .8 + k * .8, on: true })), build(el, q, c) { const s = tiles(el, q.e.map(e => m(e) + '<small></small>'), (i, on, sel) => { el.querySelectorAll('[data-t] small').forEach((x, k) => { const at = sel.indexOf(k); x.textContent = at < 0 ? '' : `نفر ${fa(at + 1)}`; c.prop.set(k, at < 0 ? { t: '؟', h: 1, on: false } : { t: fa(at + 1), h: 1 + at * .7, on: true }); }); }); el.querySelector('.tiles').classList.add('wide'); return { get: () => s }; } },
    slots: { prop: () => lit([0, 1, 2].map(i => ({ t: `اهرم ${fa(i + 1)}`, h: .6 }))), build(el, q, c) {
      let s = ''; const n = [0, 0, 0], w = [0, 0, 0]; el.innerHTML = `<p class="count" id="a-pulls" role="status"></p><div class="tiles three">${[0, 1, 2].map(i => `<button type="button" data-a="${i}"><b>اهرم ${fa(i + 1)}</b><small id="sl${i}"></small></button>`).join('')}</div>`;
      const draw = t => { $('a-pulls').textContent = `${t || ''} ${fa(15 - s.length)} بار دیگر`; for (let i = 0; i < 3; i++) $('sl' + i).textContent = n[i] ? `${fa(w[i])} برد از ${fa(n[i])}` : 'امتحان نشده'; if (s.length === 15) el.querySelectorAll('button').forEach(b => b.disabled = true); };
      el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { if (s.length >= 15) return; const a = +b.dataset.a, hit = slotHit(q, a, n[a]++); if (hit) w[a]++; s += a; c.prop.set(a, { h: .6 + w[a] * .8, on: hit }); draw(hit ? 'برد!' : 'پوچ.'); }); draw(); return { get: () => s }; } },
    dash: { prop: () => ({ type: 'cols', vals: [null], max: 20 }), build(el, q, c) {
      const a = []; let good = 0; el.innerHTML = '<p class="big-q" id="a-q" aria-live="polite"></p>'; const x = numBox(el, 'پاسخ، بعد کلید Enter یا دکمهٔ بعدی'); el.insertAdjacentHTML('beforeend', '<div class="row"><button type="button" id="a-nx">بعدی</button></div><p class="live" id="a-log" role="status"></p>');
      const draw = () => $('a-q').innerHTML = m(dashQ(q, a.length)[0]), go = () => { const v = evaluate(x.value); if (Number.isNaN(v) || a.length >= 40) return void ($('a-log').textContent = 'یک عدد بنویسید.'); const ok = Math.abs(dashQ(q, a.length)[1] - v) < .001; $('a-log').textContent = ok ? 'درست' : `غلط، ${fa(dashQ(q, a.length)[1])} بود`; good += ok; a.push(round(v, 4)); c.prop.set(good); x.value = ''; x.focus({ preventScroll: true }); draw(); };
      enterKey(x, go); $('a-nx').onclick = go; draw(); return { get: () => a }; } },
    split: { prop: (q, end) => lit(q.w.map(n => ({ t: fa(n), h: n * .16 })), end && q.sol), build(el, q, c) { const out = document.createElement('p'); out.className = 'count'; el.append(out); const draw = s => { const x = sum(s.map(i => q.w[i])); out.innerHTML = `نارنجی <b>${fa(x)}</b>، آبی <b>${fa(sum(q.w) - x)}</b>`; }; const s = tiles(el, q.w.map(n => fa(n)), (i, on, sel) => { c.prop.set(i, { on }); draw(sel); }); el.querySelector('.tiles').classList.add('four'); draw(s); return { get: () => s }; } },
    lock: { prop: (q, end) => lit([0, 1, 2].map(i => ({ t: end ? fa(+q.code[i]) : '؟', h: 2.5 })), end && [0, 1, 2]), build(el, q, c) {
      const g = []; let cur = ''; el.innerHTML = `<output class="expr" id="a-cur" dir="ltr"></output><div class="tiles seven">${[1, 2, 3, 4, 5, 6].map(d => `<button type="button" data-n="${d}">${fa(d)}</button>`).join('')}<button type="button" id="a-del">حذف</button></div><div class="row"><button type="button" id="a-try">امتحان رمز</button></div><p class="live" id="a-log" role="status"></p><ol class="tries" id="a-tries"></ol>`;
      const draw = () => { $('a-cur').textContent = [0, 1, 2].map(i => cur[i] ? fa(+cur[i]) : '•').join(' '); [0, 1, 2].forEach(i => c.prop.set(i, { t: cur[i] ? fa(+cur[i]) : '؟' })); el.querySelectorAll('[data-n]').forEach(b => b.disabled = cur.includes(b.dataset.n) || cur.length === 3); $('a-try').disabled = cur.length < 3; };
      el.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { cur += b.dataset.n; draw(); }); $('a-del').onclick = () => { cur = cur.slice(0, -1); draw(); };
      $('a-try').onclick = () => { if (g.length >= 7 || !LOCKS.includes(cur)) return; const [hit, near] = lockHint(q.code, cur); g.push(cur); $('a-tries').insertAdjacentHTML('beforeend', `<li><bdi dir="ltr" class="m">${[...cur].map(d => fa(+d)).join(' ')}</bdi> ${fa(hit)} سر جای درست، ${fa(near)} جابه‌جا</li>`); const won = cur === q.code; $('a-log').textContent = won ? 'باز شد!' : g.length === 7 ? 'گاوصندوق قفل شد.' : `${fa(7 - g.length)} حدس دیگر`; if (won || g.length === 7) return c.submit(); cur = ''; draw(); }; draw(); return { get: () => g }; } },
  };
  return { lobby: () => { city.visit(plaza); lobby(true); }, leave: stop, get match() { return A; } };
}
