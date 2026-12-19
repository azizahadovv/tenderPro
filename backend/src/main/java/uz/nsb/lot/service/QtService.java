package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.domain.QtEntry;
import uz.nsb.lot.repo.LotRepo;
import uz.nsb.lot.repo.QtRepo;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;

/** Qatnashishga tayyor — Kod.gs qatnashishgaQoshish, qtSinxronlash, qtAvtoQatnashilmadi, qtMuddatiOtganlarniKochirish */
@Service
@RequiredArgsConstructor
@Slf4j
public class QtService {
    private final QtRepo qts;
    private final LotRepo lots;
    private final ContractService contracts;
    private final LogService logs;
    private final SettingsService settings;
    private final Events events;

    public record Row(QtEntry qt, Lot lot, BigDecimal zalog, BigDecimal winProb) {}

    public Instant cutoff() { return Util.cutoff(settings.cutoffHour()); }

    /** Zalog (R): F×3% + EXTRA + round(L×D×0.15%,2); EXTRA = L×D ≤ F×80% ? min(F−L×D, 100 BHM) : 0 */
    public BigDecimal zalog(Lot lot, QtEntry q) {
        BigDecimal F = lot.getTotal(), L = q.getBrokerPrice(), D = lot.getQty();
        if (F == null || L == null || D == null) return null;
        BigDecimal pct = settings.getDec("zalog.pct", "3").movePointLeft(2);
        BigDecimal kom = settings.getDec("komissiya.pct", "0.15").movePointLeft(2);
        BigDecimal thr = BigDecimal.ONE.subtract(settings.getDec("zalog.extra.threshold.pct", "20").movePointLeft(2)); // 0.8
        BigDecimal max = settings.getDec("bhm", "440000").multiply(settings.getDec("zalog.extra.max_bhm", "100"));
        BigDecimal ld = L.multiply(D);
        BigDecimal extra = BigDecimal.ZERO;
        if (ld.compareTo(F.multiply(thr)) <= 0) {
            extra = F.subtract(ld);
            if (extra.compareTo(max) > 0) extra = max;
        }
        return F.multiply(pct).add(extra).add(ld.multiply(kom).setScale(2, RoundingMode.HALF_UP)).setScale(2, RoundingMode.HALF_UP);
    }

    /** Yutilish foizi (S): clamp(1 − (L−Q)/Q×2, 0, 1) */
    public BigDecimal winProb(QtEntry q) {
        BigDecimal L = q.getBrokerPrice(), Q = q.getTaxminiy();
        if (L == null || Q == null || L.signum() <= 0 || Q.signum() <= 0) return null;
        BigDecimal v = BigDecimal.ONE.subtract(L.subtract(Q).divide(Q, 6, RoundingMode.HALF_UP).multiply(BigDecimal.valueOf(2)));
        if (v.compareTo(BigDecimal.ONE) > 0) v = BigDecimal.ONE;
        if (v.signum() < 0) v = BigDecimal.ZERO;
        return v.setScale(2, RoundingMode.HALF_UP);
    }

    public Row row(QtEntry q, Lot lot) { return new Row(q, lot, zalog(lot, q), winProb(q)); }

    public List<Row> active() { return rows(qts.findByExpiredAtIsNull(), true); }
    public List<Row> expired() { return rows(qts.findByExpiredAtIsNotNull(), false); }

    private List<Row> rows(List<QtEntry> es, boolean sortByEnd) {
        Map<Long, Lot> lm = new HashMap<>();
        lots.findAllById(es.stream().map(QtEntry::getLotId).toList()).forEach(l -> lm.put(l.getId(), l));
        List<Row> out = new ArrayList<>();
        for (QtEntry e : es) { Lot l = lm.get(e.getLotId()); if (l != null) out.add(row(e, l)); }
        if (sortByEnd) {
            out.sort(Comparator.comparing((Row r) -> r.lot().getEndTime(), Comparator.nullsLast(Comparator.<Instant>naturalOrder()))
                    .thenComparing(r -> r.qt().getId()));
        } else {
            out.sort(Comparator.comparing((Row r) -> r.qt().getExpiredAt(), Comparator.nullsLast(Comparator.<Instant>naturalOrder()))
                    .thenComparingInt(r -> r.qt().getRowOrder()).thenComparing(r -> r.qt().getId()));
        }
        return out;
    }

