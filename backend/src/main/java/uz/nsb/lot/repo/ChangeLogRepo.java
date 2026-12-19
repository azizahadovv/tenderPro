package uz.nsb.lot.repo;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.ChangeLog;

import java.util.List;

public interface ChangeLogRepo extends JpaRepository<ChangeLog, Long> {
    List<ChangeLog> findAllByOrderByAtDesc(Pageable p);
}
