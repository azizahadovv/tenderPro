package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import uz.nsb.lot.domain.RefItem;
import uz.nsb.lot.fetch.PullSource;
import uz.nsb.lot.repo.RefItemRepo;

import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Platformalardan yangi lotlarni avtomatik tortish: kalit so'z yoki kategoriya mos kelsa o'z ro'yxatiga qo'shadi */
@Service
@RequiredArgsConstructor
@Slf4j
public class AutoPullService {
    public static final String WHO = "avto-tortish";
    private final List<PullSource> sources;
    private final RefItemRepo refs;
    private final SettingsService settings;
    private final LotService lots;
    private final LogService logs;
    private final JdbcTemplate jdbc;
    private final Events events;
    private final com.fasterxml.jackson.databind.ObjectMapper json;
    private final AtomicBoolean busy = new AtomicBoolean();

    public boolean enabled() { return "1".equals(settings.get("autopull.enabled", "0").trim()); }

    /** dry=true: hech narsa yozilmaydi, faqat sanaladi */
    public String run(boolean dry) {
        if (!busy.compareAndSet(false, true)) return "Tortish hozir ishlayapti";
        try { return doRun(dry); } finally { busy.set(false); }
    }

    private String doRun(boolean dry) {
        List<String> rawKw = raw(refs.findByKindOrderBySortAsc("KEYWORD")), rawCats = raw(refs.findByKindOrderBySortAsc("CATEGORY"));
        List<String> kw = norm(rawKw), cats = norm(rawCats);
        if (kw.isEmpty() && cats.isEmpty()) return "Kalit so'z ham, kategoriya ham yo'q — hech narsa tortilmadi";
        Set<String> on = new HashSet<>(Arrays.asList(settings.get("autopull.platforms", "shop,auc,et,xt,coop").replace(" ", "").split(",")));
        int pages = Math.max(1, Math.min(20, settings.getInt("autopull.pages", 3)));
        int left = Math.max(0, settings.getInt("autopull.max_per_run", 30));
        StringBuilder out = new StringBuilder(dry ? "SINOV (yozilmadi) · " : "");
        int addedAll = 0;
        if (!dry) {
            int q = drainQueue(left);
            left -= q;
            if (q > 0) out.append("navbatdan qo'shildi ").append(q).append("; ");
        }
        for (PullSource s : sources) {
            if (!on.contains(s.code())) continue;
            int seen = 0, fresh = 0, match = 0, added = 0, wait = 0;
            List<String> sample = new ArrayList<>();
            try {
                for (PullSource.Item it : s.newest(pages, rawKw, rawCats)) {
                    seen++;
                    String key = Util.isBlank(it.key) ? Util.dupKey(it.link) : it.key;
                    if (key.isEmpty() || known(key)) continue;
                    fresh++;
                    boolean m = matches(it, kw, cats);
                    if (m) { match++; if (sample.size() < 3) sample.add(cut(it.name, 60)); }
                    if (dry) continue;
                    String list = Util.isBlank(it.list) ? s.list() : it.list;
                    if (!m) { if (s.rememberMisses()) remember(key, s.code(), it, list, false, false); continue; }
                    if (left <= 0) { remember(key, s.code(), it, list, true, false); wait++; continue; }   // navbat: keyingi yurishda
                    try {
                        lots.addAuto(list, it, WHO);
                        events.changed(list);
                        remember(key, s.code(), it, list, true, true);
                        added++; left--;
                    } catch (Exception e) {
                        log.warn("avto-tortish {}: {}", it.link, e.toString());
                    }
                }
                out.append(s.code()).append(": ko'rildi ").append(seen).append(", yangi ").append(fresh)
                   .append(", mos ").append(match).append(dry ? "" : ", qo'shildi " + added)
                   .append(wait > 0 ? ", navbatda " + wait : "")
                   .append(dry && !sample.isEmpty() ? " [" + String.join(" | ", sample) + "]" : "").append("; ");
            } catch (Exception e) {
                out.append(s.code()).append(": XATO ").append(cut(String.valueOf(e.getMessage()), 90)).append("; ");
            }
            if (!dry) try { s.commit(); } catch (Exception e) { log.warn("avto-tortish commit {}: {}", s.code(), e.toString()); }
            addedAll += added;
        }
        String msg = out.toString().trim();
        if (!dry) logs.sync("avtoTortish", msg);
        return msg;
    }

