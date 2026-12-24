// Puzzle generators. Pure functions with no DOM and no Three.js, so they can be tested in Node.
// Each round returns { story, ask, kind, ans, tol, hint, sol, ex }; `ex` describes the 3D exhibit.

import { latin, fa, m, rng, int, pick, shuffle, round, sum, mean, median, variance, comb, fitLine, sse, evaluate } from './tools.js';
import { more } from './chapters.js';
export { latin, fa, m, rng, mean, median, variance, comb, fitLine, sse, evaluate };

const AREAS = ['باغ', 'بندر', 'بازار', 'ایستگاه', 'دبیرستان', 'کارگاه', 'کتابخانه'];
const list = a => a.map(x => fa(x)).join('، ');

const avg = [
  r => {
    let v; do { v = Array.from({ length: 6 }, () => int(r, 3, 18)); } while (sum(v) % 6 || Math.max(...v) - Math.min(...v) < 7);
    return { story: 'هر برج مصرف برق یک محله است و هر طبقه یک مگاوات‌ساعت. می‌خواهیم برق را طوری پخش کنیم که سهم همه برابر شود.', ask: 'به هر محله چند مگاوات‌ساعت می‌رسد؟', kind: 'num', ans: sum(v) / 6, tol: .01, slider: [0, 20, .5], ex: { type: 'cols', vals: v, labels: AREAS },
      hint: 'همهٔ طبقه‌ها را روی هم بریزید و بین ۶ محله تقسیم کنید.', sol: `مجموع: ${m(v.join(' + ') + ' = ' + sum(v))}<br>میانگین: ${m(sum(v) + ' ÷ 6 = ' + sum(v) / 6)}` };
  },
  r => {
    const v = shuffle(r, [int(r, 2, 4), int(r, 4, 6), int(r, 6, 7), int(r, 7, 8), int(r, 9, 10), int(r, 10, 11), int(r, 24, 30)]), s = [...v].sort((a, b) => a - b);
    return { story: 'اجارهٔ هفت خانه (میلیون تومان) ثبت شده و یکی از آن‌ها خیلی گران است. میانگین فریب می‌خورد، ولی میانه نه.', ask: 'میانهٔ اجاره‌ها چند است؟', kind: 'num', ans: median(v), tol: .01, slider: [0, 30, .5], ex: { type: 'cols', vals: v },
      hint: 'اجاره‌ها را از کم به زیاد بچینید و خانهٔ وسط را پیدا کنید.', sol: `به ترتیب: ${list(s)}<br>عدد چهارم وسط است: ${fa(s[3])}<br>میانگین ${fa(mean(v), 2)} می‌شود، چون خانهٔ گران آن را بالا کشیده است.` };
  },
  r => {
    let v, avg, x; do { v = Array.from({ length: 4 }, () => int(r, 5, 15)); avg = int(r, 8, 13); x = avg * 5 - sum(v); } while (x < 3 || x > 20 || x === avg);
    return { story: `پنج کارگر روی هم میانگین ${fa(avg)} دیوار ساخته‌اند. دفترِ کارگر پنجم گم شده است.`, ask: 'کارگر پنجم چند دیوار ساخته؟', kind: 'num', ans: x, tol: .01, slider: [0, 20, 1], ghost: true, ex: { type: 'cols', vals: [...v, null], max: 20 },
      hint: 'از میانگین به مجموع برگردید: میانگین ضرب در تعداد.', sol: `مجموع پنج نفر: ${m(`${avg} * 5 = ${avg * 5}`)}<br>مجموع چهار نفر: ${m(sum(v))}<br>نفر پنجم: ${m(`${avg * 5} - ${sum(v)} = ${x}`)}` };
  },
];

