package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "contract")
@Getter @Setter
public class Contract {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long lotId;
    private String buyer;
    private Instant endTime;
    private BigDecimal amount;
    private String state;
    private String note;
    private int rowOrder;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();
    @PreUpdate void touch() { updatedAt = Instant.now(); }
}
