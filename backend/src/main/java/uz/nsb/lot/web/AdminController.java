package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.domain.AppUser;
import uz.nsb.lot.domain.Firm;
import uz.nsb.lot.domain.RefItem;
import uz.nsb.lot.repo.AppUserRepo;
import uz.nsb.lot.repo.FirmRepo;
import uz.nsb.lot.repo.RefItemRepo;
import uz.nsb.lot.service.Events;
import uz.nsb.lot.service.SettingsService;

import java.util.*;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {
    private final AppUserRepo users;
    private final PasswordEncoder enc;
    private final SettingsService settings;
    private final RefItemRepo refs;
    private final FirmRepo firms;
    private final JdbcTemplate jdbc;
    private final Events events;

    /** Qiymatlari kodda (avtomatlar, hisobotlar) qat'iy yozilgan ro'yxatlar — nomini o'zgartirib bo'lmaydi */
    private static final Set<String> FIXED_KINDS = Set.of("STATUS", "MOS", "QATNASHILDI", "SHARTNOMA", "SH_HOLAT");

    @GetMapping("/users") public List<AppUser> users() { return users.findAll(); }

    @PostMapping("/users")
    public AppUser save(@RequestBody Map<String, Object> b) {
        AppUser u = b.get("id") == null ? new AppUser() : users.findById(Long.valueOf(String.valueOf(b.get("id")))).orElseThrow();
        if (b.containsKey("username")) u.setUsername(String.valueOf(b.get("username")).trim());
        if (b.containsKey("fullName")) u.setFullName(String.valueOf(b.get("fullName")));
        if (b.containsKey("role")) u.setRole(String.valueOf(b.get("role")));
        if (b.containsKey("brokerName")) u.setBrokerName((String) b.get("brokerName"));
        if (b.containsKey("active")) u.setActive(Boolean.parseBoolean(String.valueOf(b.get("active"))));
        if (b.get("password") != null && !String.valueOf(b.get("password")).isBlank()) u.setPasswordHash(enc.encode(String.valueOf(b.get("password"))));
        if (u.getPasswordHash() == null) throw new IllegalArgumentException("Parol kiriting");
        return users.save(u);
    }

    /** Agent uchun API kalit yaratish */
    @PostMapping("/users/{id}/api-key")
    public Map<String, Object> apiKey(@PathVariable Long id) {
        AppUser u = users.findById(id).orElseThrow();
        String key = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        u.setApiKey(key); users.save(u);
        return Map.of("apiKey", key);
    }

    @GetMapping("/settings") public Map<String, String> settings() { return settings.all(); }
    @PutMapping("/settings") public Map<String, Object> setSettings(@RequestBody Map<String, String> b) { b.forEach((k, v) -> { if (!"autopull.shop.last_id".equals(k)) settings.set(k, v); }); return Map.of("ok", true); }

    @GetMapping("/refs") public List<RefItem> refs() { return refs.findAllByOrderByKindAscSortAsc(); }
    /** Ro'yxat elementi: yangi qo'shish yoki nomini o'zgartirish. Nom o'zgarsa eski yozuvlarga ham tarqaladi. */
    @PostMapping("/refs")
    @Transactional
    public RefItem saveRef(@RequestBody RefItem r) {
        String nv = r.getValue() == null ? "" : r.getValue().trim();
        if (nv.isEmpty()) throw new IllegalArgumentException("Qiymat bo'sh bo'lmasin");
        if (r.getId() == null) {
            if (refs.existsByKindAndValue(r.getKind(), nv)) throw new IllegalArgumentException("Bu qiymat ro'yxatda bor: " + nv);
            r.setValue(nv);
            RefItem saved = refs.save(r);
            events.changedAll();
            return saved;
        }
        RefItem cur = refs.findById(r.getId()).orElseThrow();
        String kind = cur.getKind(), ov = cur.getValue();
        if (!nv.equals(ov)) {
            if (FIXED_KINDS.contains(kind)) throw new IllegalArgumentException("«" + ov + "» — tizim qiymati: avtomatlar va hisobotlar shu nomga bog'langan, nomini o'zgartirib bo'lmaydi");
            if (refs.existsByKindAndValue(kind, nv)) throw new IllegalArgumentException("Bu qiymat ro'yxatda bor: " + nv);
            if ("BROKER".equals(kind)) {
                jdbc.update("UPDATE lot SET broker = ? WHERE broker = ?", nv, ov);
                jdbc.update("UPDATE qt_entry SET narx_berdi = ? WHERE narx_berdi = ?", nv, ov);
                jdbc.update("UPDATE app_user SET broker_name = ? WHERE broker_name = ?", nv, ov);
            }
            cur.setValue(nv);
        }
        cur.setSort(r.getSort());
        cur.setColor(r.getColor());
        RefItem saved = refs.save(cur);
        events.changedAll();
        return saved;
    }
    @DeleteMapping("/refs/{id}") public Map<String, Object> delRef(@PathVariable Integer id) { refs.deleteById(id); return Map.of("ok", true); }

    @GetMapping("/firms") public List<Firm> firms() { return firms.findAll(); }
    @PostMapping("/firms") public Firm saveFirm(@RequestBody Firm f) { return firms.save(f); }
}
