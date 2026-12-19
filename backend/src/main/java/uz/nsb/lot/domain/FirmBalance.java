package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.io.Serializable;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "firm_balance")
@IdClass(FirmBalance.Pk.class)
@Getter @Setter
public class FirmBalance {
    @Id private Integer firmId;
    @Id private String platform;
    private BigDecimal freeAmt = BigDecimal.ZERO;
    private BigDecimal blocked = BigDecimal.ZERO;
    private BigDecimal totalAmt = BigDecimal.ZERO;
    private Instant updatedAt = Instant.now();

    @Getter @Setter
    public static class Pk implements Serializable {
        private Integer firmId;
        private String platform;
        public Pk() {}
        public Pk(Integer firmId, String platform) { this.firmId = firmId; this.platform = platform; }
        @Override public boolean equals(Object o) {
            return o instanceof Pk p && p.firmId.equals(firmId) && p.platform.equals(platform);
        }
        @Override public int hashCode() { return firmId.hashCode() * 31 + platform.hashCode(); }
    }
}
