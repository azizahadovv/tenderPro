import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SheetGrid, { type ColDef, type Edit } from '../components/SheetGrid';
import { get, post, del, canEdit, fmtMoney } from '../api';
import { onSheetChanged } from '../ws';

type Row = { id?: number; no?: string; product?: string; qty?: string; unitPrice?: string; total?: string; sourceText?: string; sourceUrl?: string; descr?: string; totalRow?: boolean };
type Rep = { id?: number; lotId?: number; link?: string; title: string; rows: Row[] };

const num = (s: any) => { const m = String(s ?? '').replace(/[^\d.,-]/g, '').replace(',', '.'); const n = parseFloat(m); return isNaN(n) ? null : n; };

/** Jadvaldagi bitta qator: GSH'dagi kabi har lot uchun sarlavha, ustun nomlari, tovarlar, JAMI va bo'sh qator */
type GRow = { id: string; kind: 'title' | 'head' | 'item' | 'total' | 'blank'; repId?: number; idx: number; a: string; b: string; c: string; d: string; e: string; f: string; g: string; fUrl?: string };
const FIELD: Record<string, keyof Row> = { a: 'no', b: 'product', c: 'qty', d: 'unitPrice', e: 'total', f: 'sourceText', g: 'descr' };
const EMPTY = { a: '', b: '', c: '', d: '', e: '', f: '', g: '' };

