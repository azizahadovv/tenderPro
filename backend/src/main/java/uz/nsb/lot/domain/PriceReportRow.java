package uz.nsb.lot.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "price_report_row")
@Getter @Setter
public class PriceReportRow {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY) @JoinColumn(name = "report_id") @JsonIgnore
    private PriceReport report;
    private int pos;
    private String no;
    private String product;
    private String qty;
    private String unitPrice;
    private String total;
    private String sourceText;
    private String sourceUrl;
    private String descr;
    @Column(name = "is_total")
    private boolean totalRow;
}