const spread = [
  r => {
    const d = pick(r, [[-3, -3, 3, 3], [-7, -1, 1, 7], [-4, -2, 0, 2, 4], [-3, -1, -1, -1, 0, 0, 2, 4], [-5, -5, 5, 5], [-6, -3, 0, 3, 6]]), c = int(r, 9, 12), v = shuffle(r, d.map(x => x + c)), q = sum(d.map(x => x * x));
    return { story: 'تأخیر اتوبوس‌ها (دقیقه) ثبت شده است. صفحهٔ شیشه‌ای روی میانگین ایستاده؛ فاصلهٔ هر برج از آن، انحراف آن اتوبوس است.', ask: 'انحراف معیار جامعه چند دقیقه است؟ (تا دو رقم اعشار)', kind: 'num', ans: Math.sqrt(q / d.length), tol: .02, ex: { type: 'cols', vals: v, plane: c },
      hint: `میانگین ${fa(c)} است. مجذور فاصله‌ها را میانگین بگیرید و جذر کنید. همین‌جا می‌توانید بنویسید √(…).`, sol: `مجذور انحراف‌ها: ${m(v.map(x => (x - c) ** 2).join(' + ') + ' = ' + q)}<br>واریانس: ${m(`${q} ÷ ${d.length} = ${round(q / d.length)}`)}<br>انحراف معیار: ${m(`√${round(q / d.length)} = ${round(Math.sqrt(q / d.length))}`)}` };
  },
  r => {
    const big = r() < .5, c = int(r, 9, 11), A = [-1, 0, 1, 0].map(x => x + c), B = [-6, 5, -4, 5].map(x => x + c), v = big ? [...B, ...A] : [...A, ...B];
    return { story: 'دو خط تولید، قطعه‌هایی با میانگین یکسان می‌سازند: چهار برج سمت چپ خط آبی و چهار برج سمت راست خط نارنجی است.', ask: 'کدام خط تولید یکنواخت‌تر کار می‌کند؟', kind: 'pick', opts: ['خط آبی', 'خط نارنجی', 'هر دو یکسان‌اند'], ans: big ? 1 : 0, ex: { type: 'cols', vals: v, split: 4, plane: c },
      hint: 'میانگین‌ها برابرند. ببینید کدام گروه به صفحهٔ شیشه‌ای نزدیک‌تر مانده است.', sol: `انحراف معیار خط آبی ${fa(Math.sqrt(variance(v.slice(0, 4))), 2)} و خط نارنجی ${fa(Math.sqrt(variance(v.slice(4))), 2)} است. عدد کوچک‌تر یعنی تولید یکنواخت‌تر.` };
  },
  r => {
    const s = int(r, 2, 6), k = int(r, 2, 4), b = int(r, 5, 20), v = [8 - s, 8 - s, 8 + s, 8 + s];
    return { story: `انحراف معیار دستمزدها ${fa(s)} واحد است. شهردار همهٔ دستمزدها را ${fa(k)} برابر می‌کند و سپس ${fa(b)} واحد پاداش ثابت می‌دهد.`, ask: 'انحراف معیار جدید چند است؟', kind: 'num', ans: s * k, tol: .01, ex: { type: 'cols', vals: v, plane: 8 },
      hint: 'جابه‌جایی همهٔ برج‌ها با هم، فاصله‌شان از یکدیگر را عوض نمی‌کند.', sol: `جمع با عدد ثابت پراکندگی را تغییر نمی‌دهد و ضرب، آن را به همان نسبت بزرگ می‌کند: ${m(`${s} * ${k} = ${s * k}`)}` };
  },
];

