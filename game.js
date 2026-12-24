// Game rules, panels and saved progress. The 3D work lives in city.js, the puzzles in missions.js.
import { createCity } from './city.js';
import { createArena } from './arena.js';
import { DISTRICTS, MEASURES, rng, fa, evaluate, sse, parseData, customRound, numberFacts } from './missions.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k)) }; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked; the game still runs */ } };
const PLAY = DISTRICTS.filter(d => d.rounds), CH = 8, ARENA = DISTRICTS.findIndex(d => d.arena), OWN = DISTRICTS.findIndex(d => d.own);

let prog, opts, own, city, arena, view = 'home', cur = null;
// Saves from the first release hold three chapters per district; missing ones count as unsolved.
const points = id => Array.from({ length: CH }, (_, i) => +prog.pts[id]?.[i] || 0);
const doneIn = id => points(id).filter(Boolean).length;
const total = () => PLAY.reduce((s, d) => s + points(d.id).reduce((a, b) => a + b, 0), 0);
const litCount = () => PLAY.filter(d => doneIn(d.id) === CH).length;
const wins = id => `<span class="wins" role="img" aria-label="${fa(doneIn(id))} فصل از ${fa(CH)} حل شده">${points(id).map(x => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>`;
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function refresh() {
  $('score').textContent = `${fa(total())} امتیاز، ${fa(litCount())} محله از ${fa(PLAY.length)} روشن`;
  const all = PLAY.reduce((s, d) => s + doneIn(d.id), 0);
  city.setPower(DISTRICTS.map(d => d.rounds ? doneIn(d.id) / CH : (d.own ? prog.own : prog.arena) ? 1 : .15), all / (PLAY.length * CH));
  [...$('labels').children].forEach((b, i) => b.classList.toggle('lit', DISTRICTS[i].rounds ? doneIn(DISTRICTS[i].id) === CH : !!(DISTRICTS[i].own ? prog.own : prog.arena)));
}

function show(html, name) {
  view = name; const p = $('panel'); p.hidden = false; p.classList.remove('shut');
  p.innerHTML = `<button id="fold" aria-expanded="true">جمع کردن</button>${html}`; p.scrollTop = 0;
  $('fold').onclick = () => { const s = p.classList.toggle('shut'); $('fold').textContent = s ? 'باز کردن پنل' : 'جمع کردن'; $('fold').setAttribute('aria-expanded', !s); inset(); };
  $('labels').hidden = name === 'play' || name === 'arena'; inset();
}
function inset() { const p = $('panel'); innerWidth > 640 ? city.setInset(p.offsetWidth + 16, 0) : city.setInset(0, p.offsetHeight - 90); }
const focusHead = () => $('panel').querySelector('h2')?.focus({ preventScroll: true });

// ---------- city view ----------
function home(focus = true) {
  arena.leave(); cur = null; const next = PLAY.find(d => doneIn(d.id) < CH), started = total() > 0;
  show(`<h2 tabindex="-1">${next ? 'برق شهر رفته است' : 'همهٔ شهر روشن شد'}</h2>
    <p class="story">${next ? 'شما مهندس محاسبات شهر هستید. هر محله یک داستان هشت‌فصلی دارد و با حل هر فصل، بخشی از پنجره‌هایش روشن می‌شود.' : `با ${fa(total())} امتیاز از ${fa(PLAY.length * CH * 100)} شهر را روشن کردید. معماها هر بار عددهای تازه دارند، پس می‌توانید امتیاز هر محله را بهتر کنید.`}</p>
    ${next ? `<div class="row"><button class="main" id="next">${started ? 'ادامه در' : 'شروع از'} ${next.name}</button></div>` : ''}
    <div class="row"><button id="fight">نبرد همگانی، ۱۴ بازی</button></div>
    <div class="list">${DISTRICTS.map((d, i) => `<button data-d="${i}"><span class="no">${fa(i + 1)}</span><span><b>${d.name}</b><small>${d.topic}</small></span>${d.rounds ? wins(d.id) : ''}</button>`).join('')}</div>
    <form id="find"><label for="plate">رفتن به یک پلاک (۱ تا ۱۶۰۰)</label><div class="row" style="margin-top:4px"><input id="plate" inputmode="numeric" autocomplete="off"><button>پیدا کردن</button></div><p class="live" id="find-out" role="status"></p></form>
    <p class="note">برج‌های طلایی عدد اول‌اند، باغ‌ها مربع کامل، و هر عددی که مقسوم‌علیه بیشتری دارد معمولاً برج بلندتری دارد.</p>`, 'home');
  if ($('next')) $('next').onclick = () => enter(DISTRICTS.indexOf(next)); $('fight').onclick = () => enter(ARENA);
  $('panel').querySelectorAll('[data-d]').forEach(b => b.onclick = () => open(+b.dataset.d));
  $('find').onsubmit = e => { e.preventDefault(); const n = evaluate($('plate').value); if (!(n >= 1 && n <= 1600 && n % 1 === 0)) return void ($('find-out').textContent = 'یک عدد صحیح بین ۱ و ۱۶۰۰ بنویسید.'); city.visitLot(n); plate(n); };
  city.select(0); if (focus) focusHead();
}

