package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.PriceReport;

import java.util.List;
import java.util.Optional;

/** rows — LAZY; open-in-view o'chiq, shuning uchun JSON'ga yozishdan oldin birga yuklanadi (aks holda 500: LazyInitializationException) */
public interface PriceReportRepo extends JpaRepository<PriceReport, Long> {
    @EntityGraph(attributePaths = "rows") List<PriceReport> findAllByOrderBySortAscIdAsc();
    @EntityGraph(attributePaths = "rows") List<PriceReport> findByLotId(Long lotId);
    @Override @EntityGraph(attributePaths = "rows") Optional<PriceReport> findById(Long id);
}
