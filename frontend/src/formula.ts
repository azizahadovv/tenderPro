/**
 * Katak formulalari (GSH'dagi kabi "=SUM(E2:E10)*2").
 * Formula serverda katak manzillari qator identifikatori bilan saqlanadi: {ustunKaliti|qatorId},
 * shunda saralash yoki filtr o'zgarsa ham o'sha yozuvga bog'liq qoladi.
 * eval/new Function ishlatilmaydi — formula boshqa xodimlar brauzerida ham hisoblanadi.
 */
export class FxError extends Error { code: string; constructor(code: string) { super(code); this.code = code; } }
export type FxCtx = { ref: (col: string, row: string) => any; range: (c1: string, r1: string, c2: string, r2: string) => any[] };

type Tok = { t: 'num' | 'str' | 'ref' | 'id' | 'op'; v: any };
type Node = any[];
const WORD = /^[A-Za-z_\u0400-\u04FF$][\w$.\u0400-\u04FF]*/;

function tokenize(s: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    const rest = s.slice(i);
    let m = /^(\d+(\.\d+)?|\.\d+)/.exec(rest);
    if (m) { out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if (ch === '"') {
      let j = i + 1, v = '';
      for (;;) { if (j >= s.length) throw new FxError('#ERROR!'); if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; }
      out.push({ t: 'str', v }); i = j + 1; continue;
    }
    if (ch === '{') {
      const j = s.indexOf('}', i); const body = j < 0 ? '' : s.slice(i + 1, j); const k = body.indexOf('|');
      if (j < 0 || k < 0) throw new FxError('#ERROR!');
      out.push({ t: 'ref', v: [body.slice(0, k), body.slice(k + 1)] }); i = j + 1; continue;
    }
    m = WORD.exec(rest);
    if (m) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    const two = rest.slice(0, 2);
    if (two === '<>' || two === '<=' || two === '>=') { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/^&(),;:=<>%'.includes(ch)) { out.push({ t: 'op', v: ch }); i++; continue; }
    throw new FxError('#ERROR!');
  }
  return out;
}

function parse(toks: Tok[]): Node {
  let p = 0;
  const isOp = (v: string) => toks[p]?.t === 'op' && toks[p].v === v;
  const eat = (v: string) => { if (!isOp(v)) throw new FxError('#ERROR!'); p++; };
  const bin = (next: () => Node, ops: string[]) => () => { let l = next(); while (toks[p]?.t === 'op' && ops.includes(toks[p].v)) { const o = toks[p++].v; l = ['bin', o, l, next()]; } return l; };
  function prim(): Node {
    const t = toks[p]; if (!t) throw new FxError('#ERROR!');
    if (t.t === 'num') { p++; return ['num', t.v]; }
    if (t.t === 'str') { p++; return ['str', t.v]; }
    if (t.t === 'ref') { p++; if (isOp(':') && toks[p + 1]?.t === 'ref') { const b = toks[p + 1].v; p += 2; return ['range', t.v, b]; } return ['ref', t.v]; }
    if (t.t === 'id') {
      p++; const name = String(t.v).toUpperCase();
      if (isOp('(')) {
        p++; const args: Node[] = [];
        if (!isOp(')')) for (;;) { args.push(cmp()); if (isOp(',') || isOp(';')) { p++; continue; } break; }
        eat(')'); return ['fn', name, args];
      }
      if (name === 'TRUE') return ['bool', true];
      if (name === 'FALSE') return ['bool', false];
      throw new FxError('#NAME?');
    }
    if (isOp('(')) { p++; const n = cmp(); eat(')'); return n; }
    throw new FxError('#ERROR!');
  }
  function post(): Node { let n = prim(); while (isOp('%')) { p++; n = ['pct', n]; } return n; }
  function un(): Node { if (isOp('-')) { p++; return ['neg', un()]; } if (isOp('+')) { p++; return un(); } return post(); }
  const pow = bin(un, ['^']);
  const mul = bin(pow, ['*', '/']);
  const add = bin(mul, ['+', '-']);
  const cat = bin(add, ['&']);
  const cmp: () => Node = bin(cat, ['=', '<>', '<', '>', '<=', '>=']);
  const n = cmp(); if (p < toks.length) throw new FxError('#ERROR!');
  return n;
}

export const parseNum = (s: string): number | null => { const t = s.replace(/[\s\u00a0]/g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const one = (v: any) => Array.isArray(v) ? v[0] : v;
const num = (v0: any): number => {
  const v = one(v0);
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = parseNum(String(v)); if (n === null) throw new FxError('#VALUE!');
  return n;
};
const str = (v0: any): string => { const v = one(v0); return v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v); };
const truthy = (v0: any): boolean => { const v = one(v0); if (typeof v === 'boolean') return v; if (typeof v === 'string') { const u = v.toUpperCase(); if (u === 'TRUE') return true; if (u === 'FALSE' || u === '') return false; } return num(v) !== 0; };
const flat = (args: any[]): any[] => args.flatMap(a => Array.isArray(a) ? a : [a]);
/** diapazondagi sonlar: matn va bo'sh kataklar hisobga olinmaydi, son ko'rinishidagi matn — olinadi */
const nums = (args: any[]): number[] => {
  const out: number[] = [];
  for (const v of flat(args)) { if (typeof v === 'number') out.push(v); else if (typeof v === 'string' && v !== '') { const n = parseNum(v); if (n !== null) out.push(n); } }
  return out;
};
const cmpVals = (a0: any, b0: any): number => {
  const a = one(a0), b = one(b0);
  const an = typeof a === 'number' ? a : typeof a === 'string' ? parseNum(a) : a === null || a === undefined ? null : Number(a);
  const bn = typeof b === 'number' ? b : typeof b === 'string' ? parseNum(b) : b === null || b === undefined ? null : Number(b);
  if (an !== null && bn !== null) return an - bn;
  if ((a === null || a === undefined || a === '') && bn !== null) return 0 - bn;
  if ((b === null || b === undefined || b === '') && an !== null) return an;
  return str(a).toLowerCase().localeCompare(str(b).toLowerCase(), 'ru');
};
const criteria = (c0: any): (v: any) => boolean => {
  const c = one(c0);
  if (typeof c !== 'string') return v => v !== null && v !== undefined && v !== '' && cmpVals(v, c) === 0;
  const m = /^(>=|<=|<>|>|<|=)?(.*)$/.exec(c)!; const op = m[1] || '='; const val = m[2];
  return v => {
    if (v === null || v === undefined || v === '') return op === '<>' ? val !== '' : val === '' && op === '=';
    if (parseNum(val) !== null && typeof v !== 'number' && (typeof v !== 'string' || parseNum(v) === null)) return op === '<>'; // son sharti matnga mos kelmaydi
    const d = cmpVals(v, val);
    return op === '=' ? d === 0 : op === '<>' ? d !== 0 : op === '>' ? d > 0 : op === '<' ? d < 0 : op === '>=' ? d >= 0 : d <= 0;
  };
};
const roundTo = (x: number, d: number, mode: 0 | 1 | -1) => { const k = Math.pow(10, d); const y = x * k; const r = mode === 0 ? Math.sign(y) * Math.round(Math.abs(y) + 1e-9) : mode === 1 ? Math.sign(y) * Math.ceil(Math.abs(y) - 1e-9) : Math.sign(y) * Math.floor(Math.abs(y) + 1e-9); return r / k; };

const FN: Record<string, (a: any[]) => any> = {
  SUM: a => nums(a).reduce((s, x) => s + x, 0),
  AVERAGE: a => { const n = nums(a); if (!n.length) throw new FxError('#DIV/0!'); return n.reduce((s, x) => s + x, 0) / n.length; },
  COUNT: a => nums(a).length,
  COUNTA: a => flat(a).filter(v => v !== null && v !== undefined && v !== '').length,
  MIN: a => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: a => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  ROUND: a => roundTo(num(a[0]), a.length > 1 ? num(a[1]) : 0, 0),
  ROUNDUP: a => roundTo(num(a[0]), a.length > 1 ? num(a[1]) : 0, 1),
  ROUNDDOWN: a => roundTo(num(a[0]), a.length > 1 ? num(a[1]) : 0, -1),
  ABS: a => Math.abs(num(a[0])), INT: a => Math.floor(num(a[0])),
  SQRT: a => { const x = num(a[0]); if (x < 0) throw new FxError('#NUM!'); return Math.sqrt(x); },
  MOD: a => { const d = num(a[1]); if (d === 0) throw new FxError('#DIV/0!'); const x = num(a[0]); return x - d * Math.floor(x / d); },
  POWER: a => Math.pow(num(a[0]), num(a[1])),
  AND: a => flat(a).every(truthy), OR: a => flat(a).some(truthy), NOT: a => !truthy(a[0]),
  CONCAT: a => flat(a).map(str).join(''), CONCATENATE: a => flat(a).map(str).join(''),
  LEN: a => str(a[0]).length, UPPER: a => str(a[0]).toUpperCase(), LOWER: a => str(a[0]).toLowerCase(), TRIM: a => str(a[0]).trim().replace(/\s+/g, ' '),
  COUNTIF: a => { const t = criteria(a[1]); return flat([a[0]]).filter(t).length; },
  SUMIF: a => {
    const t = criteria(a[1]); const r = flat([a[0]]); const s = a.length > 2 ? flat([a[2]]) : r; let sum = 0;
    r.forEach((v, i) => { if (t(v)) { const x = s[i]; const n = typeof x === 'number' ? x : typeof x === 'string' ? parseNum(x) : null; if (n !== null) sum += n; } });
    return sum;
  },
};
export const FUNCTIONS = [...Object.keys(FN), 'IF', 'IFERROR'].sort();

function ev(n: Node, ctx: FxCtx): any {
  switch (n[0]) {
    case 'num': case 'str': case 'bool': return n[1];
    case 'ref': return ctx.ref(n[1][0], n[1][1]);
    case 'range': return ctx.range(n[1][0], n[1][1], n[2][0], n[2][1]);
    case 'neg': return -num(ev(n[1], ctx));
    case 'pct': return num(ev(n[1], ctx)) / 100;
    case 'bin': {
      const a = ev(n[2], ctx), b = ev(n[3], ctx);
      switch (n[1]) {
        case '+': return num(a) + num(b);
        case '-': return num(a) - num(b);
        case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw new FxError('#DIV/0!'); return num(a) / d; }
        case '^': return Math.pow(num(a), num(b));
        case '&': return str(a) + str(b);
        case '=': return cmpVals(a, b) === 0;
        case '<>': return cmpVals(a, b) !== 0;
        case '<': return cmpVals(a, b) < 0;
        case '>': return cmpVals(a, b) > 0;
        case '<=': return cmpVals(a, b) <= 0;
        default: return cmpVals(a, b) >= 0;
      }
    }
    case 'fn': {
      const name: string = n[1]; const args: Node[] = n[2];
      if (name === 'IF') { if (args.length < 2) throw new FxError('#N/A'); return truthy(ev(args[0], ctx)) ? ev(args[1], ctx) : args.length > 2 ? ev(args[2], ctx) : false; }
      if (name === 'IFERROR') { if (!args.length) throw new FxError('#N/A'); try { const v = ev(args[0], ctx); if (typeof v === 'number' && !isFinite(v)) throw new FxError('#NUM!'); return v; } catch (e) { if (e instanceof FxError && e.code === '#CYCLE!') throw e; return args.length > 1 ? ev(args[1], ctx) : ''; } }
      const f = FN[name]; if (!f) throw new FxError('#NAME?');
      return f(args.map(a => ev(a, ctx)));
    }
  }
  throw new FxError('#ERROR!');
}

const cache = new Map<string, Node | FxError>();
function compile(stored: string): Node {
  let n = cache.get(stored);
  if (!n) {
    try { n = parse(tokenize(stored.replace(/^=/, ''))); } catch (e) { n = e instanceof FxError ? e : new FxError('#ERROR!'); }
    if (cache.size > 5000) cache.clear();
    cache.set(stored, n);
  }
  if (n instanceof FxError) throw n;
  return n;
}
/** sintaksisni tekshiradi; xato bo'lsa FxError tashlaydi */
export function checkFormula(stored: string) { compile(stored); }
/** formulani hisoblaydi; xato bo'lsa FxError tashlaydi */
export function evalFormula(stored: string, ctx: FxCtx): any {
  const v = one(ev(compile(stored), ctx));
  if (typeof v === 'number' && !isFinite(v)) throw new FxError('#NUM!');
  return v === undefined ? null : v;
}

/** matnni qo'shtirnoq ichidagi satrlarga tegmasdan qayta ishlash */
function outsideStrings(s: string, fn: (part: string) => string): string {
  let out = '', i = 0;
  while (i < s.length) {
    const q = s.indexOf('"', i);
    if (q < 0) { out += fn(s.slice(i)); break; }
    out += fn(s.slice(i, q));
    let j = q + 1;
    while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { j += 2; continue; } break; } j++; }
    out += s.slice(q, j + 1); i = j + 1;
  }
  return out;
}
/** foydalanuvchi yozgan "=D2*E2" ni saqlanadigan ko'rinishga o'tkazadi; resolve — (ustun indeksi, qator indeksi) -> kalitlar yoki null */
export function toStored(text: string, resolve: (col: number, row: number) => { col: string; row: string } | null): string {
  return outsideStrings(text, part => part.replace(/(\$?[A-Za-z]{1,2}\$?\d+)(?![\w$.(\u0400-\u04FF])/g, (m, _g, off: number) => {
    const prev = off > 0 ? part[off - 1] : '';
    if (prev && /[\w$.\u0400-\u04FF]/.test(prev)) return m; // boshqa so'zning ichida
    const mm = /^\$?([A-Za-z]{1,2})\$?(\d+)$/.exec(m)!;
    let c = 0; for (const ch of mm[1].toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
    const r = resolve(c - 1, Number(mm[2]) - 1);
    if (!r) throw new FxError('#REF!');
    return `{${r.col}|${r.row}}`;
  }));
}
/** saqlangan formulani "=D2*E2" ko'rinishida qaytaradi; locate — kalitlar -> "D2" yoki null */
export function toA1(stored: string, locate: (col: string, row: string) => string | null): string {
  return outsideStrings(stored, part => part.replace(/\{([^|}]*)\|([^}]*)\}/g, (_m, c: string, r: string) => locate(c, r) ?? '#REF!'));
}
/** formulada ishlatilgan katak manzillari */
export function formulaRefs(stored: string): [string, string][] {
  const out: [string, string][] = [];
  outsideStrings(stored, part => { part.replace(/\{([^|}]*)\|([^}]*)\}/g, (_m, c: string, r: string) => { out.push([c, r]); return ''; }); return part; });
  return out;
}
