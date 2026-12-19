package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import uz.nsb.lot.domain.Lot;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface LotRepo extends JpaRepository<Lot, Long> {

    Optional<Lot> findFirstByLinkKeyAndDuplicateOfIsNullOrderByIdAsc(String linkKey);

    List<Lot> findByListAndArchivedAtIsNullOrderByRowOrderAscIdAsc(String list);
    List<Lot> findByDuplicateOfIsNotNullAndArchivedAtIsNullAndUpdatedAtBefore(Instant t);

    @Query("select l from Lot l where l.archivedAt is null and l.duplicateOf is null and l.mos = 'Mos' " +
           "and l.endTime is not null and l.endTime >= :cutoff order by l.endTime asc, l.id asc")
    List<Lot> hisoblansin(@Param("cutoff") Instant cutoff);

    @Query("select l from Lot l where l.archivedAt is null and l.duplicateOf is null and l.link <> '' " +
           "and l.endTime is not null and l.endTime < :cutoff")
    List<Lot> expiredBefore(@Param("cutoff") Instant cutoff);

    @Query("select l from Lot l where l.archivedAt is not null order by l.archivedAt asc, l.rowOrder asc, l.id asc")
    List<Lot> arxiv();

    @Query("select l from Lot l where l.archivedAt is null and l.duplicateOf is null and l.mos = 'Mos' " +
           "and l.status = 'Hisoblandi' and l.endTime is not null")
    List<Lot> hisoblandiLots();

    @Query("select l from Lot l where l.archivedAt is null and l.duplicateOf is null and l.mos = 'Mos' " +
           "and (l.status is null or l.status = '') and l.endTime is not null and l.endTime <= :until")
    List<Lot> statusCandidates(@Param("until") Instant until);

    @Query("select l from Lot l where l.archivedAt is null and l.duplicateOf is null and l.mos = 'Mos' " +
           "and (l.lotDesc is null or l.lotDesc = '') and l.endTime is not null and l.endTime >= :cutoff order by l.endTime asc")
    List<Lot> withoutDescription(@Param("cutoff") Instant cutoff);

    @Query("select coalesce(max(l.rowOrder),0) from Lot l where l.list = :list and l.archivedAt is null")
    int maxRowOrder(@Param("list") String list);

    @Query(value = "select nextval('lot_seq_no')", nativeQuery = true)
    long nextSeq();


    List<Lot> findByDuplicateOf(Long id);

    @Query("select count(l) from Lot l where l.createdAt >= :from and l.duplicateOf is null")
    long countCreatedSince(@Param("from") Instant from);

    @Query("select coalesce(sum(l.total),0) from Lot l where l.createdAt >= :from and l.duplicateOf is null")
    java.math.BigDecimal sumCreatedSince(@Param("from") Instant from);
}
