import { useEffect, useRef, useState } from 'react';
import { GridCellKind, type CustomCell, type CustomRenderer } from '@glideapps/glide-data-grid';

/** Tanlov ro'yxatli katak (Sheets'dagi dropdown kabi): oq fonli ro'yxat, bosilganda darhol tanlanadi */
export type SelectCellData = { kind: 'select-cell'; value: string; options: { value: string; label: string }[] };
export type SelectCell = CustomCell<SelectCellData>;

/** Jadvalda oxirgi bosilgan tugma — ro'yxat harf yozish bilan ochilganda o'sha harfdan boshlanadi */
const lastKey = { k: '', t: 0 };
export function noteGridKey(k: string) { lastKey.k = k; lastKey.t = Date.now(); }

function Editor({ value: cell, onFinishedEditing }: any) {
  const d = cell.data as SelectCellData;
  const opts = [{ value: '', label: "(bo'sh)" }, ...d.options];
  // harf yozilsa — shu harfdan boshlanadigan variantga o'tadi
  const typed = useRef<{ s: string; t: number }>({ s: '', t: 0 });
  const findTyped = (ch: string) => {
    const now = Date.now(); const st = typed.current;
    st.s = (now - st.t < 800 ? st.s : '') + ch.toLowerCase(); st.t = now;
    return opts.findIndex(o => o.value !== '' && o.label.toLowerCase().startsWith(st.s));
  };
  const [idx, setIdx] = useState(() => {
    if (lastKey.k.length === 1 && lastKey.k !== ' ' && Date.now() - lastKey.t < 400) { const i = findTyped(lastKey.k); if (i >= 0) return i; }
    return Math.max(0, opts.findIndex(o => o.value === d.value));
  });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); box.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, []);
  const pick = (v: string) => onFinishedEditing({ ...cell, copyData: v, data: { ...d, value: v } });
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      const n = Math.min(opts.length - 1, Math.max(0, idx + (e.key === 'ArrowDown' ? 1 : -1)));
      setIdx(n);
      box.current?.children[n]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(opts[idx].value); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      const i = findTyped(e.key);
      if (i >= 0) { setIdx(i); box.current?.children[i]?.scrollIntoView({ block: 'nearest' }); }
    }
  };
  return (
    <div ref={box} className="select-editor" tabIndex={0} onKeyDown={onKey} role="listbox">
      {opts.map((o, i) => (
        <div key={o.value} role="option" aria-selected={o.value === d.value}
          className={(i === idx ? 'on ' : '') + (o.value === d.value ? 'cur ' : '') + (o.value === '' ? 'blank' : '')}
          onMouseEnter={() => setIdx(i)} onMouseDown={e => { e.preventDefault(); pick(o.value); }}>
          {o.label}
        </div>
      ))}
    </div>
  );
}

export const selectRenderer: CustomRenderer<SelectCell> = {
  kind: GridCellKind.Custom,
  isMatch: (c): c is SelectCell => (c.data as any)?.kind === 'select-cell',
  draw: (args, cell) => {
    const { ctx, theme, rect } = args;
    const d = cell.data;
    const label = d.options.find(o => o.value === d.value)?.label ?? d.value;
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.width - 20, rect.height); ctx.clip();
    ctx.fillStyle = theme.textDark;
    ctx.font = `${theme.baseFontStyle} ${theme.fontFamily}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + theme.cellHorizontalPadding, rect.y + rect.height / 2 + 1);
    ctx.restore();
    // ▾ belgisi
    const cx = rect.x + rect.width - 11, cy = rect.y + rect.height / 2;
    ctx.beginPath(); ctx.moveTo(cx - 4, cy - 2); ctx.lineTo(cx + 4, cy - 2); ctx.lineTo(cx, cy + 3); ctx.closePath();
    ctx.fillStyle = theme.textLight; ctx.fill();
    return true;
  },
  provideEditor: () => ({
    editor: Editor,
    disablePadding: true,
    deletedValue: c => ({ ...c, copyData: '', data: { ...c.data, value: '' } }),
  }),
  onPaste: (v, d) => ({ ...d, value: v }),
};