const ways = s => 6 - Math.abs(7 - s);
const chance = [
  r => {
    const ge = r() < .6, k = ge ? int(r, 8, 11) : int(r, 4, 10), ok = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter(s => ge ? s >= k : s === k), n = sum(ok.map(ways));
    return { story: 'دو تاس بزرگ میدان را بریزید. هر برج، تعداد دفعاتی را نشان می‌دهد که یک مجموع آمده است.', ask: ge ? `احتمال اینکه مجموع دو تاس ${fa(k)} یا بیشتر شود چقدر است؟` : `احتمال اینکه مجموع دو تاس دقیقاً ${fa(k)} شود چقدر است؟`, note: 'کسر هم قبول است، مثل ۵/۳۶', kind: 'num', ans: n / 36, tol: .004, ex: { type: 'dice', ok },
      hint: 'دو تاس ۳۶ حالت هم‌شانس دارند. حالت‌های دلخواه را بشمارید.', sol: `${ok.map(s => `مجموع ${fa(s)}: ${fa(ways(s))} حالت`).join('، ')}<br>احتمال: ${m(`${n} / 36 = ${round(n / 36, 3)}`)}` };
  },
  r => {
    const a = int(r, 3, 6), b = int(r, 2, 5), n = a + b;
    return { story: `در این مخزن ${fa(a)} گوی نارنجی و ${fa(b)} گوی آبی هست. دو گوی پشت سر هم و بدون جایگذاری برمی‌داریم.`, ask: 'احتمال اینکه هر دو نارنجی باشند چقدر است؟', note: 'کسر هم قبول است، مثل ۲/۷', kind: 'num', ans: a * (a - 1) / n / (n - 1), tol: .004, ex: { type: 'balls', n, k: a },
      hint: 'بعد از برداشتن گوی اول، هم گوی‌های نارنجی یکی کم می‌شوند و هم کل گوی‌ها.', sol: `${m(`${a}/${n} * ${a - 1}/${n - 1} = ${a * (a - 1)}/${n * (n - 1)} = ${round(a * (a - 1) / n / (n - 1), 3)}`)}` };
  },
  r => {
    const n = int(r, 2, 4), p = 1 - (5 / 6) ** n;
    return { story: `یک تاس سالم را ${fa(n)} بار می‌ریزیم.`, ask: 'احتمال اینکه دست‌کم یک بار شش بیاید چقدر است؟ (تا دو رقم اعشار)', kind: 'num', ans: p, tol: .006, ex: { type: 'dice', ok: [], n },
      hint: 'احتمال اینکه اصلاً شش نیاید ساده‌تر است. آن را از ۱ کم کنید.', sol: `هیچ ششی نیاید: ${m(`(5/6)^${n} = ${round((5 / 6) ** n, 3)}`)}<br>دست‌کم یک شش: ${m(`1 - ${round((5 / 6) ** n, 3)} = ${round(p, 3)}`)}` };
  },
];

const inside = { 1: 68, 2: 95, 3: 99.7 };
const normal = [
  r => {
    const k = int(r, 1, 2), mu = int(r, 16, 18) * 10, s = int(r, 5, 9);
    return { story: `قد ساکنان شهر توزیع نرمال دارد: میانگین ${fa(mu)} و انحراف معیار ${fa(s)} سانتی‌متر. تپه، همان توزیع است.`, ask: `تقریباً چند درصد مردم قدی بین ${fa(mu - k * s)} و ${fa(mu + k * s)} دارند؟`, kind: 'num', unit: 'درصد', ans: inside[k], tol: .6, ex: { type: 'bell', mu, s, lo: -k, hi: k },
      hint: 'ببینید این بازه چند انحراف معیار از میانگین فاصله دارد و قاعدهٔ ۶۸، ۹۵، ۹۹٫۷ را به کار ببرید.', sol: `بازه برابر ${m(`μ ± ${k}σ`)} است، پس حدود ${fa(inside[k])} درصد مردم در آن هستند.` };
  },
  r => {
    const mu = int(r, 10, 14), s = pick(r, [2, 4, 5]), z = pick(r, [-1.5, 1.5, 2.5, .5, -2]), x = mu + z * s;
    return { story: `دمای بندر به طور میانگین ${fa(mu)} درجه با انحراف معیار ${fa(s)} است. امروز دما ${fa(x)} درجه شد.`, ask: 'نمرهٔ استاندارد (z) امروز چند است؟', kind: 'num', ans: z, tol: .01, ex: { type: 'bell', mu, s, lo: z - .08, hi: z + .08 },
      hint: 'z می‌گوید مقدار، چند انحراف معیار از میانگین دور است. زیر میانگین، منفی می‌شود.', sol: m(`z = (${x} - ${mu}) ÷ ${s} = ${z}`).replace('−−', '+') };
  },
  r => {
    const k = int(r, 1, 2), up = r() < .5, mu = int(r, 50, 70), s = int(r, 6, 10), p = (100 - inside[k]) / 2;
    return { story: `نمره‌های آزمون شهر نرمال است: میانگین ${fa(mu)} و انحراف معیار ${fa(s)}.`, ask: `تقریباً چند درصد شرکت‌کننده‌ها نمره‌ای ${up ? 'بالاتر' : 'پایین‌تر'} از ${fa(up ? mu + k * s : mu - k * s)} گرفته‌اند؟`, kind: 'num', unit: 'درصد', ans: p, tol: .3, ex: { type: 'bell', mu, s, lo: up ? k : -9, hi: up ? 9 : -k },
      hint: 'تپه متقارن است. هرچه بیرون بازهٔ وسط می‌ماند، بین دو دامنه نصف می‌شود.', sol: `بیرون بازه: ${m(`100 - ${inside[k]} = ${100 - inside[k]}`)} درصد<br>یک دامنه: ${m(`${100 - inside[k]} ÷ 2 = ${p}`)} درصد` };
  },
];

