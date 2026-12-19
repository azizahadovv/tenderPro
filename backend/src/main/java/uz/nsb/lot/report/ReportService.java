package uz.nsb.lot.report;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import uz.nsb.lot.domain.*;
import uz.nsb.lot.repo.*;
import uz.nsb.lot.service.QtService;
import uz.nsb.lot.service.SettingsService;
import uz.nsb.lot.service.Util;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/**
 * Hisobotlar: 📊 Dashboard, 📅 Kunlik hisobot, Zalog paneli, eski Dashboard.
 * Formulalar Google Sheets'dagi _DK / _ZP / _ALLQT yordamchi varaqlaridan ko'chirildi.
 */
@Service
@RequiredArgsConstructor
public class ReportService {
    private final LotRepo lots;
    private final QtRepo qts;
    private final ContractRepo contracts;
    private final QuestionRepo questions;
    private final FirmRepo firms;
    private final FirmBalanceRepo balances;
    private final PriceReportRepo priceReports;
    private final QtService qtService;
    private final SettingsService settings;

    // ---------- _DK: hisoblash bosqichi ----------
    public record Hisob(String link, Instant tugash, BigDecimal summa, String status, String narx, String tur, String nomi, String holat, String lotNomi, Long lotId) {}
    // ---------- _DK: savdo bosqichi ----------
    public record Savdo(String link, Instant tugash, BigDecimal summa, BigDecimal soni, BigDecimal prixod, BigDecimal narx,
                        String qatnashdi, String shartnoma, BigDecimal foyda, BigDecimal tannarx, BigDecimal shSumma, String natija,
                        String broker, Integer firmId, BigDecimal zalog, boolean expired, Long lotId, String nomi) {}

    public static String tur(String status, String narx) {
        String st = Util.trim(status), n = Util.trim(narx);
        if (st.equals("Hisoblandi")) return "H";
        if (st.matches("(?i).*(tovar yo|kelmaydi).*")) return "B";
        if (!n.isEmpty() && !n.equals("—")) return "NY";
        return "NN";
    }
    public static String holat(String tur) {
        return switch (tur) {
            case "H" -> "Hisoblandi";
            case "NY" -> "Narxi yozildi, tasdiqlanmadi";
            case "NN" -> "Hisoblanmadi (narx yo'q)";
            default -> "Boshqa (tovar yo'q / narx mos emas)";
        };
    }

    public List<Hisob> hisobRows() {
        Instant cut = Util.cutoff(settings.cutoffHour());
        List<Hisob> out = new ArrayList<>();
        for (Lot l : lots.findAll()) {
            if (l.getDuplicateOf() != null || !"Mos".equals(Util.trim(l.getMos())) || Util.isBlank(l.getLink())) continue;
            if (l.getArchivedAt() == null && (l.getEndTime() == null || l.getEndTime().isBefore(cut))) continue;
            String t = tur(l.getStatus(), l.getOurPrice());
            out.add(new Hisob(l.getLink(), l.getEndTime(), nz(l.getTotal()), l.getStatus(), l.getOurPrice(), t, l.getName(), holat(t), l.getName(), l.getId()));
        }
        out.sort(Comparator.comparing(Hisob::tugash, Comparator.nullsLast(Comparator.<Instant>reverseOrder())));
        return out;
    }

    public List<Savdo> savdoRows() {
        List<Savdo> out = new ArrayList<>();
        List<QtService.Row> all = new ArrayList<>(qtService.active());
        all.addAll(qtService.expired());
        for (QtService.Row r : all) {
            QtEntry q = r.qt(); Lot l = r.lot();
            BigDecimal K = q.getPerechPrice(), L = q.getBrokerPrice(), D = l.getQty();
            BigDecimal foyda = (K != null && L != null && D != null) ? L.subtract(K).multiply(D) : null;
            BigDecimal tannarx = (K != null && D != null) ? K.multiply(D) : null;
            BigDecimal sh = (L != null && D != null) ? L.multiply(D) : null;
            String o = Util.trim(q.getShartnoma()).toLowerCase();
            String natija = o.endsWith("chiqdi") && !o.contains("chiqmadi") ? "Y" : o.contains("chiqmadi") ? "YQ" : "";
            out.add(new Savdo(l.getLink(), l.getEndTime(), nz(l.getTotal()), D, Util.num(q.getPrixodPrice()), L,
                    Util.trim(q.getQatnashildi()), q.getShartnoma(), foyda, tannarx, sh, natija, Util.trim(q.getNarxBerdi()),
                    q.getFirmId(), r.zalog(), q.getExpiredAt() != null, l.getId(), l.getName()));
        }
        return out;
    }

    private static BigDecimal nz(BigDecimal b) { return b == null ? BigDecimal.ZERO : b; }
    private static boolean in(Instant t, Instant s, Instant e) { return t != null && !t.isBefore(s) && t.isBefore(e); }
    private static BigDecimal sum(List<BigDecimal> l) { BigDecimal s = BigDecimal.ZERO; for (BigDecimal b : l) if (b != null) s = s.add(b); return s; }

    // ---------- Davr ----------
    public record Period(Instant start, Instant end, LocalDate s, LocalDate e, String label) {}

    public Period period(String mode, LocalDate from, LocalDate to) {
        LocalDate t = Util.today();
        LocalDate s, e; // [s, e)
        switch (mode == null ? "Bugun" : mode) {
            case "Kecha" -> { s = Util.workday(t, -1); e = s.plusDays(1); }
            case "Oxirgi 7 kun" -> { s = t.minusDays(6); e = t.plusDays(1); }
            case "Oxirgi 30 kun" -> { s = t.minusDays(29); e = t.plusDays(1); }
            case "Shu oy" -> { s = t.withDayOfMonth(1); e = t.plusDays(1); }
            case "Sana oralig'i" -> { s = from == null ? t : from; e = (to == null ? t : to).plusDays(1); }
            case "Jami" -> { s = LocalDate.of(2000, 1, 1); e = LocalDate.of(2100, 1, 1); }
            case "Kun" -> { s = from == null ? t : from; e = s.plusDays(1); }
            default -> { s = t; e = t.plusDays(1); }
        }
        return new Period(Util.startOfDay(s), Util.startOfDay(e), s, e, mode);
    }

