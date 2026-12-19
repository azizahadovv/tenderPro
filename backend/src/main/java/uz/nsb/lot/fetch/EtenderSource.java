package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.AutoPullService;

import java.util.*;

/** etender.uzex.uz: tender va "eng yaxshi takliflarni tanlash". Ro'yxat tugash vaqti bo'yicha tartiblangan,
 *  shuning uchun toifa / kalit so'z bo'yicha serverda filtrlab, hamma sahifasi o'qiladi. */
@Component
@RequiredArgsConstructor
@Slf4j
public class EtenderSource implements PullSource {
    private static final String ORIGIN = "https://etender.uzex.uz";
    private static final String LIST = "https://apietender.uzex.uz/api/common/TradeList";
    private static final String CATS = "https://xarid-api-trade.uzex.uz/Lib/GetCategories";
    private static final int PAGE = 20;
    private final HttpJson http;

    public String code() { return "et"; }
    public String list() { return "Tender"; }

    public List<Item> newest(int pages, List<String> keywords, List<String> categories) {
        Map<String, Item> out = new LinkedHashMap<>();
        if (!categories.isEmpty()) {
            JsonNode all = http.get(CATS, ORIGIN);
            for (String c : categories) {
                String want = AutoPullService.clean(c);
                for (JsonNode n : all) {
                    String have = AutoPullService.clean(n.path("name").asText(""));
                    if (have.isEmpty() || !(have.startsWith(want) || want.startsWith(have))) continue;
                    sweep(Map.of("CategoryId", n.path("id").asLong()), n.path("name").asText(""), pages, out);
                }
            }
        }
        for (String k : keywords) sweep(Map.of("Keyword", k), "", pages, out);
        return new ArrayList<>(out.values());
    }

    private void sweep(Map<String, Object> filter, String category, int pages, Map<String, Item> out) {
        // tugash vaqti bo'yicha tartib: yangi lotlar oxirida, shu sabab kamida 10 sahifa (200 lot) o'qiladi
        int max = Math.max(pages, 10);
        for (int p = 0; p < max; p++) {
            Map<String, Object> body = new LinkedHashMap<>(filter);
            body.put("From", p * PAGE + 1); body.put("To", (p + 1) * PAGE);
            JsonNode rows = http.post(LIST, ORIGIN, body);
            if (rows == null || !rows.isArray() || rows.isEmpty()) break;
            for (JsonNode r : rows) {
                String id = r.path("id").asText("");
                if (id.isEmpty()) continue;
                Item it = new Item();
                it.link = ORIGIN + "/lot/" + id;
                it.name = r.path("name").asText("").trim();
                it.category = category;
                out.putIfAbsent(id, it);
            }
            if (rows.size() < PAGE || (p + 1) * PAGE >= rows.get(0).path("total_count").asInt(Integer.MAX_VALUE)) break;
        }
    }
}