function cloud(r, slope, a, noise, n = 9) {
  return Array.from({ length: n }, (_, i) => { const x = i + 1; return [x, Math.max(.4, Math.min(13.6, round(a + slope * x + (r() - .5) * noise, 1)))]; });
}
const regress = [
  r => {
    const up = r() < .6, pts = cloud(r, up ? .5 + r() * .6 : -.5 - r() * .5, up ? 2 + r() * 2 : 9 + r() * 2.5, 3), f = fitLine(pts), best = sse(pts, f.b, f.a);
    return { story: 'هر گوی یک ایستگاه است. شیب و ارتفاع ریل را طوری تنظیم کنید که مجموع مجذور فاصله‌ها تا جای ممکن کم شود.', ask: 'ریل را روی بهترین خط بنشانید.', kind: 'fit', best, ex: { type: 'scatter', pts, line: [0, 7] },
      hint: `خط بهینه همیشه از نقطهٔ میانگین می‌گذرد. اینجا یعنی وقتی x برابر ${fa(5)} است، ارتفاع خط ${fa(mean(pts.map(p => p[1])), 1)} باشد.`, sol: `بهترین شیب ${fa(f.b, 2)} و عرض از مبدأ ${fa(f.a, 2)} است و کمترین خطا ${fa(best, 2)}.` };
  },
  r => {
    const b = pick(r, [.5, .8, 1, 1.2]), a = int(r, 1, 3), x = int(r, 6, 9), y = round(a + b * x, 1), pts = cloud(r, b, a, 1.6, 7);
    return { story: `مهندس‌ها رابطهٔ جمعیت (x) و شمار قطارها (y) را پیدا کرده‌اند: ${m(`y = ${a} + ${b}x`)}`, ask: `برای جمعیت ${fa(x)} چند قطار پیش‌بینی می‌شود؟`, kind: 'num', ans: y, tol: .05, ex: { type: 'scatter', pts, line: [b, a], fixed: true },
      hint: 'به جای x عدد بگذارید. اول ضرب، بعد جمع.', sol: m(`y = ${a} + ${b} * ${x} = ${y}`) };
  },
  r => {
    const ans = int(r, 0, 2); let pts, R;
    // Redraw until the cloud is clearly one of the three options; a shuffled one can line up by chance.
    do {
      pts = ans === 2 ? shuffle(r, [2, 11, 5, 9, 3, 12, 7, 4, 10]).map((y, i) => [i + 1, y]) : cloud(r, ans ? -1.1 : 1.1, ans ? 12 : 1.5, 1.2);
      const x = pts.map(p => p[0]), y = pts.map(p => p[1]);
      R = sum(pts.map(p => (p[0] - mean(x)) * (p[1] - mean(y)))) / x.length / Math.sqrt(variance(x) * variance(y));
    } while (Math.abs(R - [.95, -.95, 0][ans]) > .2);
    return { story: 'ضریب همبستگی (r) می‌گوید ایستگاه‌ها چقدر به یک خط راست نزدیک‌اند و آن خط بالا می‌رود یا پایین.', ask: 'کدام مقدار به همبستگی این نقطه‌ها نزدیک‌تر است؟', kind: 'pick', opts: ['r = ۰٫۹۵', 'r = −۰٫۹۵', 'r = ۰'], ltr: true, ans, ex: { type: 'scatter', pts },
      hint: 'به جهت حرکت نقطه‌ها از چپ به راست نگاه کنید.', sol: `همبستگی واقعی این نقطه‌ها ${fa(R, 2)} است.` };
  },
];

