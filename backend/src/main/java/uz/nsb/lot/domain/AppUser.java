package uz.nsb.lot.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "app_user")
@Getter @Setter
public class AppUser {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String username;
    @JsonIgnore
    private String passwordHash;
    private String fullName;
    private String role;      // ADMIN | BROKER | PRICER | VIEWER
    private String brokerName;
    @JsonIgnore
    private String apiKey;
    private boolean active = true;
    private Instant createdAt = Instant.now();
}
