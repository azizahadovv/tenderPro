"""
Google Sheets dump (dump/*.json) -> import.sql (PostgreSQL)
Ishlatish:  python3 -I make_sql.py  ->  dump/import.sql
"""
import json, re, datetime as dt
from collections import OrderedDict

SRC = json.load(open('dump/sources.json', encoding='utf-8'))
M2 = json.load(open('dump/main2.json', encoding='utf-8'))
M3 = json.load(open('dump/main3.json', encoding='utf-8'))
ARX = json.load(open('dump/arxiv1.json', encoding='utf-8'))['Arxiv'] + json.load(open('dump/arxiv2.json', encoding='utf-8'))['Arxiv']
LOG = json.load(open('dump/log.json', encoding='utf-8'))['values']

TZ = dt.timezone(dt.timedelta(hours=5))
EPOCH = dt.datetime(1899, 12, 30, tzinfo=TZ)

def q(s):
    if s is None: return 'NULL'
    return "'" + str(s).replace("'", "''").replace('\\', '\\\\') + "'"
def qn(v):
    return 'NULL' if v is None else repr(float(v)) if not isinstance(v, int) else str(v)
def norm_url(u): return (u or '').strip().lower().rstrip('/')
def platform(u):
    u = (u or '').lower()
    if 'xarid.uzex.uz/shop' in u: return 'shop'
    if 'xarid.uzex.uz/auction' in u: return 'auc'
    if 'etender.uzex.uz' in u: return 'et'
    if 'xt-xarid.uz' in u: return 'xt'
    if 'cooperation.uz' in u: return 'coop'
    if 'ebirja.uz' in u: return 'ebirja'
    return 'boshqa'

NUMRE = re.compile(r'-?\d[\d\s\u00a0]*(?:[.,]\d+)?')
def num(cell):
    if cell is None: return None
    if isinstance(cell, dict):
        if cell.get('n') is not None: return cell['n']
        s = cell.get('v')
    else: s = cell
    if s is None: return None
    m = NUMRE.search(str(s))
    if not m: return None
    t = m.group().replace(' ', '').replace('\u00a0', '')
    if ',' in t and '.' in t: t = t.replace(',', '')
    elif ',' in t:
        t = t.replace(',', '') if len(t) - t.rfind(',') - 1 == 3 else t.replace(',', '.')
    try: return float(t)
    except: return None

DMY = re.compile(r'(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?')
def date(cell):
    if cell is None: return None
    if isinstance(cell, dict):
        if cell.get('n') is not None and cell.get('v') and (DMY.match(cell['v']) or re.match(r'\d{4}-\d{2}-\d{2}', cell['v'])):
            return (EPOCH + dt.timedelta(days=cell['n'])).replace(microsecond=0)
        s = cell.get('v')
    else: s = cell
    if not s: return None
    m = DMY.match(str(s).strip())
    if m:
        return dt.datetime(int(m[3]), int(m[2]), int(m[1]), int(m[4] or 0), int(m[5] or 0), int(m[6] or 0), tzinfo=TZ)
    m = re.match(r'(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?', str(s))
    if m: return dt.datetime(int(m[1]), int(m[2]), int(m[3]), int(m[4]), int(m[5]), int(m[6] or 0), tzinfo=TZ)
    return None
def qd(d): return 'NULL' if d is None else "'" + d.isoformat() + "'"

HL = re.compile(r'^=HYPERLINK\("((?:[^"]|"")*)"\s*[;,]\s*"((?:[^"]|"")*)"\)\s*$', re.I)
def link_cell(cell):
    """-> (text, url)"""
    if cell is None: return (None, None)
    v, f, url = cell.get('v'), cell.get('f'), cell.get('url')
    if f:
        m = HL.match(f)
        if m: return (m[2].replace('""', '"'), m[1].replace('""', '"'))
    if url and v and norm_url(url) != norm_url(v): return (v, url)
    return (v, None)

def cells(row, n):
    c = row['c'] + [{}] * n
    return [c[i] if c[i] else {} for i in range(n)]
def v(c): return (c.get('v') or '').strip() if c else ''

out = []
w = out.append
w("BEGIN;")
w("TRUNCATE change_log, question, price_report_row, price_report, contract, qt_entry, zalog_log, fetch_cache, lot RESTART IDENTITY CASCADE;")

# ---------------- LOTLAR ----------------
lots = OrderedDict()   # id -> dict
by_key_active = {}
by_key_any = {}
next_id = [1]
def add_lot(d):
    d['id'] = next_id[0]; next_id[0] += 1
    lots[d['id']] = d
    k = d['key']
    if d['archived_at'] is None and d['duplicate_of'] is None:
        by_key_active[k] = d['id']
    by_key_any.setdefault(k, d['id'])
    return d['id']

