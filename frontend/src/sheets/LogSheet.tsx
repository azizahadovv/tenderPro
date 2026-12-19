import { useEffect, useState } from 'react';
import SheetGrid, { type ColDef } from '../components/SheetGrid';
import { get } from '../api';
import Toolbar from '../components/Toolbar';

export default function LogSheet({ sync }: { sync?: boolean }) {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { get(sync ? '/api/sync-log?limit=500' : '/api/log?limit=2000').then(setRows); }, [sync]);
  const columns: ColDef[] = sync ? [
    { key: 'at', title: 'Vaqt', width: 130, kind: 'date' }, { key: 'func', title: 'Funksiya', width: 180 }, { key: 'msg', title: 'Xabar', width: 700, kind: 'multiline' },
  ] : [
    { key: 'at', title: 'Vaqt', width: 130, kind: 'date' }, { key: 'who', title: 'Kim', width: 140 }, { key: 'sheet', title: 'Varaq', width: 200 },
    { key: 'rowNo', title: '№', width: 60 }, { key: 'link', title: 'Lot linki', width: 280, kind: 'link' }, { key: 'col', title: 'Ustun', width: 120 },
    { key: 'oldVal', title: 'Eski', width: 220 }, { key: 'newVal', title: 'Yangi', width: 220 },
  ];
  return <div className="sheet"><Toolbar search={q} onSearch={setQ} count={rows.length} /><div className="sheet-body"><SheetGrid filterId="LOG" columns={columns} rows={rows} search={q} /></div></div>;
}
