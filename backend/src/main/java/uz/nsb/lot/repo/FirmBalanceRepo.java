package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.FirmBalance;

public interface FirmBalanceRepo extends JpaRepository<FirmBalance, FirmBalance.Pk> {}
