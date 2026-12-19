import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentUser } from '../api';

/** ustun kaliti -> yashirilgan qiymatlar (Google Sheets'dagi "qiymatlar bo'yicha filtr" kabi) */
export type Filters = Record<string, string[]>;

function storageKey(id: string) { return `filters:${currentUser()?.username || '-'}:${id}`; }
function read(id?: string): Filters {
  if (!id) return {};
  try {
    const v = JSON.parse(localStorage.getItem(storageKey(id)) || '{}');
    const out: Filters = {};
    if (v && typeof v === 'object') for (const k of Object.keys(v)) if (Array.isArray(v[k]) && v[k].length) out[k] = v[k].map(String);
    return out;
  } catch { return {}; }
}

/** Filtrlar faqat shu brauzerda, akkaunt va sahifa bo'yicha alohida saqlanadi */
export function useFilters(id?: string): [Filters, (f: Filters) => void] {
  const [filters, setState] = useState<Filters>(() => read(id));
  useEffect(() => { setState(read(id)); }, [id]);
  const set = useCallback((f: Filters) => {
    setState(f);
    if (!id) return;
    if (Object.keys(f).length) localStorage.setItem(storageKey(id), JSON.stringify(f)); else localStorage.removeItem(storageKey(id));
  }, [id]);
  return [filters, set];
}

const SHOW_MAX = 400;

type Props = {
  title: string; x: number; y: number;
  /** shu ustundagi barcha qiymatlar (boshqa ustun filtrlaridan o'tgan qatorlar bo'yicha) va soni */
  values: { value: string; count: number }[];
  hidden: string[];
  sortDir: 1 | -1 | null;
  onSort: (dir: 1 | -1) => void;
  onApply: (hidden: string[]) => void;
  onClose: () => void;
};

export default function ColumnFilter({ title, x, y, values, hidden, sortDir, onSort, onApply, onClose }: Props) {
  const [off, setOff] = useState<Set<string>>(() => new Set(hidden));
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const t = setTimeout(() => document.addEventListener('mousedown', down), 0);
    document.addEventListener('keydown', key);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [onClose]);

  const found = useMemo(() => { const s = q.trim().toLowerCase(); return s ? values.filter(v => v.value.toLowerCase().includes(s)) : values; }, [values, q]);
  const toggle = (v: string) => setOff(o => { const n = new Set(o); if (n.has(v)) n.delete(v); else n.add(v); return n; });
  const setAll = (on: boolean) => setOff(o => { const n = new Set(o); for (const v of found) { if (on) n.delete(v.value); else n.add(v.value); } return n; });
  const apply = () => {
    // qidiruv bilan OK bosilsa — Sheets'dagidek faqat topilganlar ichidan belgilanganlari qoladi
    const n = new Set(off);
    if (q.trim()) { const f = new Set(found.map(v => v.value)); for (const v of values) if (!f.has(v.value)) n.add(v.value); }
    onApply([...n]);
  };
  const checked = found.filter(v => !off.has(v.value)).length;

  const left = Math.max(4, Math.min(x, window.innerWidth - 284));
  const top = Math.min(y, Math.max(4, window.innerHeight - 440));
  return (
    <div ref={box} className="col-filter" style={{ left, top }} role="dialog" aria-label={title + ' filtri'}>
      <button type="button" className={'cf-item' + (sortDir === 1 ? ' on' : '')} onClick={() => { onSort(1); onClose(); }}>A → Z saralash</button>
      <button type="button" className={'cf-item' + (sortDir === -1 ? ' on' : '')} onClick={() => { onSort(-1); onClose(); }}>Z → A saralash</button>
      <div className="cf-sep" />
      <div className="cf-head">Qiymatlar bo'yicha filtr</div>
      <div className="cf-links">
        <button type="button" onClick={() => setAll(true)}>Hammasini tanlash</button>
        <button type="button" onClick={() => setAll(false)}>Tozalash</button>
        <span>{checked} / {found.length}</span>
      </div>
      <input className="cf-search" autoFocus placeholder="Qidirish…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') apply(); }} />
      <div className="cf-list">
        {found.slice(0, SHOW_MAX).map(v => (
          <label key={v.value} title={v.value}>
            <input type="checkbox" checked={!off.has(v.value)} onChange={() => toggle(v.value)} />
            <span className={v.value === '' ? 'cf-blank' : ''}>{v.value === '' ? "(Bo'sh)" : v.value}</span>
            <i>{v.count}</i>
          </label>
        ))}
        {found.length > SHOW_MAX && <div className="cf-more">Yana {found.length - SHOW_MAX} ta qiymat — qidiruvdan foydalaning</div>}
        {!found.length && <div className="cf-more">Hech narsa topilmadi</div>}
      </div>
      <div className="cf-foot">
        <button type="button" onClick={onClose}>Bekor qilish</button>
        <button type="button" className="primary" onClick={apply}>OK</button>
      </div>
    </div>
  );
}
