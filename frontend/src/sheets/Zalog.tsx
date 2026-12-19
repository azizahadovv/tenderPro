import { useEffect, useState } from 'react';
import { get, put, refs as loadRefs, type Refs, isAdmin, fmtDt } from '../api';
import { ZalogTables } from './Dashboard';
import { onSheetChanged } from '../ws';

const PLATFORMS = ['xarid.uzex.uz', 'XT XARID (xt-xarid.uz)', 'new.cooperation.uz (Elektron katalog)', 'E-Birja (ebirja.uz)', "cooperation E-Magazin (Elektron do'kon)"];
export default function Zalog() {
  const [z, setZ] = useState<any>(null);
  const [rf, setRf] = useState<Refs>();
  const [bal, setBal] = useState<any[]>([]);
  const [editBal, setEditBal] = useState(false);
  const load = () => { get('/api/reports/zalog').then(setZ); get('/api/balances').then(setBal); };
  useEffect(() => { loadRefs().then(setRf); load(); const off = onSheetChanged(() => load()); const t = setInterval(load, 120000); return () => { off(); clearInterval(t); }; }, []);
  if (!z) return <div className="rep-page">⏳ Yuklanmoqda…</div>;
  const val = (fid: number, p: string, k: 'freeAmt' | 'blocked') => bal.find(b => b.firmId === fid && b.platform === p)?.[k] ?? 0;
  const save = async (fid: number, p: string, k: 'free' | 'blocked', v: string) => { await put('/api/balances', { firmId: fid, platform: p, [k]: v }); load(); };
  return (
    <div className="rep-page">
      <div className="rep-head"><h2>💰 ZALOG PANELI — firma, platforma va kunlar bo'yicha</h2><span>Yangilandi: {fmtDt(new Date())} • Kerakli zalog: Qatnashishga tayyor (hali qatnashilmagan lotlar, Zalog ustuni)</span></div>
      <ZalogTables z={z} />
      <h3>🏦 Firma balanslari (bo'sh / bloklangan zalog) {isAdmin() && <button onClick={() => setEditBal(e => !e)}>{editBal ? 'Yopish' : '✎ Qo\'lda kiritish'}</button>}</h3>
      {editBal && rf && <table className="rep"><thead><tr><th>Firma</th>{PLATFORMS.map(p => <th key={p}>{p}<br /><small>bo'sh / blok</small></th>)}</tr></thead>
        <tbody>{rf.firms.map(f => <tr key={f.id}><td>{f.name}</td>{PLATFORMS.map(p => <td key={p}><input className="bal" defaultValue={val(f.id, p, 'freeAmt')} onBlur={e => save(f.id, p, 'free', e.target.value)} /> / <input className="bal" defaultValue={val(f.id, p, 'blocked')} onBlur={e => save(f.id, p, 'blocked', e.target.value)} /></td>)}</tr>)}</tbody></table>}
    </div>
  );
}
