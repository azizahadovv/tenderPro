import { useEffect, useState } from 'react';
import { get, post, put, del, isAdmin, resetRefs } from '../api';

const ROLES = [['ADMIN', 'Rahbar'], ['BROKER', 'Broker'], ['PRICER', 'Narxlovchi (Aziz / agent)'], ['VIEWER', "Faqat ko'rish"]];
const SETTING_LABELS: Record<string, string> = {
  bhm: "BHM (bazaviy hisoblash miqdori), so'm", 'zalog.pct': 'Garov puli %, boshlang\'ich narxdan', 'komissiya.pct': 'Vositachilik to\'lovi %, shartnoma summasidan',
  'zalog.extra.max_bhm': 'Qo\'shimcha zakalat chegarasi (BHM soni)', 'zalog.extra.threshold.pct': 'Qo\'shimcha zakalat: narx necha % past bo\'lsa',
  'status.auto.hours': 'Avto "Hisoblanmadi": necha soat qolganda', 'cutoff.hour': 'Muddati o\'tganlar kesimi (soat)',
  'autopull.enabled': 'Platformalardan avtomatik tortish', 'autopull.max_per_run': "Bir yurishda eng ko'pi nechta lot qo'shilsin", 'autopull.pages': "Har platformadan nechta sahifa o'qilsin", 'autopull.platforms': 'Platformalar (shop, auc, et, xt, coop)', 'autopull.shop.max_requests': "xarid do'koni: bir yurishda eng ko'pi nechta lot raqami tekshirilsin",
  'proxy.url': 'Ko\'prik (Cloudflare Worker) URL', 'proxy.key': 'Ko\'prik kaliti', 'fetch.mode': 'Ulanish usuli',
  'color.d1': '1 kun qolganda rangi', 'color.d2': '2 kun qolganda rangi', 'color.d3': '3 kun qolganda rangi', 'color.d4': '3 kundan keyingi rangi', 'color.expired': "Vaqti o'tganlar rangi", 'color.h1': '1 soat qolganda rangi', 'color.dup': 'Takror qator rangi',
};

const SETTING_GROUPS: [string, string, string[]][] = [
  ['Hisob-kitob', 'num', ['bhm', 'zalog.pct', 'komissiya.pct', 'zalog.extra.max_bhm', 'zalog.extra.threshold.pct']],
  ['Avtomatlar', 'num', ['status.auto.hours', 'cutoff.hour']],
  ['Avtomatik tortish (har 30 daqiqa)', 'num', ['autopull.enabled', 'autopull.max_per_run', 'autopull.pages', 'autopull.platforms', 'autopull.shop.max_requests']],
  ['Platformalarga ulanish', 'wide', ['proxy.url', 'proxy.key', 'fetch.mode']],
  ['Qator ranglari', 'color', ['color.d1', 'color.d2', 'color.d3', 'color.d4', 'color.expired', 'color.h1', 'color.dup']],
];
const FETCH_MODES = [['auto', "Avto — to'g'ridan-to'g'ri, bloklansa ko'prik orqali"], ['direct', "Faqat to'g'ridan-to'g'ri"], ['proxy', "Faqat ko'prik orqali"]];

