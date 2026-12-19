package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.config.CurrentUser;
import uz.nsb.lot.config.JwtService;
import uz.nsb.lot.domain.AppUser;
import uz.nsb.lot.repo.AppUserRepo;

import java.util.Map;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AuthController {
    private final AppUserRepo users;
    private final PasswordEncoder enc;
    private final JwtService jwt;

    @GetMapping("/health") public Map<String, Object> health() { return Map.of("ok", true, "time", java.time.Instant.now()); }

    @PostMapping("/auth/login")
    public Map<String, Object> login(@RequestBody Map<String, String> b) {
        AppUser u = users.findByUsername(b.getOrDefault("username", "").trim()).filter(AppUser::isActive)
                .filter(x -> enc.matches(b.getOrDefault("password", ""), x.getPasswordHash()))
                .orElseThrow(() -> new SecurityException("Login yoki parol noto'g'ri"));
        return Map.of("token", jwt.issue(u), "user", u);
    }

    @GetMapping("/auth/me") public AppUser me() { return CurrentUser.get(); }

    @PostMapping("/auth/password")
    public Map<String, Object> password(@RequestBody Map<String, String> b) {
        AppUser u = users.findById(CurrentUser.get().getId()).orElseThrow();
        if (!enc.matches(b.getOrDefault("old", ""), u.getPasswordHash())) throw new SecurityException("Eski parol noto'g'ri");
        u.setPasswordHash(enc.encode(b.get("new")));
        users.save(u);
        return Map.of("ok", true);
    }
}
