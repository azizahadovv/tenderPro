package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.Firm;

import java.util.List;
import java.util.Optional;

public interface FirmRepo extends JpaRepository<Firm, Integer> {
    List<Firm> findByActiveTrueOrderBySortAsc();
    Optional<Firm> findByName(String name);
}