export default function Settings() {
  const [tab, setTab] = useState<'users' | 'settings' | 'refs' | 'firms'>('settings');
  const [users, setUsers] = useState<any[]>([]);
  const [st, setSt] = useState<Record<string, string>>({});
  const [refs, setRefs] = useState<any[]>([]);
  const [firms, setFirms] = useState<any[]>([]);
  const [u, setU] = useState<any>(null);
  const [saved, setSaved] = useState('');
  const [pull, setPull] = useState('');
  const runPull = (name: string) => { setPull('Ishlayapti…'); post('/api/tools/' + name).then(r => setPull(r.msg || JSON.stringify(r))).catch(e => setPull('Xato: ' + e.message)); };
  const load = () => { resetRefs(); get('/api/admin/users').then(setUsers); get('/api/admin/settings').then(setSt); get('/api/admin/refs').then(setRefs); get('/api/admin/firms').then(setFirms); };
  useEffect(() => { if (isAdmin()) load(); }, []);
  if (!isAdmin()) return <div className="rep-page">Sozlamalar faqat rahbar uchun.</div>;
  const kinds: Record<string, string> = { BROKER: 'Brokerlar', STATUS: 'Statuslar', MOS: 'Mos keladi', CATEGORY: 'Kategoriyalar (avto-tortish shu toifalarni oladi)', KEYWORD: "Kalit so'zlar (avto-tortish: lot nomida shu so'z bo'lsa oladi)", QATNASHILDI: 'Qatnashildimi', SHARTNOMA: 'Shartnoma chiqdi', SH_HOLAT: 'Shartnoma holati' };
  // Qiymatlari avtomatlarga bog'langan ro'yxatlar — nomi o'zgarmaydi (backend ham rad etadi)
  const fixedKinds = ['STATUS', 'MOS', 'QATNASHILDI', 'SHARTNOMA', 'SH_HOLAT'];
  const setRow = (k: string, kind: string) => (
    <label className="set-row" key={k}>
      <span className="set-label">{SETTING_LABELS[k]}</span>
      <span className="set-ctl">
        {kind === 'color' && <input type="color" aria-label={SETTING_LABELS[k] + ' — rang tanlash'} value={st[k] || '#ffffff'} onChange={e => setSt({ ...st, [k]: e.target.value })} />}
        {k === 'autopull.enabled'
          ? <select className="w-wide" value={st[k] === '1' ? '1' : '0'} onChange={e => setSt({ ...st, [k]: e.target.value })}><option value="0">O'chiq</option><option value="1">Yoqilgan</option></select>
          : k === 'fetch.mode'
          ? <select className="w-wide" value={st[k] || 'auto'} onChange={e => setSt({ ...st, [k]: e.target.value })}>{FETCH_MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          : <input className={'w-' + (k === 'autopull.platforms' ? 'wide' : kind)} value={st[k] || ''} onChange={e => setSt({ ...st, [k]: e.target.value })} />}
      </span>
    </label>
  );
  const saveSettings = () => put('/api/admin/settings', st).then(() => setSaved('Saqlandi. Ranglar yangilanishi uchun sahifani yangilang.')).catch(e => setSaved('Saqlanmadi: ' + e.message));
  const xIcon = <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
  return (
    <div className="rep-page settings">
      <div className="set-wrap">
        <div className="tabs2" role="tablist">{[['settings', 'Sozlamalar'], ['users', 'Foydalanuvchilar'], ['refs', "Ro'yxatlar"], ['firms', 'Firmalar']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k as any); setSaved(''); }}>{l}</button>)}</div>

        {tab === 'settings' && <>
          {SETTING_GROUPS.map(([title, kind, keys]) => <section className="set-group" key={title}>
            <h4>{title}</h4>
            {keys.map(k => setRow(k, kind))}
            {keys[0] === 'autopull.enabled' && <>
              <p className="set-hint">Lot nomida «Ro'yxatlar» bo'limidagi kalit so'z bo'lsa yoki toifasi «Kategoriyalar»ga to'g'ri kelsa, o'z sahifasiga qo'shiladi; «Mos keladi» bo'sh qoladi. Bazada bor yoki ilgari ko'rilgan lot qayta qo'shilmaydi.</p>
              <div className="set-actions"><button type="button" onClick={() => runPull('auto-pull-dry')}>Sinov (hech narsa qo'shmaydi)</button><button type="button" onClick={() => { if (confirm('Hozir tortilsinmi? Mos lotlar jadvalga qo\'shiladi.')) runPull('auto-pull'); }}>Hozir tortish</button></div>
              {pull && <p className="set-hint" role="status">{pull}</p>}
            </>}
          </section>)}
          <div className="set-actions"><button className="primary" onClick={saveSettings}>Saqlash</button>{saved && <span className="set-saved" role="status">{saved}</span>}</div>
        </>}

        {tab === 'users' && <>
          <div className="set-bar"><button className="primary" onClick={() => setU({ role: 'BROKER', active: true })}>Yangi foydalanuvchi</button></div>
          <table className="set-table"><thead><tr><th>Login</th><th>Ism</th><th>Rol</th><th>Broker nomi</th><th>Holat</th><th></th></tr></thead>
            <tbody>{users.map(x => <tr key={x.id}><td>{x.username}</td><td>{x.fullName}</td><td>{ROLES.find(r => r[0] === x.role)?.[1]}</td><td>{x.brokerName || <span className="muted">—</span>}</td>
              <td><span className={x.active ? 'badge ok' : 'badge off'}>{x.active ? 'Faol' : 'Faol emas'}</span></td>
              <td className="acts"><button onClick={() => setU({ ...x })}>Tahrirlash</button>{x.role === 'PRICER' && <button onClick={() => post(`/api/admin/users/${x.id}/api-key`).then(r => prompt('Agent uchun API kalit (nusxalab oling):', r.apiKey))}>API kalit</button>}</td></tr>)}</tbody></table>
          {u && <div className="modal"><div className="modal-box">
            <h3>{u.id ? 'Foydalanuvchi' : 'Yangi foydalanuvchi'}</h3>
            <label>Login <input value={u.username || ''} onChange={e => setU({ ...u, username: e.target.value })} /></label>
            <label>Ism <input value={u.fullName || ''} onChange={e => setU({ ...u, fullName: e.target.value })} /></label>
            <label>Rol <select value={u.role} onChange={e => setU({ ...u, role: e.target.value })}>{ROLES.map(r => <option key={r[0]} value={r[0]}>{r[1]}</option>)}</select></label>
            <label>Broker nomi (jadvaldagi) <input value={u.brokerName || ''} onChange={e => setU({ ...u, brokerName: e.target.value })} /></label>
            <label>Parol {u.id ? '(o\'zgartirish uchun)' : ''} <input type="password" value={u.password || ''} onChange={e => setU({ ...u, password: e.target.value })} /></label>
            <label className="inline"><input type="checkbox" checked={!!u.active} onChange={e => setU({ ...u, active: e.target.checked })} /> Faol</label>
            <div className="modal-actions"><button onClick={() => setU(null)}>Bekor</button><button className="primary" onClick={() => post('/api/admin/users', u).then(() => { setU(null); load(); }).catch(e => alert(e.message))}>Saqlash</button></div>
          </div></div>}
        </>}

        {tab === 'refs' && <>
          <p className="set-hint">Nomini o'zgartirish uchun qiymat ustiga bosing — o'zgarish eski yozuvlarga ham tarqaladi. Kulrang qiymatlar avtomatlarga bog'langan, ularning nomi o'zgarmaydi.</p>
          {Object.keys(kinds).map(k => <div key={k} className="ref-block"><h4>{kinds[k]}</h4><div className="chips">
            {refs.filter(r => r.kind === k).map(r => <span className={'chip' + (fixedKinds.includes(k) ? ' fixed' : '')} key={r.id}>{fixedKinds.includes(k)
              ? <span className="chip-text" title="Tizim qiymati — avtomatlar shu nomga bog'langan, nomi o'zgarmaydi">{r.value}</span>
              : <button type="button" className="chip-text chip-edit" title="Tahrirlash (eski yozuvlarga ham tarqaladi)" onClick={() => { const v = prompt(kinds[k] + ' — tahrirlash:', r.value)?.trim(); if (v && v !== r.value) post('/api/admin/refs', { ...r, value: v }).then(load).catch(e => alert(e.message)); }}>{r.value}</button>}
              <button type="button" className="chip-x" title="O'chirish" aria-label={"O'chirish: " + r.value} onClick={() => { if (confirm('O\'chirilsinmi?')) del('/api/admin/refs/' + r.id).then(load); }}>{xIcon}</button></span>)}
            <button type="button" className="chip-add" onClick={() => { const v = prompt(kinds[k] + ' — yangi qiymat:'); if (v) post('/api/admin/refs', { kind: k, value: v, sort: refs.filter(r => r.kind === k).length + 1 }).then(load).catch(e => alert(e.message)); }}>+ Qo'shish</button></div></div>)}
        </>}

        {tab === 'firms' && <>
          <table className="set-table firms"><thead><tr><th>Firma</th><th>STIR</th><th>Faol</th></tr></thead>
            <tbody>{firms.map(f => <tr key={f.id}><td><input aria-label="Firma nomi" defaultValue={f.name} onBlur={e => post('/api/admin/firms', { ...f, name: e.target.value }).then(load)} /></td><td><input aria-label="STIR" className="num" defaultValue={f.stir || ''} onBlur={e => post('/api/admin/firms', { ...f, stir: e.target.value }).then(load)} /></td><td className="c"><input type="checkbox" aria-label="Faol" defaultChecked={f.active} onChange={e => post('/api/admin/firms', { ...f, active: e.target.checked }).then(load)} /></td></tr>)}</tbody></table>
          <div className="set-bar"><button onClick={() => { const v = prompt('Yangi firma nomi:'); if (v) post('/api/admin/firms', { name: v, sort: firms.length + 1, active: true }).then(load); }}>Firma qo'shish</button></div>
        </>}
      </div>
    </div>
  );
}
