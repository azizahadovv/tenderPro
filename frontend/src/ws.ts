import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { wsUrl, token, resetRefs, currentUser } from './api';

type Listener = (sheet: string) => void;
const listeners = new Set<Listener>();
let client: Client | null = null;

export function startWs() {
  if (client) return;
  const http = wsUrl().replace(/^ws/, 'http');
  client = new Client({
    webSocketFactory: () => new SockJS(http + '?token=' + token()),
    reconnectDelay: 5000,
    onConnect: () => {
      client!.subscribe('/topic/sheet', m => { try { const b = JSON.parse(m.body); if (b.sheet === '*') resetRefs(); listeners.forEach(l => l(b.sheet)); } catch {} });
      client!.subscribe('/topic/presence', m => {
        try {
          const b = JSON.parse(m.body) as Presence;
          if (!b || !b.id || b.id === tabId) return;
          if (b.gone) pres.delete(b.id); else pres.set(b.id, { ...b, t: Date.now() });
          emitPres();
        } catch {}
      });
      publishPres();
    },
  });
  client.activate();
  setInterval(() => { publishPres(); emitPres(); }, 8000);
  window.addEventListener('beforeunload', () => { myPres = null; publishPres(); });
}
export function onSheetChanged(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }

// --- Kim qaysi katakda turgani (GSH'dagi rangli ko'rsatkichlar kabi) ---
export type Presence = { id: string; user: string; sheet: string; row: string; col: string; t: number; gone?: boolean };
/** shu brauzer oynasining identifikatori (bitta akkaunt ikki oynada ochilsa ham alohida ko'rinadi) */
export const tabId = Math.random().toString(36).slice(2, 10);
const pres = new Map<string, Presence>();
const presListeners = new Set<(list: Presence[]) => void>();
let myPres: Presence | null = null;
function emitPres() {
  const now = Date.now();
  for (const [k, v] of pres) if (now - v.t > 25000) pres.delete(k);
  const list = [...pres.values()];
  presListeners.forEach(l => l(list));
}
function publishPres() {
  if (!client || !client.connected) return;
  const body = myPres ? { ...myPres, t: Date.now() } : { id: tabId, gone: true };
  try { client.publish({ destination: '/topic/presence', body: JSON.stringify(body) }); } catch {}
}
export function onPresence(l: (list: Presence[]) => void) { presListeners.add(l); l([...pres.values()]); return () => { presListeners.delete(l); }; }
export function setPresence(p: { sheet: string; row: string; col: string } | null) {
  const u = currentUser();
  myPres = p ? { ...p, id: tabId, user: u?.fullName || u?.username || '?', t: Date.now() } : null;
  publishPres();
}
const PRES_COLORS = ['#e8710a', '#9334e6', '#12b5cb', '#e52592', '#188038', '#c5221f', '#b06000', '#3949ab'];
export function presenceColor(id: string) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return PRES_COLORS[h % PRES_COLORS.length]; }
