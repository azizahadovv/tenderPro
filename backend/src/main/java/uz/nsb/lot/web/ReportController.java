package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;
import uz.nsb.lot.report.ReportService;

import java.time.LocalDate;
import java.util.Map;

@RestController
@RequestMapping("/api/reports")
@RequiredArgsConstructor
public class ReportController {
    private final ReportService reports;

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day) { return reports.dashboard(day); }

    @GetMapping("/daily")
    public Map<String, Object> daily(@RequestParam(defaultValue = "Bugun") String mode,
                                     @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                     @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                     @RequestParam(defaultValue = "Hammasi") String holat,
                                     @RequestParam(defaultValue = "Hammasi") String qatnashish,
                                     @RequestParam(defaultValue = "Hammasi") String natija) {
        return reports.daily(mode, from, to, holat, qatnashish, natija);
    }

    @GetMapping("/zalog") public Map<String, Object> zalog() { return reports.zalog(); }
    @GetMapping("/legacy") public Map<String, Object> legacy() { return reports.legacyDashboard(); }
}
