import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent } from 'react';
import {
  DataEditor, GridCellKind, type GridCell, type GridColumn, type Item, type EditableGridCell, type Theme, type GridSelection, CompactSelection,
} from '@glideapps/glide-data-grid';
import { selectRenderer, noteGridKey, type SelectCell } from './SelectCell';
import '@glideapps/glide-data-grid/dist/index.css';
import { fmtDt, fmtMoney, get, post, patch, del, isAdmin } from '../api';
import FormatBar, { type CellFmt, type Stats, DEFAULT_PT } from './FormatBar';
import ColumnFilter, { useFilters } from './ColumnFilter';
import ChartView, { type ChartType } from './ChartView';
import { evalFormula, checkFormula, toStored, toA1, FxError } from '../formula';
import { onPresence, setPresence, presenceColor, onSheetChanged, type Presence } from '../ws';

export type ColKind = 'text' | 'number' | 'money' | 'date' | 'select' | 'link' | 'pct' | 'multiline';
export type ColDef<R = any> = {
  key: string;
  title: string;
  width?: number;
  kind?: ColKind;
  options?: string[] | { value: string; label: string }[];
  editable?: boolean | ((row: R) => boolean);
  /** matn ustiga sichqoncha borganda ko'rsatiladigan izoh maydoni */
  tooltipKey?: string;
  /** havola kaliti (matn + url) */
  urlKey?: string;
  dec?: number;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
};

export type Edit = { row: any; key: string; value: string };

type Props<R> = {
  columns: ColDef<R>[];
  rows: R[];
  onEdit?: (edits: Edit[]) => Promise<void> | void;
  /** oxirgi "yangi qator"ga yozilganda (link kiritish) */
  onAppend?: (values: string[]) => Promise<void> | void;
  appendHint?: string;
  rowColor?: (row: R) => string | undefined;
  rowText?: (row: R) => string | undefined;
  freeze?: number;
  height?: string;
  search?: string;
  /** berilsa — ustun filtrlari shu nom ostida (akkaunt bo'yicha) localStorage'da saqlanadi */
  filterId?: string;
  /** ustun nomlari qatori ko'rsatilmaydi (faqat A, B, C… harflari) — erkin tuzilgan jadvallar uchun */
  noTitles?: boolean;
  /** qator butun kenglikka yoyilgan bitta matn bo'lsa (birlashtirilgan katak kabi) — o'sha matn */
  spanText?: (row: R) => string | undefined;
  /** filtr va qidiruvdan keyin ko'rinayotgan qatorlar soni */
  onCount?: (n: number) => void;
  onRowClick?: (row: R) => void;
  rowHeight?: number;
  contextMenu?: (row: R, x: number, y: number) => void;
};

const renderers = [selectRenderer];

const LETTER_H = 22, TITLE_H = 26;
/** ustun harfi: 0 -> A, 25 -> Z, 26 -> AA */
function colLetter(i: number): string { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }

// Google Sheets ko'rinishi: Arial 13px, ingichka kulrang chiziqlar, och kulrang sarlavha
const theme: Partial<Theme> = {
  accentColor: '#1a73e8', accentLight: 'rgba(26, 115, 232, 0.14)', textDark: '#202124', textMedium: '#5f6368', textLight: '#80868b',
  bgCell: '#ffffff', bgHeader: '#f8f9fa', bgHeaderHasFocus: '#e1e5ea', bgHeaderHovered: '#f1f3f4', textHeader: '#444746',
  borderColor: '#e1e1e1', horizontalBorderColor: '#e1e1e1', fontFamily: 'Arial, sans-serif', baseFontStyle: '13px', headerFontStyle: 'bold 13px', markerFontStyle: '11px', cellHorizontalPadding: 5, lineHeight: 1.3,
};

/** filtr ro'yxatida ko'rinadigan matn */
function filterText(c: ColDef, r: any): string {
  const raw = r[c.key];
  if (raw === null || raw === undefined || raw === '') return '';
  if (c.kind === 'date') return fmtDt(raw);
  return String(raw);
}

function rowSearchText(r: any) { return Object.values(r || {}).map(v => (v === null || v === undefined) ? '' : String(v)).join(' ').toLowerCase(); }

