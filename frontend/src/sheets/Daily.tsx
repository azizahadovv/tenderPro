import { useEffect, useState } from 'react';
import { get, fmtMoney, fmtD, fmtDt } from '../api';
import { onSheetChanged } from '../ws';

const MODES = ['Bugun', 'Kecha', 'Oxirgi 7 kun', 'Oxirgi 30 kun', 'Shu oy', "Sana oralig'i", 'Jami'];
export default function Daily() {
  const [mode, setMode] = useState('Bugun');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [holat, setHolat] = useState('Hammasi'); const [qat, setQat] = useState('Hammasi'); const [nat, setNat] = useState('Hammasi');
  const [d, setD] = useState<any>(null);
  const load = () => get(`/api/reports/daily?mode=${encodeURIComponent(mode)}&from=${from}&to=${to}&holat=${encodeURIComponent(holat)}&qatnashish=${encodeURIComponent(qat)}&natija=${encodeURIComponent(nat)}`).then(setD);
  useEffect(() => { load(); const off = onSheetChanged(() => load()); return off; }, [mode, from, to, holat, qat, nat]);
  if (!d) return <div className="rep-page">⏳ Yuklanmoqda…</div>;
  const C = (t: string, c: any, cls = '') => <div className={'card ' + cls}><div className="ct">{t}</div><div className="cv">{c.soni}</div><div className="cs">{fmtMoney(c.summa)} so'm</div></div>;
  const max = Math.max(1, ...d.seriya.map((s: any) => s.berilgan));
  return (
    <div className="rep-page">
      <div className="rep-head"><h2>📅 LOTLAR — KUNLIK HISOBOT</h2><span>● LIVE • Davr: {fmtD(d.davr.dan)} — {fmtD(d.davr.gacha)} • Yangilandi: {fmtDt(new Date())}</span></div>
      <div className="filters">
        <label>📆 Davr: <select value={mode} onChange={e => setMode(e.target.value)}>{MODES.map(m => <option key={m}>{m}</option>)}</select></label>
        <label>Dan: <input type="date" value={from} onChange={e => setFrom(e.target.value)} disabled={mode !== "Sana oralig'i"} /></label>
        <label>Gacha: <input type="date" value={to} onChange={e => setTo(e.target.value)} disabled={mode !== "Sana oralig'i"} /></label>
        <label>🔎 Lot holati: <select value={holat} onChange={e => setHolat(e.target.value)}>{['Hammasi', 'Hisoblandi', 'Narxi yozildi, tasdiqlanmadi', "Hisoblanmadi (narx yo'q)", 'Boshqa (tovar yo\'q / narx mos emas)'].map(m => <option key={m}>{m}</option>)}</select></label>
        <label>Qatnashish: <select value={qat} onChange={e => setQat(e.target.value)}>{['Hammasi', 'Qatnashildi', 'Qatnashilmadi', 'Belgilanmagan'].map(m => <option key={m}>{m}</option>)}</select></label>
        <label>Natija: <select value={nat} onChange={e => setNat(e.target.value)}>{['Hammasi', 'Yutildi', 'Yutqazildi', "Natija yo'q"].map(m => <option key={m}>{m}</option>)}</select></label>
      </div>
      <div className="cards">
        {C('📥 HISOBLASHGA BERILGAN', d.berilgan)}{C('🔵 HISOBLANDI', d.hisoblandi, 'blue')}{C("⚠️ NARXI YOZILGAN, TASDIQLANMAGAN (Hisoblanmadi'ga o'tib qolgan)", d.ny, 'orange')}{C('⬜ HISOBLANMADI — NARXI YOZILMAGAN', d.nn)}
        {C("➖ BOSHQA (tovar yo'q / narx mos emas)", d.boshqa)}{C('🙋 QATNASHILDI', d.qatnashildi, 'blue')}{C('🚫 QATNASHILMADI', d.qatnashilmadi)}{C('🏆 YUTILDI (shartnoma summasi)', d.yutildi, 'green')}
        {C('💔 YUTQAZILDI (chiqmadi)', d.yutqazildi, 'red')}
        <div className="card green"><div className="ct">📈 FOYDA</div><div className="cv">{fmtMoney(d.foyda)} so'm</div><div className="cs">foiz: {d.foydaFoiz}% (qatnashilgan mablag'dan)</div></div>
        <div className="card red"><div className="ct">📉 ZARAR</div><div className="cv">{fmtMoney(d.zarar)} so'm</div><div className="cs">foiz: {d.zararFoiz}%</div></div>
        <div className="card"><div className="ct">💰 SOF NATIJA (foyda − zarar)</div><div className="cv">{fmtMoney(d.sof)} so'm</div><div className="cs">Qatnashilgan mablag': {fmtMoney(d.qatnashilganMablag)} so'm</div></div>
      </div>
      <p className="check">🧮 Tekshiruv: Hisoblandi + Tasdiqlanmagan + Narx yo'q + Boshqa = {d.hisoblandi.soni + d.ny.soni + d.nn.soni + d.boshqa.soni} | Berilgan = {d.berilgan.soni} {d.hisoblandi.soni + d.ny.soni + d.nn.soni + d.boshqa.soni === d.berilgan.soni ? '✅ mos — har lot bir marta sanalgan' : '❌ MOS EMAS'}</p>
      <h3>🔔 OGOHLANTIRISHLAR</h3>
      <ul className="warn">{d.ogohlantirishlar.map((w: string) => <li key={w}>{w}</li>)}</ul>
      <h3>📈 Kunlik dinamika</h3>
      <div className="bars">{d.seriya.map((s: any) => <div className="bar" key={s.sana} title={`${s.sana}: berilgan ${s.berilgan}, hisoblandi ${s.hisoblandi}, qatnashildi ${s.qatnashildi}, yutildi ${s.yutildi}, yutqazildi ${s.yutqazildi}`}>
        <div className="b1" style={{ height: s.berilgan / max * 100 + '%' }}>{d.seriya.length <= 16 && s.berilgan > 0 && <em>{s.berilgan}</em>}</div><div className="b2" style={{ height: s.hisoblandi / max * 100 + '%' }}>{d.seriya.length <= 16 && s.hisoblandi > 0 && <em>{s.hisoblandi}</em>}</div><div className="b3" style={{ height: s.qatnashildi / max * 100 + '%' }}>{d.seriya.length <= 16 && s.qatnashildi > 0 && <em>{s.qatnashildi}</em>}</div><span>{s.sana.slice(5)}</span></div>)}</div>
      <div className="legend"><i className="b1" /> Hisoblashga berilgan <i className="b2" /> Hisoblandi <i className="b3" /> Qatnashildi</div>
      <h3>📋 LOTLAR JADVALI (filtrlar bo'yicha, yangi sanadan eskisiga)</h3>
      <table className="rep"><thead><tr><th>№</th><th>Sana</th><th>Lot nomi</th><th>Lot linki</th><th>Lot summasi</th><th>Holati</th><th>Qatnashish</th><th>Natija</th><th>Foyda</th><th>Zarar</th></tr></thead>
        <tbody>{d.lotlar.map((r: any) => <tr key={r.n}><td>{r.n}</td><td>{fmtDt(r.sana)}</td><td>{r.nomi}</td><td><a href={r.link} target="_blank" rel="noreferrer">{r.link}</a></td><td className="r">{fmtMoney(r.summa)}</td><td>{r.holat}</td><td>{r.qatnashish}</td><td>{r.natija}</td><td className="r">{fmtMoney(r.foyda)}</td><td className="r">{fmtMoney(r.zarar)}</td></tr>)}</tbody></table>
    </div>
  );
}
