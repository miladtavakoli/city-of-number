// Number formatting, statistics and the expression reader shared by every puzzle.

export const latin = s => String(s).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
export const fa = (n, d = 3) => Number(n).toLocaleString('fa-IR', { maximumFractionDigits: d, useGrouping: Math.abs(n) >= 10000 }).replace(/\u200e/g, '');
export const m = s => `<bdi dir="ltr" class="m">${String(s).replace(/\d+(\.\d+)?/g, x => fa(+x)).replace(/-/g, '−').replace(/\*/g, '×')}</bdi>`;

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
export const pick = (r, a) => a[Math.floor(r() * a.length)];
export const shuffle = (r, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = int(r, 0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const sum = a => a.reduce((x, y) => x + y, 0);
export const mean = a => sum(a) / a.length;
export const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
export const variance = (a, sample) => sum(a.map(x => (x - mean(a)) ** 2)) / (a.length - (sample ? 1 : 0));
export const fact = n => n < 2 ? 1 : n * fact(n - 1);
export const comb = (n, k) => Math.round(fact(n) / fact(k) / fact(n - k));
export const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
export function fitLine(p) {
  const mx = mean(p.map(q => q[0])), my = mean(p.map(q => q[1]));
  const b = sum(p.map(q => (q[0] - mx) * (q[1] - my))) / sum(p.map(q => (q[0] - mx) ** 2));
  return { b, a: my - b * mx };
}
export const sse = (p, b, a) => sum(p.map(q => (q[1] - b * q[0] - a) ** 2));

// Expression reader for the answer box: + - * / ^ ! √ % and parentheses, Persian or Latin digits.
export function evaluate(text) {
  // A comma groups thousands in 11,520 and marks decimals in 0,5.
  const s = latin(text).replace(/٬/g, '').replace(/(?<![\d.,،])[1-9]\d{0,2}(?:[,،]\d{3})+(?!\d)/g, x => x.replace(/[,،]/g, '')).replace(/[٫،,]/g, '.').replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/٪/g, '%').replace(/sqrt/gi, '√').replace(/\s+/g, '');
  if (!s) return NaN;
  let i = 0;
  const bad = () => { throw 0; };
  const add = () => { let v = mul(); while (s[i] === '+' || s[i] === '-') v = s[i++] === '+' ? v + mul() : v - mul(); return v; };
  const mul = () => { let v = un(); while (s[i] === '*' || s[i] === '/' || s[i] === '(' || s[i] === '√') { if (s[i] === '/') { i++; v /= un(); } else { if (s[i] === '*') i++; v *= un(); } } return v; };
  const un = () => { if (s[i] === '-') { i++; return -un(); } if (s[i] === '+') { i++; return un(); } return pow(); };
  const pow = () => { const v = post(); if (s[i] === '^') { i++; return v ** un(); } return v; };
  const post = () => { let v = atom(); for (;;) { if (s[i] === '!') { if (v < 0 || v > 170 || v % 1) bad(); i++; v = fact(v); } else if (s[i] === '%') { i++; v /= 100; } else return v; } };
  const atom = () => {
    if (s[i] === '√') { i++; return Math.sqrt(post()); }
    if (s[i] === '(') { i++; const v = add(); if (s[i++] !== ')') bad(); return v; }
    const t = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (!t) bad();
    i += t[0].length; return +t[0];
  };
  try { const v = add(); return i === s.length && Number.isFinite(v) ? v : NaN; } catch { return NaN; }
}
