package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "price_report")
@Getter @Setter
public class PriceReport {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Long lotId;
    private String link;
    private String title;
    private int sort;
    private Instant createdAt = Instant.now();
    private String createdBy;

    @OneToMany(mappedBy = "report", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("pos")
    private List<PriceReportRow> rows = new ArrayList<>();
}
