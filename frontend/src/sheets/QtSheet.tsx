import { useCallback, useEffect, useMemo, useState } from 'react';
import SheetGrid, { type ColDef, type Edit } from '../components/SheetGrid';
import { get, post, patch, refs as loadRefs, type Refs, isAdmin, canEdit } from '../api';
import { deadlineColor, textOn } from '../colors';
import { onSheetChanged } from '../ws';
import Toolbar from '../components/Toolbar';
import LotPanel from '../components/LotPanel';

export default function QtSheet({ expired }: { expired: boolean }) {
  const [rows, setRows] = useState<any[]>([]);
  const [rf, setRf] = useState<Refs>();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<any | null>(null);
  const [shown, setShown] = useState<number>();
  const load = useCallback(async () => {
    const data = await get<any[]>(expired ? '/api/qt/expired' : '/api/qt');
    setRows(data.map(r => ({ ...r, firmName: rf?.firms.find(f => f.id === r.firmId)?.name || '' })));
  }, [expired, rf]);
  useEffect(() => { loadRefs().then(setRf); return onSheetChanged(s => { if (s === '*') loadRefs().then(setRf); }); }, []);
  useEffect(() => { if (rf) load(); return onSheetChanged(s => { if (s === '*' || s === 'Qatnashishga tayyor') load(); }); }, [load, rf]);
  useEffect(() => { const t = setInterval(load, 90000); return () => clearInterval(t); }, [load]);

  const L = rf?.lists || {};
  const firmNames = (rf?.firms || []).map(f => f.name);
  const ed = canEdit();
  const columns: ColDef[] = useMemo(() => {
    const c: ColDef[] = [
      { key: 'seqNo', title: '№', width: 55, kind: 'number' },
      { key: 'link', title: 'Lot linki', width: 280, kind: 'link' },
      { key: 'name', title: 'Tovar nomi', width: 240, tooltipKey: 'cNote' },
      { key: 'qty', title: 'Soni', width: 55, kind: 'number' },
      { key: 'price', title: 'Narxi', width: 105, kind: 'money' },
      { key: 'total', title: 'Summasi', width: 125, kind: 'money' },
      { key: 'buyer', title: 'Buyurtmachi malumoti', width: 180 },
      { key: 'endTime', title: 'Tugash vaqti', width: 120, kind: 'date' },
      { key: 'prixodPrice', title: 'Prixod narxi', width: 110, editable: isAdmin() },
      { key: 'narxBerdi', title: 'Narx berdi', width: 90, kind: 'select', options: L.BROKER || [], editable: isAdmin() },
      { key: 'perechPrice', title: 'Perechesleniya Prixod narxi', width: 130, kind: 'money', editable: ed },
      { key: 'brokerPrice', title: 'Broker bergan narx', width: 130, kind: 'money', editable: ed },
      { key: 'foydaPct', title: 'Foyda %', width: 80, kind: 'pct' },
      { key: 'qatnashildi', title: 'Qatnashildimi ?', width: 120, kind: 'select', options: L.QATNASHILDI || ['Qatnashildi', 'Qatnashilmadi'], editable: ed },
      { key: 'shartnoma', title: 'Shartnoma chiqdi', width: 120, kind: 'select', options: L.SHARTNOMA || ['chiqdi', 'CHiqmadi'], editable: ed },
      { key: 'royxat', title: "Ro'yxat (avto)", width: 110 },
      { key: 'taxminiy', title: 'Taxminiy yutilish narxlari', width: 140, kind: 'money', dec: 2, editable: ed },
      { key: 'zalog', title: 'Zalog', width: 120, kind: 'money', dec: 2, bold: true },
    ];
    if (!expired) {
      c.push({ key: 'winProb', title: 'Yutilish foizi (Ehtimoli)', width: 110, kind: 'pct', dec: -1 });
      c.push({ key: 'firmName', title: 'Firma', width: 220, kind: 'select', options: firmNames, editable: ed });
    } else {
      c.push({ key: 'expiredAt', title: "Ko'chirilgan vaqt", width: 125, kind: 'date' });
      c.push({ key: 'izoh', title: 'Izoh', width: 260, editable: ed });
      c.push({ key: 'firmName', title: 'Firma', width: 220, kind: 'select', options: firmNames, editable: ed });
    }
    return c;
  }, [rf, expired, ed]);

  const onEdit = async (edits: Edit[]) => {
    const items = edits.map(e => {
      if (e.key === 'firmName') { const f = rf?.firms.find(x => x.name === e.value); return { id: e.row.id, col: 'firmId', value: f ? String(f.id) : '' }; }
      return { id: e.row.id, col: e.key, value: e.value };
    });
    if (items.length === 1) await patch('/api/qt/' + items[0].id, items[0]); else await patch('/api/qt', items);
    await load();
  };
  const rowColor = (r: any) => deadlineColor(r.endTime, rf?.colors);
  const tools = isAdmin() ? [
    { label: 'QTga Hisoblandilarni sinxronlash', run: () => post('/api/tools/qt-sync') },
    { label: 'Qatnashilmadi avtomati', run: () => post('/api/tools/qt-auto') },
    { label: "QT muddati o'tganlarni ko'chirish", run: () => post('/api/tools/qt-expired') },
  ] : [];
  return (
    <div className="sheet">
      <Toolbar search={q} onSearch={setQ} count={rows.length} shown={shown} tools={tools} onDone={load}
        extra={sel && <span className="sel-info">№{sel.seqNo} {sel.name?.slice(0, 40)}
          {expired && isAdmin() && <button onClick={() => post(`/api/qt/${sel.id}/restore`).then(load)}>↩ QTga qaytarish</button>}
          <button onClick={() => setSel(null)}>✕</button></span>} />
      <div className="sheet-body">
        <SheetGrid columns={columns} rows={rows} onEdit={ed ? onEdit : undefined} rowColor={rowColor} rowText={r => textOn(rowColor(r))} freeze={3} search={q} filterId={expired ? "QT muddati o'tgan" : 'Qatnashishga tayyor'} onCount={setShown} onRowClick={setSel} />
        {sel && <LotPanel lot={sel} onClose={() => setSel(null)} />}
      </div>
    </div>
  );
}
