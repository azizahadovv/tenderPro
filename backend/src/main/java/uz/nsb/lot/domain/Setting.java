package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "setting")
@Getter @Setter
public class Setting {
    @Id
    private String key;
    private String value;
}
