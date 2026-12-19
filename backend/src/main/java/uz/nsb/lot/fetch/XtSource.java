package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.*;

/** xt-xarid.uz: tender, tanlov, taklif so'rovi (→ Tender) va auksionlar (→ Auksion).
 *  Elektron do'kon «so'rov»lari uchun ochiq ro'yxat yo'q — ular bu yerda tortilmaydi. */
@Component
@RequiredArgsConstructor
public class XtSource implements PullSource {
    private static final String ORIGIN = "https://xt-xarid.uz";
    private static final String RPC = "https://api.xt-xarid.uz/rpc";
    private static final int PAGE = 50;
    private final HttpJson http;

    public String code() { return "xt"; }
    public String list() { return "Tender"; }

    public List<Item> newest(int pages, List<String> keywords, List<String> categories) {
        Map<String, String> codes = PullSource.codes(categories);
        Map<String, Item> out = new LinkedHashMap<>();
        read("ref_tender_public", Map.of("status", List.of("open", "docs_objections")), null, "Tender", pages, codes, out);
        read("ref_selection_public", Map.of("status", "open"), null, "Tender", pages, codes, out);
        read("ref_request_proposals_public", Map.of("status", "open"), null, "Tender", pages, codes, out);
        read("ref_reduction_object_public", Map.of("status", "publicated", "local_reduction", false), "id_desc", "Auksion", pages, codes, out);
        read("ref_reduction_object_public", Map.of("status", "publicated", "local_reduction", true), "id_desc", "Auksion", pages, codes, out);
        return new ArrayList<>(out.values());
    }

    private void read(String ref, Map<String, Object> filters, String order, String list, int pages,
                      Map<String, String> codes, Map<String, Item> out) {
        for (int p = 0; p < pages; p++) {
            Map<String, Object> params = new LinkedHashMap<>();
            params.put("ref", ref); params.put("op", "read"); params.put("limit", PAGE); params.put("offset", p * PAGE);
            if (order != null) params.put("order_by", order);
            params.put("filters", filters);
            JsonNode rows = http.post(RPC, ORIGIN, Map.of("id", 1, "jsonrpc", "2.0", "method", "ref", "params", params)).path("result");
            if (!rows.isArray() || rows.isEmpty()) break;
            for (JsonNode r : rows) {
                String id = r.path("id").asText("");
                if (id.isEmpty()) continue;
                Item it = new Item();
                it.link = ORIGIN + "/procedure/" + id + "/core";
                it.list = list;
                List<String> goods = new ArrayList<>();
                for (JsonNode g : r.path("meta").path("good_maps")) {
                    String gn = g.path("name").asText("").trim();
                    if (!gn.isEmpty() && goods.size() < 5) goods.add(gn);
                    String code = g.path("category").path("code").asText("");
                    if (code.isEmpty()) code = g.path("id").asText("");
                    for (var e : codes.entrySet()) if (it.category.isEmpty() && code.startsWith(e.getKey())) it.category = e.getValue();
                }
                String name = r.path("name").asText("").trim();
                it.name = name.isEmpty() ? String.join("; ", goods) : name + (goods.isEmpty() ? "" : " — " + String.join("; ", goods));
                out.putIfAbsent(id, it);
            }
            if (rows.size() < PAGE) break;
        }
    }
}