const count = [
  r => {
    const a = int(r, 2, 4), b = int(r, 3, 5);
    return { story: `پیک شهر از گوشهٔ پایین-چپ به گوشهٔ بالا-راست می‌رود. باید ${fa(b)} خیابان به راست و ${fa(a)} خیابان به بالا برود و هیچ‌وقت برنمی‌گردد.`, ask: 'چند مسیر متفاوت وجود دارد؟', kind: 'num', ans: comb(a + b, a), tol: .01, ex: { type: 'grid', a, b },
      hint: `هر مسیر ${fa(a + b)} قدم دارد. فقط باید انتخاب کنید کدام قدم‌ها رو به بالا باشند. علامت ! در کادر پاسخ کار می‌کند.`, sol: m(`${a + b}! ÷ (${a}! * ${b}!) = ${comb(a + b, a)}`) };
  },
  r => {
    const n = int(r, 6, 9), k = int(r, 2, 4);
    return { story: `شورای شهر ${fa(n)} نامزد دارد و باید ${fa(k)} نفر انتخاب شوند. ترتیب انتخاب مهم نیست.`, ask: 'چند شورای متفاوت می‌توان ساخت؟', kind: 'num', ans: comb(n, k), tol: .01, ex: { type: 'balls', n, k },
      hint: 'ترکیب است، نه ترتیب. حالت‌های مرتب را بر k! تقسیم کنید.', sol: m(`${n}! ÷ (${k}! * ${n - k}!) = ${comb(n, k)}`) };
  },
  r => {
    const n = int(r, 5, 9), k = int(r, 3, 4); let p = 1; for (let i = 0; i < k; i++) p *= n - i;
    return { story: `رمز درِ شهرداری ${fa(k)} رقم دارد. رقم‌ها از ۱ تا ${fa(n)} هستند و هیچ رقمی تکرار نمی‌شود.`, ask: 'چند رمز متفاوت ممکن است؟', kind: 'num', ans: p, tol: .01, ex: { type: 'cols', vals: Array.from({ length: k }, (_, i) => n - i) },
      hint: 'هر برج، تعداد انتخاب‌های باقی‌مانده برای یک رقم است.', sol: m(Array.from({ length: k }, (_, i) => n - i).join(' * ') + ' = ' + p) };
  },
];

