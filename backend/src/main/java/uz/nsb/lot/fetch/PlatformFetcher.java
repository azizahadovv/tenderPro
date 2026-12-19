package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.Util;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 4 platformadan lot ma'lumotini oladi (Kod.gs: fetchUzexShop, fetchUzexAuction, fetchEtender, fetchXtXarid) */
@Component
@RequiredArgsConstructor
public class PlatformFetcher {
    private final HttpJson http;
    private final ObjectMapper om = new ObjectMapper();

    public static final String SHOP_API = "https://xarid-api-shop.uzex.uz/Common/GetLot/";
    public static final String AUC_API = "https://xarid-api-auction.uzex.uz/Common/GetLot/";
    public static final String ET_API = "https://apietender.uzex.uz/api/common/GetTrade/";
    public static final String XT_API = "https://api.xt-xarid.uz/urpc";
    public static final String XARID = "https://xarid.uzex.uz";
    public static final String ETENDER = "https://etender.uzex.uz";
    public static final String XT = "https://xt-xarid.uz";

    public static String extractId(String url) {
        String u = url == null ? "" : url;
        Matcher m;
        if (u.contains("xarid.uzex.uz/shop")) { m = Pattern.compile("lot-details/(\\d+)").matcher(u); if (m.find()) return m.group(1); throw new IllegalArgumentException("Lot ID topilmadi"); }
        if (u.contains("xarid.uzex.uz/auction")) { m = Pattern.compile("detail/(\\d+)").matcher(u); if (m.find()) return m.group(1); throw new IllegalArgumentException("Auksion ID topilmadi"); }
        if (u.contains("etender.uzex.uz")) { m = Pattern.compile("lot/(\\d+)").matcher(u); if (m.find()) return m.group(1); throw new IllegalArgumentException("Tender lot ID topilmadi"); }
        if (u.contains("xt-xarid.uz")) { m = Pattern.compile("procedure/(\\d+)").matcher(u); if (m.find()) return m.group(1); throw new IllegalArgumentException("Procedure ID topilmadi"); }
        if (u.contains("cooperation.uz")) throw new IllegalArgumentException("cooperation.uz hali sozlanmagan");
        if (u.contains("ebirja.uz")) throw new IllegalArgumentException("ebirja.uz hali sozlanmagan");
        throw new IllegalArgumentException("Notanish sayt");
    }

    public LotData fetch(String url) {
        String id = extractId(url);
        return switch (Util.platform(url)) {
            case "shop" -> shop(id);
            case "auc" -> auction(id);
            case "et" -> etender(id);
            case "xt" -> xt(id);
            default -> throw new IllegalArgumentException("Notanish sayt");
        };
    }

    public JsonNode rawShop(String id) { return data(http.get(SHOP_API + id, XARID)); }
    public JsonNode rawAuction(String id) { return data(http.get(AUC_API + id, XARID)); }
    public JsonNode rawEtender(String id) { return data(http.get(ET_API + id + "/0", ETENDER)); }
    public JsonNode rawXt(String id) {
        JsonNode json = http.post(XT_API, XT, Map.of("id", 1, "jsonrpc", "2.0", "method", "get_proc", "params", Map.of("proc_id", id)));
        if (json.has("error") && !json.get("error").isNull()) {
            throw new HttpJson.HttpError(500, "xt-xarid: " + txt(json.get("error").get("message"), "server xatosi"));
        }
        JsonNode r = json.get("result");
        if (r == null || r.isNull()) r = json.get("data");
        return r == null ? json : r;
    }

    private static JsonNode data(JsonNode json) {
        JsonNode d = json.get("data");
        return (d != null && !d.isNull()) ? d : json;
    }

    // ---------- helpers ----------
    static String txt(JsonNode n, String def) { return n == null || n.isNull() ? def : n.asText(); }
    static String txt(JsonNode n) { return txt(n, ""); }
    static boolean has(JsonNode o, String k) { return o != null && o.has(k) && !o.get(k).isNull() && !(o.get(k).isTextual() && o.get(k).asText().isEmpty()); }
    static BigDecimal num(JsonNode n) {
        if (n == null || n.isNull()) return null;
        if (n.isNumber()) return n.decimalValue();
        return Util.num(n.asText());
    }
    static JsonNode gi(JsonNode p, String a, String b) {
        if (p == null) return null;
        if (p.has(a) && !p.get(a).isNull()) return p.get(a);
        if (p.has(b) && !p.get(b).isNull()) return p.get(b);
        return null;
    }
    JsonNode arr(JsonNode x) {
        if (x == null || x.isNull()) return om.createArrayNode();
        if (x.isArray()) return x;
        if (x.isTextual()) { try { JsonNode y = om.readTree(x.asText()); if (y.isArray()) return y; } catch (Exception ignored) {} }
        return om.createArrayNode();
    }

