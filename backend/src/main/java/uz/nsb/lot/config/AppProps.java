package uz.nsb.lot.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app")
@Getter @Setter
public class AppProps {
    private String jwtSecret;
    private int jwtHours = 240;
    private String tz = "Asia/Tashkent";
    private String adminPassword = "admin123";
    private boolean schedulerEnabled = true;
}
