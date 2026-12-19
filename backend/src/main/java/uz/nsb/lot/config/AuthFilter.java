package uz.nsb.lot.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import uz.nsb.lot.domain.AppUser;
import uz.nsb.lot.repo.AppUserRepo;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

/** Authorization: Bearer <jwt>  yoki  X-Api-Key: <kalit> (agent) */
@Component
@RequiredArgsConstructor
public class AuthFilter extends OncePerRequestFilter {
    private final JwtService jwt;
    private final AppUserRepo users;

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        Optional<AppUser> user = Optional.empty();
        String h = req.getHeader("Authorization");
        String apiKey = req.getHeader("X-Api-Key");
        if (apiKey == null) apiKey = req.getParameter("api_key");
        try {
            if (h != null && h.startsWith("Bearer ")) {
                String sub = jwt.parse(h.substring(7)).getSubject();
                user = users.findByUsername(sub).filter(AppUser::isActive);
            } else if (apiKey != null && !apiKey.isBlank()) {
                user = users.findByApiKey(apiKey).filter(AppUser::isActive);
            } else if (req.getParameter("token") != null) {
                String sub = jwt.parse(req.getParameter("token")).getSubject();
                user = users.findByUsername(sub).filter(AppUser::isActive);
            }
        } catch (Exception ignored) {}
        user.ifPresent(u -> {
            var auth = new UsernamePasswordAuthenticationToken(u, null, List.of(new SimpleGrantedAuthority("ROLE_" + u.getRole())));
            SecurityContextHolder.getContext().setAuthentication(auth);
        });
        chain.doFilter(req, res);
    }
}
