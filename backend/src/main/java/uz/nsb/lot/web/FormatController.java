package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.service.Events;

import java.util.List;
import java.util.Map;

/** Katak bezagi: sahifa bo'yicha o'qish va bir nechta katakka birdan yozish */
@RestController
@RequestMapping("/api/formats")
@RequiredArgsConstructor
public class FormatController {
    private final JdbcTemplate jdbc;
    private final Events events;

    @GetMapping
    public List<Map<String, Object>> list(@RequestParam String sheet) {
        return jdbc.queryForList("SELECT row_key AS \"rowKey\", col, fmt FROM cell_format WHERE sheet = ?", sheet);
    }

    /** body: {sheet, items: [{rowKey, col, fmt}]} — fmt bo'sh bo'lsa bezak olib tashlanadi */
    @PostMapping
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> save(@RequestBody Map<String, Object> b) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        String sheet = String.valueOf(b.get("sheet"));
        List<Map<String, Object>> items = (List<Map<String, Object>>) b.getOrDefault("items", List.of());
        if (items.size() > 20000) throw new IllegalArgumentException("Juda ko'p katak tanlangan");
        int n = 0;
        for (Map<String, Object> it : items) {
            String row = String.valueOf(it.get("rowKey")), col = String.valueOf(it.get("col"));
            Object f = it.get("fmt");
            String fmt = f == null ? "" : String.valueOf(f);
            if (fmt.isBlank() || fmt.equals("{}")) jdbc.update("DELETE FROM cell_format WHERE sheet = ? AND row_key = ? AND col = ?", sheet, row, col);
            else {
                if (fmt.length() > 4000) throw new IllegalArgumentException("Bezak qiymati noto'g'ri");
                jdbc.update("INSERT INTO cell_format(sheet, row_key, col, fmt, updated_by) VALUES (?,?,?,?,?) "
                        + "ON CONFLICT (sheet, row_key, col) DO UPDATE SET fmt = EXCLUDED.fmt, updated_by = EXCLUDED.updated_by, updated_at = now()",
                        sheet, row, col, fmt, CurrentUser.name());
            }
            n++;
        }
        events.changed("fmt:" + sheet);
        return Map.of("ok", n);
    }
}
