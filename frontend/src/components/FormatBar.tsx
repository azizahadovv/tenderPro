import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Katak bezagi (GSH'dagi kabi):
 * b qalin, i kursiv, s ustiga chizilgan, u tagiga chizilgan, c matn rangi, bg fon rangi, a tekislash,
 * fz shrift o'lchami (pt), ff shrift turi, nf son formati, dec kasr xonalari, bt/br/bb/bl chegaralar,
 * w matnni o'rash, r matnni burish (45, -45, 90, -90 daraja yoki 'v' — harflar ustma-ust), m birlashtirilgan ustunlar soni va mk birlashtirilgan qatorlar identifikatorlari (chap yuqori katakda),
 * l havola, n izoh, fx formula
 */
export type CellFmt = {
  b?: 1; i?: 1; s?: 1; u?: 1; c?: string; bg?: string; a?: 'left' | 'center' | 'right';
  fz?: number; ff?: string; nf?: 'num' | 'pct' | 'cur'; dec?: number;
  bt?: 1; br?: 1; bb?: 1; bl?: 1; w?: 1; r?: number | 'v'; m?: number; mk?: string[]; l?: string; n?: string; fx?: string;
};
export type Stats = { sum: number; avg: number; count: number; min: number; max: number };

const TEXT_COLORS = ['#000000', '#434343', '#666666', '#999999', '#c5221f', '#e8710a', '#b06000', '#188038', '#12b5cb', '#1a73e8', '#3949ab', '#9334e6', '#e52592', '#ffffff'];
const FILL_COLORS = ['#ffffff', '#f3f3f3', '#f4cccc', '#fce5cd', '#fff2cc', '#d9ead3', '#d0e0e3', '#cfe2f3', '#d9d2e9', '#ead1dc', '#ea9999', '#f9cb9c', '#ffe599', '#b6d7a8', '#a2c4c9', '#9fc5e8', '#b4a7d6', '#d5a6bd', '#ff0000', '#ff9900', '#ffff00', '#00ff00', '#00ffff', '#4a86e8'];
export const ZOOMS = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2];
export const FONTS = ['Arial', 'Calibri', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Tahoma'];
export const DEFAULT_PT = 10;

type Props = {
  canEdit: boolean; fmt: CellFmt; hasSelection: boolean;
  onUndo: () => void; onRedo: () => void; onPrint: () => void;
  painter: boolean; onPainter: () => void;
  zoom: number; onZoom: (z: number) => void;
  onFmt: (patch: Partial<Record<keyof CellFmt, any>>) => void; onClear: () => void;
  onBorders: (mode: 'all' | 'outer' | 'none') => void; onMerge: () => void;
  onLink: () => void; onNote: () => void; onChart: () => void;
  /** saqlangan diagrammalar */
  charts?: { id: number; title: string }[]; onChartOpen?: (id: number) => void;
  /** erkin ustunlar: qo'shish; faol ustun erkin bo'lsa — nomini o'zgartirish va o'chirish */
  onColAdd?: () => void; onColRename?: () => void; onColDelete?: () => void;
  filterOn: boolean; onFilterClear: () => void;
  stats: Stats | null;
};

function useOutside(open: boolean, close: () => void) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return box;
}

