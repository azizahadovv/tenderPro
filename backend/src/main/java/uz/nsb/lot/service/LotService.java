package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.fetch.LotData;
import uz.nsb.lot.fetch.PlatformFetcher;
import uz.nsb.lot.repo.LotRepo;
import uz.nsb.lot.repo.QtRepo;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/**
 * Manba varaqlar (Elektron Do'kon / Auksion / Tender) mantiqi — Kod.gs onLotLinkEdit, fillRow, clearRow,
 * markDuplicate, hisoblansinTahriri.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class LotService {
    public static final List<String> LISTS = List.of("Elektron Do'kon", "Auksion", "Tender");
    public static final Set<String> STATUSES = Set.of("Hisoblandi", "Hisoblanmadi", "Bunaqa tovar yo'q", "Narxi to'g'ri kelmaydi");

    private final LotRepo lots;
    private final QtRepo qts;
    private final PlatformFetcher fetcher;
    private final QtService qtService;
    private final LogService logs;
    private final Events events;
    private final SettingsService settings;
    private final DescriptionService descriptions;

    public static String normList(String s) {
        String n = s == null ? "" : s.replaceAll("[\u2018\u2019\u02BB\u02BC`´']", "'").trim().toLowerCase();
        for (String l : LISTS) if (l.toLowerCase().equals(n)) return l;
        throw new IllegalArgumentException("Noto'g'ri ro'yxat: " + s);
    }

    public Instant cutoff() { return Util.cutoff(settings.cutoffHour()); }

    // ---------------- o'qish ----------------
    public List<Lot> list(String list) { return lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(normList(list)); }
    public List<Lot> hisoblansin() { return lots.hisoblansin(cutoff()); }
    public List<Lot> arxiv() { return lots.arxiv(); }
    public Lot get(Long id) { return lots.findById(id).orElseThrow(() -> new NoSuchElementException("Lot topilmadi: " + id)); }

    // ---------------- link kiritish ----------------
    /** Bitta yoki ko'p link (paste). Har link uchun yangi qator. */
    @Transactional
    public List<Lot> addLinks(String list, List<String> links, String who) {
        String l = normList(list);
        List<Lot> out = new ArrayList<>();
        int order = lots.maxRowOrder(l);
        for (String raw : links) {
            String link = Util.trim(raw);
            if (link.isEmpty()) continue;
            Lot lot = new Lot();
            lot.setList(l); lot.setLink(link); lot.setLinkKey(Util.dupKey(link));
            lot.setPlatform(Util.platform(link));
            lot.setRowOrder(++order);
            lot.setCreatedBy(who); lot.setUpdatedBy(who);
            Optional<Lot> orig = lots.findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(lot.getLinkKey());
            if (orig.isPresent() && orig.get().getArchivedAt() == null) {
                markDuplicate(lot, orig.get());
                out.add(lots.save(lot));
                continue;
            }
            if (orig.isPresent()) {
                // Arxivdagi lot qayta kiritildi — arxiv yozuvi kalitni band qilmasligi uchun uni takror sifatida belgilaymiz
                Lot a = orig.get();
                a.setLinkKey(a.getLinkKey() + "#arx" + a.getId());
                lots.save(a);
            }
            lot = lots.save(lot);
            fill(lot, who);
            out.add(lots.save(lot));
        }
        events.changed(l); events.changed("Hisoblansin");
        return out;
    }

    /** Avtomatik tortilgan lot: "Mos keladi" bo'sh qoladi, takror bo'lsa qo'shilmaydi. Har lot alohida saqlanadi. */
    public Lot addAuto(String list, uz.nsb.lot.fetch.PullSource.Item it, String who) {
        String l = normList(list);
        String link = Util.trim(it.link), key = Util.isBlank(it.key) ? Util.dupKey(link) : it.key;
        if (lots.findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(key).isPresent()) throw new IllegalStateException("bazada bor");
        Lot lot = new Lot();
        lot.setList(l); lot.setLink(link); lot.setLinkKey(key);
        lot.setPlatform(Util.platform(link));
        lot.setRowOrder(lots.maxRowOrder(l) + 1);
        lot.setCreatedBy(who); lot.setUpdatedBy(who);
        lot = lots.save(lot);
        if (it.data != null) {
            LotData d = it.data;
            BigDecimal sum = d.total;
            if (sum == null && d.qty != null && d.price != null) sum = d.qty.multiply(d.price);
            lot.setName(d.name == null ? "" : d.name);
            lot.setQty(d.qty); lot.setPrice(d.price); lot.setTotal(sum);
            lot.setBuyer(d.buyer); lot.setEndTime(d.endTime); lot.setCNote(d.note);
            lot.setSeqNo((int) lots.nextSeq());
            lot = lots.save(lot);
        } else {
            fill(lot, who);
            if (lot.getFetchError() != null && !Util.isBlank(it.name)) lot.setName(it.name);   // ro'yxatdagi nom bilan qoladi
            if (lot.getSeqNo() == null) lot.setSeqNo((int) lots.nextSeq());
            lot = lots.save(lot);
        }
        return lot;
    }

    /** Mavjud qatordagi linkni almashtirish/o'chirish (B ustun tahriri) */
    @Transactional
    public Lot changeLink(Long id, String newLink, String who) {
        Lot lot = get(id);
        String link = Util.trim(newLink);
        if (link.isEmpty()) { clearRow(lot); return lots.save(lot); }
        String key = Util.dupKey(link);
        if (!key.equals(lot.getLinkKey()) || lot.getDuplicateOf() != null || Util.isBlank(lot.getName())) {
            Optional<Lot> orig = lots.findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(key);
            lot.setLink(link); lot.setLinkKey(key); lot.setPlatform(Util.platform(link)); lot.setUpdatedBy(who);
            if (orig.isPresent() && !orig.get().getId().equals(lot.getId()) && orig.get().getArchivedAt() == null) {
                markDuplicate(lot, orig.get());
            } else {
                lot.setDuplicateOf(null);
                fill(lot, who);
            }
        }
        Lot saved = lots.save(lot);
        events.changed(lot.getList()); events.changed("Hisoblansin");
        return saved;
    }

    private void markDuplicate(Lot lot, Lot orig) {
        lot.setDuplicateOf(orig.getId());
        lot.setName("🔁 TAKROR — " + orig.getList() + ", №" + (orig.getSeqNo() == null ? orig.getId() : orig.getSeqNo()) + " · 30 soniyadan keyin o'chadi");
        lot.setCNote("Bu link allaqachon kiritilgan: " + orig.getList() + " varag'i, №" + (orig.getSeqNo() == null ? orig.getId() : orig.getSeqNo()) + ". Yangi ma'lumot yuklanmadi.");
        lot.setQty(null); lot.setPrice(null); lot.setTotal(null); lot.setEndTime(null); lot.setMos(null);
        lot.setFetchError(null);
    }

    /** fillRow: platformadan ma'lumot olib C..H ni to'ldiradi, № va Mos qo'yadi */
    public void fill(Lot lot, String who) {
        lot.setFetchError(null);
        try {
            LotData d = fetcher.fetch(lot.getLink());
            BigDecimal sum = d.total;
            if (sum == null && d.qty != null && d.price != null) sum = d.qty.multiply(d.price);
            lot.setName(d.name == null ? "" : d.name);
            lot.setQty(d.qty); lot.setPrice(d.price); lot.setTotal(sum);
            if (!Util.isBlank(d.buyer) && Util.isBlank(lot.getBuyer())) lot.setBuyer(d.buyer);
            lot.setEndTime(d.endTime);
            // avtomatik "Mos" — avto-tortilgan lotlarda qo'yilmaydi (xodim o'zi tanlaydi)
            if (Util.isBlank(lot.getMos()) && !AutoPullService.WHO.equals(lot.getCreatedBy())) lot.setMos("Mos");
            lot.setCNote(d.note);
            if (lot.getSeqNo() == null) lot.setSeqNo((int) lots.nextSeq());  // avtomatik №
        } catch (Exception e) {
            lot.setName("❌ " + (e.getMessage() == null ? e.toString() : e.getMessage()));
            lot.setFetchError(e.getMessage());
            log.warn("fetch {} : {}", lot.getLink(), e.getMessage());
        }
        lot.setUpdatedBy(who);
        if (lot.getId() != null) {
            lots.save(lot);
            qtService.refreshFromSource(lot);
            descriptions.fillOneAsync(lot.getId());
        }
    }

    private void clearRow(Lot lot) {
        lot.setName(null); lot.setCNote(null); lot.setQty(null); lot.setPrice(null); lot.setTotal(null);
        lot.setEndTime(null); lot.setMos(null); lot.setDuplicateOf(null); lot.setFetchError(null);
        lot.setLink(""); lot.setLinkKey("#bosh" + lot.getId());
        // G (Buyurtmachi), J-M ataylab tozalanmaydi
    }

    /** Qatorni butunlay o'chirish */
    @Transactional
    public void delete(Long id, String who) {
        Lot lot = get(id);
        if (qts.findByLotId(id).isPresent()) throw new IllegalStateException("Bu lot Qatnashishga tayyor ro'yxatida — avval statusini o'zgartiring");
        for (Lot d : lots.findByDuplicateOf(id)) { d.setDuplicateOf(null); lots.save(d); }
        logs.log(who, lot.getList(), lot.getSeqNo(), lot.getLink(), "Qator o'chirildi", lot.getName(), "");
        lots.delete(lot);
        events.changed(lot.getList()); events.changed("Hisoblansin");
    }

    /** Qayta yuklash (platformadan) */
    @Transactional
    public Lot refetch(Long id, String who) {
        Lot lot = get(id);
        if (lot.getDuplicateOf() != null || Util.isBlank(lot.getLink())) return lot;
        fill(lot, who);
        Lot s = lots.save(lot);
        events.changed(lot.getList()); events.changed("Hisoblansin");
        return s;
    }

    /** Bo'sh qatorlarni to'ldirish: linki bor, C bo'sh/xato */
    @Transactional
    public int fillEmptyRows(String who) {
        int n = 0;
        for (String l : LISTS) for (Lot lot : lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(l)) {
            if (Util.isBlank(lot.getLink()) || lot.getDuplicateOf() != null) continue;
            if (Util.isBlank(lot.getName()) || lot.getName().startsWith("❌")) { fill(lot, who); lots.save(lot); n++; }
        }
        if (n > 0) { events.changedAll(); }
        return n;
    }

    /** Qo'lda kiritilgan takror qatorlar: belgilanganidan `seconds` soniya o'tgach avtomatik o'chadi */
    @Transactional
    public int deleteStaleDuplicates(int seconds) {
        List<Lot> old = lots.findByDuplicateOfIsNotNullAndArchivedAtIsNullAndUpdatedAtBefore(Instant.now().minusSeconds(seconds));
        Set<String> touched = new HashSet<>();
        for (Lot lot : old) {
            logs.log("avtomat", lot.getList(), null, lot.getLink(), "Qator", lot.getName(), "Takror qator avtomatik o'chirildi");
            touched.add(lot.getList());
            lots.delete(lot);
        }
        touched.forEach(events::changed);
        return old.size();
    }

    /** Takror qatorlarni o'chirish */
    @Transactional
    public int deleteDuplicates(String who) {
        int n = 0;
        for (String l : LISTS) for (Lot lot : lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(l)) {
            if (lot.getDuplicateOf() != null) { lots.delete(lot); n++; }
        }
        if (n > 0) events.changedAll();
        return n;
    }

    // ---------------- katak tahriri (C..M, N..P) ----------------
    public static final Map<String, String> COL_NAMES = Map.ofEntries(
            Map.entry("name", "Tovar nomi"), Map.entry("qty", "Soni"), Map.entry("price", "Narxi"), Map.entry("total", "Summasi"),
            Map.entry("buyer", "Buyurtmachi malumoti"), Map.entry("endTime", "Tugash vaqti"), Map.entry("mos", "Mos keladi"),
            Map.entry("broker", "Broker"), Map.entry("status", "Status"), Map.entry("ourPrice", "Bizning narx"),
            Map.entry("note", "Izoh"), Map.entry("noteUrl", "Izoh havolasi"), Map.entry("lotDesc", "Lot tavsifi"),
            Map.entry("extraO", "O"), Map.entry("extraP", "P"), Map.entry("seqNo", "№"), Map.entry("cNote", "Tovar izohi"));

    /**
     * Bitta katakni yangilash. sheet — qaysi varaqdan tahrir qilinmoqda (LOG uchun).
     * Hisoblansin'dagi tahrir ham shu yerdan o'tadi (manbaga yoziladi).
     */
    @Transactional
    public Lot updateCell(Long id, String col, Object value, String who, String sheet, boolean admin, boolean pricerLimited) {
        Lot lot = get(id);
        String v = value == null ? "" : value.toString();
        Object old;
        switch (col) {
            case "status" -> {
                if (!admin) {
                    boolean ok = pricerLimited && (v.isEmpty() || v.equals("Narxi to'g'ri kelmaydi") || v.equals("Bunaqa tovar yo'q"));
                    if (!ok) throw new SecurityException("Status — faqat rahbar o'zgartiradi");
                }
                if (!v.isEmpty() && !STATUSES.contains(v)) throw new IllegalArgumentException("Noto'g'ri status: " + v);
                old = lot.getStatus(); lot.setStatus(v.isEmpty() ? null : v);
            }
            case "mos" -> {
                if (!v.isEmpty() && !v.equals("Mos") && !v.equals("Mos emas")) throw new IllegalArgumentException("Mos / Mos emas");
                old = lot.getMos(); lot.setMos(v.isEmpty() ? null : v);
            }
            case "broker" -> { old = lot.getBroker(); lot.setBroker(v.isEmpty() ? null : v); }
            case "ourPrice" -> { old = lot.getOurPrice(); lot.setOurPrice(v.isEmpty() ? null : v); }
            case "note" -> {
                old = lot.getNote();
                // "matn https://..." -> matn + havola (az_izohFormula_)
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("https?://[^\\s\"]+").matcher(v);
                if (m.find() && Util.isBlank(lot.getNoteUrl())) {
                    lot.setNoteUrl(m.group());
                    String label = v.replace(m.group(), "").replaceAll("\\s{2,}", " ").replaceAll("[\\s:—–-]+$", "").trim();
                    lot.setNote(label.isEmpty() ? "Manba" : label);
                } else lot.setNote(v.isEmpty() ? null : v);
            }
            case "noteUrl" -> { old = lot.getNoteUrl(); lot.setNoteUrl(v.isEmpty() ? null : v); }
            case "buyer" -> { old = lot.getBuyer(); lot.setBuyer(v.isEmpty() ? null : v); }
            case "name" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getName(); lot.setName(v); }
            case "cNote" -> { old = lot.getCNote(); lot.setCNote(v); }
            case "qty" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getQty(); lot.setQty(Util.num(v)); }
            case "price" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getPrice(); lot.setPrice(Util.num(v)); }
            case "total" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getTotal(); lot.setTotal(Util.num(v)); }
            case "endTime" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getEndTime(); lot.setEndTime(Util.parseDate(v)); }
            case "seqNo" -> { if (!admin) throw new SecurityException("Faqat rahbar"); old = lot.getSeqNo(); lot.setSeqNo(v.isEmpty() ? null : Integer.parseInt(v.replaceAll("\\D", ""))); }
            case "lotDesc" -> { old = lot.getLotDesc(); lot.setLotDesc(v.isEmpty() ? null : v); if (!v.isEmpty()) lot.setLotDescUrl(null); }
            case "extraO" -> { old = lot.getExtraO(); lot.setExtraO(v); }
            case "extraP" -> { old = lot.getExtraP(); lot.setExtraP(v); }
            default -> throw new IllegalArgumentException("Noma'lum ustun: " + col);
        }
        lot.setUpdatedBy(who);
        lots.save(lot);
        if (Set.of("mos", "broker", "status", "ourPrice", "note", "noteUrl").contains(col)) {
            logs.log(who, lot.getList() + ("Hisoblansin".equals(sheet) ? " (Hisoblansin orqali)" : ""), lot.getSeqNo(), lot.getLink(), COL_NAMES.get(col), old, v);
        }
        // QT bilan bog'liq ta'sirlar
        if ("status".equals(col)) {
            if ("Hisoblandi".equals(v)) qtService.add(lot, who); else qtService.removeActive(lot.getId());
        } else {
            qtService.refreshFromSource(lot);
        }
        events.changed(lot.getList()); events.changed("Hisoblansin"); events.changed("Qatnashishga tayyor");
        return lot;
    }

    /** Statuslarni almashtirish: ro'yxatda yo'q eski statuslarni tozalash */
    @Transactional
    public int cleanStatuses() {
        int n = 0;
        for (String l : LISTS) for (Lot lot : lots.findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(l)) {
            if (!Util.isBlank(lot.getStatus()) && !STATUSES.contains(lot.getStatus().trim())) { lot.setStatus(null); lots.save(lot); n++; }
        }
        return n;
    }
}
