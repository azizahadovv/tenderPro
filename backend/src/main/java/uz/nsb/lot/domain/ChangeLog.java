package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "change_log")
@Getter @Setter
public class ChangeLog {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Instant at = Instant.now();
    private String who;
    private String sheet;
    private Integer rowNo;
    private String link;
    private String col;
    private String oldVal;
    private String newVal;
}
