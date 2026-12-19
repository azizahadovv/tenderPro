import { useState, type ReactNode } from 'react';

type Tool = { label: string; run: () => Promise<any> };
export default function Toolbar({ search, onSearch, count, shown, tools = [], onDone, extra, busy, children }:
  { search: string; onSearch: (s: string) => void; count: number; shown?: number; tools?: Tool[]; onDone?: () => void; extra?: ReactNode; busy?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (t: Tool) => {
    setOpen(false); setMsg('⏳ ' + t.label + '…');
    try { const r = await t.run(); setMsg('✅ ' + (r?.msg || 'Bajarildi')); onDone?.(); } catch (e: any) { setMsg('❌ ' + e.message); }
    setTimeout(() => setMsg(''), 8000);
  };
  return (
    <div className="toolbar">
      <input className="search" placeholder="🔎 Qidirish…" value={search} onChange={e => onSearch(e.target.value)} />
      <span className={'count' + (shown !== undefined && shown !== count ? ' part' : '')}>{shown !== undefined && shown !== count ? `${shown} / ${count} qator` : `${count} qator`}</span>
      {busy && <span className="busy">⏳ yuklanmoqda…</span>}
      {children}
      {tools.length > 0 && <div className="menu">
        <button onClick={() => setOpen(o => !o)}>Lot vositalari ▾</button>
        {open && <div className="menu-list" onMouseLeave={() => setOpen(false)}>{tools.map(t => <div key={t.label} onClick={() => run(t)}>{t.label}</div>)}</div>}
      </div>}
      {msg && <span className="msg">{msg}</span>}
      <span className="extra">{extra}</span>
    </div>
  );
}
