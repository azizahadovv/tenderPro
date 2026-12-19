package uz.nsb.lot.repo;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.SyncLog;

import java.time.Instant;
import java.util.List;

public interface SyncLogRepo extends JpaRepository<SyncLog, Long> {
    List<SyncLog> findAllByOrderByAtDesc(Pageable p);
    long countByAtAfter(Instant t);
}