function Palette({ colors, value, onPick, label, children }: { colors: string[]; value?: string; onPick: (c: string | null) => void; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useOutside(open, () => setOpen(false));
  return (
    <span className="fb-pal" ref={box}>
      <button type="button" className="fb-btn" title={label} aria-label={label} onClick={() => setOpen(o => !o)}>{children}<i className="fb-swatch" style={{ background: value || 'transparent' }} /></button>
      {open && <div className="fb-pop">
        <div className="fb-colors">{colors.map(c => <button type="button" key={c} title={c} style={{ background: c }} className={c === value ? 'on' : ''} onClick={() => { onPick(c); setOpen(false); }} />)}</div>
        <button type="button" className="fb-none" onClick={() => { onPick(null); setOpen(false); }}>Rangni olib tashlash</button>
      </div>}
    </span>
  );
}

function Drop({ label, disabled, icon, items, wide }: { label: string; disabled?: boolean; icon: ReactNode; items: { label: string; hint?: string; on?: boolean; run: () => void }[]; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useOutside(open, () => setOpen(false));
  return (
    <span className="fb-pal" ref={box}>
      <button type="button" className={'fb-btn' + (wide ? ' fb-wide' : '')} title={label} aria-label={label} aria-haspopup="menu" disabled={disabled} onClick={() => setOpen(o => !o)}>{icon}<span className="fb-caret">▾</span></button>
      {open && <div className="fb-pop fb-menu" role="menu">
        {items.map(it => <button type="button" role="menuitem" key={it.label} className={it.on ? 'on' : ''} onClick={() => { it.run(); setOpen(false); }}><span>{it.label}</span>{it.hint && <i>{it.hint}</i>}</button>)}
      </div>}
    </span>
  );
}

/** GSH asboblar panelidagi kabi to'ldirilgan (Material) belgi */
const Ico = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d={d} /></svg>
);
const I_BOLD = 'M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z';
const I_ITALIC = 'M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z';
const I_STRIKE = 'M10 19h4v-3h-4v3zM5 4v3h5v3h4V7h5V4H5zM3 14h18v-2H3v2z';
const I_UNDER = 'M12 17c3.31 0 6-2.69 6-6V3h-2.5v8c0 1.93-1.57 3.5-3.5 3.5S8.5 12.93 8.5 11V3H6v8c0 3.31 2.69 6 6 6zm-7 2v2h14v-2H5z';
const I_TEXT = 'M11 3L5.5 17h2.25l1.12-3h6.25l1.12 3h2.25L13 3h-2zm-1.38 9L12 5.67 14.38 12H9.62z';
const I_CHART = 'M9 17H7v-7h2v7zm4 0h-2V7h2v10zm4 0h-2v-4h2v4zm2 2H5V5h14v14zm0-16H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z';
const I_SIGMA = 'M18 4H6v2l6.5 6L6 18v2h12v-3h-7l5-5-5-5h7z';
const I_SEARCH = 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z';
const nfmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });

