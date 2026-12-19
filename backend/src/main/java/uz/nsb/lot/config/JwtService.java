package uz.nsb.lot.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import uz.nsb.lot.domain.AppUser;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Service
@RequiredArgsConstructor
public class JwtService {
    private final AppProps props;

    private SecretKey key() {
        byte[] b = props.getJwtSecret().getBytes(StandardCharsets.UTF_8);
        if (b.length < 32) { byte[] x = new byte[32]; System.arraycopy(b, 0, x, 0, b.length); b = x; }
        return Keys.hmacShaKeyFor(b);
    }

    public String issue(AppUser u) {
        return Jwts.builder().subject(u.getUsername()).claim("role", u.getRole()).claim("uid", u.getId())
                .issuedAt(new Date()).expiration(new Date(System.currentTimeMillis() + props.getJwtHours() * 3600_000L))
                .signWith(key()).compact();
    }

    public Claims parse(String token) {
        return Jwts.parser().verifyWith(key()).build().parseSignedClaims(token).getPayload();
    }
}