def parse_lot_row(row, list_name, archived=False):
    c = cells(row, 16)
    link = v(c[1])
    if not link: return None
    name = v(c[2])
    note_text, note_url = link_cell(c[12])
    desc_text, desc_url = link_cell(c[13]) if not archived else (None, None)
    seq = num(c[0])
    d = dict(seq_no=int(seq) if seq else None, list=list_name, link=link, key=norm_url(link), platform=platform(link),
             name=name or None, qty=num(c[3]), price=num(c[4]), total=num(c[5]), buyer=v(c[6]) or None, end_time=date(c[7]),
             mos=v(c[8]) or None, broker=v(c[9]) or None, status=v(c[10]) or None, our_price=v(c[11]) or None,
             note=note_text or None, note_url=note_url, lot_desc=None, lot_desc_url=None, extra_o=None, extra_p=None,
             duplicate_of=None, row_order=row['r'], archived_at=None, c_note=(c[2].get('note') if c[2] else None))
    if archived:
        d['list'] = v(c[13]) or list_name
        d['archived_at'] = date(c[14]) or dt.datetime(2026, 1, 1, tzinfo=TZ)
    return d

# manba varaqlar
for list_name in ["Elektron Do'kon", 'Auksion', 'Tender']:
    for row in SRC[list_name][1:]:
        d = parse_lot_row(row, list_name)
        if not d: continue
        if d['key'] in by_key_active or (d['name'] or '').startswith('🔁'):
            d['duplicate_of'] = by_key_active.get(d['key'])
            if d['duplicate_of'] is None:   # TAKROR deb belgilangan, lekin asli topilmadi — oddiy lot
                d['name'] = None if (d['name'] or '').startswith('🔁') else d['name']
            else:
                d['name'] = d['name'] if (d['name'] or '').startswith('🔁') else '🔁 TAKROR — ' + lots[d['duplicate_of']]['list']
        add_lot(d)
print('manba lotlar:', len(lots))

# Hisoblansin: N (tavsif), O, P, va manbada yo'q narx/izoh (ko'zgu)
hs_missing = 0
for row in M2['Hisoblansin'][1:]:
    c = cells(row, 16)
    key = norm_url(v(c[1]))
    if not key: continue
    lid = by_key_active.get(key)
    if not lid: hs_missing += 1; continue
    d = lots[lid]
    t, u = link_cell(c[13]); d['lot_desc'], d['lot_desc_url'] = (t or None), u
    d['extra_o'] = v(c[14]) or None; d['extra_p'] = v(c[15]) or None
print('Hisoblansin manbada topilmagan:', hs_missing)

# Arxiv
arx_n = 0
for row in ARX:
    if row['r'] == 1: continue
    d = parse_lot_row(row, "Elektron Do'kon", archived=True)
    if not d: continue
    d['key'] = d['key'] + '#arx' + str(row['r'])   # arxivda bir link bir necha marta bo'lishi mumkin
    d['_realkey'] = norm_url(d['link'])
    lid = add_lot(d)
    by_key_any.setdefault(d['_realkey'], lid)
    arx_n += 1
print('arxiv:', arx_n)

def find_or_stub(link, list_name, c=None, end=None):
    k = norm_url(link)
    if k in by_key_active: return by_key_active[k]
    if k in by_key_any: return by_key_any[k]
    d = dict(seq_no=int(num(c[0])) if c and num(c[0]) else None, list=list_name or "Elektron Do'kon", link=link, key=k + '#stub', platform=platform(link),
             name=v(c[2]) if c else None, qty=num(c[3]) if c else None, price=num(c[4]) if c else None, total=num(c[5]) if c else None,
             buyer=(v(c[6]) or None) if c else None, end_time=end if end else (date(c[7]) if c else None), mos='Mos', broker=(v(c[9]) or None) if c else None,
             status=None, our_price=(v(c[8]) or None) if c else None, note=None, note_url=None, lot_desc=None, lot_desc_url=None, extra_o=None, extra_p=None,
             duplicate_of=None, row_order=0, archived_at=dt.datetime(2026, 1, 1, tzinfo=TZ), c_note=None)
    lid = add_lot(d); by_key_any[k] = lid
    return lid

# ---------------- QT ----------------
qt_rows = []
stubs = 0
def parse_qt(row, expired):
    c = cells(row, 20)
    link = v(c[1])
    if not link: return
    before = next_id[0]
    lid = find_or_stub(link, v(c[15]) or None, c)
    global stubs
    if next_id[0] != before: stubs += 1
    d = lots[lid]
    if d['status'] != 'Hisoblandi' and not expired: d['status'] = 'Hisoblandi'
    firm = v(c[19]) if not expired else None
    qt_rows.append(dict(lot_id=lid, prixod=v(c[8]) or None, narx_berdi=v(c[9]) or None, perech=num(c[10]), broker_price=num(c[11]),
                        qatnashildi=v(c[13]) or None, shartnoma=v(c[14]) or None, royxat=v(c[15]) or None, taxminiy=num(c[16]),
                        firm=firm or None, izoh=(v(c[19]) or None) if expired else None, expired_at=(date(c[18]) or dt.datetime(2026, 1, 1, tzinfo=TZ)) if expired else None,
                        row_order=row['r']))
