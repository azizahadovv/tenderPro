package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.RefItem;

import java.util.List;

public interface RefItemRepo extends JpaRepository<RefItem, Integer> {
    List<RefItem> findByKindOrderBySortAsc(String kind);
    List<RefItem> findAllByOrderByKindAscSortAsc();
    boolean existsByKindAndValue(String kind, String value);
}
