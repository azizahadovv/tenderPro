package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import uz.nsb.lot.domain.ChangeLog;
import uz.nsb.lot.domain.SyncLog;
import uz.nsb.lot.repo.ChangeLogRepo;
import uz.nsb.lot.repo.SyncLogRepo;

@Service
@RequiredArgsConstructor
public class LogService {
    private final ChangeLogRepo repo;
    private final SyncLogRepo syncRepo;

    public void log(String who, String sheet, Integer row, String link, String col, Object oldV, Object newV) {
        String o = Util.s(oldV), n = Util.s(newV);
        if (o.equals(n)) return;
        ChangeLog c = new ChangeLog();
        c.setWho(who == null ? "tasdiqlanmadi" : who);
        c.setSheet(sheet); c.setRowNo(row); c.setLink(link); c.setCol(col);
        c.setOldVal(o); c.setNewVal(n);
        repo.save(c);
    }

    public void sync(String func, String msg) {
        SyncLog s = new SyncLog(); s.setFunc(func); s.setMsg(msg == null ? "" : msg.length() > 1000 ? msg.substring(0, 1000) : msg);
        syncRepo.save(s);
    }
}