for row in M2['Qatnashishga tayyor'][1:]: parse_qt(row, False)
for row in M3["Qatnashishga tayyor muddati o'tganlar"][1:]: parse_qt(row, True)
# bir lot ikki marta (QT va otgan) bo'lsa — faolini qoldiramiz
seen = {}
for r in qt_rows:
    if r['lot_id'] in seen:
        if seen[r['lot_id']]['expired_at'] is not None and r['expired_at'] is None: seen[r['lot_id']] = r
    else: seen[r['lot_id']] = r
qt_rows = list(seen.values())
print('QT:', sum(1 for r in qt_rows if r['expired_at'] is None), 'otgan:', sum(1 for r in qt_rows if r['expired_at'] is not None), 'stub lot:', stubs)

# ---------------- Shartnomalar ----------------
contracts = []
for row in M2['CHiqgan shartnoma holati'][1:]:
    c = cells(row, 7)
    link = v(c[1])
    if not link: continue
    lid = find_or_stub(link, None, None, date(c[3]))
    contracts.append(dict(lot_id=lid, buyer=v(c[2]) or None, end_time=date(c[3]), amount=num(c[4]), state=v(c[5]) or None, note=v(c[6]) or None, row_order=row['r']))
seenc = {}
for r in contracts: seenc.setdefault(r['lot_id'], r)
contracts = list(seenc.values())

# ---------------- Savollar ----------------
questions = []
for row in M2['Savollar'][1:]:
    c = cells(row, 7)
    link = v(c[1])
    if not (link or v(c[4])): continue
    k = norm_url(link)
    lid = by_key_active.get(k) or by_key_any.get(k)
    questions.append(dict(at=date(c[0]), lot_id=lid, link=link or None, product=v(c[2]) or None, end_time=date(c[3]), question=v(c[4]) or None, answer=v(c[5]) or None, state=v(c[6]) or None))

# ---------------- Hisobot-in-price ----------------
reports = []
cur = None
for row in M3['Hisobot-in-price']:
    c = cells(row, 8)
    a = v(c[0])
    others = any(v(x) for x in c[1:7])
    if a and not others and a != 'JAMI' and a != '№':
        m = re.search(r'https?://\S+', a)
        cur = dict(title=a, link=m.group(0) if m else None, rows=[], sort=len(reports) + 1)
        reports.append(cur); continue
    if cur is None: continue
    if a == '№' and v(c[1]) == 'Tovar nomi': continue
    if a == 'JAMI':
        continue
    if not any(v(x) for x in c[:7]): continue
    st, su = link_cell(c[5])
    cur['rows'].append(dict(no=a or None, product=v(c[1]) or None, qty=v(c[2]) or None, unit_price=v(c[3]) or None, total=v(c[4]) or None,
                            source_text=st, source_url=su, descr=v(c[6]) or None))
for r in reports:
    k = norm_url(r['link'])
    r['lot_id'] = by_key_active.get(k) or by_key_any.get(k)
print('hisobot bloklari:', len(reports), 'qatorlar:', sum(len(r['rows']) for r in reports))

# ---------------- SQL ----------------
w("-- lotlar")
for d in lots.values():
    w("INSERT INTO lot(id,seq_no,list,link,link_key,platform,name,c_note,qty,price,total,buyer,end_time,mos,broker,status,our_price,note,note_url,lot_desc,lot_desc_url,extra_o,extra_p,duplicate_of,archived_at,row_order,created_at,created_by) VALUES (" +
      ",".join([str(d['id']), qn(d['seq_no']), q(d['list']), q(d['link']), q(d['key']), q(d['platform']), q(d['name']), q(d['c_note']), qn(d['qty']), qn(d['price']), qn(d['total']),
                q(d['buyer']), qd(d['end_time']), q(d['mos']), q(d['broker']), q(d['status']), q(d['our_price']), q(d['note']), q(d['note_url']), q(d['lot_desc']), q(d['lot_desc_url']),
                q(d['extra_o']), q(d['extra_p']), qn(d['duplicate_of']), qd(d['archived_at']), str(d['row_order']), qd(d['end_time'] - dt.timedelta(days=2) if d['end_time'] else dt.datetime(2026,1,1,tzinfo=TZ)), q('import')]) + ");")
