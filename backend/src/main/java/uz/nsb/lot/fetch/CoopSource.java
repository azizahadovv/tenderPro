package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.Util;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

/** new.cooperation.uz: e-do'kon va e-katalog faol lotlari. Ochiq ma'lumotda narx, buyurtmachi va lotning
 *  alohida sahifasi yo'q — link mahsulot (taklif) sahifasiga beriladi, qator ro'yxatdagi ma'lumotdan to'ldiriladi. */
@Component
@RequiredArgsConstructor
public class CoopSource implements PullSource {
    private static final String ORIGIN = "https://new.cooperation.uz";
    private static final String ESHOP = "https://cabinet.cooperation.uz/api/eshop/lots/active?pageSize=20&pageIndex=";
    private static final String ECAT = "https://new.cooperation.uz/ocelot/api-shop/LotRequest/GetLotsInTrade?take=200&skip=";
    private static final ZoneId TZ = ZoneId.of("Asia/Tashkent");
    private final HttpJson http;

    public String code() { return "coop"; }
    public String list() { return "Elektron Do'kon"; }

    public List<Item> newest(int pages, List<String> keywords, List<String> categories) {
        Map<String, String> enkt = PullSource.codes(categories);   // kod boshi → kategoriya nomi
        List<Item> out = new ArrayList<>();
        // e-do'kon: yangisi birinchi
        for (int p = 1; p <= pages; p++) {
            JsonNode j = http.get(ESHOP + p, ORIGIN);
            JsonNode rows = j.path("data");
            if (!rows.isArray() || rows.isEmpty()) break;
            for (JsonNode r : rows) {
                String offer = r.path("offerNumber").asText(""), lot = r.path("lotNumber").asText("");
                if (lot.isEmpty() || !offer.startsWith("M1")) continue;
                String code = r.path("enktCode").asText(""), cat = "";
                for (var e : enkt.entrySet()) if (code.startsWith(e.getKey())) cat = e.getValue();
                out.add(item(ORIGIN + "/e-shop/" + offer.substring(2), lot, name(r.path("productName")), cat,
                        r.path("quantity"), r.path("endDate").asText(""), "ENKT: " + code));
            }
            if (!j.path("pagination").path("hasNext").asBoolean(false)) break;
        }
        // e-katalog: tugash vaqti bo'yicha tartiblangan — hammasi o'qiladi (faqat kalit so'z bo'yicha saralanadi)
        if (!keywords.isEmpty()) for (int skip = 0; skip < 4000; skip += 200) {
            JsonNode res = http.get(ECAT + skip, ORIGIN).path("result");
            JsonNode rows = res.path("result");
            if (!rows.isArray() || rows.isEmpty()) break;
            for (JsonNode r : rows) {
                String offer = r.path("offerNumber").asText(""), lot = r.path("lotNumber").asText("");
                if (lot.isEmpty() || offer.isEmpty()) continue;
                out.add(item(ORIGIN + "/e-catalog-new/" + offer, lot, r.path("productName").asText("").trim(), "",
                        r.path("quantity"), r.path("endDate").asText(""), "TN VED: " + r.path("lotTnved").asText("")));
            }
            if (skip + 200 >= res.path("count").asInt(0)) break;
        }
        return out;
    }

    private static String name(JsonNode n) {
        for (String k : new String[]{"ru", "uz", "cyrl", "en"}) { String v = n.path(k).asText("").trim(); if (!v.isEmpty()) return v; }
        return "";
    }

    private static Item item(String link, String lotNo, String name, String cat, JsonNode qty, String end, String note) {
        Item it = new Item();
        it.link = link; it.key = Util.dupKey(link) + "#" + lotNo.toLowerCase();
        it.name = name; it.category = cat;
        LotData d = new LotData();
        d.name = name;
        if (qty.isNumber()) d.qty = new BigDecimal(qty.asText());
        d.endTime = parse(end);
        d.note = "Lot № " + lotNo + " · " + note + " · narx va buyurtmachi ochiq ma'lumotda yo'q";
        it.data = d;
        return it;
    }

    private static Instant parse(String s) {
        try { return LocalDateTime.parse(s).atZone(TZ).toInstant(); } catch (Exception e) { return null; }
    }
}