    // ---------- 1) xarid.uzex.uz do'kon ----------
    public LotData shop(String id) {
        JsonNode o = rawShop(id);
        LotData d = new LotData();
        List<String> nm = new ArrayList<>();
        if (has(o, "product_name")) nm.add(txt(o.get("product_name")));
        if (has(o, "mark_name")) nm.add(txt(o.get("mark_name")));
        d.name = String.join(" — ", nm);
        d.qty = num(o.get("lot_amount"));
        d.price = num(o.get("price"));
        d.total = has(o, "total_cost") ? num(o.get("total_cost")) : num(o.get("start_cost"));
        d.endTime = Util.parseDate(txt(o.get("lot_end_date")));
        d.note = txt(o.get("condition"));
        return d;
    }

    // ---------- 2) xarid.uzex.uz auksion ----------
    public LotData auction(String id) {
        JsonNode o = rawAuction(id);
        LotData d = new LotData();
        JsonNode items = o.has("js_details") ? arr(o.get("js_details")) : o.has("products") ? arr(o.get("products")) : arr(o.get("positions"));
        List<String> parts = new ArrayList<>();
        BigDecimal totalQty = BigDecimal.ZERO; boolean hasQty = false;
        for (JsonNode p : items) {
            String n = has(p, "product_name") ? txt(p.get("product_name")) : txt(p.get("name"));
            BigDecimal am = has(p, "quantity") ? num(p.get("quantity")) : num(p.get("amount"));
            if (am != null) { totalQty = totalQty.add(am); hasQty = true; }
            StringBuilder line = new StringBuilder(n);
            if (am != null) line.append(" — ").append(am.stripTrailingZeros().toPlainString()).append(" dona");
            for (JsonNode pr : arr(p.get("js_properties"))) {
                if (has(pr, "property_name") && has(pr, "user_value"))
                    line.append("\n   • ").append(txt(pr.get("property_name"))).append(": ").append(txt(pr.get("user_value")));
            }
            parts.add(line.toString());
        }
        String name = txt(o.get("category_name"));
        if (items.size() > 0) {
            JsonNode f = items.get(0);
            String first = has(f, "product_name") ? txt(f.get("product_name")) : txt(f.get("name"));
            if (!first.isEmpty()) {
                name += (name.isEmpty() ? "" : ": ") + first;
                if (items.size() > 1) name += " (+" + (items.size() - 1) + ")";
            }
        }
        if (name.isEmpty()) name = has(o, "product_name") ? txt(o.get("product_name")) : "Auksion №" + id;
        d.name = name;
        d.qty = hasQty ? totalQty : num(o.get("amount"));
        if (items.size() == 1 && has(items.get(0), "price")) d.price = num(items.get(0).get("price"));
        d.total = num(o.get("start_cost"));
        d.buyer = txt(o.get("customer_name"));
        d.endTime = Util.parseDate(has(o, "end_date") ? txt(o.get("end_date")) : txt(o.get("finish_date")));
        List<String> extra = new ArrayList<>();
        if (has(o, "bid_pledge")) extra.add("Zaklad: " + txt(o.get("bid_pledge")));
        if (has(o, "delivery_days")) extra.add("Yetkazish: " + txt(o.get("delivery_days")) + " kun");
        List<String> addr = new ArrayList<>();
        for (String k : new String[]{"region_name", "district_name", "street"}) if (has(o, k)) addr.add(txt(o.get(k)));
        if (!addr.isEmpty()) extra.add("Manzil: " + String.join(", ", addr));
        d.note = (parts.isEmpty() ? "" : "TOVARLAR:\n" + String.join("\n", parts) + "\n\n") + String.join("\n", extra);
        return d;
    }

