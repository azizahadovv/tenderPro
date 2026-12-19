package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.Question;

import java.util.List;

public interface QuestionRepo extends JpaRepository<Question, Long> {
    List<Question> findAllByOrderByIdAsc();
    long countByStateNotOrStateIsNull(String state);
}