// A district's story page: every chapter can be played or replayed in any order.
function open(i) {
  const d = DISTRICTS[i]; if (!d.rounds) return enter(i);
  arena.leave(); cur = null; const p = points(d.id), at = p.findIndex(x => !x);
  show(`<h2 class="plaque" tabindex="-1">${d.name}</h2><p class="story">${d.tale}</p>
    <div class="row"><button class="main" id="next">${at < 0 ? 'بازی دوباره از فصل اول' : `شروع فصل ${fa(at + 1)}`}</button></div>
    <div class="list">${d.chapters.map((c, k) => `<button data-c="${k}"><span class="no">${fa(k + 1)}</span><span><b>${c}</b></span><small>${p[k] ? fa(p[k]) + ' امتیاز' : 'حل نشده'}</small></button>`).join('')}</div>
    <div class="row"><button id="back">فهرست محله‌ها</button></div>`, 'district');
  $('next').onclick = () => enter(i, Math.max(at, 0)); $('panel').querySelectorAll('[data-c]').forEach(b => b.onclick = () => enter(i, +b.dataset.c)); $('back').onclick = () => { home(); city.home(); };
  city.select(0); city.visit(i); focusHead();
}

function plate(n) {
  const f = numberFacts(n), lot = city.lots.get(n), kinds = [f.prime && 'عدد اول', f.sq && 'مربع کامل', f.tri && 'عدد مثلثی', f.fib && 'فیبوناچی'].filter(Boolean);
  const step = d => { let k = n + d; while (k > 1 && k < 1600 && !numberFacts(k).prime) k += d; return k > 1 && k < 1600 ? k : 0; }, a = step(-1), b = step(1);
  show(`<h2 class="plaque big" tabindex="-1">${fa(n).replace('٬', '')}</h2>
    <dl class="facts"><dt>نوع</dt><dd>${n === 1 ? 'نه اول و نه مرکب، ' : ''}${kinds.join('، ') || 'عدد مرکب'}</dd>
    ${f.factors.length > 1 ? `<dt>تجزیه</dt><dd><bdi dir="ltr" class="m">${f.factors.map(x => fa(x)).join(' × ')}</bdi></dd>` : ''}
    <dt>مقسوم‌علیه‌ها</dt><dd>${fa(f.div.length)} تا: ${f.div.slice(0, 10).map(x => fa(x)).join('، ')}${f.div.length > 10 ? ' و …' : ''}</dd>
    <dt>جذر</dt><dd>${f.sq ? '' : 'حدود '}${fa(Math.sqrt(n), 2)}</dd></dl>
    ${lot?.plaza != null ? `<p class="say">این پلاک زیر ${DISTRICTS[lot.plaza].name} مانده است.</p>` : ''}
    <div class="row"><button id="pp" ${a ? '' : 'disabled'}>عدد اول قبلی</button><button id="np" ${b ? '' : 'disabled'}>عدد اول بعدی</button><button id="back">فهرست محله‌ها</button></div>`, 'plate');
  const go = k => { city.visitLot(k); plate(k); }; $('pp').onclick = () => go(a); $('np').onclick = () => go(b); $('back').onclick = () => { home(); city.home(); }; focusHead();
}

// ---------- missions ----------
function enter(i, round, seed) {
  const d = DISTRICTS[i]; if (d.arena) { cur = null; return arena.lobby(); }
  arena.leave();
  if (d.own) { if (!own.list.length) { city.visit(i); return openShop(); } return playOwn(own.list.find(s => s.id === own.last) || own.list[0]); }
  if (round == null) { round = points(d.id).findIndex(x => !x); if (round < 0) round = 0; }
  seed ??= newSeed(); begin({ i, round, seed, q: d.rounds[round](rng(seed)), title: d.chapters[round] });
}
function playOwn(s) { own.last = s.id; save('number-city-own-v1', own); begin({ i: OWN, own: s, q: customRound({ ...s, story: esc(s.story) }), title: esc(s.name) }); }