    // ---------- 3) etender.uzex.uz ----------
    public LotData etender(String id) {
        JsonNode o = rawEtender(id);
        LotData d = new LotData();
        JsonNode items = om.createArrayNode();
        if (o.has("products") && o.get("products").isArray() && o.get("products").size() > 0) items = o.get("products");
        else if (has(o, "budget_products")) items = arr(o.get("budget_products"));
        List<String> parts = new ArrayList<>();
        BigDecimal totalQty = BigDecimal.ZERO; boolean hasQty = false;
        for (JsonNode p : items) {
            String n = txt(gi(p, "Product_Name", "product_name"));
            BigDecimal am = num(gi(p, "Quantity", "quantity"));
            BigDecimal pr = num(gi(p, "Price", "price"));
            if (am != null) { totalQty = totalQty.add(am); hasQty = true; }
            StringBuilder line = new StringBuilder(n);
            if (am != null) line.append(" — ").append(am.stripTrailingZeros().toPlainString());
            if (pr != null) line.append(" × ").append(pr.stripTrailingZeros().toPlainString());
            for (JsonNode pr2 : arr(gi(p, "Js_Properties", "js_properties"))) {
                String pn = txt(gi(pr2, "Property_Name", "property_name")), pv = txt(gi(pr2, "User_Value", "user_value"));
                if (!pn.isEmpty() && !pv.isEmpty()) line.append("\n   • ").append(pn).append(": ").append(pv);
            }
            parts.add(line.toString());
        }
        String name = "";
        if (items.size() > 0) {
            name = txt(gi(items.get(0), "Product_Name", "product_name"));
            if (items.size() > 1) name += " (+" + (items.size() - 1) + ")";
        }
        if (name.isEmpty()) name = has(o, "name") ? txt(o.get("name")) : has(o, "lot_name") ? txt(o.get("lot_name")) : "Lot " + (has(o, "display_no") ? txt(o.get("display_no")) : id);
        d.name = name;
        d.qty = hasQty ? totalQty : num(o.get("amount"));
        if (items.size() == 1) d.price = num(gi(items.get(0), "Price", "price"));
        d.total = num(o.get("start_cost"));
        d.buyer = txt(o.get("customer_name"));
        d.endTime = Util.parseDate(has(o, "end_date") ? txt(o.get("end_date")) : txt(o.get("deadline")));
        List<String> extra = new ArrayList<>();
        if (items.size() > 0) {
            String dsc = txt(gi(items.get(0), "Description", "description")).trim();
            if (!dsc.isEmpty()) extra.add(dsc.length() > 500 ? dsc.substring(0, 500) : dsc);
        }
        if (has(o, "pledge_name")) extra.add("Zaklad: " + txt(o.get("pledge_name")) + (has(o, "pledge_value") ? " (" + txt(o.get("pledge_value")) + ")" : ""));
        if (has(o, "advance_payment_perc")) extra.add("Avans: " + txt(o.get("advance_payment_perc")) + "%");
        if (has(o, "type_name")) extra.add("Turi: " + txt(o.get("type_name")));
        if (has(o, "status_name")) extra.add("Holati: " + txt(o.get("status_name")));
        if (has(o, "customer_tin")) extra.add("Buyurtmachi STIR: " + txt(o.get("customer_tin")));
        JsonNode cts = arr(o.get("contacts"));
        if (cts.size() > 0 && has(cts.get(0), "Fullname")) extra.add("Kontakt: " + txt(cts.get(0).get("Fullname")));
        d.note = (parts.isEmpty() ? "" : "TOVARLAR:\n" + String.join("\n", parts) + "\n\n") + String.join("\n", extra);
        return d;
    }