/** GSH'dagi yuqori asboblar paneli */
export default function FormatBar(p: Props) {
  const dis = !p.canEdit || !p.hasSelection;
  const f = p.fmt;
  const tog = (k: 'b' | 'i' | 's' | 'u' | 'w') => p.onFmt({ [k]: f[k] ? null : 1 });
  const al = (a: 'left' | 'center' | 'right') => p.onFmt({ a: f.a === a ? null : a });
  const pt = f.fz || DEFAULT_PT;
  const setPt = (v: number) => { const n = Math.max(6, Math.min(36, Math.round(v))); p.onFmt({ fz: n === DEFAULT_PT ? null : n }); };
  const dec = (d: number) => p.onFmt({ dec: Math.max(0, Math.min(8, (f.dec ?? (f.nf === 'cur' || f.nf === 'pct' ? 2 : 0)) + d)) });

  // buyruq qidiruvi (GSH'dagi «Menyu»)
  const [q, setQ] = useState('');
  const [qOpen, setQOpen] = useState(false);
  const qBox = useOutside(qOpen, () => setQOpen(false));
  const cmds: { label: string; run: () => void; need?: boolean }[] = [
    { label: 'Bekor qilish', run: p.onUndo }, { label: 'Qaytarish', run: p.onRedo }, { label: 'Chop etish', run: p.onPrint },
    { label: 'Bezakni nusxalash', run: p.onPainter, need: true }, { label: 'Qalin', run: () => tog('b'), need: true }, { label: 'Kursiv', run: () => tog('i'), need: true },
    { label: 'Ustiga chizish', run: () => tog('s'), need: true }, { label: 'Tagiga chizish', run: () => tog('u'), need: true },
    { label: 'Valyuta formati', run: () => p.onFmt({ nf: 'cur' }), need: true }, { label: 'Foiz formati', run: () => p.onFmt({ nf: 'pct' }), need: true },
    { label: 'Hamma chegaralar', run: () => p.onBorders('all'), need: true }, { label: 'Tashqi chegara', run: () => p.onBorders('outer'), need: true }, { label: 'Chegaralarni olib tashlash', run: () => p.onBorders('none'), need: true },
    { label: 'Kataklarni birlashtirish', run: p.onMerge, need: true }, { label: "Matnni o'rash", run: () => tog('w'), need: true }, { label: 'Matnni yuqoriga burish', run: () => p.onFmt({ r: 90 }), need: true }, { label: 'Matn burilishini olib tashlash', run: () => p.onFmt({ r: null }), need: true },
    { label: 'Chapga tekislash', run: () => al('left'), need: true }, { label: "O'rtaga tekislash", run: () => al('center'), need: true }, { label: "O'ngga tekislash", run: () => al('right'), need: true },
    { label: "Havola qo'yish", run: p.onLink, need: true }, { label: "Izoh qo'shish", run: p.onNote, need: true }, { label: 'Diagramma', run: p.onChart },
    { label: 'Bezakni tozalash', run: p.onClear, need: true }, { label: 'Filtrni tozalash', run: p.onFilterClear },
  ];
  const found = cmds.filter(c => (!c.need || !dis) && c.label.toLowerCase().includes(q.trim().toLowerCase()));
  const runCmd = (c: { run: () => void }) => { c.run(); setQ(''); setQOpen(false); };

  return (
    <div className="fmt-bar" role="toolbar" aria-label="Asboblar paneli">
      <span className="fb-pal fb-search" ref={qBox}>
        <Ico d={I_SEARCH} />
        <input placeholder="Menyu" aria-label="Buyruq qidirish" value={q} onFocus={() => setQOpen(true)} onChange={e => { setQ(e.target.value); setQOpen(true); }}
          onKeyDown={e => { if (e.key === 'Enter' && found[0]) runCmd(found[0]); if (e.key === 'Escape') { setQ(''); setQOpen(false); (e.target as HTMLInputElement).blur(); } }} />
        {qOpen && <div className="fb-pop fb-menu">{found.length ? found.map(c => <button type="button" key={c.label} onMouseDown={e => { e.preventDefault(); runCmd(c); }}><span>{c.label}</span></button>) : <div className="fb-empty">Buyruq topilmadi</div>}</div>}
      </span>
      <button type="button" className="fb-btn" title="Bekor qilish (Ctrl+Z)" aria-label="Bekor qilish" disabled={!p.canEdit} onClick={p.onUndo}><Ico d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z" /></button>
      <button type="button" className="fb-btn" title="Qaytarish (Ctrl+Y)" aria-label="Qaytarish" disabled={!p.canEdit} onClick={p.onRedo}><Ico d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z" /></button>
      <button type="button" className="fb-btn" title="Chop etish (Ctrl+P)" aria-label="Chop etish" onClick={p.onPrint}><Ico d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z" /></button>
      <button type="button" className={'fb-btn' + (p.painter ? ' on' : '')} title="Bezakni nusxalash: bosing, keyin kerakli kataklarni belgilang" aria-label="Bezakni nusxalash" aria-pressed={p.painter} disabled={dis} onClick={p.onPainter}><Ico d="M18 4V3c0-.55-.45-1-1-1H5c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h12c.55 0 1-.45 1-1V6h1v4H9v11c0 .55.45 1 1 1h2c.55 0 1-.45 1-1v-9h8V4h-3z" /></button>
      <select className="fb-zoom" title="Masshtab" aria-label="Masshtab" value={p.zoom} onChange={e => p.onZoom(Number(e.target.value))}>
        {ZOOMS.map(z => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}
      </select>
      <span className="fb-sep" />
      <button type="button" className={'fb-btn fb-txt' + (f.nf === 'cur' ? ' on' : '')} title="Valyuta formati" aria-label="Valyuta formati" disabled={dis} onClick={() => p.onFmt({ nf: f.nf === 'cur' ? null : 'cur' })}>so'm</button>
      <button type="button" className={'fb-btn fb-txt' + (f.nf === 'pct' ? ' on' : '')} title="Foiz formati" aria-label="Foiz formati" disabled={dis} onClick={() => p.onFmt({ nf: f.nf === 'pct' ? null : 'pct' })}>%</button>
      <button type="button" className="fb-btn fb-txt" title="Kasr xonalarini kamaytirish" aria-label="Kasr xonalarini kamaytirish" disabled={dis} onClick={() => dec(-1)}>.0<sub>←</sub></button>
      <button type="button" className="fb-btn fb-txt" title="Kasr xonalarini ko'paytirish" aria-label="Kasr xonalarini ko'paytirish" disabled={dis} onClick={() => dec(1)}>.00<sub>→</sub></button>
      <Drop label="Boshqa formatlar" disabled={dis} icon={<span className="fb-txt">123</span>} items={[
        { label: 'Avtomatik', on: !f.nf && f.dec === undefined, run: () => p.onFmt({ nf: null, dec: null }) },
        { label: 'Son', hint: '1 000,12', on: f.nf === 'num', run: () => p.onFmt({ nf: 'num', dec: 2 }) },
        { label: 'Foiz', hint: '10,12%', on: f.nf === 'pct', run: () => p.onFmt({ nf: 'pct', dec: 2 }) },
        { label: 'Valyuta', hint: "1 000,12 so'm", on: f.nf === 'cur', run: () => p.onFmt({ nf: 'cur', dec: 2 }) },
        { label: 'Valyuta (yaxlit)', hint: "1 000 so'm", run: () => p.onFmt({ nf: 'cur', dec: 0 }) },
      ]} />
      <span className="fb-sep" />
      <select className="fb-font" title="Shrift" aria-label="Shrift" disabled={dis} value={f.ff || 'Arial'} onChange={e => p.onFmt({ ff: e.target.value === 'Arial' ? null : e.target.value })}>
        {FONTS.map(x => <option key={x} value={x} style={{ fontFamily: x }}>{x}</option>)}
      </select>
      <span className="fb-sep" />
      <button type="button" className="fb-btn" title="Shriftni kichraytirish" aria-label="Shriftni kichraytirish" disabled={dis} onClick={() => setPt(pt - 1)}>−</button>
      <input className="fb-size" title="Shrift o'lchami" aria-label="Shrift o'lchami" disabled={dis} value={pt} onChange={e => { const v = Number(e.target.value); if (v) setPt(v); }} />
      <button type="button" className="fb-btn" title="Shriftni kattalashtirish" aria-label="Shriftni kattalashtirish" disabled={dis} onClick={() => setPt(pt + 1)}>+</button>
      <span className="fb-sep" />
      <button type="button" className={'fb-btn fb-b' + (f.b ? ' on' : '')} title="Qalin (Ctrl+B)" aria-label="Qalin" aria-pressed={!!f.b} disabled={dis} onClick={() => tog('b')}><Ico d={I_BOLD} /></button>
      <button type="button" className={'fb-btn fb-i' + (f.i ? ' on' : '')} title="Kursiv (Ctrl+I)" aria-label="Kursiv" aria-pressed={!!f.i} disabled={dis} onClick={() => tog('i')}><Ico d={I_ITALIC} /></button>
      <button type="button" className={'fb-btn fb-s' + (f.s ? ' on' : '')} title="Ustiga chizish (Alt+Shift+5)" aria-label="Ustiga chizish" aria-pressed={!!f.s} disabled={dis} onClick={() => tog('s')}><Ico d={I_STRIKE} /></button>
      <button type="button" className={'fb-btn fb-u' + (f.u ? ' on' : '')} title="Tagiga chizish (Ctrl+U)" aria-label="Tagiga chizish" aria-pressed={!!f.u} disabled={dis} onClick={() => tog('u')}><Ico d={I_UNDER} /></button>
      {dis ? <button type="button" className="fb-btn fb-b" disabled title="Matn rangi"><Ico d={I_TEXT} /></button> : <Palette colors={TEXT_COLORS} value={f.c} label="Matn rangi" onPick={c => p.onFmt({ c })}><Ico d={I_TEXT} /></Palette>}
      <span className="fb-sep" />
      {dis ? <button type="button" className="fb-btn" disabled title="Fon rangi"><Ico d="M16.56 8.94L7.62 0 6.21 1.41l2.38 2.38-5.15 5.15c-.59.59-.59 1.54 0 2.12l5.5 5.5c.29.29.68.44 1.06.44s.77-.15 1.06-.44l5.5-5.5c.59-.58.59-1.53 0-2.12zM5.21 10L10 5.21 14.79 10H5.21zM19 11.5s-2 2.17-2 3.5c0 1.1.9 2 2 2s2-.9 2-2c0-1.33-2-3.5-2-3.5z" /></button>
        : <Palette colors={FILL_COLORS} value={f.bg} label="Fon rangi" onPick={c => p.onFmt({ bg: c })}><Ico d="M16.56 8.94L7.62 0 6.21 1.41l2.38 2.38-5.15 5.15c-.59.59-.59 1.54 0 2.12l5.5 5.5c.29.29.68.44 1.06.44s.77-.15 1.06-.44l5.5-5.5c.59-.58.59-1.53 0-2.12zM5.21 10L10 5.21 14.79 10H5.21zM19 11.5s-2 2.17-2 3.5c0 1.1.9 2 2 2s2-.9 2-2c0-1.33-2-3.5-2-3.5z" /></Palette>}
      <Drop label="Chegaralar" disabled={dis} icon={<Ico d="M3 3v18h18V3H3zm8 16H5v-6h6v6zm0-8H5V5h6v6zm8 8h-6v-6h6v6zm0-8h-6V5h6v6z" />} items={[
        { label: 'Hamma chegaralar', run: () => p.onBorders('all') },
        { label: 'Tashqi chegara', run: () => p.onBorders('outer') },
        { label: 'Chegaralarni olib tashlash', run: () => p.onBorders('none') },
      ]} />
      <button type="button" className={'fb-btn' + ((f.m && f.m > 1) || f.mk ? ' on' : '')} title="Kataklarni birlashtirish yoki ajratish" aria-label="Kataklarni birlashtirish" disabled={dis} onClick={p.onMerge}><Ico d="M3 5h18v14H3zM5 7v10h14V7zM6.5 11.25H9V9.5l2.5 2.5L9 14.5v-1.75H6.5zM17.5 11.25H15V9.5L12.5 12l2.5 2.5v-1.75h2.5z" /></button>
      <span className="fb-sep" />
      {(['left', 'center', 'right'] as const).map(a => (
        <button type="button" key={a} className={'fb-btn' + (f.a === a ? ' on' : '')} disabled={dis} aria-pressed={f.a === a}
          title={a === 'left' ? 'Chapga tekislash' : a === 'center' ? "O'rtaga tekislash" : "O'ngga tekislash"} aria-label={a === 'left' ? 'Chapga tekislash' : a === 'center' ? "O'rtaga tekislash" : "O'ngga tekislash"} onClick={() => al(a)}>
          <Ico d={a === 'left' ? 'M15 15H3v2h12v-2zm0-8H3v2h12V7zM3 13h18v-2H3v2zm0 8h18v-2H3v2zM3 3v2h18V3H3z' : a === 'center' ? 'M7 15v2h10v-2H7zm-4 6h18v-2H3v2zm0-8h18v-2H3v2zm4-6v2h10V7H7zM3 3v2h18V3H3z' : 'M3 21h18v-2H3v2zm6-4h12v-2H9v2zm-6-4h18v-2H3v2zm6-4h12V7H9v2zM3 3v2h18V3H3z'} />
        </button>
      ))}
      <button type="button" className={'fb-btn' + (f.w ? ' on' : '')} title="Matnni o'rash" aria-label="Matnni o'rash" aria-pressed={!!f.w} disabled={dis} onClick={() => tog('w')}><Ico d="M4 19h6v-2H4v2zM20 5H4v2h16V5zm-3 6H4v2h13.25c1.1 0 2 .9 2 2s-.9 2-2 2H15v-2l-3 3 3 3v-2h2c2.21 0 4-1.79 4-4s-1.79-4-4-4z" /></button>
      <Drop label="Matnni burish" disabled={dis} icon={<Ico d="M4.5 19.5 9.6 6h1.8l2.3 6.1-1.3 1.3-.5-1.4H8.5L6.4 19.5H4.5zm4.6-9.3h2.8L10.5 6.5 9.1 10.2zM19 4v6h-1.8V7.1l-6.7 6.7-1.3-1.3 6.7-6.7H13V4h6zM11 18h9v2h-9v-2z" />} items={[
        { label: "Burilmagan", on: !f.r, run: () => p.onFmt({ r: null }) },
        { label: 'Yuqoriga qiya', hint: '45°', on: f.r === 45, run: () => p.onFmt({ r: 45 }) },
        { label: 'Pastga qiya', hint: '−45°', on: f.r === -45, run: () => p.onFmt({ r: -45 }) },
        { label: 'Harflar ustma-ust', on: f.r === 'v', run: () => p.onFmt({ r: 'v' }) },
        { label: 'Yuqoriga burish', hint: '90°', on: f.r === 90, run: () => p.onFmt({ r: 90 }) },
        { label: 'Pastga burish', hint: '−90°', on: f.r === -90, run: () => p.onFmt({ r: -90 }) },
      ]} />
      <span className="fb-sep" />
      <button type="button" className={'fb-btn' + (f.l ? ' on' : '')} title="Havola qo'yish (Ctrl+K)" aria-label="Havola qo'yish" disabled={dis} onClick={p.onLink}><Ico d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z" /></button>
      <button type="button" className={'fb-btn' + (f.n ? ' on' : '')} title="Izoh qo'shish" aria-label="Izoh qo'shish" disabled={dis} onClick={p.onNote}><Ico d="M22 4c0-1.1-.9-2-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14l4 4V4zm-2 13.17L18.83 16H4V4h16v13.17zM13 5h-2v4H7v2h4v4h2v-4h4V9h-4z" /></button>
      {p.charts && p.charts.length > 0
        ? <Drop label="Diagrammalar" icon={<Ico d={I_CHART} />} items={[
            ...(p.hasSelection ? [{ label: 'Yangi diagramma', hint: 'belgilangan kataklar', run: p.onChart }] : []),
            ...p.charts.map(c => ({ label: c.title.length > 44 ? c.title.slice(0, 43) + '…' : c.title, run: () => p.onChartOpen?.(c.id) })),
          ]} />
        : <button type="button" className="fb-btn" title="Diagramma (belgilangan kataklar bo'yicha)" aria-label="Diagramma" disabled={!p.hasSelection} onClick={p.onChart}><Ico d={I_CHART} /></button>}
      <button type="button" className={'fb-btn' + (p.filterOn ? ' on' : '')} title={p.filterOn ? 'Filtrni tozalash' : 'Filtr ustun sarlavhasidagi belgidan yoqiladi'} aria-label="Filtr" disabled={!p.filterOn} onClick={p.onFilterClear}><Ico d="M7 6h10l-5.01 6.3L7 6zm-2.75-.39C6.27 8.2 10 13 10 13v6c0 .55.45 1 1 1h2c.55 0 1-.45 1-1v-6s3.72-4.8 5.74-7.39c.51-.66.04-1.61-.79-1.61H5.04c-.83 0-1.3.95-.79 1.61z" /></button>
      <Drop label="Funksiyalar (belgilangan sonlar bo'yicha)" disabled={!p.stats} icon={<Ico d={I_SIGMA} />} items={p.stats ? [
        { label: 'SUM — yig\'indi', hint: nfmt(p.stats.sum), run: () => navigator.clipboard?.writeText(String(p.stats!.sum)) },
        { label: 'AVERAGE — o\'rtacha', hint: nfmt(p.stats.avg), run: () => navigator.clipboard?.writeText(String(p.stats!.avg)) },
        { label: 'COUNT — soni', hint: String(p.stats.count), run: () => navigator.clipboard?.writeText(String(p.stats!.count)) },
        { label: 'MAX — eng kattasi', hint: nfmt(p.stats.max), run: () => navigator.clipboard?.writeText(String(p.stats!.max)) },
        { label: 'MIN — eng kichigi', hint: nfmt(p.stats.min), run: () => navigator.clipboard?.writeText(String(p.stats!.min)) },
      ] : []} />
      {p.onColAdd && <Drop label="Ustunlar" wide icon={<span className="fb-txt">Ustun</span>} items={[
        { label: "Ustun qo'shish", run: p.onColAdd },
        ...(p.onColRename ? [{ label: "Ustun nomini o'zgartirish", run: p.onColRename }] : []),
        ...(p.onColDelete ? [{ label: "Ustunni o'chirish", run: p.onColDelete }] : []),
      ]} />}
      <button type="button" className="fb-btn" title="Bezakni tozalash (Ctrl+\)" aria-label="Bezakni tozalash" disabled={dis} onClick={p.onClear}><Ico d="M3.27 5L2 6.27l6.97 6.97L6.5 19h3l1.57-3.66L16.73 21 18 19.73 3.55 5.27 3.27 5zM6 5v.18L8.82 8h2.4l-.72 1.68 2.1 2.1L14.21 8H20V5H6z" /></button>
    </div>
  );
}
