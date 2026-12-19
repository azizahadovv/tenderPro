package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.service.Events;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Erkin ustunlar: sahifaga yangi ustun qo'shish, nomini o'zgartirish, o'chirish va katak qiymatlari */
@RestController
@RequestMapping("/api/extra")
@RequiredArgsConstructor
public class ExtraController {
    private final JdbcTemplate jdbc;
    private final Events events;

    private void needEdit() { if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi"); }
    private static String title(Object o) {
        String t = o == null ? "" : String.valueOf(o).trim();
        if (t.isEmpty()) throw new IllegalArgumentException("Ustun nomi bo'sh");
        if (t.length() > 80) throw new IllegalArgumentException("Ustun nomi juda uzun");
        return t;
    }
    private String sheetOf(long id) {
        List<String> l = jdbc.queryForList("SELECT sheet FROM extra_column WHERE id = ?", String.class, id);
        if (l.isEmpty()) throw new IllegalArgumentException("Ustun topilmadi");
        return l.get(0);
    }

    @GetMapping
    public Map<String, Object> list(@RequestParam String sheet) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("columns", jdbc.queryForList("SELECT id, title FROM extra_column WHERE sheet = ? ORDER BY sort, id", sheet));
        m.put("cells", jdbc.queryForList("SELECT c.col_id AS col, c.row_key AS \"rowKey\", c.value FROM extra_cell c JOIN extra_column x ON x.id = c.col_id WHERE x.sheet = ?", sheet));
        return m;
    }

    @PostMapping("/columns")
    @Transactional
    public Map<String, Object> add(@RequestBody Map<String, Object> b) {
        needEdit();
        String sheet = String.valueOf(b.get("sheet")).trim();
        if (sheet.isEmpty() || sheet.equals("null")) throw new IllegalArgumentException("Sahifa ko'rsatilmagan");
        Integer n = jdbc.queryForObject("SELECT count(*) FROM extra_column WHERE sheet = ?", Integer.class, sheet);
        if (n != null && n >= 30) throw new IllegalArgumentException("Bitta sahifaga eng ko'pi bilan 30 ta ustun qo'shish mumkin");
        Long id = jdbc.queryForObject("INSERT INTO extra_column(sheet, title, sort, created_by) VALUES (?,?,?,?) RETURNING id",
                Long.class, sheet, title(b.get("title")), n == null ? 0 : n, CurrentUser.name());
        events.changed("extra:" + sheet);
        return Map.of("id", id);
    }

    @PatchMapping("/columns/{id}")
    public Map<String, Object> rename(@PathVariable long id, @RequestBody Map<String, Object> b) {
        needEdit();
        String sheet = sheetOf(id);
        jdbc.update("UPDATE extra_column SET title = ? WHERE id = ?", title(b.get("title")), id);
        events.changed("extra:" + sheet);
        return Map.of("ok", true);
    }

    /** Ustunni o'chirish hamma xodimning shu ustundagi yozuvlarini yo'q qiladi — faqat rahbar */
    @DeleteMapping("/columns/{id}")
    @Transactional
    public Map<String, Object> delete(@PathVariable long id) {
        if (!CurrentUser.isAdmin()) throw new SecurityException("Ustunni faqat rahbar o'chira oladi");
        String sheet = sheetOf(id);
        jdbc.update("DELETE FROM cell_format WHERE sheet = ? AND col = ?", sheet, "x:" + id);
        jdbc.update("DELETE FROM extra_column WHERE id = ?", id);
        events.changed("extra:" + sheet);
        events.changed("fmt:" + sheet);
        return Map.of("ok", true);
    }

    /** body: {sheet, items: [{col, rowKey, value}]} — qiymat bo'sh bo'lsa katak tozalanadi */
    @PostMapping("/cells")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> cells(@RequestBody Map<String, Object> b) {
        needEdit();
        String sheet = String.valueOf(b.get("sheet"));
        List<Map<String, Object>> items = (List<Map<String, Object>>) b.getOrDefault("items", List.of());
        if (items.size() > 20000) throw new IllegalArgumentException("Juda ko'p katak");
        List<Long> own = jdbc.queryForList("SELECT id FROM extra_column WHERE sheet = ?", Long.class, sheet);
        int n = 0;
        for (Map<String, Object> it : items) {
            long col = Long.parseLong(String.valueOf(it.get("col")));
            if (!own.contains(col)) throw new IllegalArgumentException("Ustun bu sahifaga tegishli emas");
            String row = String.valueOf(it.get("rowKey"));
            String v = it.get("value") == null ? "" : String.valueOf(it.get("value"));
            if (v.length() > 5000) throw new IllegalArgumentException("Katak matni juda uzun");
            if (v.isEmpty()) jdbc.update("DELETE FROM extra_cell WHERE col_id = ? AND row_key = ?", col, row);
            else jdbc.update("INSERT INTO extra_cell(col_id, row_key, value, updated_by) VALUES (?,?,?,?) "
                    + "ON CONFLICT (col_id, row_key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()",
                    col, row, v, CurrentUser.name());
            n++;
        }
        events.changed("extra:" + sheet);
        return Map.of("ok", n);
    }
}
