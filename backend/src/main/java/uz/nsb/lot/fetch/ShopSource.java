package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.SettingsService;

import java.util.ArrayList;
import java.util.List;

/** xarid.uzex.uz elektron do'koni. Faol lotlar ro'yxati ochiq berilmaydi, shuning uchun lot raqamlari
 *  birma-bir sanab chiqiladi: oxirgi ko'rilgan raqamdan keyingilari so'raladi (yo'q raqam — 500 javob). */
@Component
@RequiredArgsConstructor
@Slf4j
public class ShopSource implements PullSource {
    private static final String ORIGIN = "https://xarid.uzex.uz";
    private static final String API = "https://xarid-api-shop.uzex.uz/Common/GetLot/";
    private static final String KEY = "autopull.shop.last_id";
    private static final int MISS_RUN = 60;                       // ketma-ket shuncha bo'sh raqam — chegara deb olinadi
    private static final int[] AHEAD = {250, 500, 1000, 2000};    // chegarami yoki shunchaki bo'shliqmi — oldinga qarab tekshirish
    private final HttpJson http;
    private final SettingsService settings;
    private final JdbcTemplate jdbc;
    private int budget;
    private long pending;

    public String code() { return "shop"; }
    public String list() { return "Elektron Do'kon"; }
    public boolean rememberMisses() { return false; }

    public void commit() { if (pending > 0) settings.set(KEY, String.valueOf(pending)); }

    public synchronized List<Item> newest(int pages, List<String> keywords, List<String> categories) {
        budget = Math.max(50, Math.min(5000, settings.getInt("autopull.shop.max_requests", 600)));
        pending = 0;
        long last = settings.getInt(KEY, 0);
        if (last <= 0) last = frontier();
        List<Item> out = new ArrayList<>();
        long id = last + 1, lastHit = last, until = 0;
        int misses = 0;
        while (budget > 0) {
            JsonNode o = get(id);
            if (o != null) {
                misses = 0; lastHit = id;
                if (o.path("lot_status_id").asInt(0) == 1 && o.path("rest_time").asDouble(0) > 0) {
                    Item it = new Item();
                    it.link = ORIGIN + "/shop/lot-details/" + id;
                    it.name = (o.path("product_name").asText("") + " " + o.path("mark_name").asText("")).trim();
                    it.category = o.path("category_name").asText("").trim();
                    out.add(it);
                }
            } else if (id > until && ++misses >= MISS_RUN) {
                until = 0;
                for (int a : AHEAD) if (budget > 0 && get(id + a) != null) { until = id + a; break; }
                if (until == 0) break;          // oldinda ham yo'q — haqiqiy chegara
                misses = 0;                     // bo'shliq ekan: o'sha raqamgacha sanashda davom etamiz
            }
            id++;
        }
        pending = lastHit;
        return out;
    }

    /** Birinchi ishga tushish: bazadagi eng katta do'kon lot raqamidan 1000 talab sakrab, mavjud raqamlar chegarasiga yaqinlashadi */
    private long frontier() {
        Long max = jdbc.queryForObject("select max((regexp_match(link, 'lot-details/([0-9]+)'))[1]::bigint) from lot where platform = 'shop'", Long.class);
        if (max == null) throw new IllegalStateException("boshlang'ich lot raqami yo'q — «autopull.shop.last_id» ni qo'lda kiriting");
        long cur = max;
        for (int step = 0; step < 150 && budget > 10; step++) {
            boolean hit = false;
            for (int k = 0; k < 4 && !hit; k++) hit = get(cur + 1000 + k) != null;
            if (!hit) break;
            cur += 1000;
        }
        return cur;
    }

    /** null — bunday lot yo'q. Boshqa xatoda (tarmoq, bloklash) yurish to'xtaydi va holat siljimaydi. */
    private JsonNode get(long id) {
        budget--;
        try { Thread.sleep(80); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException("to'xtatildi"); }
        try {
            JsonNode j = http.getDirect(API + id, ORIGIN);
            JsonNode d = j.has("data") && j.get("data").isObject() ? j.get("data") : j;
            return d.has("lot_status_id") || d.has("product_name") ? d : null;
        } catch (HttpJson.HttpError e) {
            if (e.code == 500 || e.code == 404) return null;
            throw e;
        }
    }
}
