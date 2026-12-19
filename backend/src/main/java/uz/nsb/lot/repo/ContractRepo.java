package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.Contract;

import java.util.Optional;

public interface ContractRepo extends JpaRepository<Contract, Long> {
    Optional<Contract> findByLotId(Long lotId);
}
