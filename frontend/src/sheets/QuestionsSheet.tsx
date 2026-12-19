import { useCallback, useEffect, useState } from 'react';
import SheetGrid, { type ColDef, type Edit } from '../components/SheetGrid';
import { get, patch, post, canEdit } from '../api';
import { onSheetChanged } from '../ws';
import Toolbar from '../components/Toolbar';

export default function QuestionsSheet() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const load = useCallback(async () => setRows(await get('/api/questions')), []);
  useEffect(() => { load(); return onSheetChanged(s => { if (s === '*' || s === 'Savollar') load(); }); }, [load]);
  const ed = canEdit();
  const columns: ColDef[] = [
    { key: 'at', title: 'Sana', width: 125, kind: 'date', editable: ed },
    { key: 'link', title: 'Lot linki', width: 280, kind: 'link', editable: ed },
    { key: 'product', title: 'Tovar', width: 240, editable: ed },
    { key: 'endTime', title: 'Tugash vaqti', width: 125, kind: 'date', editable: ed },
    { key: 'question', title: 'Savol (agent)', width: 520, kind: 'multiline', editable: ed },
    { key: 'answer', title: 'Javob (siz yozasiz)', width: 300, kind: 'multiline', editable: ed },
    { key: 'state', title: 'Holat', width: 110, kind: 'select', options: ['Bajarildi', 'Ochiq'], editable: ed },
  ];
  const onEdit = async (edits: Edit[]) => { for (const e of edits) await patch('/api/questions/' + e.row.id, { col: e.key, value: e.value }); await load(); };
  const onAppend = async (links: string[]) => { for (const l of links) await post('/api/questions', { link: l, state: 'Ochiq' }); await load(); };
  const open = rows.filter(r => r.link && r.state !== 'Bajarildi').length;
  return <div className="sheet"><Toolbar search={q} onSearch={setQ} count={rows.length}><span className="count">Ochiq: {open}</span></Toolbar>
    <div className="sheet-body"><SheetGrid filterId="Savollar" columns={columns} rows={rows} onEdit={ed ? onEdit : undefined} onAppend={ed ? onAppend : undefined} appendHint="Yangi savol uchun lot linkini kiriting" search={q} rowColor={r => r.state === 'Bajarildi' ? '#f1f3f4' : undefined} /></div></div>;
}
