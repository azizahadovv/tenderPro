package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.domain.*;
import uz.nsb.lot.repo.*;
import uz.nsb.lot.service.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

/** Savollar, Hisobot-in-price, LOG, Sozlamalar, firmalar, balanslar, vositalar */
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class MiscController {
    private final QuestionRepo questions;
    private final PriceReportRepo reports;
    private final ChangeLogRepo changeLogs;
    private final SyncLogRepo syncLogs;
    private final RefItemRepo refs;
    private final FirmRepo firms;
    private final FirmBalanceRepo balances;
    private final LotRepo lots;
    private final SettingsService settings;
    private final LotService lotService;
    private final ArchiveService archive;
    private final QtService qt;
    private final DescriptionService descriptions;
    private final Events events;
    private final AutoPullService autoPull;

    private void needEdit() { if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi"); }

    // ---- ma'lumotnomalar ----
    @GetMapping("/refs")
    public Map<String, Object> refs() {
        Map<String, List<String>> m = new LinkedHashMap<>();
        for (RefItem r : refs.findAllByOrderByKindAscSortAsc()) m.computeIfAbsent(r.getKind(), k -> new ArrayList<>()).add(r.getValue());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("lists", m);
        out.put("firms", firms.findByActiveTrueOrderBySortAsc());
        out.put("colors", Map.of("d1", settings.get("color.d1", "#EA9999"), "d2", settings.get("color.d2", "#B6D7A8"), "d3", settings.get("color.d3", "#6AA84F"),
                "d4", settings.get("color.d4", "#38761D"), "expired", settings.get("color.expired", "#B7B7B7"), "h1", settings.get("color.h1", "#CC0000"), "dup", settings.get("color.dup", "#F8D7DA")));
        out.put("cutoffHour", settings.cutoffHour());
        return out;
    }

    // ---- Savollar ----
    @GetMapping("/questions") public List<Question> questions() { return questions.findAllByOrderByIdAsc(); }
    @PostMapping("/questions")
    public Question addQuestion(@RequestBody Question q) {
        needEdit();
        if (q.getAt() == null) q.setAt(Instant.now());
        if (q.getLotId() == null && !Util.isBlank(q.getLink())) lots.findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(Util.dupKey(q.getLink())).ifPresent(l -> {
            q.setLotId(l.getId()); if (Util.isBlank(q.getProduct())) q.setProduct(l.getName()); if (q.getEndTime() == null) q.setEndTime(l.getEndTime()); });
        Question s = questions.save(q); events.changed("Savollar"); return s;
    }
    @PatchMapping("/questions/{id}")
    public Question qcell(@PathVariable Long id, @RequestBody Map<String, Object> b) {
        needEdit();
        Question q = questions.findById(id).orElseThrow();
        String v = Util.s(b.get("value"));
        switch (String.valueOf(b.get("col"))) {
            case "answer" -> q.setAnswer(v); case "state" -> q.setState(v); case "question" -> q.setQuestion(v);
            case "product" -> q.setProduct(v); case "link" -> q.setLink(v); case "at" -> q.setAt(Util.parseDate(v)); case "endTime" -> q.setEndTime(Util.parseDate(v));
            default -> throw new IllegalArgumentException("Noma'lum ustun");
        }
        Question s = questions.save(q); events.changed("Savollar"); return s;
    }
    @DeleteMapping("/questions/{id}") public Map<String, Object> delQ(@PathVariable Long id) { needEdit(); questions.deleteById(id); events.changed("Savollar"); return Map.of("ok", true); }

    // ---- Hisobot-in-price ----
    @GetMapping("/price-reports") public List<PriceReport> priceReports() { return reports.findAllByOrderBySortAscIdAsc(); }
    @GetMapping("/price-reports/by-lot/{lotId}") public List<PriceReport> byLot(@PathVariable Long lotId) { return reports.findByLotId(lotId); }
    @PostMapping("/price-reports")
    @org.springframework.transaction.annotation.Transactional
    public PriceReport savePriceReport(@RequestBody PriceReport r) {
        needEdit();
        if (r.getLotId() == null && !Util.isBlank(r.getLink())) lots.findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(Util.dupKey(r.getLink())).ifPresent(l -> r.setLotId(l.getId()));
        if (r.getId() != null) {
            // Bitta tranzaksiyada: eski qatorlar o'chadi va yangilari yoziladi — o'rtada xato bo'lsa hech narsa yo'qolmaydi
            PriceReport ex = reports.findById(r.getId()).orElseThrow();
            ex.setTitle(r.getTitle()); ex.setLink(r.getLink()); ex.setLotId(r.getLotId());
            List<PriceReportRow> in = new ArrayList<>(r.getRows());
            ex.getRows().clear();
            reports.saveAndFlush(ex);
            int i = 0;
            for (PriceReportRow row : in) { row.setId(null); row.setReport(ex); row.setPos(i++); ex.getRows().add(row); }
            PriceReport s = reports.saveAndFlush(ex); events.changed("Hisobot-in-price"); return s;
        }
        r.setCreatedBy(CurrentUser.name());
        int i = 0; for (PriceReportRow row : r.getRows()) { row.setId(null); row.setReport(r); row.setPos(i++); }
        if (r.getSort() == 0) r.setSort((int) reports.count() + 1);
        PriceReport s = reports.save(r); events.changed("Hisobot-in-price"); return s;
    }
    @DeleteMapping("/price-reports/{id}") public Map<String, Object> delPr(@PathVariable Long id) { needEdit(); reports.deleteById(id); events.changed("Hisobot-in-price"); return Map.of("ok", true); }

    // ---- LOG ----
    @GetMapping("/log") public List<ChangeLog> log(@RequestParam(defaultValue = "500") int limit) { return changeLogs.findAllByOrderByAtDesc(PageRequest.of(0, Math.min(limit, 5000))); }
    @GetMapping("/sync-log") public List<SyncLog> syncLog(@RequestParam(defaultValue = "300") int limit) { return syncLogs.findAllByOrderByAtDesc(PageRequest.of(0, Math.min(limit, 2000))); }

    // ---- Firma balanslari (Zalog varag'i o'rnida) ----
    @GetMapping("/balances") public List<FirmBalance> balances() { return balances.findAll(); }
    @PutMapping("/balances")
    public FirmBalance setBalance(@RequestBody Map<String, Object> b) {
        if (!CurrentUser.isAdmin()) throw new SecurityException("Faqat rahbar");
        FirmBalance.Pk pk = new FirmBalance.Pk(Integer.valueOf(String.valueOf(b.get("firmId"))), String.valueOf(b.get("platform")));
        FirmBalance fb = balances.findById(pk).orElseGet(() -> { FirmBalance n = new FirmBalance(); n.setFirmId(pk.getFirmId()); n.setPlatform(pk.getPlatform()); return n; });
        if (b.containsKey("free")) fb.setFreeAmt(Optional.ofNullable(Util.num(b.get("free"))).orElse(BigDecimal.ZERO));
        if (b.containsKey("blocked")) fb.setBlocked(Optional.ofNullable(Util.num(b.get("blocked"))).orElse(BigDecimal.ZERO));
        fb.setTotalAmt(fb.getFreeAmt().add(fb.getBlocked()));
        fb.setUpdatedAt(Instant.now());
        return balances.save(fb);
    }

    // ---- Vositalar (Lot vositalari menyusi) ----
    @PostMapping("/tools/{name}")
    public Map<String, Object> tool(@PathVariable String name) {
        if (!CurrentUser.isAdmin()) throw new SecurityException("Faqat rahbar");
        String msg = switch (name) {
            case "fill-empty" -> "To'ldirildi: " + lotService.fillEmptyRows(CurrentUser.name());
            case "delete-duplicates" -> "Takror qator olib tashlandi: " + lotService.deleteDuplicates(CurrentUser.name());
            case "archive" -> archive.hourly();
            case "status-auto" -> "Avtomatik Hisoblanmadi: " + archive.statusAuto();
            case "qt-sync" -> qt.sync();
            case "qt-expired" -> "QT muddati o'tganlar: " + qt.moveExpired();
            case "qt-auto" -> "Qatnashilmadi avtomati: " + qt.autoQatnashilmadi();
            case "descriptions" -> "Tavsif to'ldirildi: " + descriptions.fillBatch(120_000);
            case "auto-pull" -> autoPull.run(false);
            case "auto-pull-dry" -> autoPull.run(true);
            case "clean-statuses" -> "Eski status tozalandi: " + lotService.cleanStatuses();
            default -> throw new IllegalArgumentException("Noma'lum vosita: " + name);
        };
        events.changedAll();
        return Map.of("msg", msg);
    }
}
