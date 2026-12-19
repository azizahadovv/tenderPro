package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import uz.nsb.lot.domain.QtEntry;

import java.util.List;
import java.util.Optional;

public interface QtRepo extends JpaRepository<QtEntry, Long> {
    Optional<QtEntry> findByLotId(Long lotId);
    List<QtEntry> findByExpiredAtIsNull();
    List<QtEntry> findByExpiredAtIsNotNull();
    @Query("select q from QtEntry q where lower(coalesce(q.shartnoma,'')) = 'chiqdi'")
    List<QtEntry> chiqdi();
}
