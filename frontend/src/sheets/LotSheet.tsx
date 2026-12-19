import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SheetGrid, { type ColDef, type Edit } from '../components/SheetGrid';
import { get, post, patch, del, refs as loadRefs, type Refs, isAdmin, currentUser, canEdit } from '../api';
import { deadlineColor, textOn } from '../colors';
import { onSheetChanged } from '../ws';
import Toolbar from '../components/Toolbar';
import LotPanel from '../components/LotPanel';

export type Lot = Record<string, any>;

export default function LotSheet({ sheet }: { sheet: string }) {
  const [rows, setRows] = useState<Lot[]>([]);
  const [rf, setRf] = useState<Refs>();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Lot | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<number>();
  const isSource = !['Hisoblansin', 'Arxiv'].includes(sheet);
  const admin = isAdmin();
  const role = currentUser()?.role;

  // Hisoblansin: "Mos emas" qilingan qator darhol emas, 5 soniyadan keyin ro'yxatdan chiqadi (adashib bosilsa qaytarishga ulgurish uchun)
  const linger = useRef(new Map<any, { row: Lot; t: any }>());
  useEffect(() => () => { for (const v of linger.current.values()) clearTimeout(v.t); linger.current.clear(); }, [sheet]);
  const load = useCallback(async () => {
    let list: Lot[] = await get('/api/lots?list=' + encodeURIComponent(sheet));
    if (linger.current.size) {
      const have = new Set(list.map(x => x.id));
      const add = [...linger.current.values()].map(v => v.row).filter(r => !have.has(r.id));
      if (add.length) list = [...list, ...add].sort((a, b) => String(a.endTime || '').localeCompare(String(b.endTime || '')) || a.id - b.id);
    }
    setRows(list);
  }, [sheet]);
  useEffect(() => { loadRefs().then(setRf); return onSheetChanged(s => { if (s === '*') loadRefs().then(setRf); }); }, []);
  useEffect(() => { load(); return onSheetChanged(s => { if (s === '*' || s === sheet || (sheet === 'Hisoblansin' && ["Elektron Do'kon", 'Auksion', 'Tender'].includes(s))) load(); }); }, [load, sheet]);
  useEffect(() => { const t = setInterval(load, 90000); return () => clearInterval(t); }, [load]);

  const L = rf?.lists || {};
  const statusEditable = (r: Lot) => canEdit() && (admin || (role === 'PRICER' && (!r.status || ['Narxi to\'g\'ri kelmaydi', 'Bunaqa tovar yo\'q'].includes(r.status))));
  const columns: ColDef<Lot>[] = useMemo(() => {
    const c: ColDef<Lot>[] = [
      { key: 'seqNo', title: '№', width: 60, kind: 'number', editable: admin },
      { key: 'link', title: 'Lot linki', width: 300, kind: 'link', editable: isSource && canEdit() },
      { key: 'name', title: 'Tovar nomi', width: 260, kind: 'text', tooltipKey: 'cNote', editable: admin },
      { key: 'qty', title: 'Soni', width: 60, kind: 'number', editable: admin },
      { key: 'price', title: 'Narxi', width: 110, kind: 'money', editable: admin },
      { key: 'total', title: 'Summasi', width: 130, kind: 'money', editable: admin },
      { key: 'buyer', title: 'Buyurtmachi malumoti', width: 200, kind: 'text', editable: canEdit() },
      { key: 'endTime', title: 'Tugash vaqti', width: 125, kind: 'date', editable: admin },
      { key: 'mos', title: 'Mos keladi', width: 90, kind: 'select', options: L.MOS || ['Mos', 'Mos emas'], editable: canEdit() },
      { key: 'broker', title: 'Broker', width: 90, kind: 'select', options: L.BROKER || [], editable: canEdit() },
      { key: 'status', title: 'Status', width: 150, kind: 'select', options: L.STATUS || [], editable: statusEditable },
      { key: 'ourPrice', title: 'Bizning narx', width: 120, kind: 'text', editable: canEdit() },
      { key: 'note', title: 'Izoh', width: 320, kind: 'link', urlKey: 'noteUrl', tooltipKey: 'note', editable: canEdit() },
    ];
    if (sheet === 'Hisoblansin') {
      c.push({ key: 'lotDesc', title: 'Lot tavsifi', width: 400, kind: 'link', urlKey: 'lotDescUrl', tooltipKey: 'lotDesc', editable: canEdit() });
      c.push({ key: 'extraO', title: 'O', width: 80, editable: canEdit() }, { key: 'extraP', title: 'P', width: 80, editable: canEdit() });
    }
    if (sheet === 'Arxiv') { c.push({ key: 'list', title: "Ro'yxat", width: 120 }, { key: 'archivedAt', title: 'Arxivlangan vaqt', width: 125, kind: 'date' }); }
    return c;
  }, [rf, sheet, admin, isSource]);

  const onEdit = async (edits: Edit[]) => {
    if (sheet === 'Hisoblansin') for (const e of edits) if (e.key === 'mos') {
      const id = e.row.id; const old = linger.current.get(id);
      if (old) { clearTimeout(old.t); linger.current.delete(id); }
      if (e.value !== 'Mos') linger.current.set(id, { row: { ...e.row, mos: e.value }, t: setTimeout(() => { linger.current.delete(id); setRows(rs => rs.filter(x => x.id !== id)); }, 5000) });
    }
    if (edits.length === 1) {
      const e = edits[0];
      const r = await patch('/api/lots/' + e.row.id, { col: e.key, value: e.value, sheet });
      setRows(rs => rs.map(x => x.id === r.id ? r : x));
    } else {
      await patch('/api/lots?sheet=' + encodeURIComponent(sheet), edits.map(e => ({ id: e.row.id, col: e.key, value: e.value })));
      await load();
    }
  };
  const onAppend = async (links: string[]) => {
    setBusy(true);
    try { await post('/api/lots', { list: sheet, links }); await load(); } finally { setBusy(false); }
  };
  const rowColor = (r: Lot) => r.duplicateOf ? rf?.colors.dup : deadlineColor(r.endTime, rf?.colors);
  const rowText = (r: Lot) => textOn(rowColor(r));

  const tools = admin && isSource ? [
    { label: "Bo'sh qatorlarni to'ldirish", run: () => post('/api/tools/fill-empty') },
    { label: "Takror qatorlarni o'chirish", run: () => post('/api/tools/delete-duplicates') },
    { label: "Arxivga ko'chirish (muddati o'tganlar)", run: () => post('/api/tools/archive') },
    { label: 'Status: muddati yaqinlarga "Hisoblanmadi"', run: () => post('/api/tools/status-auto') },
    { label: 'Eski statuslarni tozalash', run: () => post('/api/tools/clean-statuses') },
  ] : admin && sheet === 'Hisoblansin' ? [
    { label: 'Lot tavsiflarini to\'ldirish', run: () => post('/api/tools/descriptions') },
    { label: 'QTga Hisoblandilarni sinxronlash', run: () => post('/api/tools/qt-sync') },
  ] : [];

  const dups = isSource ? rows.filter(r => r.duplicateOf) : [];

  return (
    <div className="sheet">
      {dups.length > 0 && <div className="dup-warn" role="alert">⚠ Takror lot: {dups.length} ta qator bazada allaqachon bor ({dups.slice(0, 3).map(r => (r.name || '').replace('🔁 TAKROR — ', '').replace(/ · .*$/, '')).join('; ')}{dups.length > 3 ? '…' : ''}). Takror qator 30 soniyadan keyin avtomatik o'chadi.</div>}
      <Toolbar search={q} onSearch={setQ} count={rows.length} shown={shown} tools={tools} onDone={load} busy={busy}
        extra={sel && <span className="sel-info">Tanlangan: №{sel.seqNo} {sel.name?.slice(0, 50)}
          {canEdit() && isSource && <button onClick={() => post(`/api/lots/${sel.id}/refetch`).then(load)}>↻ Qayta yuklash</button>}
          {canEdit() && isSource && <button className="danger" onClick={() => { if (confirm("Qatorni o'chirasizmi?")) del('/api/lots/' + sel.id).then(load).then(() => setSel(null)).catch(e => alert(e.message)); }}>🗑 O'chirish</button>}
          <button onClick={() => setSel(null)}>✕</button></span>} />
      <div className="sheet-body">
        <SheetGrid columns={columns} rows={rows} onEdit={canEdit() ? onEdit : undefined} onAppend={isSource && canEdit() ? onAppend : undefined}
          rowColor={rowColor} rowText={rowText} freeze={3} search={q} filterId={sheet} onCount={setShown} onRowClick={setSel} />
        {sel && <LotPanel lot={sel} onClose={() => setSel(null)} />}
      </div>
    </div>
  );
}
