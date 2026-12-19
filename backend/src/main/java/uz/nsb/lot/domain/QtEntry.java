package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "qt_entry")
@Getter @Setter
public class QtEntry {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long lotId;
    private String prixodPrice;
    private String narxBerdi;
    private BigDecimal perechPrice;
    private BigDecimal brokerPrice;
    private String qatnashildi;
    private String shartnoma;
    private String royxat;
    private BigDecimal taxminiy;
    private Integer firmId;
    private String izoh;
    private Instant expiredAt;
    private int rowOrder;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();
    private String updatedBy;
    @Column(insertable = false, updatable = false)
    private BigDecimal foydaPct;

    @PreUpdate void touch() { updatedAt = Instant.now(); }
}
