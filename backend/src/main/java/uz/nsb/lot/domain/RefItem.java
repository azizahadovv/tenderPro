package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "ref_item")
@Getter @Setter
public class RefItem {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;
    private String kind;
    private String value;
    private int sort;
    private String color;
}
