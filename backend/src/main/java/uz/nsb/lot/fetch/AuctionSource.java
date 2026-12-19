package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.AutoPullService;

import java.util.*;

/** xarid.uzex.uz auksioni. Ro'yxat tugash vaqti bo'yicha tartiblangan, shuning uchun toifa / kalit so'z
 *  bo'yicha serverda filtrlab, hamma sahifasi o'qiladi. (Elektron do'kon uchun ochiq ro'yxat yo'q.) */
@Component
@RequiredArgsConstructor
public class AuctionSource implements PullSource {
    private static final String ORIGIN = "https://xarid.uzex.uz";
    private static final String LIST = "https://xarid-api-auction.uzex.uz/Common/GetMinimizedLotsList";
    private static final String CATS = "https://xarid-api-trade.uzex.uz/Lib/GetCategories";
    private static final int PAGE = 20;
    private final HttpJson http;

    public String code() { return "auc"; }
    public String list() { return "Auksion"; }

    public List<Item> newest(int pages, List<String> keywords, List<String> categories) {
        Map<String, Item> out = new LinkedHashMap<>();
        if (!categories.isEmpty()) {
            JsonNode all = http.get(CATS, ORIGIN);
            for (String c : categories) {
                String want = AutoPullService.clean(c);
                for (JsonNode n : all) {
                    String have = AutoPullService.clean(n.path("name").asText(""));
                    if (have.isEmpty() || !(have.startsWith(want) || want.startsWith(have))) continue;
                    sweep("category_id", n.path("id").asLong(), "", pages, out);
                }
            }
        }
        for (String k : keywords) sweep("keyword", k, k, pages, out);
        return new ArrayList<>(out.values());
    }

    /** hint — kalit so'z bo'yicha topilganda nom o'rniga (ro'yxatda mahsulot nomi yo'q) */
    private void sweep(String key, Object value, String hint, int pages, Map<String, Item> out) {
        int max = Math.max(pages, 15);      // yangi lotlar oxirida — kamida 300 qator
        for (int p = 0; p < max; p++) {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("region_ids", List.of()); body.put(key, value);
            body.put("from", p * PAGE + 1); body.put("to", (p + 1) * PAGE);
            JsonNode rows = http.post(LIST, ORIGIN, body);
            if (rows == null || !rows.isArray() || rows.isEmpty()) break;
            for (JsonNode r : rows) {
                String id = r.path("id").asText("");
                if (id.isEmpty()) continue;
                Item it = new Item();
                it.link = ORIGIN + "/auction/detail/" + id;
                it.category = r.path("category_name").asText("").trim();
                it.name = hint.isEmpty() ? it.category : hint;
                out.putIfAbsent(id, it);
            }
            if (rows.size() < PAGE || (p + 1) * PAGE >= rows.get(0).path("total_count").asInt(Integer.MAX_VALUE)) break;
        }
    }
}
