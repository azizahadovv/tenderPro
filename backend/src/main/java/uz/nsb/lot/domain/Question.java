package uz.nsb.lot.domain;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "question")
@Getter @Setter
public class Question {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private Instant at;
    private Long lotId;
    private String link;
    private String product;
    private Instant endTime;
    private String question;
    private String answer;
    private String state;
    private Instant createdAt = Instant.now();
}