    /** qatnashishgaQoshish(faqatYangilash=false): yo'q bo'lsa qo'shadi, bor bo'lsa I/J/P yangilanadi */
    @Transactional
    public void add(Lot lot, String who) {
        Optional<QtEntry> ex = qts.findByLotId(lot.getId());
        if (ex.isPresent()) { refresh(ex.get(), lot); return; }
        if (lot.getEndTime() == null) return;
        if (lot.getEndTime().isBefore(cutoff())) return;   // muddati o'tgan lot QT'ga qayta qo'shilmaydi
        QtEntry q = new QtEntry();
        q.setLotId(lot.getId());
        q.setUpdatedBy(who);
        refresh(q, lot);
        events.changed("Qatnashishga tayyor");
    }

    /** faqatYangilash=true: bor bo'lsa I←L, J←J, P←ro'yxat */
    @Transactional
    public void refreshFromSource(Lot lot) {
        qts.findByLotId(lot.getId()).ifPresent(q -> { if (q.getExpiredAt() == null) refresh(q, lot); });
    }

    private void refresh(QtEntry q, Lot lot) {
        String op = Util.isBlank(lot.getOurPrice()) ? null : lot.getOurPrice();
        if (!Objects.equals(q.getPrixodPrice(), op)) q.setPrixodPrice(op);
        q.setNarxBerdi(lot.getBroker());
        q.setRoyxat(lot.getList());
        qts.save(q);
    }

    /** qtdanOchir_: status Hisoblandi emas → QT'dan o'chadi (faqat faol ro'yxatdan) */
    @Transactional
    public boolean removeActive(Long lotId) {
        Optional<QtEntry> ex = qts.findByLotId(lotId);
        if (ex.isPresent() && ex.get().getExpiredAt() == null) { qts.delete(ex.get()); events.changed("Qatnashishga tayyor"); return true; }
        return false;
    }

    public static final Set<String> EDITABLE = Set.of("perechPrice", "brokerPrice", "qatnashildi", "shartnoma", "taxminiy", "firmId", "izoh", "prixodPrice", "narxBerdi");

    /** QT katak tahriri: K, L, N, O, Q, T (+ muddati o'tganlarda Izoh) */
    @Transactional
    public QtEntry updateCell(Long qtId, String col, Object value, String who) {
        QtEntry q = qts.findById(qtId).orElseThrow(() -> new NoSuchElementException("QT qator topilmadi"));
        Lot lot = lots.findById(q.getLotId()).orElseThrow();
        String v = value == null ? "" : value.toString().trim();
        Object old;
        switch (col) {
            case "perechPrice" -> { old = q.getPerechPrice(); q.setPerechPrice(v.isEmpty() ? null : Util.num(v)); }
            case "brokerPrice" -> { old = q.getBrokerPrice(); q.setBrokerPrice(v.isEmpty() ? null : Util.num(v)); }
            case "taxminiy" -> { old = q.getTaxminiy(); q.setTaxminiy(v.isEmpty() ? null : Util.num(v)); }
            case "qatnashildi" -> {
                if (!v.isEmpty() && !v.equals("Qatnashildi") && !v.equals("Qatnashilmadi")) throw new IllegalArgumentException("Qatnashildi / Qatnashilmadi");
                old = q.getQatnashildi(); q.setQatnashildi(v.isEmpty() ? null : v);
                if (v.equals("Qatnashilmadi")) q.setShartnoma("CHiqmadi");
            }
            case "shartnoma" -> {
                old = q.getShartnoma(); q.setShartnoma(v.isEmpty() ? null : v);
                if (v.equalsIgnoreCase("chiqdi")) contracts.addFromQt(lot);
            }
            case "firmId" -> { old = q.getFirmId(); q.setFirmId(v.isEmpty() ? null : Integer.parseInt(v)); }
            case "izoh" -> { old = q.getIzoh(); q.setIzoh(v.isEmpty() ? null : v); }
            case "prixodPrice" -> { old = q.getPrixodPrice(); q.setPrixodPrice(v.isEmpty() ? null : v); }
            case "narxBerdi" -> { old = q.getNarxBerdi(); q.setNarxBerdi(v.isEmpty() ? null : v); }
            default -> throw new IllegalArgumentException("Noma'lum ustun: " + col);
        }
        q.setUpdatedBy(who);
        qts.save(q);
        logs.log(who, q.getExpiredAt() == null ? "Qatnashishga tayyor" : "QT muddati o'tganlar", lot.getSeqNo(), lot.getLink(), col, old, v);
        events.changed("Qatnashishga tayyor"); events.changed("CHiqgan shartnoma holati");
        return q;
    }

