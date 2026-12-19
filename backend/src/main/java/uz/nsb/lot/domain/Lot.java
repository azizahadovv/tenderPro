package uz.nsb.lot.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "lot")
@Getter @Setter
public class Lot {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Integer seqNo;
    private String list;
    private String link;
    private String linkKey;
    private String platform = "boshqa";
    private String name;
    @JsonProperty("cNote")
    private String cNote;
    private BigDecimal qty;
    private BigDecimal price;
    private BigDecimal total;
    private String buyer;
    private Instant endTime;
    private String mos;
    private String broker;
    private String status;
    private String ourPrice;
    private String note;
    private String noteUrl;
    private String lotDesc;
    private String lotDescUrl;
    @Column(name = "extra_o")
    private String extraO;
    @Column(name = "extra_p")
    private String extraP;
    private Long duplicateOf;
    private String fetchError;
    private Instant archivedAt;
    private int rowOrder;
    private Instant createdAt = Instant.now();
    private String createdBy;
    private Instant updatedAt = Instant.now();
    private String updatedBy;

    @PreUpdate void touch() { updatedAt = Instant.now(); }
}
