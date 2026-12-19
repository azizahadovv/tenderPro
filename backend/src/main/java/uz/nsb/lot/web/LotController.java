package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.service.LotService;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/lots")
@RequiredArgsConstructor
public class LotController {
    private final LotService lots;

    private void needEdit() { if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi"); }

    /** Manba varaq: ?list=Elektron Do'kon | Auksion | Tender ; hisoblansin ; arxiv */
    @GetMapping
    public List<Lot> list(@RequestParam String list) {
        return switch (list) {
            case "Hisoblansin" -> lots.hisoblansin();
            case "Arxiv" -> lots.arxiv();
            default -> lots.list(list);
        };
    }

    @GetMapping("/{id}") public Lot get(@PathVariable Long id) { return lots.get(id); }

    /** Link(lar) kiritish: {list, links:[...]} */
    @PostMapping
    public List<Lot> add(@RequestBody Map<String, Object> b) {
        needEdit();
        @SuppressWarnings("unchecked") List<String> links = b.get("links") instanceof List<?> l ? (List<String>) l : List.of(String.valueOf(b.get("link")));
        return lots.addLinks(String.valueOf(b.get("list")), links, CurrentUser.name());
    }

    /** Katak tahriri: {col, value, sheet} */
    @PatchMapping("/{id}")
    public Lot cell(@PathVariable Long id, @RequestBody Map<String, Object> b) {
        needEdit();
        String col = String.valueOf(b.get("col"));
        if ("link".equals(col)) return lots.changeLink(id, String.valueOf(b.getOrDefault("value", "")), CurrentUser.name());
        return lots.updateCell(id, col, b.get("value"), CurrentUser.name(), String.valueOf(b.getOrDefault("sheet", "")), CurrentUser.isAdmin(), CurrentUser.isPricer());
    }

    /** Ko'p katak birdan (paste): [{id, col, value}] */
    @PatchMapping
    public Map<String, Object> cells(@RequestBody List<Map<String, Object>> items, @RequestParam(defaultValue = "") String sheet) {
        needEdit();
        int n = 0; StringBuilder err = new StringBuilder();
        for (Map<String, Object> b : items) {
            try {
                Long id = Long.valueOf(String.valueOf(b.get("id")));
                String col = String.valueOf(b.get("col"));
                if ("link".equals(col)) lots.changeLink(id, String.valueOf(b.getOrDefault("value", "")), CurrentUser.name());
                else lots.updateCell(id, col, b.get("value"), CurrentUser.name(), sheet, CurrentUser.isAdmin(), CurrentUser.isPricer());
                n++;
            } catch (Exception e) { err.append(e.getMessage()).append("; "); }
        }
        return Map.of("ok", n, "errors", err.toString());
    }

    @DeleteMapping("/{id}") public Map<String, Object> delete(@PathVariable Long id) { needEdit(); lots.delete(id, CurrentUser.name()); return Map.of("ok", true); }
    @PostMapping("/{id}/refetch") public Lot refetch(@PathVariable Long id) { needEdit(); return lots.refetch(id, CurrentUser.name()); }
}
