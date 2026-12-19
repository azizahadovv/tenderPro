package uz.nsb.lot.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import uz.nsb.lot.domain.AppUser;
import uz.nsb.lot.repo.AppUserRepo;

/** Birinchi ishga tushishda admin foydalanuvchi */
@Configuration
@RequiredArgsConstructor
@Slf4j
public class Bootstrap {
    private final AppUserRepo users;
    private final PasswordEncoder enc;
    private final AppProps props;

    @Bean
    ApplicationRunner init() {
        return args -> {
            if (users.count() == 0) {
                AppUser a = new AppUser();
                a.setUsername("admin"); a.setFullName("Rahbar"); a.setRole("ADMIN");
                a.setPasswordHash(enc.encode(props.getAdminPassword()));
                users.save(a);
                log.info("Admin foydalanuvchi yaratildi: admin / {}", props.getAdminPassword());
            }
        };
    }
}