function begin(c) {
  arena.leave();
  cur = { ...c, wrong: 0, hint: false, over: false }; const { q } = cur;
  cur.ex = city.setExhibit(c.i, q.ex); city.select(0); city.visit(c.i);
  const dice = q.ex.type === 'dice', sl = (id, label, a, b, s, v) => `<label for="${id}">${label}</label><input type="range" id="${id}" min="${a}" max="${b}" step="${s}" value="${v}">`;
  show(`<h2 class="plaque" tabindex="-1">${cur.title}</h2>
    ${c.own ? '' : `<div class="steps"><span>${DISTRICTS[c.i].name}، فصل ${fa(c.round + 1)} از ${fa(CH)}</span>${wins(DISTRICTS[c.i].id)}</div>`}
    <p class="story">${q.story}</p><p class="ask">${q.ask}</p>
    ${dice ? `<div class="row"><button type="button" data-roll="1">یک بار بریز</button><button type="button" data-roll="200">۲۰۰ بار بریز</button></div><p class="live" id="tally" role="status"></p>` : ''}
    <form id="play">
    ${q.kind === 'num' ? `<label for="ans">پاسخ شما${q.unit ? ` (${q.unit})` : ''}</label><div class="answer"><input id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="calc"></div><p class="live" id="calc">${q.note || 'می‌توانید محاسبه بنویسید، مثل <bdi dir="ltr">(۳+۵)/۲</bdi> یا <bdi dir="ltr">√۹</bdi>'}</p>${q.slider ? sl('lvl', 'تراز صفحهٔ شیشه‌ای', ...q.slider, q.slider[0]) : ''}` : ''}
    ${q.kind === 'fit' ? `${sl('slope', 'شیب ریل', -2, 2, .01, 0)}${sl('icpt', 'ارتفاع شروع ریل', -3, 15, .05, 7)}<p id="err" role="status"></p>` : ''}
    ${q.kind === 'pick' ? `<div class="pick">${q.opts.map((o, k) => `<button type="button" data-k="${k}" ${q.ltr ? 'dir="ltr"' : ''}>${o}</button>`).join('')}</div>` : ''}
    ${q.kind === 'tap' ? `<div class="tiles four">${q.items.map((t, k) => `<button type="button" data-tap="${k}" aria-pressed="false">${t}</button>`).join('')}</div>` : ''}
    <div class="row">${q.kind === 'pick' ? '' : '<button class="main" id="check">بررسی پاسخ</button>'}<button type="button" id="hint">راهنمایی</button><button type="button" id="give">نمایش راه‌حل</button></div></form>
    <div id="say" role="status"></div>
    <div class="row">${c.own ? '' : '<button id="chaps">فصل‌های محله</button>'}<button id="leave">بازگشت به شهر</button></div>`, 'play');
  if ($('chaps')) $('chaps').onclick = () => open(c.i);
  const taps = () => [...document.querySelectorAll('[data-tap][aria-pressed=true]')].map(b => +b.dataset.tap);
  document.querySelectorAll('[data-tap]').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
  if (q.ghost && $('lvl')) document.querySelector('label[for=lvl]').textContent = 'ارتفاع برج';
  $('leave').onclick = () => { home(); city.home(); };
  $('hint').onclick = () => { cur.hint = true; $('hint').disabled = true; say(`${q.hint}`); };
  $('give').onclick = () => finish(false);
  $('play').onsubmit = e => { e.preventDefault(); if (cur.over) return; if (q.kind === 'num') { const v = evaluate($('ans').value); Number.isNaN(v) ? say('عددی که نوشتید خوانده نشد. رقم فارسی، رقم انگلیسی، کسر و پرانتز همه قبول‌اند.', 'bad') : judge(Math.abs(v - q.ans) <= q.tol, v); } else if (q.kind === 'tap') { const t = taps(); t.length ? judge(t.join() === q.ans.join()) : say('اول دست‌کم یکی را انتخاب کنید.', 'bad'); } else judge(err() <= q.best * 1.05 + .02); };
  const line = () => [+$('slope').value, +$('icpt').value], err = () => sse(q.ex.pts, ...line());
  if (q.kind === 'num') {
    $('ans').oninput = () => { const t = $('ans').value, v = evaluate(t); $('calc').textContent = !t.trim() ? '' : Number.isNaN(v) ? 'محاسبه هنوز کامل نیست.' : /[+*/^!√%()×÷−-]/.test(t.slice(1)) ? `حاصل: ${fa(v, 4)}` : ''; cur.ex.set?.(Number.isNaN(v) ? null : v); if ($('lvl') && !Number.isNaN(v)) $('lvl').value = v; };
    if ($('lvl')) $('lvl').oninput = () => { const v = +(+$('lvl').value).toFixed(4); $('ans').value = fa(v, 4); $('calc').textContent = ''; cur.ex.set(v); };
  }
  if (q.kind === 'fit') { const up = () => { cur.ex.set(line()); $('err').innerHTML = `مجموع مجذور فاصله‌ها: <b>${fa(err(), 2)}</b>`; }; $('slope').oninput = $('icpt').oninput = up; up(); }
  $('panel').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (!cur.over) { if (+b.dataset.k !== q.ans) b.disabled = true; judge(+b.dataset.k === q.ans); } });
  $('panel').querySelectorAll('[data-roll]').forEach(b => b.onclick = () => { const o = cur.ex.roll(+b.dataset.roll); $('tally').textContent = `${b.dataset.roll === '1' ? `آمد: ${o.v.map(x => fa(x)).join(' و ')}. ` : ''}${fa(o.hits)} بار موفق از ${fa(o.total)} بار، یعنی ${fa(o.hits / o.total, 3)}`; });
  focusHead();
}
function say(html, cls = '') { const s = $('say'); s.className = 'say ' + cls; s.innerHTML = html; s.scrollIntoView({ block: 'nearest' }); inset(); }
function judge(ok, v) {
  if (ok) return finish(true);
  cur.wrong++; chime(false); const { q } = cur;
  const side = v == null ? (q.kind === 'fit' ? 'هنوز می‌شود خط را به ایستگاه‌ها نزدیک‌تر کرد.' : q.kind === 'tap' ? 'این مجموعه کامل یا دقیق نیست.' : 'این گزینه درست نیست.') : q.unit === 'درصد' && v < 1 && Math.abs(v * 100 - q.ans) <= q.tol ? 'نسبت درست است. پاسخ را به درصد بنویسید.' : `پاسخ درست ${v < q.ans ? 'بزرگ‌تر' : 'کوچک‌تر'} است.`;
  say(side + (cur.wrong === 2 && !cur.hint ? ' راهنمایی را هم ببینید.' : ''), 'bad');
}
function finish(won) {
  const { q, i, round } = cur, d = DISTRICTS[i]; cur.over = true; let gained = 0, lit = false;
  if (won) {
    chime(true); city.wave(i);
    if (cur.own) prog.own = true; else { gained = Math.max(20, 100 - 30 * cur.wrong - (cur.hint ? 20 : 0)); const p = [...points(d.id)], before = doneIn(d.id); p[round] = Math.max(p[round], gained); prog.pts[d.id] = p; lit = before < CH && doneIn(d.id) === CH; }
    save('number-city-v1', prog); refresh();
  }
  if (q.kind === 'num' && (q.slider || q.ghost)) cur.ex.set?.(q.ans);
  $('panel').querySelectorAll('#play input,#play button').forEach(x => x.disabled = true);
  say(`${won ? `<b>${lit ? `${d.name} کاملاً روشن شد!` : 'درست است!'}</b>${cur.own ? '' : ` ${fa(gained)} امتیاز`}` : '<b>راه‌حل</b>'}<div class="sol">${q.sol}</div>
    <div class="row">${cur.own ? '<button class="main" id="go">ویرایش در کارگاه</button>' : won && round < CH - 1 ? `<button class="main" id="go">فصل بعد: ${d.chapters[round + 1]}</button>` : won ? '<button class="main" id="go">رفتن به محلهٔ بعدی</button>' : '<button class="main" id="go">همین معما با عددهای تازه</button>'}${won && !cur.own ? '<button id="again">تکرار با عددهای تازه</button>' : ''}</div>`, won ? 'good' : '');
  $('go').onclick = () => { if (cur.own) return openShop(cur.own); if (!won) return enter(i, round); if (round < CH - 1) return enter(i, round + 1); const n = PLAY.find(x => doneIn(x.id) < CH); if (n) enter(DISTRICTS.indexOf(n)); else { home(); city.home(); } };
  if ($('again')) $('again').onclick = () => enter(i, round);
  $('go').focus({ preventScroll: true });
}