export default function SheetGrid<R extends Record<string, any>>(p: Props<R>) {
  const { onAppend, rowColor, rowText, freeze = 0, search = '' } = p;
  // --- erkin ustunlar: xodim qo'shgan ustunlar va ularning qiymatlari serverda saqlanadi ---
  const [extra, setExtra] = useState<{ columns: { id: number; title: string }[]; cells: { col: number; rowKey: string; value: string }[] }>({ columns: [], cells: [] });
  useEffect(() => {
    if (!p.filterId) { setExtra({ columns: [], cells: [] }); return; }
    const sheet = p.filterId;
    const loadX = () => get('/api/extra?sheet=' + encodeURIComponent(sheet)).then(setExtra).catch(() => {});
    loadX();
    return onSheetChanged(sh => { if (sh === 'extra:' + sheet) loadX(); });
  }, [p.filterId]);
  const canEditSheet = !!p.onEdit;
  const columns: ColDef<R>[] = useMemo(() => extra.columns.length
    ? [...p.columns, ...extra.columns.map(c => ({ key: 'x:' + c.id, title: c.title, width: 140, kind: 'text', editable: canEditSheet } as ColDef<R>))]
    : p.columns, [p.columns, extra.columns, canEditSheet]);
  const rows: R[] = useMemo(() => {
    if (!extra.columns.length) return p.rows;
    const by = new Map<string, Record<string, string>>();
    for (const c of extra.cells) { let o = by.get(c.rowKey); if (!o) by.set(c.rowKey, o = {}); o['x:' + c.col] = c.value; }
    return p.rows.map(r => { const ex = by.get(String(r.id ?? '')); const o: any = { ...r }; for (const c of extra.columns) o['x:' + c.id] = ex?.['x:' + c.id] ?? ''; return o as R; });
  }, [p.rows, extra]);
  const baseOnEdit = p.onEdit;
  const onEdit = baseOnEdit ? async (edits: Edit[]) => {
    const ex = edits.filter(e => e.key.startsWith('x:')), base = edits.filter(e => !e.key.startsWith('x:'));
    if (ex.length && p.filterId) {
      const items = ex.map(e => ({ col: Number(e.key.slice(2)), rowKey: String(e.row.id ?? ''), value: e.value }));
      setExtra(cur => { const m = new Map(cur.cells.map(c => [c.col + '\u0000' + c.rowKey, c])); for (const it of items) { if (it.value === '') m.delete(it.col + '\u0000' + it.rowKey); else m.set(it.col + '\u0000' + it.rowKey, it); } return { columns: cur.columns, cells: [...m.values()] }; });
      await post('/api/extra/cells', { sheet: p.filterId, items });
    }
    if (base.length) await baseOnEdit(base);
  } : undefined;
  const [filters, setFilters] = useFilters(p.filterId);
  const [menu, setMenu] = useState<{ col: number; x: number; y: number } | null>(null);
  // masshtab — shu brauzerda saqlanadi
  const [zoom, setZoomState] = useState<number>(() => { const z = Number(localStorage.getItem('zoom')); return z >= 0.5 && z <= 2 ? z : 1; });
  const setZoom = (z: number) => { setZoomState(z); localStorage.setItem('zoom', String(z)); };
  const fs = Math.round(13 * zoom);
  // katak bezagi — serverda saqlanadi, hamma xodimga bir xil ko'rinadi
  const [formats, setFormats] = useState<Map<string, CellFmt>>(new Map());
  const fmtKey = (rowId: any, col: string) => String(rowId ?? '') + '\u0000' + col;
  useEffect(() => {
    if (!p.filterId) { setFormats(new Map()); return; }
    const sheet = p.filterId;
    const loadF = () => get<{ rowKey: string; col: string; fmt: string }[]>('/api/formats?sheet=' + encodeURIComponent(sheet)).then(list => {
      const m = new Map<string, CellFmt>();
      for (const x of list) { try { m.set(fmtKey(x.rowKey, x.col), JSON.parse(x.fmt)); } catch { /* buzilgan yozuv */ } }
      setFormats(m);
    }).catch(() => {});
    loadF();
    return onSheetChanged(sh => { if (sh === 'fmt:' + sheet) loadF(); });
  }, [p.filterId]);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const [selection, setSelection] = useState<GridSelection>({ columns: CompactSelection.empty(), rows: CompactSelection.empty() });
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const hoverTimer = useRef<any>(null);

  const view = useMemo(() => {
    let v = rows.map((r, i) => ({ r, i }));
    for (const k of Object.keys(filters)) {
      const c = columns.find(x => x.key === k); if (!c) continue;
      const hid = new Set(filters[k]);
      v = v.filter(x => !hid.has(filterText(c, x.r)));
    }
    const s = search.trim().toLowerCase();
    if (s) v = v.filter(x => rowSearchText(x.r).includes(s));
    if (sort) {
      const c = columns[sort.col];
      v = [...v].sort((a, b) => {
        const av = a.r[c.key], bv = b.r[c.key];
        if (av === bv) return 0;
        if (av === null || av === undefined || av === '') return 1;
        if (bv === null || bv === undefined || bv === '') return -1;
        if (c.kind === 'date') return (new Date(av).getTime() - new Date(bv).getTime()) * sort.dir;
        if (c.kind === 'number' || c.kind === 'money' || c.kind === 'pct') return (Number(av) - Number(bv)) * sort.dir;
        return String(av).localeCompare(String(bv), 'ru') * sort.dir;
      });
    }
    return v;
  }, [rows, search, sort, columns, filters]);

  const idIndex = useMemo(() => { const m = new Map<string, number>(); view.forEach((it, i) => m.set(String(it.r.id ?? ''), i)); return m; }, [view]);
  const colIndex = useMemo(() => { const m = new Map<string, number>(); columns.forEach((c, i) => m.set(c.key, i)); return m; }, [columns]);
  // vertikal (va to'rtburchak) birlashtirish: chap yuqori katakda qatorlar identifikatorlari saqlanadi;
  // saralash yoki filtr tufayli o'sha qatorlar yonma-yon turmay qolsa — birlashtirish chizilmaydi
  type VBlock = { top: number; n: number; a: number; b: number };
  const vblocks = useMemo(() => {
    const m = new Map<string, VBlock>();
    for (const [k, f] of formats) {
      if (!f.mk || f.mk.length < 2) continue;
      const [rowKey, colKey] = k.split('\u0000');
      const a = colIndex.get(colKey), top = idIndex.get(rowKey);
      if (a === undefined || top === undefined || f.mk[0] !== rowKey) continue;
      if (!f.mk.every((id, i) => view[top + i] && String(view[top + i].r.id ?? '') === id)) continue;
      let b = f.m && f.m > 1 ? Math.min(columns.length - 1, a + f.m - 1) : a;
      if (a < freeze && b >= freeze) b = a;
      const blk = { top, n: f.mk.length, a, b };
      for (let i = 0; i < blk.n; i++) for (let x = a; x <= b; x++) m.set(x + ':' + (top + i), blk);
    }
    return m;
  }, [formats, columns, view, idIndex, colIndex, freeze]);
  const rowHRef = useRef<(i: number) => number>(() => 24);

  // formulalar: natija har bir brauzerda jonli hisoblanadi (bazadagi qiymat o'zgarmaydi)
  const calc = useMemo(() => {
    let any = false; for (const f of formats.values()) if (f.fx) { any = true; break; }
    if (!any) return null;
    const cache = new Map<string, { v?: any; err?: string }>();
    const rawVal = (c: ColDef<R>, r: any) => {
      const raw = r[c.key]; if (raw === null || raw === undefined || raw === '') return null;
      if (c.kind === 'number' || c.kind === 'money' || c.kind === 'pct') { const n = Number(raw); return isFinite(n) ? n : String(raw); }
      if (c.kind === 'date') return fmtDt(raw);
      return typeof raw === 'number' ? raw : String(raw);
    };
    const cell = (colKey: string, rowId: string, stack: string[]): any => {
      const ci = colIndex.get(colKey), ri = idIndex.get(rowId);
      if (ci === undefined || ri === undefined) throw new FxError('#REF!');
      const k = fmtKey(rowId, colKey); const f = formats.get(k);
      if (!f?.fx) return rawVal(columns[ci], view[ri].r);
      const hit = cache.get(k); if (hit) { if (hit.err) throw new FxError(hit.err); return hit.v; }
      if (stack.includes(k)) throw new FxError('#CYCLE!');
      const st = [...stack, k];
      try {
        const v = evalFormula(f.fx, {
          ref: (c, r) => cell(c, r, st),
          range: (c1, r1, c2, r2) => {
            const x1 = colIndex.get(c1), x2 = colIndex.get(c2), y1 = idIndex.get(r1), y2 = idIndex.get(r2);
            if (x1 === undefined || x2 === undefined || y1 === undefined || y2 === undefined) throw new FxError('#REF!');
            const out: any[] = [];
            for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) out.push(cell(columns[x].key, String(view[y].r.id ?? ''), st));
            return out;
          },
        });
        cache.set(k, { v }); return v;
      } catch (e: any) { const code = e instanceof FxError ? e.code : '#ERROR!'; cache.set(k, { err: code }); throw new FxError(code); }
    };
    return (colKey: string, rowId: string): { v?: any; err?: string } => { try { return { v: cell(colKey, rowId, []) }; } catch (e: any) { return { err: e instanceof FxError ? e.code : '#ERROR!' }; } };
  }, [formats, view, columns, idIndex, colIndex]);
  /** katak qiymati: formula bo'lsa — hisoblangan natija */
  const valAt = (x: number, y: number): any => {
    const c = columns[x], item = view[y]; if (!c || !item) return null;
    if (calc && formats.get(fmtKey(item.r.id, c.key))?.fx) { const r = calc(c.key, String(item.r.id ?? '')); return r.err ? null : r.v; }
    return item.r[c.key];
  };
  const fxAllowed = (c: ColDef<R>) => !c.kind || c.kind === 'text' || c.kind === 'multiline' || c.kind === 'number' || c.kind === 'money';

  // formula natijasini bazaga ham yozish: hisoblangan qiymat saqlangan qiymatdan farq qilsa — yangilanadi
  const synced = useRef(new Map<string, string>());
  useEffect(() => {
    if (!calc || !onEdit) return;
    const t = setTimeout(() => {
      const edits: Edit[] = [];
      for (const [k, f] of formats) {
        if (!f.fx) continue;
        const [rowKey, colKey] = k.split('\u0000');
        const y = idIndex.get(rowKey), x = colIndex.get(colKey); if (x === undefined || y === undefined) continue;
        const c = columns[x], item = view[y];
        if (!fxAllowed(c) || !isEditable(c, item.r)) continue;
        const res = calc(colKey, rowKey); if (res.err) continue;
        const raw = item.r[c.key]; const rawEmpty = raw === null || raw === undefined || raw === '';
        let val: string;
        if (c.kind === 'number' || c.kind === 'money') {
          if (res.v === null || res.v === undefined || res.v === '') val = '';
          else {
            const n = typeof res.v === 'number' ? res.v : typeof res.v === 'string' ? Number(res.v.replace(/\s/g, '').replace(',', '.')) : NaN;
            if (!isFinite(n)) continue; // son ustuniga matn natija yozilmaydi
            const k10 = c.kind === 'money' ? 100 : 1000; const r = Math.round(n * k10) / k10;
            if (!rawEmpty && Math.abs(Number(raw) - r) < 1e-9) continue;
            val = String(r);
          }
          if (val === '' && rawEmpty) continue;
        } else {
          val = res.v === null || res.v === undefined ? '' : typeof res.v === 'boolean' ? (res.v ? 'TRUE' : 'FALSE') : typeof res.v === 'number' ? String(Math.round(res.v * 1e10) / 1e10) : String(res.v);
          if (val === (rawEmpty ? '' : String(raw))) continue;
        }
        if (synced.current.get(k) === val) continue; // bir xil qiymat qayta-qayta yozilmaydi
        synced.current.set(k, val);
        edits.push({ row: item.r, key: c.key, value: val });
      }
      if (edits.length) Promise.resolve(onEdit(edits)).catch(() => {});
    }, 700);
    return () => clearTimeout(t);
  }, [calc, view, formats]);

  const onCount = p.onCount;
  useEffect(() => { onCount?.(view.length); }, [view.length, onCount]);


  const gridCols: GridColumn[] = useMemo(() => columns.map((c, i) => ({
    title: c.title + (sort && sort.col === i ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''),
    id: c.key,
    width: Math.round((colWidths[c.key] ?? c.width ?? 120) * zoom),
  })), [columns, colWidths, sort, zoom]);

  const isEditable = (c: ColDef<R>, row: R) => !!onEdit && (typeof c.editable === 'function' ? c.editable(row) : !!c.editable);

  const getCell = useCallback(([col, rowIdx]: Item): GridCell => {
    const c = columns[col];
    const item = view[rowIdx];
    if (!item) return { kind: GridCellKind.Text, data: '', displayData: '', allowOverlay: false };
    const r = item.r;
    const ro = !isEditable(c, r);
    const sp = p.spanText?.(r);
    if (sp !== undefined) return { kind: GridCellKind.Text, data: sp, displayData: sp, allowOverlay: !ro, readonly: ro, span: [0, columns.length - 1], themeOverride: { baseFontStyle: 'bold 13px' } };
    const raw = r[c.key];
    const text = raw === null || raw === undefined ? '' : String(raw);
    const kind = c.kind || 'text';
    const themeOverride = c.bold ? { baseFontStyle: 'bold 13px' } : undefined;
    switch (kind) {
      case 'money': return { kind: GridCellKind.Number, data: raw === null || raw === undefined || raw === '' ? undefined : Number(raw), displayData: fmtMoney(raw, c.dec ?? 0) as string, allowOverlay: !ro, readonly: ro, contentAlign: 'right', themeOverride };
      case 'number': return { kind: GridCellKind.Number, data: raw === null || raw === undefined || raw === '' ? undefined : Number(raw), displayData: text, allowOverlay: !ro, readonly: ro, contentAlign: 'right', themeOverride };
      case 'pct': return { kind: GridCellKind.Text, data: text, displayData: raw === null || raw === undefined || raw === '' ? '' : (Number(raw) * (c.dec === -1 ? 100 : 1)).toFixed(c.dec === -1 ? 0 : 2) + ' %', allowOverlay: !ro, readonly: ro, contentAlign: 'right', themeOverride };
      case 'date': return { kind: GridCellKind.Text, data: fmtDt(raw), displayData: fmtDt(raw), allowOverlay: !ro, readonly: ro, themeOverride };
      case 'link': {
        const url = c.urlKey ? r[c.urlKey] : (text.startsWith('http') ? text : undefined);
        if (url) return { kind: GridCellKind.Uri, data: url, displayData: text || url, allowOverlay: !ro, readonly: ro, hoverEffect: true, onClickUri: (a) => { window.open(url, '_blank'); a.preventDefault(); } } as GridCell;
        return { kind: GridCellKind.Text, data: text, displayData: text, allowOverlay: !ro, readonly: ro, themeOverride };
      }
      case 'select': {
        if (ro) return { kind: GridCellKind.Text, data: text, displayData: text, allowOverlay: false, readonly: true, themeOverride };
        const opts = (c.options || []) as any[];
        const cell: SelectCell = { kind: GridCellKind.Custom, allowOverlay: true, copyData: text, readonly: false, data: { kind: 'select-cell', value: text, options: opts.map(o => typeof o === 'string' ? { value: o, label: o } : o) } };
        return cell;
      }
      case 'multiline': return { kind: GridCellKind.Text, data: text, displayData: text.replace(/\n/g, ' ⏎ '), allowOverlay: true, readonly: ro, allowWrapping: false, themeOverride };
      default: return { kind: GridCellKind.Text, data: text, displayData: text, allowOverlay: true, readonly: ro, themeOverride, contentAlign: c.align };
    }
  }, [columns, view, onEdit, p.spanText]);

  const cellValue = (cell: EditableGridCell | GridCell): string => {
    if (cell.kind === GridCellKind.Number) return cell.data === undefined || cell.data === null ? '' : String(cell.data);
    if (cell.kind === GridCellKind.Custom) return String((cell.data as any)?.value ?? '');
    if (cell.kind === GridCellKind.Uri || cell.kind === GridCellKind.Text) return String(cell.data ?? '');
    return '';
  };

  // Tanlangan katak Sheets'dagidek: rangi o'zgarmaydi, atrofida qalin ko'k ramka
  // --- boshqa xodimlar qaysi katakda turgani ---
  const [others, setOthers] = useState<Presence[]>([]);
  useEffect(() => onPresence(list => setOthers(list.filter(o => o.sheet === p.filterId))), [p.filterId]);
  const curCell = selection.current?.cell;
  const curRowId = curCell && view[curCell[1]] ? String(view[curCell[1]].r.id ?? '') : '';
  const curColKey = curCell ? columns[curCell[0]]?.key ?? '' : '';
  useEffect(() => {
    if (!p.filterId) return;
    setPresence(curRowId && curColKey ? { sheet: p.filterId, row: curRowId, col: curColKey } : { sheet: p.filterId, row: '', col: '' });
  }, [p.filterId, curRowId, curColKey]);
  useEffect(() => () => setPresence(null), []);
  const othersAt = useMemo(() => { const m = new Map<string, Presence>(); for (const o of others) if (o.row && o.col) m.set(o.row + '\u0000' + o.col, o); return m; }, [others]);

  // Tanlangan katak GSH'dagidek: rangi o'zgarmaydi, atrofida qalin ko'k ramka; boshqa xodim turgan katak — uning rangida ramka va ismi
  const tickBusy = useRef(false);
  const drawCell = useCallback((args: any, drawContent: () => void) => {
    const cur = selection.current?.cell;
    const mine = !!cur && cur[0] === args.col && cur[1] === args.row;
    const { ctx, rect, theme: th } = args;
    const blk = vblocks.size ? vblocks.get(args.col + ':' + args.row) : undefined;
    // bitta chizish yurishidagi hamma katak bir xil "tick" oladi (chiziq chizuvchi shu yurishning yozuvlarinigina o'qiydi)
    const g = globalThis as any;
    if (!tickBusy.current) { tickBusy.current = true; g.__sgTick = (g.__sgTick || 0) + 1; Promise.resolve().then(() => { tickBusy.current = false; }); }
    const fItem = view[args.row]; const fCol = columns[args.col];
    const ff = fItem && fCol && formats.size ? formats.get(fmtKey(fItem.r.id, fCol.key)) : undefined;
    if (blk && args.row > blk.top) { // blok ichidagi gorizontal chiziq chizilmasin (GSH'dagi kabi)
      let sk = (ctx as any).__sgSkip;
      if (!sk || sk.tick !== g.__sgTick) sk = (ctx as any).__sgSkip = { tick: g.__sgTick, rects: [] };
      sk.rects.push([rect.x + 1, rect.y, rect.width - 1, 1]);
    }
    if (blk) {
      // birlashtirilgan blok: har bir katak o'z bo'lagini chizadi, matn butun blok o'rtasida turadi
      let above = 0, total = 0;
      for (let i = 0; i < blk.n; i++) { const h = rowHRef.current(blk.top + i); if (blk.top + i < args.row) above += h; total += h; }
      const cell = args.cell as any; const top = view[blk.top];
      const text = cell.kind === GridCellKind.Custom ? String(cell.copyData ?? '') : String(cell.displayData ?? cell.data ?? '');
      ctx.save();
      ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.width, rect.height); ctx.clip();
      ctx.fillStyle = cell.themeOverride?.bgCell || (top && rowColor?.(top.r)) || '#ffffff';
      ctx.fillRect(rect.x + 1, rect.y, rect.width - 1, rect.height);
      if (text) {
        ctx.font = `${th.baseFontStyle} ${th.fontFamily}`; ctx.textBaseline = 'middle';
        ctx.fillStyle = cell.themeOverride?.textDark || (top && rowText?.(top.r)) || '#202124';
        const al = cell.contentAlign || (cell.kind === GridCellKind.Number ? 'right' : 'left');
        ctx.textAlign = al;
        ctx.fillText(text, al === 'right' ? rect.x + rect.width - 6 : al === 'center' ? rect.x + rect.width / 2 : rect.x + 6, rect.y - above + total / 2);
      }
      ctx.restore();
    } else if (ff?.r) {
      // burilgan matn: mazmunni o'zimiz chizamiz (GSH: matn katak pastiga tayanadi)
      const cell = args.cell as any;
      const text = cell.kind === GridCellKind.Custom ? String(cell.copyData ?? '') : String(cell.displayData ?? cell.data ?? '');
      ctx.save();
      ctx.beginPath(); ctx.rect(rect.x + 1, rect.y + 1, rect.width - 1, rect.height - 1); ctx.clip();
      if (mine) { ctx.fillStyle = th.bgCell; ctx.fillRect(rect.x + 1, rect.y + 1, rect.width - 1, rect.height - 1); }
      if (text) {
        ctx.font = `${th.baseFontStyle} ${th.fontFamily}`; ctx.fillStyle = th.textDark; ctx.textBaseline = 'middle';
        const px = parseFloat(String(th.baseFontStyle).match(/([\d.]+)px/)?.[1] || '13');
        const al = cell.contentAlign || 'center';
        const ax = al === 'right' ? rect.x + rect.width - 6 - px / 2 : al === 'left' ? rect.x + 6 + px / 2 : rect.x + rect.width / 2;
        const bottom = rect.y + rect.height - 5;
        if (ff.r === 'v') { // harflar ustma-ust
          const chars = [...text].slice(0, 60); const lh = px * 1.15;
          ctx.textAlign = 'center';
          chars.forEach((ch, i) => ctx.fillText(ch, ax, bottom - (chars.length - i - 0.5) * lh));
        } else {
          const deg = Number(ff.r) || 0; const rad = -deg * Math.PI / 180;
          if (Math.abs(deg) === 90) { ctx.translate(ax, bottom); ctx.rotate(rad); ctx.textAlign = deg > 0 ? 'left' : 'right'; ctx.fillText(text, 0, 0); }
          else if (deg > 0) { ctx.translate(rect.x + 6 + px / 2, bottom - px / 3); ctx.rotate(rad); ctx.textAlign = 'left'; ctx.fillText(text, 0, 0); }
          else { ctx.translate(rect.x + 6 + px / 3, rect.y + 5 + px / 2); ctx.rotate(rad); ctx.textAlign = 'left'; ctx.fillText(text, 0, 0); }
        }
      }
      ctx.restore();
    } else {
      if (mine) { ctx.save(); ctx.fillStyle = th.bgCell; ctx.fillRect(rect.x + 1, rect.y + 1, rect.width - 1, rect.height - 1); ctx.restore(); }
      drawContent();
    }
    if (mine) {
      ctx.save();
      ctx.strokeStyle = '#1a73e8'; ctx.lineWidth = 2;
      ctx.strokeRect(rect.x + 1.5, rect.y + 1.5, rect.width - 2, rect.height - 2);
      ctx.restore();
    }
    if (ff) {
      ctx.save();
      if (ff.s || ff.u || ff.l) { // ustiga / tagiga chizish, havola
        const cell = args.cell as any;
        const text = String(cell.displayData ?? cell.copyData ?? cell.data ?? '');
        if (text && !ff.w && !ff.r) {
          const px = Math.round((ff.fz ? ff.fz * 13 / DEFAULT_PT : 13) * zoom);
          ctx.font = `${ff.i ? 'italic ' : ''}${ff.b ? 'bold ' : ''}${px}px ${ff.ff || 'Arial'}, sans-serif`;
          const w = Math.min(rect.width - 10, ctx.measureText(text).width);
          const al = cell.contentAlign || (cell.kind === GridCellKind.Number ? 'right' : 'left');
          const x0 = al === 'right' ? rect.x + rect.width - 5 - w : al === 'center' ? rect.x + (rect.width - w) / 2 : rect.x + 5;
          const mid = rect.y + rect.height / 2;
          ctx.strokeStyle = ff.c || (ff.l ? '#1155cc' : th.textDark); ctx.lineWidth = 1;
          ctx.beginPath();
          if (ff.s) { ctx.moveTo(x0, mid + 0.5); ctx.lineTo(x0 + w, mid + 0.5); }
          if (ff.u || ff.l) { ctx.moveTo(x0, mid + px / 2 + 1.5); ctx.lineTo(x0 + w, mid + px / 2 + 1.5); }
          ctx.stroke();
        }
      }
      if (ff.bt || ff.br || ff.bb || ff.bl) {
        ctx.strokeStyle = '#000000'; ctx.lineWidth = 1; ctx.beginPath();
        if (ff.bt) { ctx.moveTo(rect.x, rect.y + 0.5); ctx.lineTo(rect.x + rect.width, rect.y + 0.5); }
        if (ff.bb) { ctx.moveTo(rect.x, rect.y + rect.height - 0.5); ctx.lineTo(rect.x + rect.width, rect.y + rect.height - 0.5); }
        if (ff.bl) { ctx.moveTo(rect.x + 1.5, rect.y); ctx.lineTo(rect.x + 1.5, rect.y + rect.height); }
        if (ff.br) { ctx.moveTo(rect.x + rect.width - 0.5, rect.y); ctx.lineTo(rect.x + rect.width - 0.5, rect.y + rect.height); }
        ctx.stroke();
      }
      if (ff.n) { // izoh belgisi — o'ng yuqori burchakdagi uchburchak
        ctx.fillStyle = '#f9ab00'; ctx.beginPath(); ctx.moveTo(rect.x + rect.width - 8, rect.y + 1); ctx.lineTo(rect.x + rect.width - 1, rect.y + 1); ctx.lineTo(rect.x + rect.width - 1, rect.y + 8); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    if (othersAt.size) {
      const item = view[args.row]; const c = columns[args.col];
      const o = item && c ? othersAt.get(String(item.r.id ?? '') + '\u0000' + c.key) : undefined;
      if (o) {
        const color = presenceColor(o.id);
        ctx.save();
        ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.strokeRect(rect.x + 1.5, rect.y + 1.5, rect.width - 2, rect.height - 2);
        ctx.font = 'bold 10px Arial, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        const name = o.user.length > 14 ? o.user.slice(0, 13) + '…' : o.user;
        const w = Math.min(rect.width - 2, ctx.measureText(name).width + 8);
        ctx.fillStyle = color; ctx.fillRect(rect.x + rect.width - w - 1, rect.y + 1, w, 12);
        ctx.fillStyle = '#ffffff'; ctx.fillText(name, rect.x + rect.width - w + 3, rect.y + 7.5);
        ctx.restore();
      }
    }
  }, [selection, othersAt, view, columns, formats, zoom, vblocks, rowColor, rowText]);

  // --- Bekor qilish / qaytarish (Ctrl+Z, Ctrl+Y) ---
  const undoStack = useRef<{ undo: Edit[]; redo: Edit[] }[]>([]);
  const redoStack = useRef<{ undo: Edit[]; redo: Edit[] }[]>([]);
  const rawText = (c: ColDef<R>, r: any) => { const v = r[c.key]; return v === null || v === undefined ? '' : c.kind === 'date' ? fmtDt(v) : String(v); };
  const doEdit = async (edits: Edit[]) => {
    if (!edits.length || !onEdit) return;
    const undo = edits.map(e => { const c = columns.find(x => x.key === e.key); return { row: e.row, key: e.key, value: c ? rawText(c, e.row) : String(e.row[e.key] ?? '') }; });
    await onEdit(edits);
    // katakka oddiy qiymat yozilsa — undagi formula olib tashlanadi
    const drop: Item[] = [];
    for (const e of edits) if (formats.get(fmtKey(e.row.id, e.key))?.fx) { const x = colIndex.get(e.key), y = idIndex.get(String(e.row.id ?? '')); if (x !== undefined && y !== undefined) drop.push([x, y]); }
    if (drop.length) applyEach(cur => { const f: any = { ...cur }; delete f.fx; return f; }, drop);
    undoStack.current.push({ undo, redo: edits.map(e => ({ ...e })) });
    if (undoStack.current.length > 100) undoStack.current.shift();
    redoStack.current = [];
  };
  const undoRedo = async (redo: boolean) => {
    if (!onEdit) return;
    const from = redo ? redoStack.current : undoStack.current, to = redo ? undoStack.current : redoStack.current;
    const step = from.pop(); if (!step) return;
    try { await onEdit(redo ? step.redo : step.undo); to.push(step); } catch (e: any) { from.push(step); alert(e.message); }
  };

  /** belgilangan kataklar: [ustun, qator] — diapazon yoki butun qatorlar */
  const selectedCells = (): Item[] => {
    const out: Item[] = [];
    const rws = selection.rows.toArray();
    if (rws.length) { for (const y of rws) for (let x = 0; x < columns.length; x++) out.push([x, y]); return out; }
    const cls = selection.columns.toArray();
    if (cls.length) { for (let y = 0; y < view.length; y++) for (const x of cls) out.push([x, y]); return out; }
    const rg = selection.current?.range; if (!rg) return out;
    for (let y = rg.y; y < rg.y + rg.height; y++) for (let x = rg.x; x < rg.x + rg.width; x++) out.push([x, y]);
    return out;
  };
  // Ctrl+X: nusxa olib, tahrirlanadigan kataklarni tozalaydi
  const cut = async () => {
    if (selection.columns.length) return; // butun ustunni qirqish taqiqlangan
    const cells = selectedCells(); if (!cells.length) return;
    const lines = new Map<number, string[]>();
    const edits: Edit[] = [];
    for (const [x, y] of cells) {
      const c = columns[x]; const item = view[y]; if (!c || !item) continue;
      const t = rawText(c, item.r);
      if (!lines.has(y)) lines.set(y, []);
      lines.get(y)!.push(t.replace(/[\t\n]/g, ' '));
      if (t !== '' && isEditable(c, item.r)) edits.push({ row: item.r, key: c.key, value: '' });
    }
    try { await navigator.clipboard.writeText([...lines.values()].map(l => l.join('\t')).join('\n')); } catch { /* clipboard ruxsati yo'q */ }
    try { await doEdit(edits); } catch (e: any) { alert(e.message); }
  };
  const fxRef = useRef<HTMLInputElement>(null);
  const commitRef = useRef<(pos: Item, v: string) => void>(() => {});
  const onGridKey = (e: any) => {
    // "=" bosilsa — formula qatorida yozish boshlanadi (son ustunlarida ham ishlashi uchun)
    if (e.key === '=' && !e.ctrlKey && !e.metaKey && !e.altKey && p.filterId && fxEditable && fxCol && fxAllowed(fxCol) && fxRef.current) {
      e.cancel?.(); e.preventDefault?.(); e.stopPropagation?.();
      setFx('=');
      fxRef.current.focus(); // darhol: keyingi harflar jadvalga emas, formula qatoriga tushsin
      setTimeout(() => { const el = fxRef.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0);
      return;
    }
    noteGridKey(e.ctrlKey || e.metaKey || e.altKey ? '' : e.key);
  };
  const fmtFns = useRef<any>({});
  const keyFns = useRef({ undoRedo, cut });
  keyFns.current = { undoRedo, cut };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      // matn maydonida yozilayotgan bo'lsa — brauzerning o'z Ctrl+Z/X ishlaydi
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('.col-filter, .modal')) return;
      if (e.code === 'KeyZ') { e.preventDefault(); keyFns.current.undoRedo(e.shiftKey); }
      else if (e.code === 'KeyY') { e.preventDefault(); keyFns.current.undoRedo(true); }
      else if (e.code === 'KeyX') { e.preventDefault(); keyFns.current.cut(); }
      else if (e.code === 'KeyB') { e.preventDefault(); fmtFns.current.tog?.('b'); }
      else if (e.code === 'KeyI') { e.preventDefault(); fmtFns.current.tog?.('i'); }
      else if (e.code === 'KeyU') { e.preventDefault(); fmtFns.current.tog?.('u'); }
      else if (e.code === 'KeyK') { e.preventDefault(); fmtFns.current.link?.(); }
      else if (e.code === 'KeyP') { e.preventDefault(); fmtFns.current.print?.(); }
      else if (e.code === 'Backslash') { e.preventDefault(); fmtFns.current.clear?.(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const validFor = (c: ColDef<R>, value: string) => {
    if (c.kind !== 'select' || !value) return true;
    return ((c.options || []) as any[]).some(o => (typeof o === 'string' ? o : o.value) === value);
  };

  // Barcha tahrirlar shu yerdan o'tadi: bitta katak, Delete, pastga tortib to'ldirish, Ctrl+D.
  // Tanlovli ustunda bir nechta qator belgilangan bo'lsa — tanlangan qiymat hammasiga qo'yiladi (Excel'dagi Ctrl+Enter kabi).
  const onCellsEdited = useCallback((items: readonly { location: Item; value: EditableGridCell }[]) => {
    const edits: Edit[] = [];
    const seen = new Set<string>();
    const add = (col: number, rowIdx: number, value: string) => {
      const c = columns[col]; const item = view[rowIdx];
      if (!c || !item || !isEditable(c, item.r) || !validFor(c, value)) return;
      const bl = vblocks.get(col + ':' + rowIdx); if (bl && bl.top !== rowIdx) return; // birlashtirilgan blokning yashirin katagi
      const k = col + ':' + rowIdx; if (seen.has(k)) return; seen.add(k);
      if (value.trim().length > 1 && value.trim().startsWith('=') && fxAllowed(c)) { commitRef.current([col, rowIdx], value); return; }
      const cur = item.r[c.key] === null || item.r[c.key] === undefined ? '' : String(item.r[c.key]);
      if (c.kind === 'select' && cur === value) return;
      edits.push({ row: item.r, key: c.key, value });
    };
    for (const it of items) add(it.location[0], it.location[1], cellValue(it.value));
    if (items.length === 1) {
      const [col, rowIdx] = items[0].location;
      const rg = selection.current?.range;
      if (columns[col]?.kind === 'select' && rg && rg.height > 1 && col >= rg.x && col < rg.x + rg.width && rowIdx >= rg.y && rowIdx < rg.y + rg.height) {
        const value = cellValue(items[0].value);
        for (let y = rg.y; y < rg.y + rg.height; y++) add(col, y, value);
      }
    }
    if (edits.length) (async () => { try { await doEdit(edits); } catch (e: any) { alert(e.message); } })();
    return true;
  }, [columns, view, onEdit, selection, formats, vblocks]);

  const onPaste = useCallback((target: Item, values: readonly (readonly string[])[]) => {
    const [col0, row0] = target;
    const edits: Edit[] = [];
    const appended: string[] = [];
    const put = (col: number, rowIdx: number, val: string) => {
      const c = columns[col]; const item = view[rowIdx];
      if (!c || !item || !isEditable(c, item.r) || !validFor(c, val)) return;
      const bl = vblocks.get(col + ':' + rowIdx); if (bl && bl.top !== rowIdx) return;
      if (val.trim().length > 1 && val.trim().startsWith('=') && fxAllowed(c)) { commitRef.current([col, rowIdx], val); return; }
      edits.push({ row: item.r, key: c.key, value: val });
    };
    const rg = selection.current?.range;
    if (values.length === 1 && values[0].length === 1 && rg && rg.width * rg.height > 1) {
      // bitta qiymat nusxasi butun belgilangan joyga qo'yiladi (Excel kabi)
      for (let y = rg.y; y < rg.y + rg.height; y++) for (let x = rg.x; x < rg.x + rg.width; x++) put(x, y, values[0][0]);
    } else values.forEach((line, dy) => {
      const rowIdx = row0 + dy;
      if (!view[rowIdx]) { // yangi qatorlar — faqat birinchi ustun (link)
        if (onAppend && line[0]) appended.push(line[0]);
        return;
      }
      line.forEach((val, dx) => put(col0 + dx, rowIdx, val));
    });
    (async () => {
      try {
        if (edits.length && onEdit) await doEdit(edits);
        if (appended.length && onAppend) await onAppend(appended);
      } catch (e: any) { alert(e.message); }
    })();
    return false;
  }, [columns, view, onEdit, onAppend, selection, formats, vblocks]);

  // ▾ belgisiga bir marta bosilganda ro'yxat darhol ochiladi
  const wrapRef = useRef<HTMLDivElement>(null);
  const onCellClicked = useCallback(([col, rowIdx]: Item, ev: any) => {
    const c = columns[col]; const item = view[rowIdx];
    if (!c || !item || c.kind !== 'select' || !isEditable(c, item.r)) return;
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) return;
    if (typeof ev.localEventX !== 'number' || ev.localEventX < ev.bounds.width - 22) return;
    setTimeout(() => {
      if (document.querySelector('.select-editor')) return; // allaqachon ochilgan
      const cv = wrapRef.current?.querySelector('canvas');
      cv?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true } as any));
    }, 80);
  }, [columns, view, onEdit]);

  const getRowThemeOverride = useCallback((rowIdx: number): Partial<Theme> | undefined => {
    const item = view[rowIdx]; if (!item) return undefined;
    const bg = rowColor?.(item.r);
    const tx = rowText?.(item.r);
    if (!bg && !tx) return undefined;
    const o: Partial<Theme> = {};
    if (bg) { o.bgCell = bg; }
    if (tx) o.textDark = tx;
    return o;
  }, [view, rowColor, rowText]);

  const onItemHovered = useCallback((args: any) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    setTip(null);
    if (args.kind !== 'cell') return;
    const [col, rowIdx] = args.location as Item;
    const c = columns[col]; const item = view[rowIdx];
    if (!c || !item) return;
    const note = formats.get(fmtKey(item.r.id, c.key))?.n;
    const t = note ? 'Izoh: ' + note : c.tooltipKey ? item.r[c.tooltipKey] : (c.kind === 'multiline' || c.kind === 'text') && String(item.r[c.key] || '').length > 60 ? item.r[c.key] : null;
    if (!t) return;
    const { x, y } = args.bounds;
    hoverTimer.current = setTimeout(() => setTip({ x: x + 10, y: y + args.bounds.height + 4, text: String(t) }), 450);
  }, [columns, view, formats]);

  const onHeaderClicked = useCallback((col: number, ev: any) => {
    const b = ev?.bounds;
    // yuqori tasma (harf) — butun ustunni tanlaydi; pastda o'ngdagi belgi — filtr oynasi
    if (b && typeof ev.localEventY === 'number' && ev.localEventY < LETTER_H) {
      setSelection(sel => ({ current: undefined, rows: CompactSelection.empty(), columns: ev.ctrlKey || ev.metaKey ? (sel.columns.hasIndex(col) ? sel.columns.remove(col) : sel.columns.add(col)) : CompactSelection.fromSingleSelection(col) }));
      return;
    }
    if (b && typeof ev.localEventX === 'number' && ev.localEventX >= b.width - 24) setMenu(m => m && m.col === col ? null : { col, x: b.x, y: b.y + b.height });
  }, []);

  // Sarlavha Sheets'dagidek: tepada ustun harfi (A, B, C…), pastida 1-qator kabi qalin nom va filtr belgisi
  const drawHeader = useCallback((args: any, drawContent: () => void) => {
    const { ctx, rect, theme: th, column, isHovered } = args;
    if (args.columnIndex < 0 || !column?.id) { drawContent(); return; } // qator raqami ustuni
    const colSel = selection.columns.hasIndex(args.columnIndex);
    const hasCell = selection.current?.cell[0] === args.columnIndex || (selection.current && args.columnIndex >= selection.current.range.x && args.columnIndex < selection.current.range.x + selection.current.range.width);
    const on = !!filters[column.id]?.length;
    ctx.save();
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.width, rect.height); ctx.clip();
    // harf tasmasi
    ctx.fillStyle = colSel ? '#1a73e8' : hasCell ? '#d3e3fd' : isHovered ? th.bgHeaderHovered : '#f8f9fa';
    ctx.fillRect(rect.x, rect.y, rect.width, LETTER_H);
    ctx.fillStyle = colSel ? '#ffffff' : hasCell ? '#0b57d0' : '#444746';
    ctx.font = `${hasCell || colSel ? 'bold ' : ''}11px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(colLetter(args.columnIndex), rect.x + rect.width / 2, rect.y + LETTER_H / 2 + 1);
    if (rect.height <= LETTER_H + 2) { ctx.beginPath(); ctx.moveTo(rect.x + rect.width - 0.5, rect.y); ctx.lineTo(rect.x + rect.width - 0.5, rect.y + rect.height); ctx.strokeStyle = colSel ? '#1a73e8' : '#d5d7da'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); return; }
    // nom qatori (oq, qalin — GSH'dagi 1-qator kabi)
    ctx.fillStyle = colSel ? '#e8f0fe' : '#ffffff';
    ctx.fillRect(rect.x, rect.y + LETTER_H, rect.width, rect.height - LETTER_H);
    ctx.strokeStyle = '#e1e1e1'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(rect.x, rect.y + LETTER_H + 0.5); ctx.lineTo(rect.x + rect.width, rect.y + LETTER_H + 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(rect.x + rect.width - 0.5, rect.y); ctx.lineTo(rect.x + rect.width - 0.5, rect.y + rect.height); ctx.strokeStyle = colSel ? '#1a73e8' : '#d5d7da'; ctx.stroke();
    ctx.fillStyle = '#202124'; ctx.font = 'bold 13px Arial, sans-serif'; ctx.textAlign = 'left';
    ctx.save(); ctx.beginPath(); ctx.rect(rect.x, rect.y + LETTER_H, rect.width - 24, rect.height - LETTER_H); ctx.clip();
    ctx.fillText(column.title, rect.x + 5, rect.y + LETTER_H + (rect.height - LETTER_H) / 2 + 1);
    ctx.restore();
    // filtr belgisi; filtr faol bo'lsa yashil
    const cx = rect.x + rect.width - 12, cy = rect.y + LETTER_H + (rect.height - LETTER_H) / 2;
    if (on) { ctx.fillStyle = '#e6f4ea'; ctx.fillRect(rect.x + rect.width - 22, rect.y + LETTER_H + 2, 20, rect.height - LETTER_H - 4); }
    ctx.strokeStyle = on ? '#188038' : '#5f6368'; ctx.lineWidth = on ? 2 : 1.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 4); ctx.lineTo(cx + 5, cy - 4);
    ctx.moveTo(cx - 3, cy); ctx.lineTo(cx + 3, cy);
    ctx.moveTo(cx - 1, cy + 4); ctx.lineTo(cx + 1, cy + 4);
    ctx.stroke();
    ctx.restore();
  }, [filters, selection]);

  // ochilgan filtr oynasi uchun qiymatlar: boshqa ustun filtrlaridan o'tgan qatorlar bo'yicha
  const menuCol = menu ? columns[menu.col] : undefined;
  const menuValues = useMemo(() => {
    if (!menuCol) return [];
    let rs: any[] = rows;
    for (const k of Object.keys(filters)) {
      if (k === menuCol.key) continue;
      const c = columns.find(x => x.key === k); if (!c) continue;
      const hid = new Set(filters[k]);
      rs = rs.filter(r => !hid.has(filterText(c, r)));
    }
    const m = new Map<string, number>();
    for (const r of rs) { const t = filterText(menuCol, r); m.set(t, (m.get(t) || 0) + 1); }
    for (const h of filters[menuCol.key] || []) if (!m.has(h)) m.set(h, 0);
    const num = menuCol.kind === 'number' || menuCol.kind === 'money' || menuCol.kind === 'pct';
    return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => {
      if (a.value === '') return -1; if (b.value === '') return 1;
      return num ? Number(a.value) - Number(b.value) : a.value.localeCompare(b.value, 'ru', { numeric: true });
    });
  }, [menuCol, rows, filters, columns]);
  const activeCols = columns.filter(c => filters[c.key]?.length);

  // formula qatori: faol katak manzili va to'liq matni
  const [fx, setFx] = useState<string | null>(null);
  const activeCell = selection.current?.cell;
  const nameBox = (() => {
    if (!activeCell) return selection.rows.length ? `${selection.rows.first()! + 1}:${selection.rows.last()! + 1}` : selection.columns.length ? `${colLetter(selection.columns.first()!)}:${colLetter(selection.columns.last()!)}` : '';
    const rg = selection.current!.range;
    if (rg.width * rg.height > 1) return `${colLetter(rg.x)}${rg.y + 1}:${colLetter(rg.x + rg.width - 1)}${rg.y + rg.height}`;
    return colLetter(activeCell[0]) + (activeCell[1] + 1);
  })();
  // birlashtirilgan blok ichida turilsa — amallar blokning chap yuqori katagiga tegishli
  const aBlk = activeCell && vblocks.size ? vblocks.get(activeCell[0] + ':' + activeCell[1]) : undefined;
  const fxPos: Item | undefined = activeCell ? (aBlk ? [aBlk.a, aBlk.top] : activeCell) : undefined;
  const fxCol = fxPos ? columns[fxPos[0]] : undefined;
  const fxItem = fxPos ? view[fxPos[1]] : undefined;
  const fxFormula = fxCol && fxItem ? formats.get(fmtKey(fxItem.r.id, fxCol.key))?.fx : undefined;
  const fxText = fxCol && fxItem ? (fxFormula ? toA1(fxFormula, (ck, rid) => { const x = colIndex.get(ck), y = idIndex.get(rid); return x === undefined || y === undefined ? null : colLetter(x) + (y + 1); }) : (p.spanText?.(fxItem.r) ?? rawText(fxCol, fxItem.r))) : '';
  const fxEditable = !!(fxCol && fxItem && fxCol.kind !== 'select' && isEditable(fxCol, fxItem.r));

  const onColumnResize = useCallback((c: GridColumn, w: number) => setColWidths(m => ({ ...m, [c.id as string]: Math.round(w / zoom) })), [zoom]);

  // birlashtirilgan kataklar: qator -> [boshlanish, tugash] ustun indekslari (faqat gorizontal)
  const spans = useMemo(() => {
    const m = new Map<string, [number, number][]>();
    for (const [k, f] of formats) {
      if (!f.m || f.m < 2) continue;
      const [rowKey, colKey] = k.split('\u0000');
      const a = columns.findIndex(c => c.key === colKey); if (a < 0) continue;
      const b = Math.min(columns.length - 1, a + f.m - 1);
      if (b <= a || (a < freeze && b >= freeze)) continue; // muzlatilgan ustun chegarasidan o'tolmaydi
      if (!m.has(rowKey)) m.set(rowKey, []);
      m.get(rowKey)!.push([a, b]);
    }
    return m;
  }, [formats, columns, freeze]);
  const spanOf = (rowId: any, col: number): [number, number] | undefined => spans.get(String(rowId ?? ''))?.find(x => col >= x[0] && col <= x[1]);

  const numOf = (cell: any): number | null => {
    if (cell.kind === GridCellKind.Number) return typeof cell.data === 'number' ? cell.data : null;
    const t = String(cell.data ?? '').replace(/\s/g, '').replace(',', '.');
    if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
    return Number(t);
  };
  // katakka bezak va masshtabni qo'llash
  const styleCell = (cell: any, f: CellFmt | undefined): any => {
    if (!f && zoom === 1) return cell;
    const to: any = { ...(cell.themeOverride || {}) };
    const base: string = to.baseFontStyle || '';
    const bold = !!f?.b || /bold|600|700/.test(base);
    const px = Math.round((f?.fz ? f.fz * 13 / DEFAULT_PT : 13) * zoom);
    if (f?.b || f?.i || f?.fz || base || zoom !== 1) to.baseFontStyle = `${f?.i ? 'italic ' : ''}${bold ? 'bold ' : ''}${px}px`;
    if (f?.ff) to.fontFamily = `${f.ff}, Arial, sans-serif`;
    if (f?.c) to.textDark = f.c;
    if (f?.l && !f?.c) to.textDark = '#1155cc';
    if (f?.bg) to.bgCell = f.bg;
    const out: any = { ...cell, themeOverride: to, contentAlign: f?.a ?? cell.contentAlign };
    if (f && (f.nf || f.dec !== undefined)) {
      const n = numOf(cell);
      if (n !== null) {
        const d = f.dec ?? (f.nf === 'pct' || f.nf === 'cur' || f.nf === 'num' ? 2 : undefined);
        const opt = d === undefined ? { maximumFractionDigits: 20 } : { minimumFractionDigits: d, maximumFractionDigits: d };
        out.displayData = f.nf === 'pct' ? (n * 100).toLocaleString('ru-RU', opt) + '%' : n.toLocaleString('ru-RU', opt) + (f.nf === 'cur' ? " so'm" : '');
        if (!out.contentAlign) out.contentAlign = 'right';
      }
    }
    if (f?.w && cell.kind === GridCellKind.Text) out.allowWrapping = true;
    return out;
  };
  // formulali katak: hisoblangan natija ko'rsatiladi, tahrir formula qatorida
  const fxCell = (cell: any, c: ColDef<R>, r: any): any => {
    if (!calc) return cell;
    const f = formats.get(fmtKey(r.id, c.key)); if (!f?.fx) return cell;
    const res = calc(c.key, String(r.id ?? ''));
    if (res.err) return { kind: GridCellKind.Text, data: res.err, displayData: res.err, allowOverlay: false, readonly: cell.readonly, contentAlign: 'center', themeOverride: { ...(cell.themeOverride || {}), textDark: '#c5221f' } };
    const v = res.v;
    if (typeof v === 'number') {
      const rv = Math.round(v * 1e10) / 1e10;
      if (cell.kind === GridCellKind.Number) return { ...cell, data: rv, displayData: c.kind === 'money' ? String(fmtMoney(rv, c.dec ?? 0) ?? '') : String(rv), allowOverlay: false };
      const t = String(rv);
      return { kind: GridCellKind.Text, data: t, displayData: t, allowOverlay: false, readonly: cell.readonly, contentAlign: cell.contentAlign || 'right', themeOverride: cell.themeOverride };
    }
    const t = v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
    return { kind: GridCellKind.Text, data: t, displayData: t, allowOverlay: false, readonly: cell.readonly, contentAlign: cell.contentAlign, themeOverride: cell.themeOverride };
  };
  const getCellF = useCallback((it: Item): GridCell => {
    const item = view[it[1]]; const c = columns[it[0]];
    if (!item || !c) return getCell(it);
    const blk = vblocks.size ? vblocks.get(it[0] + ':' + it[1]) : undefined;
    if (blk) { // vertikal blok: hamma katak chap yuqoridagisining mazmunini oladi, matnni drawCell chizadi
      const c0 = columns[blk.a]; const top = view[blk.top];
      const cell = styleCell(fxCell(getCell([blk.a, blk.top]), c0, top.r), formats.get(fmtKey(top.r.id, c0.key)));
      return { ...cell, ...(blk.b > blk.a ? { span: [blk.a, blk.b] } : {}), ...(it[1] !== blk.top ? { allowOverlay: false, readonly: true } : {}) };
    }
    const sp = spans.size ? spanOf(item.r.id, it[0]) : undefined;
    if (sp) { // birlashtirilgan: hamma katak chapdagisining mazmunini qaytaradi
      const c0 = columns[sp[0]];
      return { ...styleCell(fxCell(getCell([sp[0], it[1]]), c0, item.r), formats.get(fmtKey(item.r.id, c0.key))), span: sp };
    }
    return styleCell(fxCell(getCell(it), c, item.r), formats.get(fmtKey(item.r.id, c.key)));
  }, [getCell, view, columns, formats, zoom, spans, vblocks, calc]);
  // boshqa xodim ko'rsatkichi yoki bezak o'zgarganda jadval qayta chizilishi uchun mavzu obyekti yangilanadi
  const gridTheme = useMemo(() => ({ ...theme, baseFontStyle: fs + 'px', headerFontStyle: 'bold ' + fs + 'px' }) as Partial<Theme>, [fs, othersAt, formats]);

  // matn o'ralgan kataklar bor qatorlar balandroq bo'ladi
  const wrapCols = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const [k, f] of formats) if (f.w || f.r) { const [rk, ck] = k.split('\u0000'); if (!m.has(rk)) m.set(rk, []); m.get(rk)!.push(ck); }
    return m;
  }, [formats]);
  const measureRef = useRef<CanvasRenderingContext2D | null>(null);
  const measureCtx = () => measureRef.current || (measureRef.current = document.createElement('canvas').getContext('2d'));
  const baseRowH = Math.round((p.rowHeight || 24) * zoom);
  const rowHeightFn = useCallback((i: number) => {
    const item = view[i]; if (!item) return baseRowH;
    const cols = wrapCols.get(String(item.r.id ?? '')); if (!cols) return baseRowH;
    let lines = 1, tall = 0;
    for (const ck of cols) {
      const c = columns.find(x => x.key === ck); if (!c) continue;
      const w = Math.round((colWidths[c.key] ?? c.width ?? 120) * zoom) - 12;
      const f = formats.get(fmtKey(item.r.id, ck));
      const px = (f?.fz ? f.fz * 13 / DEFAULT_PT : 13) * zoom;
      const text = rawText(c, item.r);
      const mc = measureCtx();
      if (mc) mc.font = `${f?.i ? 'italic ' : ''}${f?.b ? 'bold ' : ''}${px}px ${f?.ff || 'Arial'}, sans-serif`;
      if (f?.r) { // burilgan matn: qator matn sig'adigan balandlikka cho'ziladi
        const shown = c.kind === 'money' ? String(fmtMoney(item.r[c.key], c.dec ?? 0) ?? '') : text; // ekrandagi ko'rinishi bo'yicha
        const tw = mc ? mc.measureText(shown).width : shown.length * px * 0.6;
        const need = f.r === 'v' ? Math.min(60, [...shown].length) * px * 1.15 + 10 : Math.abs(Number(f.r)) === 90 ? tw + 12 : tw * 0.71 + px + 12;
        tall = Math.max(tall, Math.min(Math.round(300 * zoom), Math.ceil(need)));
        continue;
      }
      const est = text.split('\n').reduce((n, part) => { // so'zma-so'z o'rash, xuddi jadval chizgandagidek
        if (!mc) return n + Math.max(1, Math.ceil(part.length * px * 0.6 / Math.max(20, w)));
        let ln = 1, cur = 0; const sp = mc.measureText(' ').width;
        for (const word of part.split(' ')) { const ww = mc.measureText(word).width; if (cur > 0 && cur + sp + ww > w) { ln++; cur = ww; } else cur += (cur > 0 ? sp : 0) + ww; }
        return n + ln;
      }, 0);
      lines = Math.max(lines, Math.min(12, est));
    }
    return Math.max(tall, lines <= 1 ? baseRowH : Math.round(lines * fs * 1.35) + 8);
  }, [view, wrapCols, columns, colWidths, zoom, formats, baseRowH, fs]);

  rowHRef.current = wrapCols.size ? rowHeightFn : () => baseRowH;
  const curFmt: CellFmt = (fxCol && fxItem && formats.get(fmtKey(fxItem.r.id, fxCol.key))) || {};
  /** belgilangan har bir katak bezagini o'zgartiradi va serverga yozadi; fn — yangi bezak (bo'sh obyekt = bezaksiz) */
  const applyEach = (fn: (cur: CellFmt, x: number, y: number) => CellFmt, cellsArg?: Item[]) => {
    if (!p.filterId) return;
    const cells = cellsArg || selectedCells();
    if (!cells.length) return;
    const next = new Map(formats);
    const items: { rowKey: string; col: string; fmt: string | null }[] = [];
    for (const [x, y] of cells) {
      const c = columns[x]; const item = view[y]; if (!c || !item || item.r.id === undefined || item.r.id === null) continue;
      const k = fmtKey(item.r.id, c.key);
      const f: any = fn({ ...(next.get(k) || {}) }, x, y);
      for (const pk of Object.keys(f)) if (f[pk] === null || f[pk] === undefined) delete f[pk];
      if (Object.keys(f).length) { next.set(k, f); items.push({ rowKey: String(item.r.id), col: c.key, fmt: JSON.stringify(f) }); }
      else { if (!next.has(k)) continue; next.delete(k); items.push({ rowKey: String(item.r.id), col: c.key, fmt: null }); }
    }
    if (!items.length) return;
    setFormats(next);
    post('/api/formats', { sheet: p.filterId, items }).catch((e: any) => alert(e.message));
  };
  const applyFmt = (patch: Record<string, any> | null) => applyEach(cur => patch === null ? {} : ({ ...cur, ...patch }));
  /** belgilangan joy chegaralari: [x0, y0, x1, y1] */
  const selBox = (): [number, number, number, number] | null => {
    const cells = selectedCells(); if (!cells.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (const [x, y] of cells) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return [x0, y0, x1, y1];
  };
  const applyBorders = (mode: 'all' | 'outer' | 'none') => {
    const b = selBox(); if (!b) return;
    applyEach((cur, x, y) => {
      const f: any = { ...cur }; delete f.bt; delete f.br; delete f.bb; delete f.bl;
      if (mode === 'all') { f.bt = 1; f.bl = 1; if (y === b[3]) f.bb = 1; if (x === b[2]) f.br = 1; } // ichki chiziqlar ikkilanmasligi uchun
      else if (mode === 'outer') { if (y === b[1]) f.bt = 1; if (y === b[3]) f.bb = 1; if (x === b[0]) f.bl = 1; if (x === b[2]) f.br = 1; }
      return f;
    });
  };
  const applyMerge = () => {
    const b = selBox(); if (!b) return;
    if (aBlk || (curFmt.m && curFmt.m > 1) || curFmt.mk) { // allaqachon birlashtirilgan — ajratamiz
      if (fxPos) applyEach(cur => { const f: any = { ...cur }; delete f.m; delete f.mk; return f; }, [fxPos]);
      return;
    }
    if (b[2] === b[0] && b[3] === b[1]) { alert("Birlashtirish uchun yonma-yon yoki ustma-ust kamida ikkita katakni belgilang"); return; }
    if (b[0] < freeze && b[2] >= freeze) { alert("Muzlatilgan ustunlar bilan qolgan ustunlarni birlashtirib bo'lmaydi"); return; }
    if (b[3] - b[1] + 1 > 200) { alert("Bir marta eng ko'pi bilan 200 qatorni birlashtirish mumkin"); return; }
    const ids: string[] = []; const cells: Item[] = [];
    for (let y = b[1]; y <= b[3]; y++) {
      const it = view[y];
      if (!it || it.r.id === undefined || it.r.id === null || p.spanText?.(it.r) !== undefined) { alert("Bu qatorlarni birlashtirib bo'lmaydi"); return; }
      ids.push(String(it.r.id));
      for (let x = b[0]; x <= b[2]; x++) cells.push([x, y]);
    }
    applyEach((cur, x, y) => {
      const f: any = { ...cur }; delete f.m; delete f.mk;
      if (x === b[0] && y === b[1]) { if (b[2] > b[0]) f.m = b[2] - b[0] + 1; if (b[3] > b[1]) f.mk = ids; }
      return f;
    }, cells);
  };
  // katakka qiymat yoki "=..." formula yozish (formula qatori, katak tahriri va qo'yish shu yerdan o'tadi)
  const commitCell = (pos: Item, v: string) => {
    const c = columns[pos[0]]; const item = view[pos[1]]; if (!c || !item || !isEditable(c, item.r)) return;
    const t = v.trim();
    if (t.length > 1 && t.startsWith('=')) {
      if (!p.filterId) return;
      if (!fxAllowed(c)) { alert("Bu ustunga formula yozib bo'lmaydi (tanlov, sana va havola ustunlari)"); return; }
      let stored: string;
      try {
        stored = toStored(t, (x, y) => { const cc = columns[x], it = view[y]; return cc && it && it.r.id !== undefined && it.r.id !== null ? { col: cc.key, row: String(it.r.id) } : null; });
        checkFormula(stored);
      } catch (e: any) {
        const code = e instanceof FxError ? e.code : '';
        alert(code === '#REF!' ? "Formulada mavjud bo'lmagan katak ko'rsatilgan" : code === '#NAME?' ? "Formulada noma'lum funksiya yoki nom bor" : "Formula noto'g'ri yozilgan");
        return;
      }
      if (stored.length > 3000) { alert('Formula juda uzun'); return; }
      applyEach(cur => ({ ...cur, fx: stored }), [pos]);
      return;
    }
    const had = !!formats.get(fmtKey(item.r.id, c.key))?.fx;
    if (v !== rawText(c, item.r) || had) doEdit([{ row: item.r, key: c.key, value: v }]).catch((err: any) => alert(err.message));
  };
  commitRef.current = commitCell;
  // havola, izoh va ustun nomi — brauzer oynasi emas, GSH'dagi kabi ilova ichidagi oynacha
  const [dlg, setDlg] = useState<{ kind: 'link' | 'note' | 'colAdd' | 'colRename'; value: string } | null>(null);
  const focusGrid = () => setTimeout(() => (wrapRef.current?.querySelector('canvas') as HTMLElement | null)?.focus(), 0);
  const closeDlg = () => { setDlg(null); focusGrid(); };
  const askLink = () => setDlg({ kind: 'link', value: curFmt.l || '' });
  const askNote = () => setDlg({ kind: 'note', value: curFmt.n || '' });
  const dlgApply = (remove?: boolean) => {
    if (!dlg) return;
    const v = remove ? '' : dlg.value.trim();
    if (dlg.kind === 'link') {
      const url = v && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? 'https://' + v : v;
      if (url && !/^(https?|mailto|tel):/i.test(url)) { alert("Havola http://, https://, mailto: yoki tel: bilan boshlanishi kerak"); return; }
      applyFmt({ l: url || null });
    } else if (dlg.kind === 'note') applyFmt({ n: v ? v.slice(0, 2000) : null });
    else if (dlg.kind === 'colAdd') { if (!v) return; post('/api/extra/columns', { sheet: p.filterId, title: v }).catch((e: any) => alert(e.message)); }
    else if (dlg.kind === 'colRename') { if (!v || !fxCol || xColId === null) return; if (v !== fxCol.title) patch('/api/extra/columns/' + xColId, { title: v }).catch((e: any) => alert(e.message)); }
    closeDlg();
  };
  // bezakni nusxalash: tugma bosilgach, keyingi belgilangan kataklarga qo'yiladi
  const [painter, setPainter] = useState<CellFmt | null>(null);
  const painterArmed = useRef(false);
  useEffect(() => {
    if (!painter) { painterArmed.current = false; return; }
    if (!painterArmed.current) { painterArmed.current = true; return; } // tugma bosilgan paytdagi tanlov emas, keyingisi
    const t = setTimeout(() => { const { m: _m, mk: _k, l: _l, n: _n, fx: _f, ...rest } = painter; applyEach(() => ({ ...rest })); setPainter(null); }, 350);
    return () => clearTimeout(t);
  }, [selection, painter]);

  // belgilangan sonlar bo'yicha hisob (Σ)
  const stats: Stats | null = useMemo(() => {
    const cells = selectedCells(); if (cells.length < 1 || cells.length > 50000) return null;
    let sum = 0, count = 0, min = Infinity, max = -Infinity;
    for (const [x, y] of cells) {
      const c = columns[x]; const item = view[y]; if (!c || !item) continue;
      const raw = valAt(x, y); if (raw === null || raw === undefined || raw === '' || c.kind === 'date' || c.kind === 'link') continue;
      const n = typeof raw === 'number' ? raw : (/^-?[\d\s]+([.,]\d+)?$/.test(String(raw).trim()) ? Number(String(raw).replace(/\s/g, '').replace(',', '.')) : NaN);
      if (!isFinite(n)) continue;
      sum += n; count++; min = Math.min(min, n); max = Math.max(max, n);
    }
    return count ? { sum, count, avg: sum / count, min, max } : null;
  }, [selection, view, columns, formats, calc]);

  const printSheet = () => {
    const esc = (t: string) => t.replace(/[&<>]/g, ch => ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : '&gt;');
    const head = p.noTitles ? '' : '<tr>' + columns.map(c => `<th>${esc(c.title)}</th>`).join('') + '</tr>';
    const body = view.slice(0, 5000).map((it, yi) => {
      const sp = p.spanText?.(it.r);
      if (sp !== undefined) return `<tr><td colspan="${columns.length}"><b>${esc(sp)}</b></td></tr>`;
      const bg = rowColor?.(it.r);
      return `<tr${bg ? ` style="background:${bg}"` : ''}>` + columns.map((c, xi) => {
        const f = formats.get(fmtKey(it.r.id, c.key));
        const st = [f?.b ? 'font-weight:bold' : '', f?.i ? 'font-style:italic' : '', f?.c ? 'color:' + f.c : '', f?.bg ? 'background:' + f.bg : '', f?.a ? 'text-align:' + f.a : (c.kind === 'money' || c.kind === 'number' ? 'text-align:right' : ''), f?.r === 'v' ? 'writing-mode:vertical-rl;text-orientation:upright' : f?.r === 90 ? 'writing-mode:vertical-rl;transform:rotate(180deg)' : f?.r === -90 ? 'writing-mode:vertical-rl' : ''].filter(Boolean).join(';');
        const fv = f?.fx ? valAt(xi, yi) : undefined;
        const t = f?.fx ? (fv === null || fv === undefined ? '' : c.kind === 'money' && typeof fv === 'number' ? String(fmtMoney(fv, c.dec ?? 0) ?? '') : String(fv)) : c.kind === 'money' ? String(fmtMoney(it.r[c.key], c.dec ?? 0) ?? '') : rawText(c, it.r);
        return `<td${st ? ` style="${st}"` : ''}>${esc(t)}</td>`;
      }).join('') + '</tr>';
    }).join('');
    const w = window.open('', '_blank'); if (!w) { alert("Brauzer yangi oynani to'sdi — chop etish uchun ruxsat bering"); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.filterId || 'Jadval')}</title><style>body{font:11px Arial,sans-serif;margin:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:2px 4px;vertical-align:top}th{background:#eee}h3{margin:0 0 8px}</style></head><body><h3>${esc(p.filterId || '')}</h3><table>${head}${body}</table></body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };

  // erkin ustunlarni boshqarish
  const xColId = fxCol && fxCol.key.startsWith('x:') ? Number(fxCol.key.slice(2)) : null;
  const colAdd = () => setDlg({ kind: 'colAdd', value: '' });
  const colRename = () => { if (xColId === null || !fxCol) return; setDlg({ kind: 'colRename', value: fxCol.title }); };
  const colDelete = () => {
    if (xColId === null || !fxCol) return;
    if (!confirm(`«${fxCol.title}» ustuni va undagi hamma yozuvlar o'chiriladi. Davom etasizmi?`)) return;
    del('/api/extra/columns/' + xColId).catch((e: any) => alert(e.message));
  };

  fmtFns.current = onEdit && p.filterId ? { tog: (k: 'b' | 'i' | 'u') => applyFmt({ [k]: curFmt[k] ? null : 1 }), link: askLink, print: printSheet, clear: () => applyFmt(null) } : { print: printSheet };

  // diagramma: ta'rifi (qaysi ustunlar va qatorlar) saqlanadi, sonlar har safar jadvaldan jonli olinadi
  type ChartDef = { id?: number; title: string; type: ChartType; cols: string[]; rowIds: string[]; x: number; y: number; w: number; h: number };
  const [charts, setCharts] = useState<ChartDef[]>([]);
  const [chart, setChart] = useState<ChartDef | null>(null);
  const num = (v: any, d: number) => { const n = Number(v); return isFinite(n) && n >= 0 ? n : d; };
  const specOf = (c: ChartDef) => JSON.stringify({ type: c.type, cols: c.cols, rowIds: c.rowIds, x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) });
  // diagrammalar GSH'dagi kabi jadval ustida turadi va jadval bilan birga suriladi
  const scroller = () => wrapRef.current?.querySelector('.dvn-scroller') as HTMLElement | null;
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!charts.length) return;
    let el: HTMLElement | null = null; let raf = 0;
    const on = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (el) setScroll({ x: el.scrollLeft, y: el.scrollTop }); }); };
    const t = setTimeout(() => { el = scroller(); if (el) { el.addEventListener('scroll', on, { passive: true }); on(); } }, 0);
    return () => { clearTimeout(t); if (raf) cancelAnimationFrame(raf); el?.removeEventListener('scroll', on); };
  }, [charts.length > 0, p.filterId]);
  const [chartSel, setChartSel] = useState<number | null>(null);
  const [chartMenu, setChartMenu] = useState<number | null>(null);
  const [chartDrag, setChartDrag] = useState<{ id: number; x: number; y: number; w: number; h: number } | null>(null);
  const startChartDrag = (e: RMouseEvent, c: ChartDef, mode: 'move' | 'size') => {
    if (e.button !== 0 || !onEdit || c.id === undefined) return;
    e.preventDefault(); e.stopPropagation(); setChartSel(c.id); setChartMenu(null);
    const sx = e.clientX, sy = e.clientY; const el = scroller(); const s0x = el?.scrollLeft || 0, s0y = el?.scrollTop || 0;
    let cur = { id: c.id, x: c.x, y: c.y, w: c.w, h: c.h }; let moved = false;
    const mv = (ev: MouseEvent) => {
      const dx = (ev.clientX - sx + (el ? el.scrollLeft - s0x : 0)), dy = (ev.clientY - sy + (el ? el.scrollTop - s0y : 0));
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      cur = mode === 'move' ? { ...cur, x: Math.max(0, c.x + dx / zoom), y: Math.max(0, c.y + dy / zoom) } : { ...cur, w: Math.max(240, Math.min(1400, c.w + dx)), h: Math.max(160, Math.min(1000, c.h + dy)) };
      setChartDrag(cur);
    };
    const up = () => {
      window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
      if (!moved) { setChartDrag(null); return; }
      const next = { ...c, ...cur };
      setCharts(list => list.map(x => x.id === c.id ? next : x)); setChartDrag(null);
      post('/api/charts', { id: c.id, sheet: p.filterId, title: c.title, spec: specOf(next) }).catch((er: any) => alert(er.message));
    };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  };
  const goToChart = (id: number) => {
    const c = charts.find(x => x.id === id); const el = scroller(); if (!c || !el) return;
    el.scrollTo({ left: Math.max(0, c.x * zoom - 60), top: Math.max(0, c.y * zoom - 30) }); setChartSel(id);
  };
  useEffect(() => {
    const sheet = p.filterId; if (!sheet) { setCharts([]); return; }
    const load = () => get<{ id: number; title: string; spec: string }[]>('/api/charts?sheet=' + encodeURIComponent(sheet)).then(list => {
      const out: ChartDef[] = [];
      for (const c of list) { try { const sp = JSON.parse(c.spec); if (Array.isArray(sp.cols) && Array.isArray(sp.rowIds)) out.push({ id: c.id, title: c.title, type: sp.type === 'column' || sp.type === 'line' ? sp.type : 'bar', cols: sp.cols.map(String), rowIds: sp.rowIds.map(String), x: num(sp.x, 80), y: num(sp.y, 40), w: num(sp.w, 480), h: num(sp.h, 300) }); } catch { /* buzilgan yozuv o'tkazib yuboriladi */ } }
      setCharts(out);
    }).catch(() => {});
    load();
    return onSheetChanged(sh => { if (sh === 'chart:' + sheet) load(); });
  }, [p.filterId]);
  /** birinchi ustun — nomlar, oxirgi sonli ustun — qiymatlar */
  const chartData = (d: ChartDef) => {
    const xs = d.cols.map(k => colIndex.get(k)).filter((x): x is number => x !== undefined);
    const data: { label: string; value: number }[] = [];
    if (!xs.length) return data;
    for (const id of d.rowIds) {
      if (data.length >= 40) break;
      const y = idIndex.get(id); if (y === undefined) continue;
      const item = view[y]; if (!item) continue;
      let value: number | null = null, vc = -1;
      for (let i = xs.length - 1; i >= 0; i--) { const x = xs[i]; const raw = valAt(x, y); const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(/\s/g, '').replace(',', '.')); if (raw !== null && raw !== undefined && raw !== '' && isFinite(n)) { value = n; vc = x; break; } }
      if (value === null) continue;
      const lc = vc === xs[0] ? columns.find(c => c.key === 'name') || columns.find(c => !c.kind || c.kind === 'text' || c.kind === 'multiline') : columns[xs[0]];
      data.push({ label: (lc && lc !== columns[vc] ? rawText(lc, item.r).slice(0, 40) : '') || String(y + 1), value });
    }
    return data;
  };
  const openChart = async () => {
    const b = selBox(); if (!b) return;
    const cols: string[] = []; for (let x = b[0]; x <= b[2]; x++) if (columns[x]) cols.push(columns[x].key);
    const rowIds: string[] = []; for (let y = b[1]; y <= b[3] && rowIds.length < 200; y++) { const it = view[y]; if (it && it.r.id !== undefined && it.r.id !== null) rowIds.push(String(it.r.id)); }
    const el = scroller(); const n = charts.length % 6;
    const d: ChartDef = { title: (p.filterId || 'Diagramma') + ' — diagramma', type: 'bar', cols, rowIds, x: ((el?.scrollLeft || 0) + 120 + n * 24) / zoom, y: ((el?.scrollTop || 0) + 30 + n * 24) / zoom, w: 480, h: 300 };
    if (!chartData(d).length) { alert("Diagramma uchun sonli kataklarni belgilang"); return; }
    if (!onEdit || !p.filterId) { setChart(d); return; } // faqat ko'rish huquqi: saqlanmaydi, oynada ko'rsatiladi
    try { // GSH'dagi kabi: diagramma darhol jadval ustiga qo'yiladi
      const r = await post<{ id: number }>('/api/charts', { sheet: p.filterId, title: d.title, spec: specOf(d) });
      setCharts(list => list.some(x => x.id === r.id) ? list : [...list, { ...d, id: r.id }]); setChartSel(r.id);
    } catch (e: any) { alert(e.message); }
  };
  const saveChart = async () => {
    if (!chart || !p.filterId) return;
    const title = chart.title.trim(); if (!title) { alert("Diagramma nomini yozing"); return; }
    try {
      const r = await post<{ id: number }>('/api/charts', { id: chart.id, sheet: p.filterId, title, spec: specOf(chart) });
      setChart(null); setChartSel(r.id);
    } catch (e: any) { alert(e.message); }
  };
  const deleteChart = async () => {
    if (!chart?.id) return;
    if (!confirm(`«${chart.title}» diagrammasi o'chiriladi. Davom etasizmi?`)) return;
    try { await del('/api/charts/' + chart.id); setCharts(list => list.filter(x => x.id !== chart.id)); setChart(null); } catch (e: any) { alert(e.message); }
  };

  // trailing row — link kiritish
  const [newRowText, setNewRowText] = useState('');
  const appendRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); }, []);

  return (
    <div className="sheet-grid" style={{ height: p.height || '100%', display: 'flex', flexDirection: 'column' }}>
      {activeCols.length > 0 && (
        <div className="filter-on">
          <span>Filtr yoqilgan: <b>{activeCols.map(c => c.title).join(', ')}</b> — {view.length} / {rows.length} qator</span>
          <button type="button" onClick={() => setFilters({})}>Filtrni tozalash</button>
        </div>
      )}
      <FormatBar canEdit={!!onEdit && !!p.filterId} fmt={curFmt} hasSelection={!!activeCell || selection.rows.length > 0 || selection.columns.length > 0}
        onUndo={() => undoRedo(false)} onRedo={() => undoRedo(true)} onPrint={printSheet} zoom={zoom} onZoom={setZoom}
        painter={!!painter} onPainter={() => setPainter(pp => pp ? null : { ...curFmt })}
        onFmt={applyFmt} onClear={() => applyFmt(null)} onBorders={applyBorders} onMerge={applyMerge} onLink={askLink} onNote={askNote} onChart={openChart}
        charts={charts.map(c => ({ id: c.id!, title: c.title }))} onChartOpen={goToChart}
        onColAdd={onEdit && p.filterId ? colAdd : undefined} onColRename={onEdit && xColId !== null ? colRename : undefined} onColDelete={onEdit && xColId !== null && isAdmin() ? colDelete : undefined}
        filterOn={activeCols.length > 0} onFilterClear={() => setFilters({})} stats={stats} />
      <div className="fx-bar">
        <span className="fx-name">{nameBox}</span>
        <span className="fx-sign">fx</span>
        <input ref={fxRef} className="fx-input" value={fx ?? fxText} readOnly={!fxEditable} placeholder={activeCell ? '' : 'Katak tanlang'}
          onChange={e => setFx(e.target.value)} onBlur={() => setFx(null)}
          onKeyDown={e => {
            // yozib bo'lingach diqqat jadvalga qaytadi — klaviatura bilan davom etish uchun
            const back = () => setTimeout(() => (wrapRef.current?.querySelector('canvas') as HTMLElement | null)?.focus(), 0);
            if (e.key === 'Escape') { setFx(null); (e.target as HTMLInputElement).blur(); back(); }
            else if (e.key === 'Enter' && fx !== null && fxItem && fxCol) {
              const v = fx; setFx(null); (e.target as HTMLInputElement).blur();
              if (v !== fxText && fxPos) commitCell(fxPos, v);
              back();
            }
          }} />
        {curFmt.l && <a className="fx-link" href={curFmt.l} target="_blank" rel="noreferrer" title={curFmt.l}>Havolani ochish ↗</a>}
        {stats && stats.count > 1 && <span className="fx-stats">Yig'indi: <b>{stats.sum.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</b> · O'rtacha: {stats.avg.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} · Soni: {stats.count}</span>}
        {others.length > 0 && <span className="fx-users">{others.map(o => <i key={o.id} style={{ background: presenceColor(o.id) }} title={o.user + ' shu sahifada'}>{o.user.slice(0, 1).toUpperCase()}</i>)}</span>}
      </div>
      <div ref={wrapRef} style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {charts.length > 0 && (
          <div className="chart-layer" style={{ top: LETTER_H + (p.noTitles ? 0 : TITLE_H) }} onMouseDown={() => { setChartSel(null); setChartMenu(null); }}>
            {charts.map(c0 => {
              const c = chartDrag && chartDrag.id === c0.id ? { ...c0, ...chartDrag } : c0;
              const sel = chartSel === c.id;
              return (
                <div key={c.id} className={'chart-card' + (sel ? ' sel' : '') + (onEdit ? ' can' : '')} style={{ left: c.x * zoom - scroll.x, top: c.y * zoom - scroll.y, width: c.w, height: c.h }}
                  onMouseDown={e => { e.stopPropagation(); setChartSel(c.id!); if (chartMenu !== c.id) setChartMenu(null); }}
                  onDoubleClick={() => setChart({ ...c0 })}
                  onWheel={e => { scroller()?.scrollBy(e.deltaX, e.deltaY); }}>
                  <div className="chart-card-head" onMouseDown={e => startChartDrag(e, c0, 'move')} title={onEdit ? 'Surish uchun ushlab torting' : undefined}>
                    <span className="chart-card-title">{c.title}</span>
                    <button type="button" className="chart-card-more" aria-label="Diagramma amallari" aria-haspopup="menu" onMouseDown={e => e.stopPropagation()} onClick={() => setChartMenu(m => m === c.id ? null : c.id!)}>⋮</button>
                    {chartMenu === c.id && <div className="fb-pop fb-menu chart-card-menu" role="menu" onMouseDown={e => e.stopPropagation()}>
                      <button type="button" role="menuitem" onClick={() => { setChartMenu(null); setChart({ ...c0 }); }}><span>{onEdit ? 'Tahrirlash' : 'Kattalashtirib ko\'rish'}</span></button>
                      {onEdit && <button type="button" role="menuitem" onClick={async () => { setChartMenu(null); if (!confirm(`«${c.title}» diagrammasi o'chiriladi. Davom etasizmi?`)) return; try { await del('/api/charts/' + c.id); setCharts(list => list.filter(x => x.id !== c.id)); } catch (er: any) { alert(er.message); } }}><span>O'chirish</span></button>}
                    </div>}
                  </div>
                  <div className="chart-card-body"><ChartView data={chartData(c0)} type={c.type} /></div>
                  {onEdit && <span className="chart-card-size" title="O'lchamini o'zgartirish" onMouseDown={e => startChartDrag(e, c0, 'size')} />}
                </div>
              );
            })}
          </div>
        )}
        <DataEditor
          columns={gridCols}
          rows={view.length}
          getCellContent={getCellF}
          onCellsEdited={onCellsEdited}
          onCellClicked={onCellClicked}
          onKeyDown={onGridKey}
          fillHandle={!!onEdit}
          onPaste={onPaste}
          getCellsForSelection={true}
          customRenderers={renderers}
          drawCell={drawCell}
          drawHeader={drawHeader}
          theme={gridTheme}
          rowMarkers="clickable-number"
          rowSelect="multi"
          freezeColumns={freeze}
          smoothScrollX smoothScrollY
          rowHeight={wrapCols.size ? rowHeightFn : baseRowH}
          headerHeight={LETTER_H + (p.noTitles ? 0 : TITLE_H)}
          onDelete={sel => sel.columns.length === 0}
          width="100%" height="100%"
          getRowThemeOverride={getRowThemeOverride}
          onItemHovered={onItemHovered}
          onHeaderClicked={onHeaderClicked}
          onColumnResize={onColumnResize}
          onCellActivated={(cell) => { const it = view[cell[1]]; const c = columns[cell[0]]; if (!it || !c) return; if (fxFormula && fxEditable) { setTimeout(() => fxRef.current?.focus(), 0); return; } if (p.onRowClick && !isEditable(c, it.r)) p.onRowClick(it.r); }}
          gridSelection={selection}
          onGridSelectionChange={sel => {
            setSelection(sel);
            // qator raqamiga bosilsa (bitta qator tanlansa) — o'ngda lot paneli ochiladi
            if (p.onRowClick && sel.rows.length === 1 && !selection.rows.hasIndex(sel.rows.first()!)) { const it = view[sel.rows.first()!]; if (it) p.onRowClick(it.r); }
          }}
          rangeSelect="rect"
          columnSelect="none"
          keybindings={{ search: true, selectAll: true, copy: true, paste: true, downFill: true, rightFill: true }}
          onCellContextMenu={(cell, e) => { const it = view[cell[1]]; if (it && p.contextMenu) { e.preventDefault(); p.contextMenu(it.r, e.bounds.x, e.bounds.y + e.bounds.height); } }}
        />
      </div>
      {onAppend && (
        <form className="append-bar" onSubmit={async e => { e.preventDefault(); const t = newRowText.trim(); if (!t) return; const links = t.split(/[\s,;]+/).filter(Boolean); setNewRowText(''); try { await onAppend(links); } catch (err: any) { alert(err.message); } appendRef.current?.focus(); }}>
          <span>＋</span>
          <input ref={appendRef} value={newRowText} onChange={e => setNewRowText(e.target.value)} placeholder={p.appendHint || "Lot linkini shu yerga qo'ying (bir nechta bo'lsa ham) va Enter bosing"} />
          <button type="submit">Qo'shish</button>
        </form>
      )}
      {menu && menuCol && (
        <ColumnFilter key={menuCol.key} title={menuCol.title} x={menu.x} y={menu.y} values={menuValues} hidden={filters[menuCol.key] || []}
          sortDir={sort && sort.col === menu.col ? sort.dir : null} onSort={dir => setSort({ col: menu.col, dir })}
          onApply={hid => { const n = { ...filters }; if (hid.length) n[menuCol.key] = hid; else delete n[menuCol.key]; setFilters(n); setMenu(null); }}
          onClose={() => setMenu(null)} />
      )}
      {chart && (() => {
        const canSave = !!onEdit && !!p.filterId;
        const saved = chart.id !== undefined ? charts.find(c => c.id === chart.id) : undefined;
        const dirty = !saved || saved.title !== chart.title.trim() || saved.type !== chart.type;
        return (
          <div className="modal" onClick={() => setChart(null)}><div className="modal-box chart-box" onClick={e => e.stopPropagation()}>
            <div className="chart-head">
              <input className="chart-title" aria-label="Diagramma nomi" value={chart.title} maxLength={200} readOnly={!canSave} onChange={e => setChart({ ...chart, title: e.target.value })} />
              <select aria-label="Diagramma turi" value={chart.type} onChange={e => setChart({ ...chart, type: e.target.value as ChartType })}>
                <option value="bar">Gorizontal ustunlar</option><option value="column">Vertikal ustunlar</option><option value="line">Chiziq</option>
              </select>
            </div>
            <ChartView data={chartData(chart)} type={chart.type} />
            <div className="modal-actions">
              {canSave && chart.id !== undefined && <button type="button" className="chart-del" onClick={deleteChart}>O'chirish</button>}
              <span className="chart-state">{saved ? (dirty ? "O'zgarish saqlanmagan" : 'Saqlangan — sonlar jadvaldan jonli olinadi') : 'Hali saqlanmagan'}</span>
              {canSave && <button type="button" className="primary" disabled={!dirty} onClick={saveChart}>Saqlash</button>}
              <button type="button" onClick={() => setChart(null)}>Yopish</button>
            </div>
          </div></div>
        );
      })()}
      {dlg && (() => {
        const T = { link: "Havola qo'yish", note: 'Izoh', colAdd: "Yangi ustun qo'shish", colRename: "Ustun nomini o'zgartirish" }[dlg.kind];
        const had = dlg.kind === 'link' ? !!curFmt.l : dlg.kind === 'note' ? !!curFmt.n : false;
        return (
          <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) closeDlg(); }}>
            <form className="modal-box cell-dlg" role="dialog" aria-label={T} onSubmit={e => { e.preventDefault(); dlgApply(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeDlg(); } }}>
              <h3>{T}{(dlg.kind === 'link' || dlg.kind === 'note') && nameBox ? ' — ' + nameBox : ''}</h3>
              {dlg.kind === 'note'
                ? <textarea autoFocus rows={5} maxLength={2000} placeholder="Izoh matni" value={dlg.value} onChange={e => setDlg({ ...dlg, value: e.target.value })}
                    onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); dlgApply(); } }} />
                : <input autoFocus maxLength={dlg.kind === 'link' ? 1000 : 100} placeholder={dlg.kind === 'link' ? 'https://…' : 'Ustun nomi'} value={dlg.value} onChange={e => setDlg({ ...dlg, value: e.target.value })} />}
              {dlg.kind === 'note' && <span className="dlg-hint">Ctrl+Enter — saqlash, Esc — bekor qilish</span>}
              <div className="modal-actions">
                {had && <button type="button" className="chart-del" onClick={() => dlgApply(true)}>Olib tashlash</button>}
                <button type="button" onClick={closeDlg}>Bekor qilish</button>
                <button type="submit" className="primary">{dlg.kind === 'colAdd' ? "Qo'shish" : "Qo'llash"}</button>
              </div>
            </form>
          </div>
        );
      })()}
      {tip && <div className="cell-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  );
}
