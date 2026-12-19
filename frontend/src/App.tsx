import { useEffect, useState } from 'react';
import { currentUser, logout, token } from './api';
import { startWs } from './ws';
import Login from './components/Login';
import LotSheet from './sheets/LotSheet';
import QtSheet from './sheets/QtSheet';
import ContractsSheet from './sheets/ContractsSheet';
import QuestionsSheet from './sheets/QuestionsSheet';
import PriceReportsSheet from './sheets/PriceReportsSheet';
import LogSheet from './sheets/LogSheet';
import Dashboard from './sheets/Dashboard';
import Daily from './sheets/Daily';
import Zalog from './sheets/Zalog';
import Settings from './sheets/Settings';

const TABS = ['📊 Dashboard', '📅 Kunlik hisobot', "Elektron Do'kon", 'Auksion', 'Tender', 'Hisoblansin', 'Qatnashishga tayyor', "Qatnashishga tayyor muddati o'tganlar",
  'CHiqgan shartnoma holati', 'Savollar', 'Hisobot-in-price', 'Zalog paneli', 'Arxiv', 'LOG', 'SYNC_LOG', 'Sozlamalar'];

export default function App() {
  const [authed, setAuthed] = useState(!!token());
  const [tab, setTab] = useState(localStorage.getItem('tab') || '📊 Dashboard');
  useEffect(() => { if (authed) startWs(); }, [authed]);
  useEffect(() => { localStorage.setItem('tab', tab); }, [tab]);
  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  const u = currentUser();
  const body = () => {
    switch (tab) {
      case '📊 Dashboard': return <Dashboard />;
      case '📅 Kunlik hisobot': return <Daily />;
      case 'Qatnashishga tayyor': return <QtSheet expired={false} />;
      case "Qatnashishga tayyor muddati o'tganlar": return <QtSheet expired={true} />;
      case 'CHiqgan shartnoma holati': return <ContractsSheet />;
      case 'Savollar': return <QuestionsSheet />;
      case 'Hisobot-in-price': return <PriceReportsSheet />;
      case 'Zalog paneli': return <Zalog />;
      case 'LOG': return <LogSheet />;
      case 'SYNC_LOG': return <LogSheet sync />;
      case 'Sozlamalar': return <Settings />;
      default: return <LotSheet sheet={tab} key={tab} />;
    }
  };
  return (
    <div className="app">
      <header>
        <span className="brand">BrokerPro</span>
        <span className="title">{tab}</span>
        <span className="user">{u?.fullName} ({u?.role}) <button onClick={logout}>Chiqish</button></span>
      </header>
      <main>{body()}</main>
      <nav className="tabs">{TABS.filter(t => t !== 'Sozlamalar' && t !== 'SYNC_LOG' || u?.role === 'ADMIN').map(t => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>
    </div>
  );
}