let audio;
function chime(ok) {
  if (!opts.sound) return;
  try { audio ??= new AudioContext(); (ok ? [523, 659, 784, 1047] : [220, 196]).forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .09; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.13, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .52); }); } catch { /* sound is optional */ }
}

// ---------- workshop ----------
let editing = null;
const readShop = () => { const d = parseData($('s-data').value); return d.error ? d : { name: $('s-name').value.trim() || 'سناریوی من', story: $('s-story').value.trim() || 'این داده‌ها را بررسی کنید.', vals: d.vals, measure: $('s-measure').value }; };
function fill(s) { $('s-name').value = s.name; $('s-story').value = s.story; $('s-data').value = s.vals.map(x => String(x)).join(' '); $('s-measure').value = s.measure; preview(); }
function preview() { const s = readShop(), o = $('s-out'); o.className = s.error ? 'err' : ''; o.textContent = s.error || `پاسخ بازی: ${MEASURES[s.measure][0]} برابر ${fa(MEASURES[s.measure][1](s.vals), 2)}`; return s; }
function listOwn() {
  $('s-list').innerHTML = own.list.map((s, i) => `<li><span>${esc(s.name)}</span><button data-a="play" data-i="${i}">بازی</button><button data-a="edit" data-i="${i}">ویرایش</button><button data-a="del" data-i="${i}">حذف</button></li>`).join('') || '<li><span>هنوز سناریویی نساخته‌اید. فرم بالا با یک نمونه پر شده است.</span></li>';
}
function openShop(s) {
  editing = s?.id ?? null; if (s?.id) fill(s); else if (!$('s-data').value) fill({ name: 'فروش هفتگی نانوایی', story: 'نانوایی محله هر روز این تعداد نان (به صد عدد) فروخته است. نانوا می‌خواهد برای یک روز معمولی خمیر آماده کند.', vals: [12, 9, 11, 14, 10, 18, 17], measure: 'mean' });
  listOwn(); preview(); if (!$('shop').open) $('shop').showModal();
}
const valid = s => { const d = parseData((Array.isArray(s?.vals) ? s.vals : []).join(' ')); return !d.error && MEASURES[s.measure] ? { name: String(s.name).slice(0, 50), story: String(s.story).slice(0, 400), vals: d.vals, measure: s.measure } : null; };
function wireShop() {
  $('s-measure').innerHTML = Object.entries(MEASURES).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('');
  $('shop-form').oninput = preview;
  $('shop-form').onsubmit = e => { e.preventDefault(); const s = preview(); if (s.error) return $('s-data').focus(); const at = own.list.findIndex(x => x.id === editing); s.id = at >= 0 ? editing : newSeed() + 1; at >= 0 ? own.list[at] = s : own.list.unshift(s); $('shop').close(); playOwn(s); };
  $('s-copy').onclick = async () => { const s = preview(); if (s.error) return; const code = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(s)))); try { await navigator.clipboard.writeText(code); $('s-out').textContent = 'کد کپی شد. هر کسی آن را در همین کارگاه باز کند، سناریوی شما را بازی می‌کند.'; } catch { $('s-code').value = code; $('s-code').select(); $('s-load-out').textContent = 'مرورگر اجازهٔ کپی نداد. کد در کادر بالا انتخاب شده و می‌توانید خودتان کپی‌اش کنید.'; } };
  $('s-load').onsubmit = e => { e.preventDefault(); let s = null; try { s = valid(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob($('s-code').value.trim()), c => c.charCodeAt(0))))); } catch { /* reported below */ } if (!s) return void ($('s-load-out').textContent = 'این کد کامل نیست یا مال این بازی نیست.'); editing = null; fill(s); $('s-code').value = ''; $('s-load-out').textContent = `«${s.name}» در فرم بالا باز شد.`; $('shop').scrollTop = 0; };
  $('s-list').onclick = e => { const b = e.target.closest('button'); if (!b) return; const s = own.list[b.dataset.i]; if (b.dataset.a === 'play') { $('shop').close(); playOwn(s); } else if (b.dataset.a === 'edit') { editing = s.id; fill(s); $('shop').scrollTop = 0; } else if (b.dataset.sure) { own.list.splice(b.dataset.i, 1); if (editing === s.id) editing = null; save('number-city-own-v1', own); listOwn(); } else { b.dataset.sure = 1; b.textContent = 'مطمئنید؟ حذف شود'; } };
}

