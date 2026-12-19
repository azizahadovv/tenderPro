"""MCP get_spreadsheet (includeGridData) natijasini soddalashtirilgan JSON'ga: {title: [rows]}, row = [{v, f, note, url, sv}]"""
import json, sys
src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding='utf-8'))
out = {}
for sh in d['content']['sheets']:
    t = sh['properties']['title']
    rows = []
    for blk in sh.get('data', []):
        r0 = blk.get('startRow', 0)
        for i, row in enumerate(blk.get('rowData', [])):
            cells = []
            for v in row.get('values', []) or []:
                ue = v.get('userEnteredValue', {}) or {}
                ev = v.get('effectiveValue', {}) or {}
                cells.append({
                    'v': v.get('formattedValue'),
                    'f': ue.get('formulaValue'),
                    'n': ev.get('numberValue'),
                    'note': v.get('note'),
                    'url': v.get('hyperlink'),
                })
            # bo'sh oxirgi kataklarni kesamiz
            while cells and not any(cells[-1].get(k) for k in ('v', 'f', 'note', 'url')):
                cells.pop()
            rows.append({'r': r0 + i + 1, 'c': cells})
    out[t] = rows
json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)
for t, rows in out.items():
    nonempty = sum(1 for r in rows if r['c'])
    print(t, 'qatorlar:', nonempty)
