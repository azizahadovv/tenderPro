package uz.nsb.lot.repo;

import org.springframework.data.jpa.repository.JpaRepository;
import uz.nsb.lot.domain.Setting;

public interface SettingRepo extends JpaRepository<Setting, String> {}
