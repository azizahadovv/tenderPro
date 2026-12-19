import { fmtDt, fmtMoney } from '../api';

/** Tanlangan lot haqida to'liq ma'lumot (Sheets'dagi katak izohlari o'rnida) */
export default function LotPanel({ lot, onClose }: { lot: any; onClose: () => void }) {
  const link = lot.link || lot.lotLink;
  return (
    <aside className="lot-panel">
      <div className="lp-head"><b>№{lot.seqNo}</b> <a href={link} target="_blank" rel="noreferrer">{link}</a><button onClick={onClose}>✕</button></div>
      <h3>{lot.name}</h3>
      <div className="lp-grid">
        <span>Soni</span><b>{lot.qty}</b>
        <span>Narxi</span><b>{fmtMoney(lot.price)}</b>
        <span>Summasi</span><b>{fmtMoney(lot.total)}</b>
        <span>Tugash</span><b>{fmtDt(lot.endTime)}</b>
        <span>Buyurtmachi</span><b>{lot.buyer}</b>
        <span>Status</span><b>{lot.status}</b>
        <span>Bizning narx</span><b>{lot.ourPrice}</b>
      </div>
      {lot.note && <p><b>Izoh:</b> {lot.noteUrl ? <a href={lot.noteUrl} target="_blank" rel="noreferrer">{lot.note}</a> : lot.note}</p>}
      {lot.cNote && <details open><summary>Platforma ma'lumoti</summary><pre>{lot.cNote}</pre></details>}
      {lot.lotDesc && <details open><summary>Lot tavsifi</summary>{lot.lotDescUrl ? <a href={lot.lotDescUrl} target="_blank" rel="noreferrer">{lot.lotDesc}</a> : <pre>{lot.lotDesc}</pre>}</details>}
    </aside>
  );
}
