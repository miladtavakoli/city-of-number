// Fourteen free-for-all games. Every player gets the same seeded question and sends one move;
// scoring is a pure function of all moves, so every screen in an online match reaches the same result.
import { latin, fa, m, rng, int, pick, shuffle, round, sum, mean, sse, fitLine, evaluate, comb } from './tools.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const isInt = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
const isNum = x => typeof x === 'number' && Number.isFinite(x);
const picks = (a, n) => Array.isArray(a) && a.length <= n && a.every(x => isInt(x, 0, n - 1)) && new Set(a).size === a.length ? a : null;
const distinct = (r, n, a, b) => { const s = new Set(); while (s.size < n) s.add(int(r, a, b)); return [...s]; };
const isPrime = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.28318 * r());
const each = f => (q, moves) => moves.map(x => x == null ? 0 : Math.round(clamp(f(q, x), 0, 120)));
const list = a => a.map(x => fa(x)).join('، ');

export function cardValue(q, e) {
  if (typeof e !== 'string' || e.length > 60 || !/^[\d+\-*/() ]+$/.test(e) || /\d\s+\d/.test(e)) return null;
  const left = [...q.cards]; for (const t of e.match(/\d+/g) || []) { const i = left.indexOf(+t); if (i < 0) return null; left.splice(i, 1); }
  const v = evaluate(e); return Number.isNaN(v) ? null : v;
}
export const lockHint = (code, g) => { let hit = 0, near = 0; [...g].forEach((c, i) => c === code[i] ? hit++ : code.includes(c) && near++); return [hit, near]; };
const LOCKS = []; for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) for (let c = 1; c < 7; c++) if (a !== b && b !== c && a !== c) LOCKS.push(`${a}${b}${c}`);
// The die in "greedy dice" depends only on turn and throw, so everybody faces the same luck.
export const pigDie = (q, turn, k) => 1 + Math.floor(rng(q.seed + turn * 101 + k * 7 + 1)() * 6);
export const pigTurn = (q, turn, n) => { let s = 0; for (let k = 0; k < n; k++) { const d = pigDie(q, turn, k); if (d === 1) return 0; s += d; } return s; };
export const slotHit = (q, a, k) => rng(q.seed + a * 977 + k * 13 + 5)() < q.p[a];
export function dashQ(q, k) {
  const r = rng(q.seed + k * 31 + 3), t = int(r, 0, 5), a = int(r, 3, 12), b = int(r, 3, 12), c = int(r, 11, 60);
  return [[`${a} * ${b}`, a * b], [`${a * b} ÷ ${a}`, b], [`${c} + ${a * 7}`, c + a * 7], [`${c + a * 3} - ${a * 3}`, c], [`${a}^2`, a * a], [`${a * 10} * ${b / 10}`, a * b]][t];
}
const slotRun = (q, s) => { const n = [0, 0, 0]; let w = 0; for (const c of s) if (slotHit(q, +c, n[+c]++)) w++; return w; };

