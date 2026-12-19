import { useEffect, useState } from 'react';
import { get, fmtMoney, fmtDt } from '../api';
import { onSheetChanged } from '../ws';

const M = (v: any) => v === null || v === undefined ? '' : typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(String(v)) ? fmtMoney(v) : String(v);
function Tbl({ cols, rows, keys }: { cols: string[]; rows: any[]; keys: string[] }) {
  return <table className="rep"><thead><tr>{cols.map(c => <th key={c}>{c}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className={r.jamiQator ? 'jami' : ''}>{keys.map(k => <td key={k} className={typeof r[k] === 'number' || /^-?\d/.test(String(r[k] ?? 'x')) ? 'r' : ''}>{M(r[k])}</td>)}</tr>)}</tbody></table>;
}
export function ZalogTables({ z }: { z: any }) {
  if (!z) return null;
  const s = z.sanalar;
  const zc = ['Firma', "Bo'sh zalog (hozir)", 'Bloklangan (hozir)', `Bugun kerak ${s.bugun}`, `Keyingi ish kuni ${s.keyingiIshKuni}`, `Keyingi kunlar ${s.keyingiKunlar} dan`, 'Jami kerak', 'Bugunga yetishmaydi', 'Keyingi ish kunigacha yetishmaydi', 'Hammasiga yetishmaydi', 'Holat'];
  const zk = ['nomi', 'bosh', 'blok', 'bugun', 'keyingiIshKuni', 'keyingiKunlar', 'jami', 'bugungaYetishmaydi', 'keyingigachaYetishmaydi', 'hammasigaYetishmaydi', 'holat'];
  return <>
    <h3>💼 1. ZALOG — FIRMALAR BO'YICHA (qaysi kunga qancha kerak, qancha yetishmaydi)</h3>
    <Tbl cols={zc} rows={z.firmalar} keys={zk} />
    <h3>🌐 2. ZALOG — PLATFORMALAR BO'YICHA</h3>
    <Tbl cols={['Platforma', ...zc.slice(1)]} rows={z.platformalar} keys={zk} />
    <h3>📦 4. LOT KO'RSATKICHLARI — bugun ({z.korsatkichlar.bugun}) va oldingi ish kuni ({z.korsatkichlar.oldingi})</h3>
    <Tbl cols={["Ko'rsatkich", 'Bugun', 'Oldingi ish kuni', "O'zgarish", "O'zgarish %"]} rows={z.korsatkichlar.qatorlar} keys={['nomi', 'bugun', 'oldingi', 'ozgarish', 'foiz']} />
    <h3>👥 5. BROKERLAR — bugun va oldingi ish kuni (Narx berdi ustuni bo'yicha)</h3>
    <Tbl cols={['Broker', 'Lotlar bugun', 'Narx bugun', 'Qatnashildi bugun', 'Chiqdi bugun', 'Summa bugun', 'Lotlar kecha', 'Narx kecha', 'Qatnashildi kecha', 'Chiqdi kecha', 'Summa kecha']} rows={z.brokerlar} keys={['broker', 'lotlar_bugun', 'narx_bugun', 'qatnashildi_bugun', 'chiqdi_bugun', 'summa_bugun', 'lotlar_kecha', 'narx_kecha', 'qatnashildi_kecha', 'chiqdi_kecha', 'summa_kecha']} />
  </>;
}

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const [day, setDay] = useState('');
  const load = () => get('/api/reports/dashboard' + (day ? '?day=' + day : '')).then(setD);
  useEffect(() => { load(); const t = setInterval(load, 120000); const off = onSheetChanged(() => load()); return () => { clearInterval(t); off(); }; }, [day]);
  if (!d) return <div className="rep-page">⏳ Yuklanmoqda…</div>;
  const b = d.bugun;
  const cards: [string, any, string?][] = [
    ['🔴 Bugunga yetishmayotgan zalog', b.yetishmaydiganZalog, 'red'], ['📅 Bugun kerak zalog', b.bugunKerakZalog], ["💰 Bo'sh zalog (jami)", b.boshZalog], ['🔒 Bloklangan zalog', b.blokZalog],
    ['⏰ Bugun tugaydigan lotlar', b.bugunTugaydi], ['✅ Bugun qatnashildi', b.bugunQatnashildi], ["⚠️ Hisoblansin: status yo'q", b.statusYoq, 'orange'], ['⏰ Bugun tugaydi (vaqti bor) — hisoblanmagan', b.bugunTugaydiHisoblanmagan, 'orange'],
    ['💵 Narx berilmagan lotlar', b.narxBerilmagan], ['🏢 Firma tanlanmagan lotlar', b.firmaTanlanmagan], ['❓ Ochiq savollar', b.ochiqSavollar], ['🏆 Shartnomalar (jami)', b.shartnomalar],
  ];
  return (
    <div className="rep-page">
      <div className="rep-head"><h2>📊 BrokerPro — BOSHQARUV PANELI</h2><span>🕒 Yangilandi: {fmtDt(d.yangilandi)}</span></div>
      <h3>⚡ BUGUN QISQACHA</h3>
      <div className="cards">{cards.map(([t, v, c]) => <div className={'card ' + (c || '')} key={t}><div className="ct">{t}</div><div className="cv">{M(v)}</div></div>)}</div>
      <ZalogTables z={d.zalog} />
      <h3>⚙️ 6. JADVALDAGI BARCHA JARAYONLAR — varaqlar holati (jonli)</h3>
      <Tbl cols={['Varaq / jarayon', 'Jami qator', 'Bugun', 'Kutilmoqda', 'Bajarildi', 'Belgilanmagan', "Ustunlar ma'nosi"]} rows={d.varaqlar} keys={['varaq', 'jami', 'bugun', 'kutilmoqda', 'bajarildi', 'belgilanmagan', 'manosi']} />
      <h3>🧮 7. HISOBLANSIN — hozirgi holat (jonli)</h3>
      <Tbl cols={["Ko'rsatkich", 'Lotlar soni', 'Lotlar summasi', 'Ulushi %']} rows={d.hisoblansin} keys={['nomi', 'soni', 'summa', 'ulushi']} />
      <h3>✅ 8. QATNASHISHGA TAYYOR — hozirgi holat (jonli)</h3>
      <Tbl cols={["Ko'rsatkich", 'Lotlar soni', 'Summa (zalog qatorida — zalog)', 'Ulushi %']} rows={d.qt} keys={['nomi', 'soni', 'summa', 'ulushi']} />
      <p>📈 O'rtacha foyda %: <b>{d.ortachaFoyda ?? '—'}</b> &nbsp; 🎯 O'rtacha yutilish ehtimoli: <b>{d.ortachaYutilish ?? '—'} %</b></p>
      <h3>📅 9. KUNLIK HISOBOT — hisoblash va savdo natijalari (lot tugash kuni bo'yicha)</h3>
      <p>📅 Kunni tanlang → <input type="date" value={day} onChange={e => setDay(e.target.value)} /> <button onClick={() => setDay('')}>Bugun</button></p>
      <table className="rep"><thead><tr><th rowSpan={2}>Ko'rsatkich</th>{d.kunlik.ustunlar.map((u: string) => <th colSpan={2} key={u}>{u}</th>)}</tr><tr>{d.kunlik.ustunlar.map((u: string) => <><th key={u + 's'}>Soni</th><th key={u + 'm'}>Summa (so'm)</th></>)}</tr></thead>
        <tbody>{d.kunlik.qatorlar.map((r: any) => <tr key={r.nomi}><td>{r.nomi}</td>{r.davrlar.map((c: any, i: number) => <><td className="r" key={i + 'a'}>{c.soni}</td><td className="r" key={i + 'b'}>{fmtMoney(c.summa)}</td></>)}</tr>)}</tbody></table>
    </div>
  );
}