w("SELECT setval('lot_id_seq', (SELECT max(id) FROM lot));")
w("SELECT setval('lot_seq_no', GREATEST((SELECT coalesce(max(seq_no),0) FROM lot), 1));")
w("-- qt")
for r in qt_rows:
    firm_sql = "(SELECT id FROM firm WHERE name=" + q(r['firm']) + " LIMIT 1)" if r['firm'] else 'NULL'
    w("INSERT INTO qt_entry(lot_id,prixod_price,narx_berdi,perech_price,broker_price,qatnashildi,shartnoma,royxat,taxminiy,firm_id,izoh,expired_at,row_order,updated_by) VALUES (" +
      ",".join([str(r['lot_id']), q(r['prixod']), q(r['narx_berdi']), qn(r['perech']), qn(r['broker_price']), q(r['qatnashildi']), q(r['shartnoma']), q(r['royxat']), qn(r['taxminiy']), firm_sql, q(r['izoh']), qd(r['expired_at']), str(r['row_order']), q('import')]) + ");")
w("-- shartnomalar")
for r in contracts:
    w("INSERT INTO contract(lot_id,buyer,end_time,amount,state,note,row_order) VALUES (" + ",".join([str(r['lot_id']), q(r['buyer']), qd(r['end_time']), qn(r['amount']), q(r['state']), q(r['note']), str(r['row_order'])]) + ");")
w("-- savollar")
for r in questions:
    w("INSERT INTO question(at,lot_id,link,product,end_time,question,answer,state) VALUES (" + ",".join([qd(r['at']), qn(r['lot_id']), q(r['link']), q(r['product']), qd(r['end_time']), q(r['question']), q(r['answer']), q(r['state'])]) + ");")
w("-- hisobot-in-price")
for i, r in enumerate(reports, 1):
    w("INSERT INTO price_report(id,lot_id,link,title,sort,created_by) VALUES (" + ",".join([str(i), qn(r['lot_id']), q(r['link']), q(r['title']), str(r['sort']), q('import')]) + ");")
    for p, x in enumerate(r['rows']):
        w("INSERT INTO price_report_row(report_id,pos,no,product,qty,unit_price,total,source_text,source_url,descr) VALUES (" + ",".join([str(i), str(p), q(x['no']), q(x['product']), q(x['qty']), q(x['unit_price']), q(x['total']), q(x['source_text']), q(x['source_url']), q(x['descr'])]) + ");")
w("SELECT setval('price_report_id_seq', (SELECT coalesce(max(id),1) FROM price_report));")
w("-- zalog_log")
for row in M3['Zalog_log'][1:]:
    c = cells(row, 12)
    if not v(c[0]): continue
    w("INSERT INTO zalog_log(at,bot_key,firm,stir,platform,total_amt,free_amt,blocked,detail,read_at,state,acc_id) VALUES (" + ",".join([qd(date(c[0])), q(v(c[1])), q(v(c[2])), q(v(c[3])), q(v(c[4])), qn(num(c[5])), qn(num(c[6])), qn(num(c[7])), q(v(c[8])), q(v(c[9])), q(v(c[10])), q(v(c[11]))]) + ");")
w("-- LOG")
for r in LOG[1:]:
    r = r + [''] * 8
    if not r[0]: continue
    w("INSERT INTO change_log(at,who,sheet,row_no,link,col,old_val,new_val) VALUES (" + ",".join([qd(date(r[0])), q(r[1]), q(r[2].strip()), qn(int(num(r[3])) if num(r[3]) else None), q(r[4]), q(r[5]), q(r[6]), q(r[7])]) + ");")
# firma balanslari: Zalog_log oxirgi qiymatlar (bot tarixi) — ma'lumot uchun
w("INSERT INTO firm_balance(firm_id, platform, free_amt, blocked, total_amt) SELECT f.id, CASE z.platform WHEN 'Xarid (UZEX)' THEN 'xarid.uzex.uz' WHEN 'XT Xarid' THEN 'XT XARID (xt-xarid.uz)' WHEN 'Cooperation · Elektron katalog' THEN 'new.cooperation.uz (Elektron katalog)' WHEN 'E-Birja' THEN 'E-Birja (ebirja.uz)' WHEN 'Cooperation · Elektron do''kon' THEN 'cooperation E-Magazin (Elektron do''kon)' ELSE z.platform END, coalesce(z.free_amt,0), coalesce(z.blocked,0), coalesce(z.total_amt,0) FROM (SELECT DISTINCT ON (firm, platform) * FROM zalog_log ORDER BY firm, platform, at DESC) z JOIN firm f ON f.name = z.firm ON CONFLICT (firm_id, platform) DO UPDATE SET free_amt=EXCLUDED.free_amt, blocked=EXCLUDED.blocked, total_amt=EXCLUDED.total_amt;")
w("COMMIT;")
open('dump/import.sql', 'w', encoding='utf-8').write("\n".join(out))
print('SQL qatorlar:', len(out))