    // ---------- 📅 Kunlik hisobot ----------
    public Map<String, Object> daily(String mode, LocalDate from, LocalDate to, String holat, String qatnashish, String natija) {
        Period p = period(mode, from, to);
        // Filtrlar (holat / qatnashish / natija) kartalar, diagramma va jadvalning hammasiga ta'sir qiladi
        List<Hisob> Hall0 = hisobRows(); List<Savdo> Sall0 = savdoRows();
        Map<String, Savdo> byLink = new HashMap<>();
        for (Savdo x : Sall0) byLink.putIfAbsent(Util.normUrl(x.link()), x);
        Map<String, Hisob> hByLink = new HashMap<>();
        for (Hisob x : Hall0) hByLink.putIfAbsent(Util.normUrl(x.link()), x);
        boolean fOn = on(holat) || on(qatnashish) || on(natija);
        List<Hisob> Hall = !fOn ? Hall0 : Hall0.stream().filter(h -> match(h.holat(), byLink.get(Util.normUrl(h.link())), holat, qatnashish, natija)).toList();
        List<Savdo> Sall = !fOn ? Sall0 : Sall0.stream().filter(x -> { Hisob h = hByLink.get(Util.normUrl(x.link())); return match(h == null ? null : h.holat(), x, holat, qatnashish, natija); }).toList();
        List<Hisob> H = Hall.stream().filter(h -> in(h.tugash(), p.start(), p.end())).toList();
        List<Savdo> S = Sall.stream().filter(s -> in(s.tugash(), p.start(), p.end())).toList();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("davr", Map.of("dan", p.s().toString(), "gacha", p.e().minusDays(1).toString(), "mode", p.label()));
        m.put("berilgan", card(H.size(), sum(H.stream().map(Hisob::summa).toList())));
        m.put("hisoblandi", cardOf(H, h -> h.tur().equals("H")));
        m.put("ny", cardOf(H, h -> h.tur().equals("NY")));
        m.put("nn", cardOf(H, h -> h.tur().equals("NN")));
        m.put("boshqa", cardOf(H, h -> h.tur().equals("B")));
        List<Savdo> qat = S.stream().filter(s -> s.qatnashdi().equals("Qatnashildi")).toList();
        List<Savdo> qatmas = S.stream().filter(s -> s.qatnashdi().equals("Qatnashilmadi")).toList();
        List<Savdo> won = S.stream().filter(s -> s.natija().equals("Y")).toList();
        List<Savdo> lost = S.stream().filter(s -> s.natija().equals("YQ")).toList();
        m.put("qatnashildi", card(qat.size(), sum(qat.stream().map(Savdo::summa).toList())));
        m.put("qatnashilmadi", card(qatmas.size(), sum(qatmas.stream().map(Savdo::summa).toList())));
        m.put("yutildi", card(won.size(), sum(won.stream().map(Savdo::shSumma).toList())));
        m.put("yutqazildi", card(lost.size(), sum(lost.stream().map(Savdo::summa).toList())));
        BigDecimal foyda = sum(won.stream().map(Savdo::foyda).filter(f -> f != null && f.signum() > 0).toList());
        BigDecimal zarar = sum(won.stream().map(Savdo::foyda).filter(f -> f != null && f.signum() < 0).toList()).negate();
        BigDecimal qatSh = sum(qat.stream().map(Savdo::shSumma).toList());
        m.put("foyda", foyda); m.put("zarar", zarar); m.put("sof", foyda.subtract(zarar));
        m.put("foydaFoiz", pct(foyda, qatSh)); m.put("zararFoiz", pct(zarar, qatSh)); m.put("qatnashilganMablag", qatSh);
        m.put("tekshiruv", Map.of("yigindi", H.size(), "berilgan", H.size(), "mos", true));
        m.put("ogohlantirishlar", warnings());
        // kunlik seriya (≤ 62 kun)
        LocalDate e = p.e().isAfter(Util.today().plusDays(1)) ? Util.today().plusDays(1) : p.e();
        LocalDate s = p.s().isBefore(e.minusDays(62)) ? e.minusDays(62) : p.s();
        List<Map<String, Object>> series = new ArrayList<>();
        for (LocalDate d = s; d.isBefore(e); d = d.plusDays(1)) {
            Instant a = Util.startOfDay(d), b = Util.startOfDay(d.plusDays(1));
            List<Hisob> hd = Hall.stream().filter(h -> in(h.tugash(), a, b)).toList();
            List<Savdo> sd = Sall.stream().filter(x -> in(x.tugash(), a, b)).toList();
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("sana", d.toString());
            row.put("berilgan", hd.size());
            row.put("hisoblandi", hd.stream().filter(h -> h.tur().equals("H")).count());
            row.put("qatnashildi", sd.stream().filter(x -> x.qatnashdi().equals("Qatnashildi")).count());
            row.put("yutildi", sd.stream().filter(x -> x.natija().equals("Y")).count());
            row.put("yutqazildi", sd.stream().filter(x -> x.natija().equals("YQ")).count());
            row.put("foyda", sum(sd.stream().filter(x -> x.natija().equals("Y")).map(Savdo::foyda).filter(f -> f != null && f.signum() > 0).toList()));
            row.put("zarar", sum(sd.stream().filter(x -> x.natija().equals("Y")).map(Savdo::foyda).filter(f -> f != null && f.signum() < 0).toList()).negate());
            series.add(row);
        }
        m.put("seriya", series);
        // lotlar jadvali (filtrlar bo'yicha)
        List<Map<String, Object>> table = new ArrayList<>();
        int i = 0;
        for (Hisob h : H) {
            Savdo x = byLink.get(Util.normUrl(h.link()));
            String q = x == null ? "" : x.qatnashdi();
            String n = x == null ? "" : x.natija().equals("Y") ? "Yutildi" : x.natija().equals("YQ") ? "Yutqazildi" : "";
            if (holat != null && !holat.equals("Hammasi") && !h.holat().equals(holat)) continue;
            if (qatnashish != null && !qatnashish.equals("Hammasi")) {
                if (qatnashish.equals("Belgilanmagan") ? !q.isEmpty() : !q.equals(qatnashish)) continue;
            }
            if (natija != null && !natija.equals("Hammasi")) {
                if (natija.equals("Natija yo'q") ? !n.isEmpty() : !n.equals(natija)) continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("n", ++i); row.put("sana", h.tugash()); row.put("nomi", h.nomi()); row.put("link", h.link());
            row.put("summa", h.summa()); row.put("holat", h.holat()); row.put("qatnashish", q); row.put("natija", n);
            BigDecimal f = x == null || !x.natija().equals("Y") ? null : x.foyda();
            row.put("foyda", f != null && f.signum() > 0 ? f : null);
            row.put("zarar", f != null && f.signum() < 0 ? f.negate() : null);
            row.put("lotId", h.lotId());
            table.add(row);
        }
        m.put("lotlar", table);
        return m;
    }

    private static boolean on(String f) { return f != null && !f.isBlank() && !f.equals("Hammasi"); }
    private static boolean match(String holatVal, Savdo x, String holat, String qatnashish, String natija) {
        if (on(holat) && !holat.equals(holatVal)) return false;
        String q = x == null ? "" : x.qatnashdi();
        String n = x == null ? "" : x.natija().equals("Y") ? "Yutildi" : x.natija().equals("YQ") ? "Yutqazildi" : "";
        if (on(qatnashish) && (qatnashish.equals("Belgilanmagan") ? !q.isEmpty() : !q.equals(qatnashish))) return false;
        if (on(natija) && (natija.equals("Natija yo'q") ? !n.isEmpty() : !n.equals(natija))) return false;
        return true;
    }

    private Map<String, Object> card(long n, BigDecimal s) { return Map.of("soni", n, "summa", s); }
    private Map<String, Object> cardOf(List<Hisob> H, Predicate<Hisob> p) {
        List<Hisob> l = H.stream().filter(p).toList();
        return card(l.size(), sum(l.stream().map(Hisob::summa).toList()));
    }
    private static BigDecimal pct(BigDecimal a, BigDecimal b) {
        if (b == null || b.signum() == 0 || a == null) return BigDecimal.ZERO;
        return a.multiply(BigDecimal.valueOf(100)).divide(b, 1, RoundingMode.HALF_UP);
    }

    public List<String> warnings() {
        List<String> w = new ArrayList<>();
        Instant now = Instant.now();
        Instant cut = Util.cutoff(settings.cutoffHour());
        long n1 = lots.hisoblansin(cut).stream().filter(l -> Util.isBlank(l.getStatus()) && l.getEndTime().isBefore(now)).count();
        if (n1 > 0) w.add("⚠️ Hisoblansin: " + n1 + " ta lot vaqti o'tgan, lekin status qo'yilmagan");
        List<Savdo> S = savdoRows();
        long n2 = S.stream().filter(s -> s.tugash() != null && s.tugash().isBefore(now) && s.qatnashdi().isEmpty()).count();
        if (n2 > 0) w.add("⚠️ Qatnashishga tayyor: " + n2 + " ta lot vaqti o'tgan, \"Qatnashildimi\" belgilanmagan");
        Instant twoDays = Util.startOfDay(Util.today().minusDays(2));
        long n3 = S.stream().filter(s -> s.qatnashdi().equals("Qatnashildi") && s.natija().isEmpty() && s.tugash() != null && s.tugash().isBefore(twoDays)).count();
        if (n3 > 0) w.add("⚠️ " + n3 + " ta qatnashilgan lotda natija (shartnoma chiqdi/chiqmadi) 2 kundan beri yozilmagan");
        long n4 = S.stream().filter(s -> s.natija().equals("Y") && s.foyda() == null).count();
        if (n4 > 0) w.add("⚠️ " + n4 + " ta yutilgan lotda prixod yoki narx yo'q — foyda hisoblanmaydi");
        long n5 = S.stream().filter(s -> !s.expired() && s.firmId() == null).count();
        if (n5 > 0) w.add("⚠️ Qatnashishga tayyor: " + n5 + " ta lotda Firma tanlanmagan");
        if (w.isEmpty()) w.add("✅ Ma'lumotlarda kamchilik topilmadi");
        return w;
    }

    // ---------- Zalog paneli ----------
    public Map<String, Object> zalog() {
        LocalDate t = Util.today();
        LocalDate wd1 = Util.workday(t, 1), prev = Util.workday(t, -1);
        Instant now = Instant.now();
        Instant t1 = Util.startOfDay(t.plusDays(1)), w1 = Util.startOfDay(wd1.plusDays(1));
        List<Savdo> S = savdoRows();
        List<Savdo> open = S.stream().filter(s -> !s.expired() && s.qatnashdi().isEmpty() && s.tugash() != null && !s.tugash().isBefore(now)).toList();
        Map<Integer, BigDecimal[]> bal = new HashMap<>();  // firmId -> [free, blocked] (barcha platformalar)
        Map<String, BigDecimal[]> balP = new HashMap<>();
        for (FirmBalance b : balances.findAll()) {
            bal.computeIfAbsent(b.getFirmId(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            bal.get(b.getFirmId())[0] = bal.get(b.getFirmId())[0].add(b.getFreeAmt());
            bal.get(b.getFirmId())[1] = bal.get(b.getFirmId())[1].add(b.getBlocked());
            balP.computeIfAbsent(b.getPlatform(), k -> new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            balP.get(b.getPlatform())[0] = balP.get(b.getPlatform())[0].add(b.getFreeAmt());
            balP.get(b.getPlatform())[1] = balP.get(b.getPlatform())[1].add(b.getBlocked());
        }
        List<Map<String, Object>> firmRows = new ArrayList<>();
        for (Firm f : firms.findByActiveTrueOrderBySortAsc()) {
            List<Savdo> fs = open.stream().filter(s -> f.getId().equals(s.firmId())).toList();
            BigDecimal[] b = bal.getOrDefault(f.getId(), new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            firmRows.add(zalogRow(f.getName(), b[0], b[1], fs, now, t1, w1));
        }
        List<Savdo> noFirm = open.stream().filter(s -> s.firmId() == null).toList();
        Map<String, Object> nf = zalogRow("⚠️ Firma tanlanmagan lotlar", null, null, noFirm, now, t1, w1);
        nf.put("holat", noFirm.isEmpty() ? "✅ hammasiga firma tanlangan" : "⚠️ Firma ustunida firmani tanlang");
        firmRows.add(nf);
        firmRows.add(total(firmRows, "JAMI"));

        String[][] plats = {{"xarid.uzex.uz", "xarid\\.uzex\\.uz"}, {"XT XARID (xt-xarid.uz)", "xt-xarid"},
                {"new.cooperation.uz (Elektron katalog)", "new\\.cooperation"}, {"E-Birja (ebirja.uz)", "ebirja"},
                {"cooperation E-Magazin (Elektron do'kon)", "cabinet\\.cooperation"}, {"etender.uzex.uz (alohida hisob yo'q)", "etender"}};
        List<Map<String, Object>> platRows = new ArrayList<>();
        for (String[] p : plats) {
            java.util.regex.Pattern re = java.util.regex.Pattern.compile(p[1]);
            List<Savdo> ps = open.stream().filter(s -> re.matcher(s.link()).find()).toList();
            BigDecimal[] b = balP.getOrDefault(p[0], new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
            platRows.add(zalogRow(p[0], b[0], b[1], ps, now, t1, w1));
        }
        platRows.add(total(platRows, "JAMI"));

        // 4) lot ko'rsatkichlari bugun vs oldingi ish kuni
        Map<String, Object> ind = new LinkedHashMap<>();
        ind.put("bugun", t.toString()); ind.put("oldingi", prev.toString());
        ind.put("qatorlar", List.of(
                indRow("Qatnashishga tayyor lotlar soni", S, t, prev, s -> true, false),
                indRow("Ularning summasi (so'm)", S, t, prev, s -> true, true),
                indRow("Narx berilgan lotlar (L to'ldirilgan)", S, t, prev, s -> s.narx() != null, false),
                indRow("✅ Qatnashildi", S, t, prev, s -> s.qatnashdi().equals("Qatnashildi"), false),
                indRow("Qatnashilgan summa (so'm)", S, t, prev, s -> s.qatnashdi().equals("Qatnashildi"), true),
                indRow("❌ Qatnashilmadi", S, t, prev, s -> s.qatnashdi().equals("Qatnashilmadi"), false),
                indRow("⚠️ Belgilanmagan (N bo'sh)", S, t, prev, s -> s.qatnashdi().isEmpty(), false),
                indRow("🏆 Shartnoma chiqdi", S, t, prev, s -> s.natija().equals("Y"), false)));
        // 5) brokerlar
        Set<String> brokers = S.stream().map(Savdo::broker).filter(b -> !b.isEmpty()).collect(Collectors.toCollection(TreeSet::new));
        List<Map<String, Object>> br = new ArrayList<>();
        for (String b : brokers) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("broker", b);
            for (String[] d : new String[][]{{"bugun", t.toString()}, {"kecha", prev.toString()}}) {
                LocalDate day = LocalDate.parse(d[1]);
                Instant a = Util.startOfDay(day), e = Util.startOfDay(day.plusDays(1));
                List<Savdo> bs = S.stream().filter(s -> s.broker().equals(b) && in(s.tugash(), a, e)).toList();
                r.put("lotlar_" + d[0], bs.size());
                r.put("narx_" + d[0], bs.stream().filter(s -> s.narx() != null).count());
                r.put("qatnashildi_" + d[0], bs.stream().filter(s -> s.qatnashdi().equals("Qatnashildi")).count());
                r.put("chiqdi_" + d[0], bs.stream().filter(s -> s.natija().equals("Y")).count());
                r.put("summa_" + d[0], sum(bs.stream().map(Savdo::summa).toList()));
            }
            br.add(r);
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("sanalar", Map.of("bugun", t.toString(), "keyingiIshKuni", wd1.toString(), "keyingiKunlar", wd1.plusDays(1).toString(), "oldingiIshKuni", prev.toString()));
        m.put("firmalar", firmRows);
        m.put("platformalar", platRows);
        m.put("korsatkichlar", ind);
        m.put("brokerlar", br);
        return m;
    }

    private Map<String, Object> zalogRow(String name, BigDecimal free, BigDecimal blocked, List<Savdo> fs, Instant now, Instant t1, Instant w1) {
        BigDecimal bugun = sum(fs.stream().filter(s -> in(s.tugash(), now, t1)).map(Savdo::zalog).toList());
        BigDecimal keyingi = sum(fs.stream().filter(s -> in(s.tugash(), t1, w1)).map(Savdo::zalog).toList());
        BigDecimal keyin = sum(fs.stream().filter(s -> s.tugash() != null && !s.tugash().isBefore(w1)).map(Savdo::zalog).toList());
        BigDecimal jami = bugun.add(keyingi).add(keyin);
        BigDecimal fr = free == null ? BigDecimal.ZERO : free;
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("nomi", name); r.put("bosh", free); r.put("blok", blocked);
        r.put("bugun", bugun); r.put("keyingiIshKuni", keyingi); r.put("keyingiKunlar", keyin); r.put("jami", jami);
        r.put("bugungaYetishmaydi", bugun.subtract(fr).max(BigDecimal.ZERO));
        r.put("keyingigachaYetishmaydi", bugun.add(keyingi).subtract(fr).max(BigDecimal.ZERO));
        r.put("hammasigaYetishmaydi", jami.subtract(fr).max(BigDecimal.ZERO));
        BigDecimal j = jami.subtract(fr).max(BigDecimal.ZERO);
        r.put("holat", jami.signum() == 0 ? "— zalog kerak emas" : j.signum() > 0 ? "🔴 " + fmt(j) + " so'm yetishmaydi" : "✅ yetarli");
        r.put("lotlar", fs.size());
        return r;
    }
    private Map<String, Object> total(List<Map<String, Object>> rows, String name) {
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("nomi", name);
        for (String k : List.of("bosh", "blok", "bugun", "keyingiIshKuni", "keyingiKunlar", "jami", "bugungaYetishmaydi", "keyingigachaYetishmaydi", "hammasigaYetishmaydi")) {
            BigDecimal s = BigDecimal.ZERO;
            for (Map<String, Object> r : rows) if (r.get(k) instanceof BigDecimal b) s = s.add(b);
            t.put(k, s);
        }
        BigDecimal j = (BigDecimal) t.get("hammasigaYetishmaydi");
        t.put("holat", j.signum() > 0 ? "🔴 Jami " + fmt(j) + " so'm to'ldirish kerak" : "✅");
        t.put("jamiQator", true);
        return t;
    }
    private Map<String, Object> indRow(String name, List<Savdo> S, LocalDate t, LocalDate prev, Predicate<Savdo> p, boolean sumMode) {
        BigDecimal a = dayVal(S, t, p, sumMode), b = dayVal(S, prev, p, sumMode);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("nomi", name); r.put("bugun", a); r.put("oldingi", b); r.put("ozgarish", a.subtract(b));
        r.put("foiz", b.signum() == 0 ? null : a.subtract(b).multiply(BigDecimal.valueOf(100)).divide(b, 0, RoundingMode.HALF_UP));
        return r;
    }
    private BigDecimal dayVal(List<Savdo> S, LocalDate d, Predicate<Savdo> p, boolean sumMode) {
        Instant a = Util.startOfDay(d), e = Util.startOfDay(d.plusDays(1));
        List<Savdo> l = S.stream().filter(s -> in(s.tugash(), a, e) && p.test(s)).toList();
        return sumMode ? sum(l.stream().map(Savdo::summa).toList()) : BigDecimal.valueOf(l.size());
    }
    private static String fmt(BigDecimal b) { return String.format("%,.0f", b).replace(',', ' '); }

    // ---------- 📊 Dashboard ----------
    public Map<String, Object> dashboard(LocalDate day) {
        LocalDate t = day == null ? Util.today() : day;
        Instant now = Instant.now();
        Instant cut = Util.cutoff(settings.cutoffHour());
        Map<String, Object> z = zalog();
        @SuppressWarnings("unchecked") List<Map<String, Object>> fr = (List<Map<String, Object>>) z.get("firmalar");
        Map<String, Object> jami = fr.get(fr.size() - 1);
        List<Lot> hs = lots.hisoblansin(cut);
        List<QtService.Row> qa = qtService.active();
        Map<String, Object> top = new LinkedHashMap<>();
        top.put("yetishmaydiganZalog", jami.get("bugungaYetishmaydi"));
        top.put("bugunKerakZalog", jami.get("bugun"));
        top.put("boshZalog", jami.get("bosh"));
        top.put("blokZalog", jami.get("blok"));
        Instant t0 = Util.startOfDay(Util.today()), t1 = Util.startOfDay(Util.today().plusDays(1));
        List<Savdo> S = savdoRows();
        top.put("bugunTugaydi", S.stream().filter(s -> in(s.tugash(), t0, t1)).count());
        top.put("bugunQatnashildi", S.stream().filter(s -> in(s.tugash(), t0, t1) && s.qatnashdi().equals("Qatnashildi")).count());
        top.put("statusYoq", hs.stream().filter(l -> Util.isBlank(l.getStatus())).count());
        top.put("bugunTugaydiHisoblanmagan", hs.stream().filter(l -> in(l.getEndTime(), now, t1) && (Util.isBlank(l.getStatus()) || "Hisoblanmadi".equals(l.getStatus()))).count());
        top.put("narxBerilmagan", qa.stream().filter(r -> r.qt().getBrokerPrice() == null).count());
        top.put("firmaTanlanmagan", qa.stream().filter(r -> r.qt().getFirmId() == null).count());
        top.put("ochiqSavollar", questions.findAll().stream().filter(q -> !Util.isBlank(q.getLink()) && !"Bajarildi".equals(Util.trim(q.getState()))).count());
        top.put("shartnomalar", contracts.count());

        // 6) varaqlar holati
        List<Map<String, Object>> sheets = new ArrayList<>();
        for (String l : List.of("Elektron Do'kon", "Auksion", "Tender")) {
            List<Lot> ls = lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(l);
            sheets.add(sheetRow(l, ls.size(), ls.stream().filter(x -> in(x.getEndTime(), t0, t1)).count(),
                    ls.stream().filter(x -> "Hisoblanmadi".equals(x.getStatus())).count(), ls.stream().filter(x -> "Hisoblandi".equals(x.getStatus())).count(),
                    ls.stream().filter(x -> Util.isBlank(x.getStatus()) && !Util.isBlank(x.getLink())).count(), "Bugun tugaydi • Hisoblanmadi • Hisoblandi • Status yo'q"));
        }
        sheets.add(sheetRow("Hisoblansin", hs.size(), hs.stream().filter(x -> in(x.getEndTime(), t0, t1)).count(),
                hs.stream().filter(x -> "Hisoblanmadi".equals(x.getStatus())).count(), hs.stream().filter(x -> "Hisoblandi".equals(x.getStatus())).count(),
                hs.stream().filter(x -> Util.isBlank(x.getStatus())).count(), "Bugun tugaydi • Hisoblanmadi • Hisoblandi • Status yo'q"));
        sheets.add(sheetRow("Qatnashishga tayyor", qa.size(), qa.stream().filter(r -> in(r.lot().getEndTime(), t0, t1)).count(),
                qa.stream().filter(r -> r.qt().getBrokerPrice() == null).count(), qa.stream().filter(r -> "Qatnashildi".equals(r.qt().getQatnashildi())).count(),
                qa.stream().filter(r -> Util.isBlank(r.qt().getQatnashildi())).count(), "Bugun tugaydi • Narx berilmagan • Qatnashildi • Qatnashildimi bo'sh"));
        List<QtService.Row> qe = qtService.expired();
        sheets.add(sheetRow("Muddati o'tganlar (QT)", qe.size(), qe.stream().filter(r -> in(r.qt().getExpiredAt(), t0, t1)).count(),
                qe.stream().filter(r -> Util.trim(r.qt().getShartnoma()).toLowerCase().contains("chiqmadi")).count(),
                qe.stream().filter(r -> Util.trim(r.qt().getShartnoma()).toLowerCase().endsWith("chiqdi") && !Util.trim(r.qt().getShartnoma()).toLowerCase().contains("chiqmadi")).count(),
                qe.stream().filter(r -> Util.isBlank(r.qt().getShartnoma())).count(), "Bugun ko'chirildi • Shartnoma chiqmadi • Chiqdi • Belgilanmagan"));
        List<Lot> ar = lots.arxiv();
        sheets.add(sheetRow("Arxiv", ar.size(), ar.stream().filter(x -> in(x.getArchivedAt(), t0, t1)).count(), null, null, null, "Bugun arxivlandi"));
        List<Contract> cs = contracts.findAll();
        sheets.add(sheetRow("Chiqgan shartnomalar", cs.size(), sum(cs.stream().map(Contract::getAmount).toList()),
                cs.stream().filter(c -> !"Bajarilgan".equals(c.getState())).count(), cs.stream().filter(c -> "Bajarilgan".equals(c.getState())).count(),
                cs.stream().filter(c -> Util.isBlank(c.getState())).count(), "Bugun ustunida: jami shartnoma summasi • Jarayonda • Bajarilgan"));
        List<Question> qs = questions.findAll();
        sheets.add(sheetRow("Savollar", qs.size(), qs.stream().filter(q -> in(q.getAt(), t0, t1)).count(),
                qs.stream().filter(q -> !"Bajarildi".equals(Util.trim(q.getState()))).count(), qs.stream().filter(q -> "Bajarildi".equals(Util.trim(q.getState()))).count(),
                qs.stream().filter(q -> Util.isBlank(q.getState())).count(), "Bugun berilgan • Ochiq • Bajarildi • Holat bo'sh"));
        sheets.add(sheetRow("Hisobot-in-price", priceReports.count(), null, null, null, null, "Narx jadvallari (lotlar)"));

        // 7) Hisoblansin holati
        BigDecimal hsSum = sum(hs.stream().map(Lot::getTotal).toList());
        List<Map<String, Object>> h7 = new ArrayList<>();
        h7.add(stat("📋 Jami lotlar", hs, l -> true, hs.size()));
        h7.add(stat("✅ Hisoblandi", hs, l -> "Hisoblandi".equals(l.getStatus()), hs.size()));
        h7.add(stat("❌ Hisoblanmadi", hs, l -> "Hisoblanmadi".equals(l.getStatus()), hs.size()));
        h7.add(stat("🚫 Bunaqa tovar yo'q", hs, l -> Util.trim(l.getStatus()).contains("tovar yo"), hs.size()));
        h7.add(stat("💸 Narxi to'g'ri kelmaydi", hs, l -> Util.trim(l.getStatus()).contains("kelmaydi"), hs.size()));
        h7.add(stat("⚠️ Status qo'yilmagan", hs, l -> Util.isBlank(l.getStatus()), hs.size()));
        h7.add(stat("⏰ Bugun tugaydi (vaqti bor) — hisoblanmagan", hs, l -> in(l.getEndTime(), now, t1) && (Util.isBlank(l.getStatus()) || "Hisoblanmadi".equals(l.getStatus())), hs.size()));
        Instant t2 = Util.startOfDay(Util.today().plusDays(2));
        h7.add(stat("📅 Ertaga tugaydi — hisoblanmagan", hs, l -> in(l.getEndTime(), t1, t2) && (Util.isBlank(l.getStatus()) || "Hisoblanmadi".equals(l.getStatus())), hs.size()));
        h7.add(stat("⌛ Muddati o'tgan (23:00 da o'chadi)", hs, l -> l.getEndTime().isBefore(now), hs.size()));
        h7.add(stat("💵 Narx kiritilgan (Bizning narx bor)", hs, l -> !Util.isBlank(l.getOurPrice()) && !l.getOurPrice().trim().equals("—"), hs.size()));

        // 8) QT holati
        List<Map<String, Object>> q8 = new ArrayList<>();
        q8.add(qstat("📋 Jami lotlar", qa, r -> true, qa.size(), false));
        q8.add(qstat("⏰ Bugun tugaydi (vaqti bor)", qa, r -> in(r.lot().getEndTime(), now, t1), qa.size(), false));
        q8.add(qstat("📅 Keyingi kunlarda tugaydi", qa, r -> r.lot().getEndTime() != null && !r.lot().getEndTime().isBefore(t1), qa.size(), false));
        q8.add(qstat("⌛ Vaqti o'tgan (23:00 da ko'chadi)", qa, r -> r.lot().getEndTime() != null && r.lot().getEndTime().isBefore(now), qa.size(), false));
        q8.add(qstat("💵 Narx berilgan (L bor)", qa, r -> r.qt().getBrokerPrice() != null, qa.size(), false));
        q8.add(qstat("🔴 Narx berilmagan / zarar (L bo'sh)", qa, r -> r.qt().getBrokerPrice() == null, qa.size(), false));
        q8.add(qstat("✅ Qatnashildi", qa, r -> "Qatnashildi".equals(r.qt().getQatnashildi()), qa.size(), false));
        q8.add(qstat("❌ Qatnashilmadi", qa, r -> "Qatnashilmadi".equals(r.qt().getQatnashildi()), qa.size(), false));
        q8.add(qstat("⚠️ Qatnashildimi — belgilanmagan", qa, r -> Util.isBlank(r.qt().getQatnashildi()), qa.size(), false));
        q8.add(qstat("🏢 Firma tanlanmagan", qa, r -> r.qt().getFirmId() == null, qa.size(), false));
        q8.add(qstat("🔒 Hali qatnashilmagan lotlar uchun kerak zalog", qa, r -> Util.isBlank(r.qt().getQatnashildi()) && r.lot().getEndTime() != null && !r.lot().getEndTime().isBefore(now), qa.size(), true));
        OptionalDouble avgF = qa.stream().filter(r -> r.qt().getFoydaPct() != null).mapToDouble(r -> r.qt().getFoydaPct().doubleValue()).average();
        OptionalDouble avgS = qa.stream().filter(r -> r.winProb() != null).mapToDouble(r -> r.winProb().doubleValue()).average();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("yangilandi", Instant.now());
        m.put("bugun", top);
        m.put("zalog", z);
        m.put("varaqlar", sheets);
        m.put("hisoblansin", h7);
        m.put("qt", q8);
        m.put("ortachaFoyda", avgF.isPresent() ? BigDecimal.valueOf(avgF.getAsDouble()).setScale(1, RoundingMode.HALF_UP) : null);
        m.put("ortachaYutilish", avgS.isPresent() ? BigDecimal.valueOf(avgS.getAsDouble() * 100).setScale(1, RoundingMode.HALF_UP) : null);
        // 9) kunlik hisobot: tanlangan kun / oldingi ish kuni / shu oy / jami
        LocalDate prev = Util.workday(t, -1);
        Map<String, Object> k9 = new LinkedHashMap<>();
        k9.put("kun", t.toString());
        k9.put("ustunlar", List.of("Tanlangan kun: " + t, "Oldingi ish kuni: " + prev, "Shu oy: " + t.withDayOfMonth(1) + " – " + t, "Jami (boshidan " + t + " gacha)"));
        List<Period> ps = List.of(period("Kun", t, t), period("Kun", prev, prev),
                new Period(Util.startOfDay(t.withDayOfMonth(1)), Util.startOfDay(t.plusDays(1)), t.withDayOfMonth(1), t.plusDays(1), "oy"),
                new Period(Util.startOfDay(LocalDate.of(2000, 1, 1)), Util.startOfDay(t.plusDays(1)), LocalDate.of(2000, 1, 1), t.plusDays(1), "jami"));
        List<Hisob> Hall = hisobRows();
        List<Map<String, Object>> rows9 = new ArrayList<>();
        rows9.add(k9row("📥 Hisoblashga berilgan lotlar", ps, Hall, S, h -> true, null, false));
        rows9.add(k9row("✅ Hisoblandi", ps, Hall, S, h -> h.tur().equals("H"), null, false));
        rows9.add(k9row("✍️ Narxi yozilgan, lekin tasdiqlanmagan", ps, Hall, S, h -> h.tur().equals("NY"), null, false));
        rows9.add(k9row("❌ Hisoblanmadi (narxi yozilmagan)", ps, Hall, S, h -> h.tur().equals("NN"), null, false));
        rows9.add(k9row("➖ Boshqa (tovar yo'q / narxi to'g'ri kelmaydi)", ps, Hall, S, h -> h.tur().equals("B"), null, false));
        rows9.add(k9row("✅ Qatnashildi (lot summasi)", ps, Hall, S, null, s -> s.qatnashdi().equals("Qatnashildi"), false));
        rows9.add(k9row("❌ Qatnashilmadi (lot summasi)", ps, Hall, S, null, s -> s.qatnashdi().equals("Qatnashilmadi"), false));
        rows9.add(k9row("🏆 Yutildi — shartnoma chiqdi (shartnoma summasi)", ps, Hall, S, null, s -> s.natija().equals("Y"), true));
        rows9.add(k9row("💔 Yutqazildi — chiqmadi (lot summasi)", ps, Hall, S, null, s -> s.natija().equals("YQ"), false));
        k9.put("qatorlar", rows9);
        m.put("kunlik", k9);
        return m;
    }

    private Map<String, Object> k9row(String name, List<Period> ps, List<Hisob> H, List<Savdo> S, Predicate<Hisob> ph, Predicate<Savdo> psd, boolean shSum) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("nomi", name);
        List<Map<String, Object>> cells = new ArrayList<>();
        for (Period p : ps) {
            if (ph != null) {
                List<Hisob> l = H.stream().filter(h -> in(h.tugash(), p.start(), p.end()) && ph.test(h)).toList();
                cells.add(Map.of("soni", l.size(), "summa", sum(l.stream().map(Hisob::summa).toList())));
            } else {
                List<Savdo> l = S.stream().filter(s -> in(s.tugash(), p.start(), p.end()) && psd.test(s)).toList();
                cells.add(Map.of("soni", l.size(), "summa", sum(l.stream().map(shSum ? Savdo::shSumma : Savdo::summa).toList())));
            }
        }
        r.put("davrlar", cells);
        return r;
    }

    private Map<String, Object> sheetRow(String name, Object jami, Object bugun, Object a, Object b, Object c, String manosi) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("varaq", name); r.put("jami", jami); r.put("bugun", bugun); r.put("kutilmoqda", a); r.put("bajarildi", b); r.put("belgilanmagan", c); r.put("manosi", manosi);
        return r;
    }
    private Map<String, Object> stat(String name, List<Lot> hs, Predicate<Lot> p, int total) {
        List<Lot> l = hs.stream().filter(p).toList();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("nomi", name); r.put("soni", l.size()); r.put("summa", sum(l.stream().map(Lot::getTotal).toList()));
        r.put("ulushi", total == 0 ? null : BigDecimal.valueOf(l.size() * 100.0 / total).setScale(1, RoundingMode.HALF_UP));
        return r;
    }
    private Map<String, Object> qstat(String name, List<QtService.Row> qa, Predicate<QtService.Row> p, int total, boolean zalog) {
        List<QtService.Row> l = qa.stream().filter(p).toList();
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("nomi", name); r.put("soni", l.size());
        r.put("summa", zalog ? sum(l.stream().map(QtService.Row::zalog).toList()) : sum(l.stream().map(x -> x.lot().getTotal()).toList()));
        r.put("ulushi", total == 0 ? null : BigDecimal.valueOf(l.size() * 100.0 / total).setScale(1, RoundingMode.HALF_UP));
        return r;
    }

    // ---------- Eski Dashboard (Kod.gs dashboardYangilash) ----------
    public Map<String, Object> legacyDashboard() {
        Instant t0 = Util.startOfDay(Util.today()), t1 = Util.startOfDay(Util.today().plusDays(1)), t2 = Util.startOfDay(Util.today().plusDays(2));
        List<Lot> src = new ArrayList<>();
        for (String l : List.of("Elektron Do'kon", "Auksion", "Tender")) src.addAll(lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(l));
        List<Lot> mos = src.stream().filter(l -> "Mos".equals(Util.trim(l.getMos()))).toList();
        List<BigDecimal> mosSummalar = mos.stream().map(Lot::getTotal).filter(x -> x != null && x.signum() > 0).sorted().toList();
        Predicate<Lot> kerak = l -> { String st = Util.trim(l.getStatus()); return !st.equals("Hisoblandi") && !st.equals("Bunaqa tovar yo'q") && !st.equals("Narxi to'g'ri kelmaydi"); };
        List<Savdo> S = savdoRows();
        List<Savdo> qat = S.stream().filter(s -> s.qatnashdi().equals("Qatnashildi")).toList();
        long chiqdi = S.stream().filter(s -> s.natija().equals("Y")).count();
        List<Contract> cs = contracts.findAll().stream().filter(c -> c.getLotId() != null).toList();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("Bugun qatnashish kerak bo'lgan lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t0, t1)).count());
        m.put("Bugun qatnashish kerak bo'lgan lotlar summasi", sum(mos.stream().filter(l -> in(l.getEndTime(), t0, t1)).map(Lot::getTotal).toList()));
        m.put("Bugun hisoblangan lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t0, t1) && "Hisoblandi".equals(l.getStatus())).count());
        m.put("Bugun HISOBLANMAGAN lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t0, t1) && !"Hisoblandi".equals(l.getStatus())).count());
        m.put("Ertaga qatnashish kerak bo'lgan lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t1, t2)).count());
        m.put("Ertaga qatnashish kerak bo'lgan lotlar summasi", sum(mos.stream().filter(l -> in(l.getEndTime(), t1, t2)).map(Lot::getTotal).toList()));
        m.put("Ertaga hisoblangan lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t1, t2) && "Hisoblandi".equals(l.getStatus())).count());
        m.put("Ertaga HISOBLANMAGAN lotlar soni", mos.stream().filter(l -> in(l.getEndTime(), t1, t2) && !"Hisoblandi".equals(l.getStatus())).count());
        m.put("Ajratib olingan (Mos) lotlar soni", mos.size());
        m.put("Ajratib olingan (Mos) lotlar summasi", sum(mos.stream().map(Lot::getTotal).toList()));
        m.put("Hisoblanishi kerak lotlar soni", mos.stream().filter(kerak).count());
        m.put("Hisoblanishi kerak lotlar summasi", sum(mos.stream().filter(kerak).map(Lot::getTotal).toList()));
        m.put("Narx hisoblab berish foizi", pct(BigDecimal.valueOf(mos.stream().filter(l -> "Hisoblandi".equals(l.getStatus())).count()), BigDecimal.valueOf(mos.size())));
        m.put("Bugun nechta lot linki kiritildi", lots.countCreatedSince(t0));
        m.put("Bugun necha pullik lot linki kiritildi", lots.sumCreatedSince(t0));
        m.put("Hisoblashga berilgan (Hisoblanmadi + broker bor) summasi", sum(mos.stream().filter(l -> "Hisoblanmadi".equals(l.getStatus()) && !Util.isBlank(l.getBroker())).map(Lot::getTotal).toList()));
        m.put("Qatnashilgan lotlar soni", qat.size());
        m.put("Qatnashilgan lotlar summasi", sum(qat.stream().map(Savdo::summa).toList()));
        m.put("Chiqgan shartnomalar soni", chiqdi);
        m.put("Chiqgan shartnomalar summasi", sum(cs.stream().map(Contract::getAmount).toList()));
        m.put("Yutuq foizi (shartnoma / qatnashuv)", pct(BigDecimal.valueOf(chiqdi), BigDecimal.valueOf(qat.size())));
        OptionalDouble marja = S.stream().filter(s -> s.prixod() == null ? false : true).filter(s -> s.narx() != null && s.tannarx() != null && s.narx().signum() > 0 && s.soni() != null && s.soni().signum() > 0)
                .mapToDouble(s -> { double k = s.tannarx().doubleValue() / s.soni().doubleValue(), l = s.narx().doubleValue(); return (l - k) / l * 100; }).average();
        m.put("O'rtacha marja foizi (tushumdan)", marja.isPresent() ? BigDecimal.valueOf(marja.getAsDouble()).setScale(2, RoundingMode.HALF_UP) : BigDecimal.ZERO);
        OptionalDouble ust = qts.findAll().stream().filter(q -> q.getFoydaPct() != null).mapToDouble(q -> q.getFoydaPct().doubleValue()).average();
        m.put("O'rtacha ustama foizi (tannarx ustiga)", ust.isPresent() ? BigDecimal.valueOf(ust.getAsDouble()).setScale(2, RoundingMode.HALF_UP) : BigDecimal.ZERO);
        m.put("Shartnomalar jami soni", cs.size());
        m.put("Bajarilgan shartnomalar soni", cs.stream().filter(c -> "Bajarilgan".equals(c.getState())).count());
        m.put("Bajarilgan shartnomalar summasi", sum(cs.stream().filter(c -> "Bajarilgan".equals(c.getState())).map(Contract::getAmount).toList()));
        m.put("Bajarilmagan shartnomalar soni", cs.stream().filter(c -> "Bajarilmagan".equals(c.getState())).count());
        m.put("Bajarilmagan shartnomalar summasi", sum(cs.stream().filter(c -> "Bajarilmagan".equals(c.getState())).map(Contract::getAmount).toList()));
        m.put("Holati belgilanmagan shartnomalar soni", cs.stream().filter(c -> Util.isBlank(c.getState())).count());
        m.put("Holati belgilanmagan shartnomalar summasi", sum(cs.stream().filter(c -> Util.isBlank(c.getState())).map(Contract::getAmount).toList()));
        m.put("Shartnoma bajarilish foizi", pct(BigDecimal.valueOf(cs.stream().filter(c -> "Bajarilgan".equals(c.getState())).count()), BigDecimal.valueOf(cs.size())));
        for (String[] p : new String[][]{{"e-do'kon", "shop"}, {"xt-xarid", "xt"}, {"etender", "et"}, {"auksion", "auc"}}) {
            List<Savdo> ps = S.stream().filter(s -> Util.platform(s.link()).equals(p[1])).toList();
            m.put("Platforma: " + p[0] + " yutuq %", pct(BigDecimal.valueOf(ps.stream().filter(s -> s.natija().equals("Y")).count()), BigDecimal.valueOf(ps.stream().filter(s -> s.qatnashdi().equals("Qatnashildi")).count())));
        }
        BigDecimal mosSum = sum(mos.stream().map(Lot::getTotal).toList());
        BigDecimal median = BigDecimal.ZERO, engYirik = BigDecimal.ZERO;
        if (!mosSummalar.isEmpty()) {
            int mid = mosSummalar.size() / 2;
            median = mosSummalar.size() % 2 == 1 ? mosSummalar.get(mid) : mosSummalar.get(mid - 1).add(mosSummalar.get(mid)).divide(BigDecimal.valueOf(2), 0, RoundingMode.HALF_UP);
            engYirik = mosSummalar.get(mosSummalar.size() - 1);
        }
        m.put("Median lot summasi", median);
        m.put("Eng yirik lot ulushi %", pct(engYirik, mosSum));
        m.put("Eng yirik lotsiz summa", mosSum.subtract(engYirik));
        // broker jadvali
        Map<String, Map<String, Object>> br = new TreeMap<>();
        for (Savdo s : S) {
            if (s.broker().isEmpty()) continue;
            Map<String, Object> b = br.computeIfAbsent(s.broker(), k -> { Map<String, Object> x = new LinkedHashMap<>(); x.put("lotlar", 0L); x.put("summa", BigDecimal.ZERO); x.put("qatnashuv", 0L); x.put("shartnoma", 0L); return x; });
            b.put("lotlar", (Long) b.get("lotlar") + 1);
            b.put("summa", ((BigDecimal) b.get("summa")).add(s.summa()));
            if (s.qatnashdi().equals("Qatnashildi")) b.put("qatnashuv", (Long) b.get("qatnashuv") + 1);
            if (s.natija().equals("Y")) b.put("shartnoma", (Long) b.get("shartnoma") + 1);
        }
        for (Map<String, Object> b : br.values()) b.put("yutuq", pct(BigDecimal.valueOf((Long) b.get("shartnoma")), BigDecimal.valueOf((Long) b.get("qatnashuv"))));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("korsatkichlar", m);
        out.put("brokerlar", br);
        out.put("yangilandi", Instant.now());
        return out;
    }

    /** Bugun kerak zalog (eski Dashboard "Bugun kerak bo'ladigan zalog" = summasi × 3%) */
    public BigDecimal simpleZalog(BigDecimal sum) {
        return sum == null ? BigDecimal.ZERO : sum.multiply(settings.getDec("zalog.pct", "3").movePointLeft(2)).setScale(0, RoundingMode.HALF_UP);
    }
}
