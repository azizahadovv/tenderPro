import { useCallback, useEffect, useState } from 'react';
import SheetGrid, { type ColDef, type Edit } from '../components/SheetGrid';
import { get, patch, refs as loadRefs, type Refs, canEdit } from '../api';
import { onSheetChanged } from '../ws';
import Toolbar from '../components/Toolbar';

export default function ContractsSheet() {
  const [rows, setRows] = useState<any[]>([]);
  const [rf, setRf] = useState<Refs>();
  const [q, setQ] = useState('');
  const load = useCallback(async () => setRows(await get('/api/contracts')), []);
  useEffect(() => { loadRefs().then(setRf); load(); return onSheetChanged(s => { if (s === '*' || s === 'CHiqgan shartnoma holati') load(); }); }, [load]);
  const ed = canEdit();
  const columns: ColDef[] = [
    { key: 'seqNo', title: '№', width: 55, kind: 'number' },
    { key: 'link', title: 'Lot linki', width: 300, kind: 'link' },
    { key: 'name', title: 'Tovar nomi', width: 220 },
    { key: 'buyer', title: 'Buyurtmachi malumoti', width: 260, editable: ed },
    { key: 'endTime', title: 'Tugash vaqti', width: 125, kind: 'date', editable: ed },
    { key: 'amount', title: 'SHartnoma Summasi', width: 150, kind: 'money', editable: ed },
    { key: 'state', title: 'Shartnoma holati', width: 140, kind: 'select', options: rf?.lists.SH_HOLAT || ['Bajarilgan', 'Bajarilmagan'], editable: ed },
    { key: 'note', title: 'Izoh', width: 300, editable: ed },
  ];
  const onEdit = async (edits: Edit[]) => { for (const e of edits) await patch('/api/contracts/' + e.row.id, { col: e.key, value: e.value }); await load(); };
  return <div className="sheet"><Toolbar search={q} onSearch={setQ} count={rows.length} /><div className="sheet-body"><SheetGrid filterId="Shartnomalar" columns={columns} rows={rows} onEdit={ed ? onEdit : undefined} freeze={2} search={q} /></div></div>;
}
