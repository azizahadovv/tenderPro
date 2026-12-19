import { useState } from 'react';
import { post, setToken } from '../api';

export default function Login({ onDone }: { onDone: () => void }) {
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { const r = await post('/api/auth/login', { username: u, password: p }); setToken(r.token); localStorage.setItem('user', JSON.stringify(r.user)); onDone(); }
    catch (x: any) { setErr(x.message); }
  };
  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1>BrokerPro</h1>
        <input placeholder="Login" value={u} onChange={e => setU(e.target.value)} autoFocus />
        <input placeholder="Parol" type="password" value={p} onChange={e => setP(e.target.value)} />
        {err && <div className="err">{err}</div>}
        <button className="primary" type="submit">Kirish</button>
      </form>
    </div>
  );
}