    private boolean known(String key) {
        Integer n = jdbc.queryForObject(
                "select (select count(*) from pull_seen where link_key = ?) + (select count(*) from lot where link_key = ?)", Integer.class, key, key);
        return n != null && n > 0;
    }

    private String dataJson(PullSource.Item it) {
        if (it.data == null) return null;
        try { return json.writeValueAsString(it.data); } catch (Exception e) { return null; }
    }

    private void remember(String key, String platform, PullSource.Item it, String list, boolean matched, boolean added) {
        jdbc.update("insert into pull_seen (link_key, platform, title, category, matched, added, link, list, data) values (?,?,?,?,?,?,?,?,?) " +
                "on conflict (link_key) do update set matched = excluded.matched, added = excluded.added",
                key, platform, cut(it.name, 300), cut(it.category, 300), matched, added, it.link, list, dataJson(it));
    }

    /** Oldingi yurishlarda chegaraga sig'magan mos lotlar. 2 kundan eski navbat tashlab yuboriladi (muddati o'tgan bo'ladi). */
    private int drainQueue(int left) {
        jdbc.update("update pull_seen set matched = false where matched and not added and seen_at < now() - interval '2 days'");
        if (left <= 0) return 0;
        int n = 0;
        for (Map<String, Object> r : jdbc.queryForList(
                "select link_key, link, list, title, data from pull_seen where matched and not added and link is not null and list is not null " +
                "order by row_number() over (partition by platform order by seen_at, link_key), platform limit ?", left)) {
            PullSource.Item it = new PullSource.Item();
            it.link = String.valueOf(r.get("link")); it.key = String.valueOf(r.get("link_key")); it.name = String.valueOf(r.get("title"));
            String list = String.valueOf(r.get("list"));
            if (r.get("data") != null) try { it.data = json.readValue(String.valueOf(r.get("data")), uz.nsb.lot.fetch.LotData.class); } catch (Exception e) { log.warn("avto-tortish navbat data {}: {}", it.link, e.toString()); }
            try {
                lots.addAuto(list, it, WHO);
                events.changed(list);
                n++;
            } catch (Exception e) { log.warn("avto-tortish navbat {}: {}", it.link, e.toString()); }
            jdbc.update("update pull_seen set added = true where link_key = ?", it.key);
        }
        return n;
    }

    static boolean matches(PullSource.Item it, List<String> kw, List<String> cats) {
        String name = clean(it.name), cat = clean(it.category);
        for (String k : kw) if (!k.isEmpty() && (name.contains(k) || cat.contains(k))) return true;
        if (!cat.isEmpty()) for (String c : cats) if (!c.isEmpty() && (cat.startsWith(c) || c.startsWith(cat))) return true;
        return false;
    }

    private static List<String> raw(List<RefItem> items) {
        List<String> r = new ArrayList<>();
        for (RefItem i : items) if (i.getValue() != null && i.getValue().trim().length() >= 2) r.add(i.getValue().trim());
        return r;
    }

    private static List<String> norm(List<String> items) {
        List<String> r = new ArrayList<>();
        for (String i : items) { String v = clean(i); if (v.length() >= 2) r.add(v); }
        return r;
    }

    /** kichik harf, ortiqcha bo'shliq va oxiridagi "…" olib tashlanadi */
    public static String clean(String s) {
        if (s == null) return "";
        return s.toLowerCase().replace('ё', 'е').replaceAll("[\\s\\u00A0]+", " ").replaceAll("(…|\\.{2,})\\s*$", "").trim();
    }

    private static String cut(String s, int n) { return s == null ? "" : s.length() > n ? s.substring(0, n) : s; }
}