const calc = [
  r => {
    const t = int(r, 0, 2), v = [int(r, 1, 3), int(r, 2, 4)], k = int(r, 2, 3), a = int(r, 1, 3), d = int(r, 3, 6);
    const s = t === 0 ? Array.from({ length: 6 }, (_, i) => a + d * i) : t === 1 ? Array.from({ length: 5 }, (_, i) => a * k ** i) : (() => { const f = [...v]; while (f.length < 7) f.push(f.at(-1) + f.at(-2)); return f; })();
    const ans = s.pop();
    return { story: 'این پلکان با یک قانون ساخته شده و برج آخرش هنوز ساخته نشده است.', ask: 'ارتفاع برج بعدی چند است؟', kind: 'num', ans, tol: .01, ghost: true, ex: { type: 'cols', vals: [...s, null], max: Math.max(ans, 8) * 1.1 },
      hint: ['اختلاف هر دو برج کنار هم را حساب کنید.', 'هر برج را بر برج قبلی تقسیم کنید.', 'هر برج را با دو برج قبلی‌اش مقایسه کنید.'][t], sol: [`هر برج ${fa(d)} طبقه بلندتر است: ${m(`${s.at(-1)} + ${d} = ${ans}`)}`, `هر برج ${fa(k)} برابر قبلی است: ${m(`${s.at(-1)} * ${k} = ${ans}`)}`, `هر برج جمع دو برج قبلی است: ${m(`${s.at(-2)} + ${s.at(-1)} = ${ans}`)}`][t] };
  },
  r => {
    const n = int(r, 4, 10) * 10;
    return { story: `در این پلکان، برج اول یک طبقه دارد، دومی دو طبقه و همین‌طور تا برج شمارهٔ ${fa(n)}. اینجا ده برج اول را می‌بینید.`, ask: `مجموع طبقه‌های هر ${fa(n)} برج چند است؟`, kind: 'num', ans: n * (n + 1) / 2, tol: .01, ex: { type: 'cols', vals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
      hint: 'برج اول و آخر را جفت کنید، بعد دومی و یکی مانده به آخر. مجموع هر جفت یکی است.', sol: m(`${n} * ${n + 1} ÷ 2 = ${n * (n + 1) / 2}`) };
  },
  r => {
    const p = int(r, 2, 9) * 100, q = pick(r, [10, 20, 50]), v = [p, p * (1 + q / 100), p * (1 + q / 100) ** 2].map(x => round(x));
    return { story: `شهر ${fa(p)} خانه دارد و هر سال ${fa(q)} درصد نسبت به سال قبل بزرگ‌تر می‌شود.`, ask: 'بعد از دو سال چند خانه دارد؟', kind: 'num', ans: v[2], tol: .5, ghost: true, ex: { type: 'cols', vals: [v[0], v[1], null], max: v[2] * 1.15 },
      hint: 'سال دوم روی عدد جدید رشد می‌کند، نه روی عدد اول.', sol: m(`${p} * ${1 + q / 100} * ${1 + q / 100} = ${v[2]}`) };
  },
];

// `block` is the plaza's place in the 10×10 street grid. Chapter order is the order of the story;
// saved progress is stored by position, so new chapters go at the end.
export const DISTRICTS = [
  { id: 'mean', name: 'میدان میانگین', topic: 'میانگین، میانه و چارک', block: [2, 8], rounds: [...avg, ...more.mean],
    tale: 'سارا مسئول شبکهٔ برق است. تا سهم هر محله را درست حساب نکند، کلید اصلی وصل نمی‌شود.',
    chapters: ['تقسیم برق', 'خانهٔ گران', 'دفتر گم‌شده', 'کارنامهٔ شاگرد برق‌کار', 'کنتور خراب', 'صف انشعاب', 'کنتورهای مشکوک', 'ادغام دو محله'] },
  { id: 'spread', name: 'محلهٔ پراکندگی', topic: 'واریانس و انحراف معیار', block: [6, 8], rounds: [...spread, ...more.spread],
    tale: 'بهرام رانندهٔ خط ۸ است. مسافرها از تأخیر شکایت ندارند، از پیش‌بینی‌ناپذیر بودنش شکایت دارند.',
    chapters: ['دفتر تأخیرها', 'دو خط تولید', 'پاداش شهردار', 'از واریانس تا دقیقه', 'فقط یک نمونه', 'کفترها و کامیون‌ها', 'اتوبوس تازه', 'ضمانت چبیشف'] },
  { id: 'chance', name: 'میدان تاس', topic: 'احتمال', block: [8, 5], rounds: [...chance, ...more.chance],
    tale: 'نیلوفر داور بازی‌های میدان است. هر بازی را اول حساب می‌کند، بعد اجازهٔ شروع می‌دهد.',
    chapters: ['دو تاس بزرگ', 'مخزن گوی‌ها', 'دست‌کم یک شش', 'غرفهٔ بخت‌آزمایی', 'باشگاه شهر', 'پرتاب‌های آزاد', 'قفل سمج', 'مدار پشتیبان'] },
  { id: 'normal', name: 'تپهٔ نرمال', topic: 'توزیع نرمال و نمرهٔ z', block: [4, 6], rounds: [...normal, ...more.normal],
    tale: 'خیاط‌خانهٔ شهر برای همه لباس می‌دوزد. مریم با تپهٔ نرمال می‌فهمد از هر اندازه چند دست لازم است.',
    chapters: ['قد شهروندان', 'هوای بندر', 'دو دامنهٔ تپه', 'سفارش ویژه', 'دو آزمون', 'سفارش لباس', 'یک برش از تپه', 'میانگین کارگاه‌ها'] },
  { id: 'fit', name: 'خط رگرسیون', topic: 'رگرسیون و همبستگی', block: [1, 5], rounds: [...regress, ...more.fit],
    tale: 'کاوه می‌خواهد خط مترو را از میان ایستگاه‌های پراکنده بگذراند، با کمترین فاصلهٔ ممکن.',
    chapters: ['کشیدن ریل', 'پیش‌بینی قطار', 'جهت ابر نقطه‌ها', 'شیب مسیر', 'خطای پیش‌بینی', 'سهم توضیح', 'عرض از مبدأ', 'بستنی و غرق‌شدگی'] },
  { id: 'count', name: 'محلهٔ شمارش', topic: 'ترکیبیات', block: [7, 2], rounds: [...count, ...more.count],
    tale: 'آرش پیک شهر است و همیشه می‌پرسد: چند راه دیگر هم بود؟',
    chapters: ['راه‌های پیک', 'شورای شهر', 'رمز شهرداری', 'تابلوی حروف', 'پل میان جزیره‌ها', 'میز گرد', 'پلاک‌های ویژه', 'گروه نجات'] },
  { id: 'calc', name: 'پلکان محاسبه', topic: 'دنباله، بخش‌پذیری و رشد', block: [2, 2], rounds: [...calc, ...more.calc],
    tale: 'پلکان قدیمی شهر با قانون عددها ساخته شده. استاد یحیی قانون هر پله را از شاگردش می‌پرسد.',
    chapters: ['برج نیمه‌کاره', 'صد پله', 'شهر در حال رشد', 'صندلی ردیف آخر', 'دانه‌های شطرنج', 'ساعت میدان', 'دو فانوس دریایی', 'جلبک استخر'] },
  { id: 'market', name: 'بازار درصد', topic: 'درصد، سود و تورم', block: [8, 8], rounds: more.market,
    tale: 'لیلا در بازار دکان دارد و هر تابلوی تخفیف را دو بار حساب می‌کند.',
    chapters: ['تخفیف روی تخفیف', 'قیمت پیش از مالیات', 'صندوق پس‌انداز', 'نقطهٔ سربه‌سر', 'تورم', 'بالا و پایین', 'چای مخلوط', 'جبران ضرر'] },
  { id: 'bayes', name: 'دادگاه بیز', topic: 'احتمال شرطی و قضیهٔ بیز', block: [6, 5], rounds: more.bayes,
    tale: 'قاضی فرهاد به شاهدها گوش می‌دهد، ولی حکم را از روی احتمال شرطی می‌نویسد.',
    chapters: ['پروندهٔ چتر', 'شاهد بی‌ربط', 'سه کارخانه', 'آزمایش مثبت', 'درهای بسته', 'سکهٔ دورو', 'زنگ خطر', 'مغالطهٔ دادستان'] },
  { id: 'sample', name: 'آزمایشگاه نمونه', topic: 'برآورد، فاصلهٔ اطمینان و آزمون فرض', block: [4, 1], rounds: more.sample,
    tale: 'دکتر شیرین نمی‌تواند همهٔ شهر را اندازه بگیرد. باید از چند نمونه، حرف درستی دربارهٔ همه بزند.',
    chapters: ['ماهی‌های دریاچه', 'خطای معیار', 'حاشیهٔ خطا', 'چند نفر بپرسیم؟', 'فاصلهٔ اطمینان', 'آمارهٔ آزمون', 'رأی نهایی', 'نظرسنجی کج'] },
  { id: 'arena', name: 'میدان نبرد', topic: '۱۴ بازی جدا، همه علیه همه', block: [4, 3], arena: true },
  { id: 'own', name: 'میدان شما', topic: 'سناریوهای کارگاه', block: [0, 7], own: true },
];

export const MEASURES = {
  mean: ['میانگین', mean], median: ['میانه', median], sum: ['مجموع', sum], range: ['دامنهٔ تغییرات', a => Math.max(...a) - Math.min(...a)],
  sd: ['انحراف معیار جامعه', a => Math.sqrt(variance(a))], sds: ['انحراف معیار نمونه', a => Math.sqrt(variance(a, true))], variance: ['واریانس جامعه', a => variance(a)],
};
const TIPS = {
  mean: 'مجموع را بر تعداد تقسیم کنید.', median: 'داده‌ها را مرتب کنید و وسط را بردارید. اگر تعداد زوج است، میانگین دو عدد وسط.', sum: 'همه را با هم جمع کنید.', range: 'بزرگ‌ترین منهای کوچک‌ترین.',
  sd: 'مجذور فاصله‌ها از میانگین، تقسیم بر n، سپس جذر.', sds: 'مجذور فاصله‌ها از میانگین، تقسیم بر n منهای یک، سپس جذر.', variance: 'میانگین مجذور فاصله‌ها از میانگین.',
};
export function parseData(text) {
  const parts = latin(text).replace(/٫/g, '.').split(/[\s,،؛;]+/).filter(Boolean), v = parts.map(Number);
  if (v.some(x => !Number.isFinite(x))) return { error: `«${parts[v.findIndex(x => !Number.isFinite(x))]}» عدد نیست. عددها را با فاصله یا ویرگول جدا کنید.` };
  if (v.length < 3 || v.length > 12) return { error: `بین ۳ تا ۱۲ عدد بنویسید. الان ${fa(v.length)} عدد نوشته‌اید.` };
  if (v.some(x => x < 0 || x > 1e6)) return { error: 'عددها باید بین صفر و یک میلیون باشند، چون به ارتفاع برج تبدیل می‌شوند.' };
  if (!v.some(x => x > 0)) return { error: 'دست‌کم یک عدد بزرگ‌تر از صفر لازم است.' };
  return { vals: v };
}
export function customRound(s) {
  const [name, f] = MEASURES[s.measure], ans = f(s.vals), top = Math.max(...s.vals);
  return { story: s.story, ask: `${name} این داده‌ها چند است؟ (تا دو رقم اعشار)`, kind: 'num', ans, tol: Math.max(.011, Math.abs(ans) * 1e-4), slider: ['mean', 'median'].includes(s.measure) ? [0, top, top / 100] : null, ex: { type: 'cols', vals: s.vals },
    hint: TIPS[s.measure], sol: `${TIPS[s.measure]}<br>پاسخ: ${fa(ans, 2)}` };
}

// Facts for the plaque card in free exploration.
export function numberFacts(n) {
  const div = []; for (let i = 1; i <= n; i++) if (n % i === 0) div.push(i);
  const f = []; let x = n; for (let p = 2; p * p <= x; p++) while (x % p === 0) { f.push(p); x /= p; } if (x > 1) f.push(x);
  const sq = Math.sqrt(n) % 1 === 0, tri = Math.sqrt(8 * n + 1) % 1 === 0, fib = [5 * n * n + 4, 5 * n * n - 4].some(q => Math.sqrt(q) % 1 === 0);
  return { n, div, factors: f, prime: div.length === 2, sq, tri, fib };
}