    // ---------------- avtomatlar ----------------

    /** Har 5 daqiqa: Hisoblandi → QT; boshqa status → QT'dan; shartnoma sweep; muddati o'tganlar */
    @Transactional
    public String sync() {
        int added = 0, removed = 0;
        Map<Long, QtEntry> byLot = new HashMap<>();
        for (QtEntry q : qts.findByExpiredAtIsNull()) byLot.put(q.getLotId(), q);
        // 1) statusi Hisoblandi bo'lmaganlar QT'dan chiqadi
        Map<Long, Lot> lm = new HashMap<>();
        lots.findAllById(byLot.keySet()).forEach(l -> lm.put(l.getId(), l));
        for (QtEntry q : new ArrayList<>(byLot.values())) {
            Lot l = lm.get(q.getLotId());
            if (l == null || !"Hisoblandi".equals(Util.trim(l.getStatus())) || l.getDuplicateOf() != null) {
                qts.delete(q); byLot.remove(q.getLotId()); removed++;
            }
        }
        // 2) Hisoblandi lotlar QT'ga
        Instant cut = cutoff();
        for (Lot l : lots.hisoblandiLots()) {
            if (byLot.containsKey(l.getId())) { refresh(byLot.get(l.getId()), l); continue; }
            if (qts.findByLotId(l.getId()).isPresent()) continue;    // muddati o'tganlarda bor
            if (l.getEndTime().isBefore(cut)) continue;
            QtEntry q = new QtEntry(); q.setLotId(l.getId()); q.setUpdatedBy("avtomatik");
            refresh(q, l); added++;
        }
        // 3) shartnoma sweep
        int sw = contracts.sweep();
        // 4) muddati o'tganlar
        int moved = moveExpired();
        if (added + removed + sw + moved > 0) { events.changed("Qatnashishga tayyor"); events.changed("CHiqgan shartnoma holati"); }
        return "QT sinxron: +" + added + " qo'shildi, -" + removed + " o'chirildi, shartnoma " + sw + ", ko'chdi " + moved;
    }

    /** Har 10 daqiqa: tugashiga ≤1 soat qolgan, N bo'sh → Qatnashilmadi / CHiqmadi */
    @Transactional
    public int autoQatnashilmadi() {
        int n = 0;
        long now = System.currentTimeMillis();
        for (Row r : active()) {
            QtEntry q = r.qt(); Lot l = r.lot();
            String nv = Util.trim(q.getQatnashildi());
            if (nv.equals("Qatnashildi")) continue;
            if (nv.equals("Qatnashilmadi")) {
                if (!Util.trim(q.getShartnoma()).equalsIgnoreCase("chiqmadi")) { q.setShartnoma("CHiqmadi"); qts.save(q); n++; }
                continue;
            }
            if (!nv.isEmpty() || l.getEndTime() == null) continue;
            long diff = l.getEndTime().toEpochMilli() - now;
            if (diff <= 3600_000L && diff > -3600_000L) {
                q.setQatnashildi("Qatnashilmadi"); q.setShartnoma("CHiqmadi"); q.setUpdatedBy("avtomatik");
                qts.save(q); n++;
            }
        }
        n += moveExpired();
        if (n > 0) events.changed("Qatnashishga tayyor");
        return n;
    }

    /** Muddati o'tganlar (23:00 kesimi) alohida ro'yxatga */
    @Transactional
    public int moveExpired() {
        Instant cut = cutoff();
        int n = 0;
        Instant now = Instant.now();
        for (Row r : active()) {
            Instant e = r.lot().getEndTime();
            if (e != null && e.isBefore(cut)) { r.qt().setExpiredAt(now); qts.save(r.qt()); n++; }
        }
        return n;
    }

    /** Muddati o'tganlardan QT'ga qaytarish (qo'lda) */
    @Transactional
    public void restore(Long qtId) {
        QtEntry q = qts.findById(qtId).orElseThrow();
        q.setExpiredAt(null); qts.save(q);
        events.changed("Qatnashishga tayyor");
    }
}