/** Hisobot-in-price — GSH'dagi «Narx Hisoblash» varag'i kabi bitta jadval */
export default function PriceReportsSheet() {
  const [reps, setReps] = useState<Rep[]>([]);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Rep | null>(null);
  const [sel, setSel] = useState<GRow | null>(null);
  const repsRef = useRef<Rep[]>([]);
  const load = useCallback(async () => { const r = await get<Rep[]>('/api/price-reports'); repsRef.current = r; setReps(r); }, []);
  useEffect(() => { load(); return onSheetChanged(s => { if (s === '*' || s === 'Hisobot-in-price') load(); }); }, [load]);
  const ed = canEdit();

  const rows: GRow[] = useMemo(() => {
    const out: GRow[] = [];
    const s = q.trim().toLowerCase();
    for (const r of reps) {
      if (s && !JSON.stringify(r).toLowerCase().includes(s)) continue;
      const items = r.rows.filter(x => !x.totalRow);
      const jami = items.reduce((sum, x) => sum + (num(x.total) ?? ((num(x.qty) ?? 0) * (num(x.unitPrice) ?? 0))), 0);
      out.push({ ...EMPTY, id: r.id + ':t', kind: 'title', repId: r.id, idx: -1, a: r.title });
      out.push({ id: r.id + ':h', kind: 'head', repId: r.id, idx: -1, a: '№', b: 'Tovar nomi', c: 'Soni', d: 'Birlik narxi', e: 'Umumiy narxi', f: 'Link/manba', g: 'Tavsif' });
      items.forEach((x, i) => out.push({
        id: r.id + ':' + i, kind: 'item', repId: r.id, idx: i, a: x.no || '', b: x.product || '', c: x.qty || '', d: x.unitPrice || '',
        e: x.total || (num(x.qty) !== null && num(x.unitPrice) !== null ? String(fmtMoney(num(x.qty)! * num(x.unitPrice)!, 2)) : ''),
        f: x.sourceText || (x.sourceUrl ? 'manba' : ''), fUrl: x.sourceUrl || undefined, g: x.descr || '',
      }));
      out.push({ ...EMPTY, id: r.id + ':j', kind: 'total', repId: r.id, idx: -1, b: 'JAMI', e: String(fmtMoney(jami, 2)) });
      out.push({ ...EMPTY, id: r.id + ':b', kind: 'blank', repId: r.id, idx: -1 });
    }
    return out;
  }, [reps, q]);

  const columns: ColDef<GRow>[] = useMemo(() => {
    const canItem = (r: GRow) => ed && r.kind === 'item';
    return [
      { key: 'a', title: '№', width: 60, align: 'right', editable: (r: GRow) => ed && (r.kind === 'item' || r.kind === 'title') },
      { key: 'b', title: 'Tovar nomi', width: 560, editable: (r: GRow) => ed && (r.kind === 'item' || r.kind === 'title') },
      { key: 'c', title: 'Soni', width: 90, align: 'right', editable: canItem },
      { key: 'd', title: 'Birlik narxi', width: 120, align: 'right', editable: canItem },
      { key: 'e', title: 'Umumiy narxi', width: 130, align: 'right', editable: canItem },
      { key: 'f', title: 'Link/manba', width: 120, kind: 'link', urlKey: 'fUrl', editable: canItem },
      { key: 'g', title: 'Tavsif', width: 480, editable: canItem },
    ];
  }, [ed]);

  const onEdit = async (edits: Edit[]) => {
    // har doim eng yangi holatdan nusxa olinadi (bekor qilishda eski nusxa boshqa o'zgarishlarni bosib ketmasin)
    const changed = new Map<number, Rep>();
    for (const e of edits) {
      const g = e.row as GRow; if (g.repId === undefined) continue;
      let r = changed.get(g.repId);
      if (!r) { const cur = repsRef.current.find(x => x.id === g.repId); if (!cur) continue; r = JSON.parse(JSON.stringify(cur)) as Rep; changed.set(g.repId, r); }
      if (g.kind === 'title') { r.title = e.value; continue; }
      if (g.kind !== 'item') continue;
      const item = r.rows.filter(x => !x.totalRow)[g.idx]; const f = FIELD[e.key];
      if (item && f) (item as any)[f] = e.value;
    }
    for (const r of changed.values()) await post('/api/price-reports', r);
    await load();
  };

  const selRep = sel ? reps.find(r => r.id === sel.repId) : undefined;
  const rowColor = (r: GRow) => r.kind === 'head' ? '#bdd7ee' : r.kind === 'total' ? '#fce4d6' : undefined;
  return (
    <div className="sheet price-reports">
      <div className="toolbar">
        <input className="search" placeholder="🔎 Qidirish…" value={q} onChange={e => setQ(e.target.value)} />
        <span className="count">{reps.length} ta jadval</span>
        {ed && <button onClick={() => setEdit({ title: '', rows: [{ no: '1' }] })}>＋ Yangi jadval</button>}
        {ed && selRep && <span className="extra"><span className="sel-info">Tanlangan: {selRep.title.slice(0, 60)}
          <button onClick={() => setEdit(JSON.parse(JSON.stringify(selRep)))}>✎ Jadvalni tahrirlash</button>
          <button className="danger" onClick={() => { if (confirm("Jadval o'chirilsinmi?")) del('/api/price-reports/' + selRep.id).then(load).then(() => setSel(null)); }}>🗑 O'chirish</button>
          <button onClick={() => setSel(null)}>✕</button></span></span>}
      </div>
      <div className="sheet-body">
        <SheetGrid filterId="Hisobot-in-price" noTitles columns={columns} rows={rows} onEdit={ed ? onEdit : undefined}
          spanText={r => r.kind === 'title' ? r.a : undefined} rowColor={rowColor} onRowClick={setSel} />
      </div>
      {edit && (
        <div className="modal"><div className="modal-box wide">
          <h3>{edit.id ? 'Jadvalni tahrirlash' : 'Yangi narx jadvali'}</h3>
          <label>Sarlavha (№ — nom — link) <input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} /></label>
          <label>Lot linki <input value={edit.link || ''} onChange={e => setEdit({ ...edit, link: e.target.value })} /></label>
          <table className="edit-table">
            <thead><tr><th>№</th><th>Tovar nomi</th><th>Soni</th><th>Birlik narxi</th><th>Umumiy</th><th>Manba matni</th><th>Manba URL</th><th>Tavsif</th><th></th></tr></thead>
            <tbody>{edit.rows.filter(x => !x.totalRow).map((x, i) => (
              <tr key={i}>{(['no', 'product', 'qty', 'unitPrice', 'total', 'sourceText', 'sourceUrl', 'descr'] as (keyof Row)[]).map(k => <td key={k}><input value={(x[k] as any) || ''} onChange={e => { const rws = [...edit.rows]; rws[edit.rows.indexOf(x)] = { ...x, [k]: e.target.value }; setEdit({ ...edit, rows: rws }); }} /></td>)}
                <td><button onClick={() => setEdit({ ...edit, rows: edit.rows.filter(y => y !== x) })}>✕</button></td></tr>))}</tbody>
          </table>
          <button onClick={() => setEdit({ ...edit, rows: [...edit.rows, { no: String(edit.rows.filter(x => !x.totalRow).length + 1) }] })}>＋ qator</button>
          <div className="modal-actions"><button onClick={() => setEdit(null)}>Bekor</button><button className="primary" onClick={async () => { await post('/api/price-reports', edit); setEdit(null); load(); }}>Saqlash</button></div>
        </div></div>
      )}
    </div>
  );
}
