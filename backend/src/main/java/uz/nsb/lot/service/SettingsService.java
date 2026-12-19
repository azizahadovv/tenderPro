package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import uz.nsb.lot.domain.Setting;
import uz.nsb.lot.repo.SettingRepo;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
public class SettingsService {
    private final SettingRepo repo;
    private final Map<String, String> cache = new ConcurrentHashMap<>();

    public String get(String key, String def) {
        String v = cache.computeIfAbsent(key, k -> repo.findById(k).map(Setting::getValue).orElse(""));
        return v.isEmpty() ? def : v;
    }
    public int getInt(String key, int def) { try { return Integer.parseInt(get(key, "").trim()); } catch (Exception e) { return def; } }
    public BigDecimal getDec(String key, String def) { try { return new BigDecimal(get(key, def).trim()); } catch (Exception e) { return new BigDecimal(def); } }

    public Map<String, String> all() {
        Map<String, String> m = new LinkedHashMap<>();
        repo.findAll().forEach(s -> m.put(s.getKey(), s.getValue()));
        return m;
    }
    public void set(String key, String value) {
        Setting s = repo.findById(key).orElseGet(() -> { Setting n = new Setting(); n.setKey(key); return n; });
        s.setValue(value);
        repo.save(s);
        cache.remove(key);
    }
    public int cutoffHour() { return getInt("cutoff.hour", 23); }
}