export const GAMES = [
  { id: 'hunt', name: 'شکار پلاک', secs: 30, scene: 'دزد پلاک‌ها ۲۴ پلاک را قاطی کرده است. فقط پلاک‌های درست را پس بگیرید.', rule: 'هر انتخاب درست امتیاز می‌آورد و هر انتخاب غلط همان‌قدر کم می‌کند.',
    gen(r) { let k, ok, text, t, n; do { t = int(r, 0, 3); k = pick(r, [6, 7, 8, 9]); const N = pick(r, [72, 84, 90, 96]); [text, ok] = [['عددهای اول', isPrime], [`مضرب‌های ${fa(k)}`, x => x % k === 0], [`مقسوم‌علیه‌های ${fa(N)}`, x => N % x === 0], ['عددهایی که باقی‌ماندهٔ تقسیمشان بر ۵ برابر ۲ است', x => x % 5 === 2]][t]; n = distinct(r, 24, 2, t === 2 ? 48 : 99); } while (n.filter(ok).length < 6 || n.filter(ok).length > 11);
      return { ask: `${text} را انتخاب کنید.`, n, good: n.flatMap((x, i) => ok(x) ? [i] : []) }; },
    clean: (q, x) => picks(x, 24), score: each((q, x) => { const h = x.filter(i => q.good.includes(i)).length; return 100 * (2 * h - x.length) / q.good.length; }),
    bot: (q, r, s) => q.n.flatMap((_, i) => r() < (q.good.includes(i) ? .35 + .6 * s : .16 * (1 - s)) ? [i] : []),
    fmt: (q, x) => `${fa(x.filter(i => q.good.includes(i)).length)} درست، ${fa(x.filter(i => !q.good.includes(i)).length)} غلط`, answer: q => list(q.good.map(i => q.n[i]).sort((a, b) => a - b)) },

  { id: 'look', name: 'نگاه پنج‌ثانیه‌ای', secs: 25, scene: 'برق فقط پنج ثانیه وصل می‌شود. ارتفاع برج‌ها را ببینید، بعد شهر تاریک می‌شود.', rule: 'هر واحد خطا ۱۰ امتیاز کم می‌کند. نزدیک‌ترین حدس ۲۰ امتیاز اضافه می‌گیرد.',
    gen(r) { const v = Array.from({ length: 7 }, () => int(r, 8, 60)); return { ask: 'میانگین برج‌ها حدوداً چند بود؟', v, mean: mean(v) }; },
    clean: (q, x) => isNum(x) && Math.abs(x) < 1e6 ? x : null,
    score(q, mv) { const d = mv.map(x => x == null ? 1e9 : Math.abs(x - q.mean)), best = Math.min(...d); return d.map(e => e > 1e8 ? 0 : Math.round(clamp(100 - 10 * e, 0, 100) + (e === best && e < 10 ? 20 : 0))); },
    bot: (q, r, s) => round(q.mean + gauss(r) * (7 - 5.5 * s), 0), fmt: (q, x) => fa(x, 1), answer: q => fa(q.mean, 2) },

  { id: 'pig', name: 'تاس طمع', secs: 60, scene: 'نیلوفر تاس را دست شما می‌دهد. هر عدد به جیب می‌رود، ولی با آمدن ۱ همهٔ جیب خالی می‌شود.', rule: 'سه نوبت دارید و هر وقت خواستید می‌ایستید. تاس‌ها برای همهٔ بازیکن‌ها یکسان‌اند. هر خال ۲ امتیاز دارد.',
    gen: r => ({ ask: 'کی باید ایستاد؟', seed: int(r, 1, 1e8) }), clean: (q, x) => Array.isArray(x) && x.length <= 3 && x.every(n => isInt(n, 0, 40)) ? x : null,
    score: each((q, x) => 2 * sum(x.map((n, t) => pigTurn(q, t, n)))),
    bot: (q, r, s) => [0, 1, 2].map(t => { const stop = 20 + Math.round(gauss(r) * 9 * (1 - s)); let p = 0, k = 0; while (p < stop && k < 40) { const d = pigDie(q, t, k++); if (d === 1) break; p += d; } return k; }),
    fmt: (q, x) => x.map((n, t) => fa(pigTurn(q, t, n))).join(' + ') || fa(0), answer: () => 'از نظر امید ریاضی، ادامه دادن تا حدود ۲۰ خال می‌ارزد. بعد از آن، خطر آمدن ۱ بیشتر از سود است.' },

  { id: 'cards', name: 'کارخانهٔ عدد', secs: 75, scene: 'سفارش فوری: با پنج قطعه، عدد هدف را بسازید. هر قطعه فقط یک بار مصرف می‌شود.', rule: 'هدف دقیق ۱۰۰ امتیاز دارد. نزدیک بودن هم امتیاز دارد و لازم نیست همهٔ قطعه‌ها را مصرف کنید.',
    gen(r) { let c, e, t; do { c = [...shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).slice(0, 4), pick(r, [15, 20, 25, 50])]; const [a, b, d, f] = shuffle(r, c); e = pick(r, [`${a} * ${b} + ${d}`, `(${a} + ${b}) * ${d} - ${f}`, `${a} * ${b} - ${d} * ${f}`, `${a} * (${b} - ${d}) + ${f}`, `(${a} + ${b} + ${d}) * ${f}`]); t = evaluate(e); } while (t < 21 || t > 400 || c.includes(t)); return { ask: `عدد ${fa(t)} را بسازید.`, cards: shuffle(r, c), target: t, sol: e }; },
    clean: (q, e) => cardValue(q, e) == null ? null : e, score: each((q, e) => { const d = Math.abs(cardValue(q, e) - q.target); return d < 1e-9 ? 100 : 70 - 5 * d; }),
    bot(q, r, s) { if (r() < s * .75) return q.sol; let best = String(q.cards[0]); for (let i = 0; i < 10 + 50 * s; i++) { const [a, b, c] = shuffle(r, q.cards), e = pick(r, [`${a} * ${b} + ${c}`, `${a} * ${b} - ${c}`, `${a} * ${b}`, `(${a} + ${b}) * ${c}`]); if (Math.abs(evaluate(e) - q.target) < Math.abs(evaluate(best) - q.target)) best = e; } return best; },
    fmt: (q, e) => m(`${e} = ${round(cardValue(q, e))}`), answer: q => m(`${q.sol} = ${q.target}`) },

  { id: 'rain', name: 'باران گوی', secs: 40, scene: '۱۶۰ گوی از میان میخ‌ها پایین می‌ریزند. سکه‌ها را زیر جایی بگذارید که فکر می‌کنید گوی می‌آید.', rule: '۱۰ سکه دارید. گوی‌های هر خانه به نسبت سکه میان بازیکن‌ها تقسیم می‌شوند، پس جای شلوغ سهم کمتری می‌دهد.',
    gen(r) { const p = pick(r, [.35, .5, .65]), path = Array.from({ length: 160 }, () => Array.from({ length: 8 }, () => r() < p ? 1 : 0)), bins = Array(9).fill(0); path.forEach(a => bins[sum(a)]++); return { ask: `گوی در هر میخ با احتمال ${fa(p)} به راست می‌رود. سکه‌ها را تقسیم کنید.`, p, path, bins }; },
    clean: (q, x) => Array.isArray(x) && x.length === 9 && x.every(c => isInt(c, 0, 10)) && sum(x) <= 10 ? x : null,
    score(q, mv) { const pot = q.bins.map((_, i) => sum(mv.map(x => x ? x[i] : 0))), n = mv.filter(Boolean).length; return mv.map(x => x ? Math.round(clamp(sum(x.map((c, i) => c ? q.bins[i] * c / pot[i] : 0)) / 160 * 50 * Math.max(n, 2), 0, 120)) : 0); },
    bot(q, r, s) { const x = Array(9).fill(0); for (let i = 0; i < 10; i++) { let b = 0; if (r() < .3 + .6 * s) for (let j = 0; j < 8; j++) b += r() < q.p; else b = int(r, 0, 8); x[b]++; } return x; },
    fmt: (q, x) => (x.flatMap((c, i) => c ? [`${fa(c)} سکه در خانهٔ ${fa(i + 1)}`] : []).join('، ') || 'سکه‌ای نگذاشت'), answer: q => 'گوی‌های هر خانه: ' + list(q.bins) },

  { id: 'low', name: 'کمترین یکتا', secs: 35, scene: 'سه صندوق حراج باز است. برندهٔ هر صندوق کسی است که کوچک‌ترین عددی را بگوید که هیچ‌کس دیگر نگفته.', rule: 'هر صندوق ۴۰ امتیاز دارد. عدد یکتایی که کوچک‌ترین نباشد ۱۰ امتیاز می‌گیرد و عدد تکراری صفر.',
    gen: () => ({ ask: 'برای هر صندوق یک عدد از ۱ تا ۱۲ بگویید.' }), clean: (q, x) => Array.isArray(x) && x.length === 3 && x.every(n => isInt(n, 1, 12)) ? x : null,
    score(q, mv) { const p = mv.map(() => 0); for (let k = 0; k < 3; k++) { const v = mv.map(x => x ? x[k] : null), solo = v.filter(a => a != null && v.filter(b => b === a).length === 1), w = Math.min(...solo); v.forEach((a, i) => { if (solo.includes(a)) p[i] += a === w ? 40 : 10; }); } return p; },
    bot: (q, r, s) => [0, 1, 2].map(() => clamp(1 + Math.floor(-Math.log(1 - r()) * (4.5 - 2 * s)), 1, 12)), fmt: (q, x) => list(x), answer: () => 'اگر همیشه ۱ بگویید، حریف زود دستتان را می‌خواند. بهترین راه، تصادفی کردن انتخاب میان عددهای کوچک است.' },

  { id: 'rail', name: 'ریل کور', secs: 40, scene: 'کاوه خط‌کش خطا را گم کرده است. ریل را فقط با چشم از میان ایستگاه‌ها بگذرانید.', rule: 'هرچه مجموع مجذور فاصله‌ها به بهترین خط نزدیک‌تر باشد، امتیاز بیشتر است.',
    gen(r) { const b = (r() < .5 ? -1 : 1) * (.3 + r() * .7), a = b > 0 ? 2 + r() * 2 : 10 + r() * 2, pts = Array.from({ length: 10 }, (_, i) => [round(.6 + i * .95), round(clamp(a + b * (i + .6) + (r() - .5) * 4, .4, 13.6), 1)]), f = fitLine(pts); return { ask: 'شیب و ارتفاع ریل را تنظیم کنید.', pts, f, best: sse(pts, f.b, f.a) }; },
    clean: (q, x) => Array.isArray(x) && x.length === 2 && x.every(isNum) && Math.abs(x[0]) <= 2 && x[1] >= -3 && x[1] <= 15 ? x : null, score: each((q, x) => 100 * Math.exp(-(sse(q.pts, ...x) - q.best) / (q.best + 5))),
    bot: (q, r, s) => [round(clamp(q.f.b + gauss(r) * .22 * (1.15 - s), -2, 2)), round(clamp(q.f.a + gauss(r) * 1.1 * (1.15 - s), -3, 15))], fmt: (q, x) => `خطا ${fa(sse(q.pts, ...x), 1)}`, answer: q => `شیب ${fa(q.f.b, 2)}، ارتفاع ${fa(q.f.a, 2)}، کمترین خطا ${fa(q.best, 1)}` },

  { id: 'crowd', name: 'دوسوم میانگین', secs: 30, scene: 'همهٔ بازیکن‌ها هم‌زمان عددی از ۰ تا ۱۰۰ روی کاغذ می‌نویسند.', rule: 'هدف، دوسوم میانگین همهٔ عددهاست. هر واحد فاصله ۴ امتیاز کم می‌کند، پس باید فکر بقیه را بخوانید.',
    gen: () => ({ ask: 'عدد شما چند است؟' }), clean: (q, x) => isNum(x) && x >= 0 && x <= 100 ? x : null,
    score(q, mv) { const v = mv.filter(x => x != null); if (!v.length) return mv.map(() => 0); const t = mean(v) * 2 / 3; return mv.map(x => x == null ? 0 : Math.round(Math.max(0, 100 - 4 * Math.abs(x - t)))); },
    bot: (q, r, s) => round(clamp(50 * (2 / 3) ** (r() * 2 + 2 * s) + gauss(r) * 8 * (1 - s), 0, 100), 0), fmt: (q, x) => fa(x, 1), answer: (q, mv) => { const v = mv.filter(x => x != null); return v.length ? `میانگین ${fa(mean(v), 1)} و دوسوم آن ${fa(mean(v) * 2 / 3, 1)} شد. اگر همه کاملاً منطقی فکر کنند، جواب به صفر می‌رسد.` : 'کسی عددی ننوشت.'; } },

  { id: 'bag', name: 'کولهٔ پیک', secs: 50, scene: 'آرش فقط یک بار می‌رود و کوله‌اش جای همهٔ بسته‌ها را ندارد.', rule: 'باارزش‌ترین ترکیبی را بردارید که از ظرفیت سنگین‌تر نشود. کولهٔ پاره صفر امتیاز دارد.',
    gen(r) { const it = Array.from({ length: 8 }, () => { const w = int(r, 2, 9); return [w, w * 2 + int(r, -1, 7)]; }), cap = Math.round(sum(it.map(x => x[0])) * .45); let opt = 0, best = []; for (let b = 0; b < 256; b++) { const s = it.flatMap((_, i) => b >> i & 1 ? [i] : []), w = sum(s.map(i => it[i][0])), v = sum(s.map(i => it[i][1])); if (w <= cap && v > opt) { opt = v; best = s; } } return { ask: `ظرفیت کوله ${fa(cap)} کیلو است.`, it, cap, opt, best }; },
    clean: (q, x) => picks(x, 8), score: each((q, x) => { const w = sum(x.map(i => q.it[i][0])), v = sum(x.map(i => q.it[i][1])); return w > q.cap ? 0 : v === q.opt ? 110 : 100 * (v / q.opt) ** 3; }),
    bot(q, r, s) { if (r() < s * .6) return q.best; const o = q.it.map((x, i) => [i, x[1] / x[0] + gauss(r) * 1.3 * (1 - s)]).sort((a, b) => b[1] - a[1]); let w = 0; return o.flatMap(([i]) => w + q.it[i][0] <= q.cap ? (w += q.it[i][0], [i]) : []); },
    fmt: (q, x) => `وزن ${fa(sum(x.map(i => q.it[i][0])))}، ارزش ${fa(sum(x.map(i => q.it[i][1])))}`, answer: q => `بیشترین ارزش ${fa(q.opt)} با بسته‌های ${list(q.best.map(i => i + 1))}` },

  { id: 'order', name: 'صف نامرتب', secs: 45, scene: 'شش عبارت جلوی شهرداری صف کشیده‌اند و هیچ‌کدام جای خودش نیست.', rule: 'از کوچک به بزرگ انتخابشان کنید. هر جفت جابه‌جا امتیاز کم می‌کند و صف کامل ۲۰ امتیاز اضافه دارد.',
    gen(r) { let e, v; do { const a = int(r, 2, 9), b = int(r, 11, 60); e = shuffle(r, [`√${b}`, `${int(r, 5, 40)}/${int(r, 3, 9)}`, `${int(r, 2, 9) * 5}% * ${int(r, 2, 12) * 10}`, `2^${int(r, 0, 4)}`, `${round(a + r(), 1)}`, `${a}! ÷ ${a - 1}! + ${int(r, 1, 5)}`, `${int(r, 2, 5)}^2 - ${int(r, 1, 9)}`]).slice(0, 6); v = e.map(evaluate); } while ([...v].sort((x, y) => x - y).some((x, i, s) => i && x - s[i - 1] < .15)); return { ask: 'کوچک‌ترین را اول بزنید.', e, v, right: v.map((_, i) => i).sort((x, y) => v[x] - v[y]) }; },
    clean: (q, x) => picks(x, 6), score: each((q, x) => { let ok = 0; for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) ok += q.v[x[i]] < q.v[x[j]]; return ok * 100 / 15 - (x.length === 6 ? (15 - ok) * 100 / 15 : 0) + (ok === 15 ? 20 : 0); }),
    bot: (q, r, s) => q.v.map((x, i) => [i, x + gauss(r) * 3.2 * (1.05 - s)]).sort((a, b) => a[1] - b[1]).map(x => x[0]), fmt: (q, x) => { let bad = 0; x.forEach((a, i) => x.slice(i + 1).forEach(b => bad += q.v[a] > q.v[b])); return x.length < 6 ? `${fa(x.length)} از ۶ انتخاب` : bad ? `${fa(bad)} جفت جابه‌جا` : 'صف کامل'; }, answer: q => q.right.map(i => `${m(q.e[i])} (${fa(q.v[i], 2)})`).join('، ') },

  { id: 'slots', name: 'سه اهرم', secs: 45, scene: 'سه دستگاه با شانس‌های پنهان. یکی از بقیه دست‌ودل‌بازتر است، ولی کدام؟', rule: '۱۵ بار اهرم بکشید. هر برد ۱۰ امتیاز دارد. هم باید بگردید و هم به‌موقع بچسبید.',
    gen: r => ({ ask: 'اهرم‌ها را امتحان کنید و بهترین را پیدا کنید.', p: shuffle(r, [.2, .45, .75]), seed: int(r, 1, 1e8) }), clean: (q, x) => typeof x === 'string' && /^[012]{0,15}$/.test(x) ? x : null,
    score: each((q, s) => 10 * slotRun(q, s)), bot(q, r, s) { const n = [0, 0, 0], w = [0, 0, 0]; let out = ''; for (let i = 0; i < 15; i++) { const a = i < 3 ? i : r() < .6 - .5 * s ? int(r, 0, 2) : [0, 1, 2].reduce((b, k) => w[k] / n[k] > w[b] / n[b] ? k : b, 0); w[a] += slotHit(q, a, n[a]++); out += a; } return out; },
    fmt: (q, s) => `${fa(slotRun(q, s))} برد از ${fa(s.length)}`, answer: q => 'شانس اهرم‌ها: ' + list(q.p.map(x => x * 100)) + ' درصد' },

  { id: 'dash', name: 'دوی محاسبه', secs: 45, scene: 'خط شروع، ۴۵ ثانیه، بدون ماشین‌حساب. هر پاسخ درست یک طبقه جلو می‌روید.', rule: 'هر پاسخ درست ۸ امتیاز دارد و هر پاسخ غلط ۴ امتیاز کم می‌کند.',
    gen: r => ({ ask: 'تا می‌توانید جواب بدهید.', seed: int(r, 1, 1e8) }), clean: (q, x) => Array.isArray(x) && x.length <= 40 && x.every(n => isNum(n) && Math.abs(n) < 1e5) ? x : null,
    score: each((q, x) => sum(x.map((a, k) => Math.abs(a - dashQ(q, k)[1]) < .001 ? 8 : -4))), bot: (q, r, s) => Array.from({ length: Math.round(5 + 8 * s + r() * 3) }, (_, k) => dashQ(q, k)[1] + (r() < .25 * (1 - s) ? 1 : 0)),
    fmt: (q, x) => `${fa(x.filter((a, k) => Math.abs(a - dashQ(q, k)[1]) < .001).length)} درست از ${fa(x.length)}`, answer: () => '' },

  { id: 'split', name: 'ترازوی شهر', secs: 50, scene: 'هشت وزنه و یک ترازوی دوکفه. اگر دو کفه برابر نشوند، پل متحرک باز نمی‌شود.', rule: 'وزنه‌ها را طوری دو گروه کنید که مجموعشان برابر شود. تقسیم دقیق همیشه وجود دارد.',
    gen(r) { let a, b; do { a = Array.from({ length: 4 }, () => int(r, 4, 30)); b = Array.from({ length: 3 }, () => int(r, 4, 30)); b.push(sum(a) - sum(b)); } while (b[3] < 4 || b[3] > 34); const w = shuffle(r, [0, 1, 2, 3, 4, 5, 6, 7]), v = [...a, ...b]; return { ask: 'وزنه‌های کفهٔ نارنجی را انتخاب کنید. بقیه در کفهٔ آبی می‌مانند.', w: w.map(i => v[i]), sol: w.flatMap((i, k) => i < 4 ? [k] : []) }; },
    clean: (q, x) => picks(x, 8), score: each((q, x) => { const d = Math.abs(sum(q.w) - 2 * sum(x.map(i => q.w[i]))); return d ? 85 - 5 * d : 110; }),
    bot(q, r, s) { if (r() < s * .65) return q.sol; let best = [0], bd = 1e9; for (let i = 0; i < 3 + 12 * s; i++) { const x = q.w.flatMap((_, k) => r() < .5 ? [k] : []), d = Math.abs(sum(q.w) - 2 * sum(x.map(k => q.w[k]))); if (d < bd) { bd = d; best = x; } } return best; },
    fmt: (q, x) => { const a = sum(x.map(i => q.w[i])); return `${fa(a)} در برابر ${fa(sum(q.w) - a)}`; }, answer: q => `یک تقسیم درست: ${list(q.sol.map(i => q.w[i]))}` },

  { id: 'lock', name: 'گاوصندوق', secs: 75, scene: 'رمز گاوصندوق سه رقم متفاوت از ۱ تا ۶ است و بعد از هفت حدس قفل می‌شود.', rule: 'بعد از هر حدس می‌فهمید چند رقم سر جای درست است و چند رقم درست ولی جابه‌جاست. حدس کمتر، امتیاز بیشتر.',
    gen: r => ({ ask: 'رمز را پیدا کنید.', code: pick(r, LOCKS) }), clean: (q, x) => Array.isArray(x) && x.length <= 7 && x.every(g => LOCKS.includes(g)) ? x : null,
    score: each((q, x) => { const k = x.indexOf(q.code); return k >= 0 ? [120, 115, 105, 95, 80, 65, 50][k] : x.length ? 10 * Math.max(...x.map(g => lockHint(q.code, g)[0])) : 0; }),
    bot(q, r, s) { let left = [...LOCKS]; const out = []; while (out.length < 7) { const g = pick(r, r() < .25 + .75 * s ? left : LOCKS); out.push(g); if (g === q.code) break; const h = lockHint(q.code, g).join(); left = left.filter(c => lockHint(c, g).join() === h); } return out; },
    fmt: (q, x) => x.includes(q.code) ? `${fa(x.length)} حدس` : `باز نشد (${fa(x.length)} حدس)`, answer: q => `رمز: ${fa(+q.code)}` },
];
export { LOCKS };
