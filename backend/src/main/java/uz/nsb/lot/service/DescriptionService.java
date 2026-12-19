package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.fetch.DescriptionBuilder;
import uz.nsb.lot.fetch.HttpJson;
import uz.nsb.lot.repo.LotRepo;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Lot tavsifi (N) — Kod.gs az_fillDescriptions_impl */
@Service
@RequiredArgsConstructor
@Slf4j
public class DescriptionService {
    private final LotRepo lots;
    private final DescriptionBuilder builder;
    private final SettingsService settings;
    private final LogService logs;
    private final Events events;
    /** host -> shu vaqtgacha dam (429/5xx) */
    private final Map<String, Long> hostPause = new ConcurrentHashMap<>();

    private static String host(String link) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("//([^/]+)").matcher(link == null ? "" : link);
        return m.find() ? m.group(1).toLowerCase() : "x";
    }

    @Async
    public void fillOneAsync(Long lotId) {
        try { Thread.sleep(2500); fillOne(lotId); } catch (Exception e) { log.debug("desc {}: {}", lotId, e.toString()); }
    }

    @Transactional
    public boolean fillOne(Long lotId) {
        Lot lot = lots.findById(lotId).orElse(null);
        if (lot == null || !Util.isBlank(lot.getLotDesc()) || Util.isBlank(lot.getLink()) || lot.getDuplicateOf() != null) return false;
        String h = host(lot.getLink());
        Long until = hostPause.get(h);
        if (until != null && until > System.currentTimeMillis()) return false;
        String text = null, reason = "bu platformadan avtomat olinmaydi";
        try { text = builder.build(lot.getLink()); }
        catch (HttpJson.HttpError e) {
            if (e.code == 429 || e.code >= 500 || e.code == 0) { hostPause.put(h, System.currentTimeMillis() + 600_000); return false; }
            reason = "sayt javob bermadi (" + Util.trim(e.getMessage()).replaceAll("[\"\\n\\r]", " ") + ")";
        } catch (Exception e) {
            String em = String.valueOf(e.getMessage());
            if (em.matches("(?i).*(timeout|timed out).*")) { hostPause.put(h, System.currentTimeMillis() + 600_000); return false; }
            reason = "sayt javob bermadi (" + em.replaceAll("[\"\\n\\r]", " ") + ")";
        }
        if (text != null) { lot.setLotDesc(text); lot.setLotDescUrl(null); }
        else { lot.setLotDesc("⚠️ Tavsif to'ldirilmadi — " + reason + ". Lotni ko'rish uchun shu yerni bosing 👉"); lot.setLotDescUrl(lot.getLink()); }
        lots.save(lot);
        events.changed("Hisoblansin");
        return true;
    }

    /** Har 15 daqiqa: bo'sh tavsiflar, 30 soniya byudjet */
    public int fillBatch(long budgetMs) {
        long t0 = System.currentTimeMillis();
        int n = 0;
        List<Lot> list = lots.withoutDescription(Util.cutoff(settings.cutoffHour()));
        for (Lot l : list) {
            if (System.currentTimeMillis() - t0 > budgetMs) break;
            try { if (fillOne(l.getId())) n++; } catch (Exception e) { logs.sync("fill", l.getLink() + ": " + e); }
            if (l.getLink().contains("xt-xarid")) { try { Thread.sleep(700); } catch (InterruptedException ignored) {} }
        }
        return n;
    }
}
