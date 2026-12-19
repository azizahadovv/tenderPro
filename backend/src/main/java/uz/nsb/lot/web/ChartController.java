package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.service.Events;

import java.util.List;
import java.util.Map;

/** Saqlangan diagrammalar (sahifa bo'yicha). spec — JSON: turi, ustunlar va qatorlar identifikatorlari */
@RestController
@RequestMapping("/api/charts")
@RequiredArgsConstructor
public class ChartController {
    private final JdbcTemplate jdbc;
    private final Events events;

    @GetMapping
    public List<Map<String, Object>> list(@RequestParam String sheet) {
        return jdbc.queryForList("SELECT id, title, spec, created_by AS \"createdBy\" FROM sheet_chart WHERE sheet = ? ORDER BY id", sheet);
    }

    /** body: {id?, sheet, title, spec} — id berilsa yangilanadi */
    @PostMapping
    @Transactional
    public Map<String, Object> save(@RequestBody Map<String, Object> b) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        String sheet = String.valueOf(b.getOrDefault("sheet", "")).trim();
        String title = String.valueOf(b.getOrDefault("title", "")).trim();
        String spec = String.valueOf(b.getOrDefault("spec", ""));
        if (sheet.isEmpty()) throw new IllegalArgumentException("Sahifa ko'rsatilmagan");
        if (title.isEmpty()) throw new IllegalArgumentException("Diagramma nomi bo'sh bo'lmasin");
        if (title.length() > 200) title = title.substring(0, 200);
        if (!spec.startsWith("{") || spec.length() > 20000) throw new IllegalArgumentException("Diagramma ta'rifi noto'g'ri");
        Long id;
        if (b.get("id") != null) {
            id = Long.valueOf(String.valueOf(b.get("id")));
            int n = jdbc.update("UPDATE sheet_chart SET title = ?, spec = ?, updated_at = now() WHERE id = ? AND sheet = ?", title, spec, id, sheet);
            if (n == 0) throw new IllegalArgumentException("Diagramma topilmadi");
        } else {
            Integer cnt = jdbc.queryForObject("SELECT count(*) FROM sheet_chart WHERE sheet = ?", Integer.class, sheet);
            if (cnt != null && cnt >= 50) throw new IllegalArgumentException("Bir sahifada eng ko'pi bilan 50 ta diagramma saqlanadi");
            id = jdbc.queryForObject("INSERT INTO sheet_chart(sheet, title, spec, created_by) VALUES (?,?,?,?) RETURNING id", Long.class, sheet, title, spec, CurrentUser.name());
        }
        events.changed("chart:" + sheet);
        return Map.of("id", id);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public Map<String, Object> delete(@PathVariable Long id) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        List<String> sheets = jdbc.queryForList("SELECT sheet FROM sheet_chart WHERE id = ?", String.class, id);
        jdbc.update("DELETE FROM sheet_chart WHERE id = ?", id);
        for (String s : sheets) events.changed("chart:" + s);
        return Map.of("ok", true);
    }
}