    // ---------- 4) xt-xarid.uz ----------
    public LotData xt(String procId) {
        JsonNode r = rawXt(procId);
        JsonNode f = r.has("fields") ? r.get("fields") : om.createObjectNode();
        JsonNode g = r.has("new_pgz_good") && !r.get("new_pgz_good").isNull() ? r.get("new_pgz_good") : om.createObjectNode();
        LotData d = new LotData();

        String name = has(g, "product_name") ? txt(g.get("product_name")) : has(r, "product_name") ? txt(r.get("product_name")) : txt(r.get("name"));
        if (name.isEmpty()) { JsonNode pv = fv(f, "product"); if (pv != null && pv.has("product_name")) name = txt(pv.get("product_name")); }
        if (name.isEmpty() && r.has("position") && has(r.get("position"), "name")) name = txt(r.get("position").get("name"));
        List<String> aiNames = new ArrayList<>();
        try {
            JsonNode ai = r.path("ai_response").path("items");
            if (ai.isObject()) for (Iterator<String> it = ai.fieldNames(); it.hasNext(); ) {
                JsonNode item = ai.get(it.next());
                String nm = txt(item.path("name").get("value"));
                if (nm.isEmpty()) nm = txt(item.path("spec").get("value"));
                if (!nm.isEmpty()) aiNames.add(nm);
            }
        } catch (Exception ignored) {}
        // "tender" turida anno — tender asosi (qonun moddasi), nomi esa fields.name da
        if (name.isEmpty() && "tender".equals(txt(r.get("type")))) name = txt(fv(f, "name"));
        if (name.isEmpty()) name = txt(fv(f, "anno"));
        if (name.isEmpty() && !aiNames.isEmpty()) { name = aiNames.get(0); if (aiNames.size() > 1) name += " (+" + (aiNames.size() - 1) + ")"; }
        if (name.isEmpty()) name = txt(fv(f, "additional_information"));
        if (name.isEmpty()) {
            JsonNode gp = fv(f, "gr_pay");
            if (gp != null && gp.isArray() && gp.size() > 0) name = txt(gp.get(0).path("base").get("name"));
        }
        String brand = txt(fv(f, "brand"));
        if (!brand.isEmpty()) name += " — " + brand;
        if (name.isEmpty()) name = "So'rov №" + procId;
        d.name = name;

        if (has(g, "amount")) d.qty = num(g.get("amount"));
        else if (has(r, "amount")) d.qty = num(r.get("amount"));
        else { BigDecimal q = num(fv(f, "amount")); if (q != null) d.qty = q; else if (r.has("position") && has(r.get("position"), "count")) d.qty = num(r.get("position").get("count")); }

        if (has(r, "price")) d.price = num(r.get("price"));
        else if (has(g, "price")) d.price = num(g.get("price"));
        else d.price = num(fv(f, "price"));

        BigDecimal tc = num(fv(f, "totalcost_clone")), tc2 = num(fv(f, "totalcost"));
        if (tc != null) d.total = tc; else if (tc2 != null) d.total = tc2;
        else if (has(r, "ttl")) d.total = num(r.get("ttl"));
        else if (r.has("position") && has(r.get("position"), "total_price")) d.total = num(r.get("position").get("total_price"));

        String buyer = txt(fv(f, "team_name"));
        if (buyer.isEmpty()) buyer = txt(fv(f, "company_name"));
        d.buyer = buyer;

        Instant end = Util.parseDate(txt(fv(f, "close_at")));
        if (end == null) {
            List<String> keys = new ArrayList<>(List.of("time_to_close", "docs_objections_remain_time"));
            f.fieldNames().forEachRemaining(keys::add);
            for (String k : keys) {
                JsonNode fld = f.get(k);
                if (fld != null && fld.path("widget").path("props").has("date")) {
                    end = Util.parseDate(txt(fld.path("widget").path("props").get("date")));
                    if (end != null) break;
                }
            }
        }
        // "tender" turi: close_at yo'q, takliflar qabuli tugashi agree_at da ("04.01.2027 17:00 (Asia/Tashkent)")
        if (end == null) end = Util.parseDate(txt(fv(f, "agree_at")));
        d.endTime = end;

        List<String> extra = new ArrayList<>();
        JsonNode gp = fv(f, "gr_pay");
        if (gp != null && gp.isArray() && gp.size() > 0 && gp.get(0).path("base").has("name")) extra.add("Kategoriya: " + txt(gp.get(0).path("base").get("name")));
        String addr = txt(fv(f, "team_address"));
        if (addr.isEmpty()) addr = txt(r.get("comment_from_request"));
        if (!addr.isEmpty()) extra.add("Manzil: " + addr);
        BigDecimal dep = num(fv(f, "deposit_sum")); if (dep != null) extra.add("Zaklad: " + dep.stripTrailingZeros().toPlainString());
        BigDecimal del = num(fv(f, "delivery_count")); if (del != null) extra.add("Yetkazish: " + del.stripTrailingZeros().toPlainString() + " kun");
        String inn = txt(fv(f, "team_inn")); if (!inn.isEmpty()) extra.add("INN: " + inn);
        String desc = txt(fv(f, "desc"));
        String goods = aiNames.size() > 1 ? "TOVARLAR:\n" + String.join("\n", enumerate(aiNames)) + "\n\n" : "";
        d.note = goods + (desc.isEmpty() ? "" : desc + "\n\n") + String.join("\n", extra);
        return d;
    }

    static JsonNode fv(JsonNode f, String k) {
        JsonNode x = f.get(k);
        if (x == null || x.isNull()) return null;
        if (x.isObject() && x.has("value")) { JsonNode v = x.get("value"); return v.isNull() ? null : v; }
        return x;
    }
    private static List<String> enumerate(List<String> l) {
        List<String> o = new ArrayList<>();
        for (int i = 0; i < l.size(); i++) o.add((i + 1) + ") " + l.get(i));
        return o;
    }
}