function wireSettings() {
  $('q-sel').value = opts.quality; $('o-move').checked = opts.move; $('o-sound').checked = opts.sound; const keep = () => save('number-city-opts-v1', opts);
  $('q-sel').onchange = () => { opts.quality = $('q-sel').value; city.setQuality(opts.quality); keep(); };
  $('o-move').onchange = () => { opts.move = $('o-move').checked; keep(); }; $('o-sound').onchange = () => { opts.sound = $('o-sound').checked; keep(); if (opts.sound) chime(true); };
  const R = $('reset'), label = R.textContent; $('settings').addEventListener('close', () => { R.textContent = label; delete R.dataset.sure; });
  R.onclick = () => { if (!R.dataset.sure) { R.dataset.sure = 1; R.textContent = 'همهٔ امتیازها پاک شود؟ دوباره بزنید'; return; } prog = { pts: {}, own: false, arena: false }; save('number-city-v1', prog); refresh(); $('settings').close(); home(); city.home(); };
}

export async function start() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  prog = load('number-city-v1', { pts: {}, own: false }); opts = load('number-city-opts-v1', { quality: 'auto', move: !calm, sound: true }); own = load('number-city-own-v1', { list: [], last: 0 });
  const font = Promise.all([document.fonts.load('800 72px Vazirmatn', '۰۱۲'), document.fonts.load('800 72px Vazirmatn', 'اب')]);
  await Promise.race([font, new Promise(r => setTimeout(r, 2500))]).catch(() => {});
  await new Promise(r => setTimeout(r, 30));
  const spots = DISTRICTS.map(() => ({}));
  $('labels').innerHTML = DISTRICTS.map((d, i) => `<button tabindex="-1" data-i="${i}">${d.name}</button>`).join('');
  const tags = [...$('labels').children]; tags.forEach((b, i) => b.onclick = () => open(i));
  city = createCity($('view'), {
    quality: opts.quality, still: () => !opts.move,
    onDraw(path) { $('gfx').hidden = path < 4; $('view').style.visibility = path < 4 ? '' : 'hidden'; $('gfx-info').textContent = `روش رسم: ${['کامل', 'بدون لبه‌صافی', 'ساده', 'ساده، بدون سایه و بازتاب', 'ناموفق'][path]}. کارت گرافیک: `; const b = document.createElement('bdi'); b.textContent = city.gpu(); $('gfx-info').append(b); },
    onPick: n => { if (view === 'play' || view === 'arena') return; city.select(n); plate(n); }, onPlaza: i => { if (view !== 'play' && view !== 'arena') open(i); },
    onFrame() { if ($('labels').hidden) return; tags.forEach((b, i) => { const s = city.project(i, spots[i]); b.style.visibility = s.ok ? 'visible' : 'hidden'; b.style.zIndex = 1000 - Math.round(s.d); b.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-100%)`; }); },
  });
  font.then(() => city.fontsReady()).catch(() => {});
  arena = createArena({ show, city, plaza: ARENA, chime, home: () => { home(); city.home(); }, onDone() { if (!prog.arena) { prog.arena = true; save('number-city-v1', prog); refresh(); } },
    store: () => ({ nick: '', len: 5, bots: 3, lvl: 'mid', ...opts.arena }), save(a) { opts.arena = a; save('number-city-opts-v1', opts); } });
  wireShop(); wireSettings(); $('go-arena').onclick = () => enter(ARENA);
  $('go-home').onclick = () => { home(); city.home(); }; $('go-shop').onclick = () => openShop(cur?.own); $('go-set').onclick = () => $('settings').showModal();
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
  addEventListener('resize', inset); $('view').addEventListener('webglcontextlost', () => { $('load').hidden = false; $('load-text').textContent = 'کارت گرافیک از دسترس خارج شد. پیشرفت شما ذخیره شده است.'; $('retry').hidden = false; });
  home(false); refresh(); city.start(); $('load').hidden = true;
  const back = d => { if (d?.i != null) { enter(d.i, d.round, d.seed); if (d.ans && $('ans')) { $('ans').value = d.ans; $('ans').oninput(); } } };
  window.claude?.hot?.snapshot?.(() => cur && !cur.own && !cur.over ? { i: cur.i, round: cur.round, seed: cur.seed, ans: $('ans')?.value || '' } : {});
  window.claude?.hot?.ready?.(back);
  if (location.hostname === 'localhost') window.__city = { city, enter, open, arena, get cur() { return cur; } };
}
