package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "firm")
@Getter @Setter
public class Firm {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;
    private String name;
    private String stir;
    private int sort;
    private boolean active = true;
}
