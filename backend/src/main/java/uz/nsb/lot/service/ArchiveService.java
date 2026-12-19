package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.repo.LotRepo;

import java.time.Instant;
import java.util.List;

/** Arxiv + avtomatik status — Kod.gs arxivgaKochirish, hisoblansinStatusAvto */
@Service
@RequiredArgsConstructor
@Slf4j
public class ArchiveService {
    private final LotRepo lots;
    private final SettingsService settings;
    private final LogService logs;
    private final QtService qt;
    private final Events events;

    /** Muddati o'tgan (23:00 kesimi) lotlar manbadan Arxivga */
    @Transactional
    public int archiveExpired() {
        Instant cut = Util.cutoff(settings.cutoffHour());
        List<Lot> exp = lots.expiredBefore(cut);
        Instant now = Instant.now();
        for (Lot l : exp) { l.setArchivedAt(now); lots.save(l); }
        if (!exp.isEmpty()) { events.changedAll(); }
        return exp.size();
    }

    /** Tugashiga 24 soat (sozlama) qolgan, Mos, status bo'sh → "Hisoblanmadi" */
    @Transactional
    public int statusAuto() {
        int hours = settings.getInt("status.auto.hours", 24);
        Instant until = Instant.now().plusSeconds(hours * 3600L);
        List<Lot> cands = lots.statusCandidates(until);
        for (Lot l : cands) {
            l.setStatus("Hisoblanmadi"); l.setUpdatedBy("avtomatik");
            lots.save(l);
            qt.removeActive(l.getId());
        }
        if (cands.size() > 50) logs.log("avtomatik", "Hisoblansin", 0, "", "Status", "", "Hisoblanmadi × " + cands.size() + " ta lot");
        else for (Lot l : cands) logs.log("avtomatik", l.getList(), l.getSeqNo(), l.getLink(), "Status", "", "Hisoblanmadi");
        if (!cands.isEmpty()) events.changedAll();
        return cands.size();
    }

    /** Soatlik: arxiv + avto status + QT muddati o'tganlar */
    public String hourly() {
        int a = archiveExpired();
        int s = statusAuto();
        int m = qt.moveExpired();
        return "Arxiv: " + a + ", avto Hisoblanmadi: " + s + ", QT ko'chdi: " + m;
    }
}
