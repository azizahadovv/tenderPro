package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.domain.QtEntry;
import uz.nsb.lot.service.ContractService;
import uz.nsb.lot.service.QtService;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class QtController {
    private final QtService qt;
    private final ContractService contracts;

    private Map<String, Object> flat(QtService.Row r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.qt().getId()); m.put("lotId", r.lot().getId());
        m.put("seqNo", r.lot().getSeqNo()); m.put("link", r.lot().getLink()); m.put("name", r.lot().getName()); m.put("cNote", r.lot().getCNote());
        m.put("qty", r.lot().getQty()); m.put("price", r.lot().getPrice()); m.put("total", r.lot().getTotal());
        m.put("buyer", r.lot().getBuyer()); m.put("endTime", r.lot().getEndTime());
        m.put("prixodPrice", r.qt().getPrixodPrice()); m.put("narxBerdi", r.qt().getNarxBerdi());
        m.put("perechPrice", r.qt().getPerechPrice()); m.put("brokerPrice", r.qt().getBrokerPrice()); m.put("foydaPct", r.qt().getFoydaPct());
        m.put("qatnashildi", r.qt().getQatnashildi()); m.put("shartnoma", r.qt().getShartnoma()); m.put("royxat", r.qt().getRoyxat());
        m.put("taxminiy", r.qt().getTaxminiy()); m.put("zalog", r.zalog()); m.put("winProb", r.winProb()); m.put("firmId", r.qt().getFirmId());
        m.put("izoh", r.qt().getIzoh()); m.put("expiredAt", r.qt().getExpiredAt());
        m.put("status", r.lot().getStatus()); m.put("ourPrice", r.lot().getOurPrice()); m.put("lotNote", r.lot().getNote()); m.put("lotNoteUrl", r.lot().getNoteUrl());
        m.put("lotDesc", r.lot().getLotDesc()); m.put("platform", r.lot().getPlatform());
        return m;
    }

    @GetMapping("/qt") public List<Map<String, Object>> active() { return qt.active().stream().map(this::flat).toList(); }
    @GetMapping("/qt/expired") public List<Map<String, Object>> expired() { return qt.expired().stream().map(this::flat).toList(); }

    @PatchMapping("/qt/{id}")
    public Map<String, Object> cell(@PathVariable Long id, @RequestBody Map<String, Object> b) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        QtEntry q = qt.updateCell(id, String.valueOf(b.get("col")), b.get("value"), CurrentUser.name());
        return Map.of("ok", true, "id", q.getId());
    }
    @PatchMapping("/qt")
    public Map<String, Object> cells(@RequestBody List<Map<String, Object>> items) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        int n = 0; StringBuilder err = new StringBuilder();
        for (Map<String, Object> b : items) {
            try { qt.updateCell(Long.valueOf(String.valueOf(b.get("id"))), String.valueOf(b.get("col")), b.get("value"), CurrentUser.name()); n++; }
            catch (Exception e) { err.append(e.getMessage()).append("; "); }
        }
        return Map.of("ok", n, "errors", err.toString());
    }
    @PostMapping("/qt/{id}/restore") public Map<String, Object> restore(@PathVariable Long id) { qt.restore(id); return Map.of("ok", true); }
    @PostMapping("/qt/sync") public Map<String, Object> sync() { return Map.of("msg", qt.sync()); }

    // ---- shartnomalar ----
    @GetMapping("/contracts")
    public List<Map<String, Object>> contracts() {
        return contracts.all().stream().map(r -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.c().getId()); m.put("lotId", r.lot().getId()); m.put("seqNo", r.lot().getSeqNo()); m.put("link", r.lot().getLink());
            m.put("name", r.lot().getName()); m.put("buyer", r.c().getBuyer()); m.put("endTime", r.c().getEndTime());
            m.put("amount", r.c().getAmount()); m.put("state", r.c().getState()); m.put("note", r.c().getNote());
            return m;
        }).toList();
    }
    @PatchMapping("/contracts/{id}")
    public Map<String, Object> contractCell(@PathVariable Long id, @RequestBody Map<String, Object> b) {
        if (!CurrentUser.canEdit()) throw new SecurityException("Faqat ko'rish huquqi");
        contracts.updateCell(id, String.valueOf(b.get("col")), b.get("value"), CurrentUser.name());
        return Map.of("ok", true);
    }
    @DeleteMapping("/contracts/{id}") public Map<String, Object> delContract(@PathVariable Long id) { if (!CurrentUser.isAdmin()) throw new SecurityException("Faqat rahbar"); contracts.delete(id); return Map.of("ok", true); }
}
