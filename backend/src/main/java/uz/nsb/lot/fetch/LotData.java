package uz.nsb.lot.fetch;

import java.math.BigDecimal;
import java.time.Instant;

/** fetchLot natijasi: C..H + Izoh (C katak izohi) */
public class LotData {
    public String name = "";
    public BigDecimal qty;
    public BigDecimal price;
    public BigDecimal total;
    public String buyer = "";
    public Instant endTime;
    public String note = "";
}
