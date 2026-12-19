package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.nsb.lot.domain.Contract;
import uz.nsb.lot.domain.Lot;
import uz.nsb.lot.domain.QtEntry;
import uz.nsb.lot.repo.ContractRepo;
import uz.nsb.lot.repo.LotRepo;
import uz.nsb.lot.repo.QtRepo;

import java.util.*;

/** CHiqgan shartnoma holati — Kod.gs shartnomagaQoshish / shartnomaSweep_ */
@Service
@RequiredArgsConstructor
public class ContractService {
    private final ContractRepo repo;
    private final QtRepo qts;
    private final LotRepo lots;
    private final LogService logs;
    private final Events events;

    public record Row(Contract c, Lot lot) {}

    public List<Row> all() {
        List<Contract> cs = repo.findAll(org.springframework.data.domain.Sort.by("rowOrder", "id"));
        Map<Long, Lot> lm = new HashMap<>();
        lots.findAllById(cs.stream().map(Contract::getLotId).toList()).forEach(l -> lm.put(l.getId(), l));
        List<Row> out = new ArrayList<>();
        for (Contract c : cs) { Lot l = lm.get(c.getLotId()); if (l != null) out.add(new Row(c, l)); }
        return out;
    }

    /** QT'da O="chiqdi" → shartnoma qatori (bor bo'lsa buyurtmachi/tugash yangilanadi) */
    @Transactional
    public Contract addFromQt(Lot lot) {
        Contract c = repo.findByLotId(lot.getId()).orElseGet(() -> { Contract n = new Contract(); n.setLotId(lot.getId()); return n; });
        c.setBuyer(lot.getBuyer());
        c.setEndTime(lot.getEndTime());
        Contract s = repo.save(c);
        events.changed("CHiqgan shartnoma holati");
        return s;
    }

    /** Har 5 daqiqa: barcha "chiqdi" lotlar shartnoma ro'yxatida bo'lishi shart */
    @Transactional
    public int sweep() {
        int n = 0;
        for (QtEntry q : qts.chiqdi()) {
            if (repo.findByLotId(q.getLotId()).isPresent()) continue;
            lots.findById(q.getLotId()).ifPresent(this::addFromQt);
            n++;
        }
        return n;
    }

    @Transactional
    public Contract updateCell(Long id, String col, Object value, String who) {
        Contract c = repo.findById(id).orElseThrow(() -> new NoSuchElementException("Shartnoma topilmadi"));
        Lot lot = lots.findById(c.getLotId()).orElse(null);
        String v = value == null ? "" : value.toString().trim();
        Object old;
        switch (col) {
            case "amount" -> { old = c.getAmount(); c.setAmount(v.isEmpty() ? null : Util.num(v)); }
            case "state" -> {
                if (!v.isEmpty() && !v.equals("Bajarilgan") && !v.equals("Bajarilmagan")) throw new IllegalArgumentException("Bajarilgan / Bajarilmagan");
                old = c.getState(); c.setState(v.isEmpty() ? null : v);
            }
            case "note" -> { old = c.getNote(); c.setNote(v.isEmpty() ? null : v); }
            case "buyer" -> { old = c.getBuyer(); c.setBuyer(v.isEmpty() ? null : v); }
            case "endTime" -> { old = c.getEndTime(); c.setEndTime(Util.parseDate(v)); }
            default -> throw new IllegalArgumentException("Noma'lum ustun: " + col);
        }
        repo.save(c);
        logs.log(who, "CHiqgan shartnoma holati", lot == null ? null : lot.getSeqNo(), lot == null ? "" : lot.getLink(), col, old, v);
        events.changed("CHiqgan shartnoma holati");
        return c;
    }

    @Transactional
    public void delete(Long id) { repo.deleteById(id); events.changed("CHiqgan shartnoma holati"); }
}
