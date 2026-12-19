package uz.nsb.lot.web;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import uz.nsb.lot.config.AppProps;
import uz.nsb.lot.service.*;

/** Apps Script triggerlari o'rnida */
@Component
@RequiredArgsConstructor
@Slf4j
public class Scheduler {
    private final AppProps props;
    private final QtService qt;
    private final ArchiveService archive;
    private final DescriptionService descriptions;
    private final LogService logs;
    private final AutoPullService autoPull;
    private final LotService lotService;

    private void run(String name, java.util.function.Supplier<String> f) {
        if (!props.isSchedulerEnabled()) return;
        try { String r = f.get(); if (r != null && !r.isBlank()) log.info("{}: {}", name, r); }
        catch (Exception e) { log.error("{}: {}", name, e.toString()); logs.sync(name, e.toString()); }
    }

    /** Har 5 daqiqa: QT sinxron (Hisoblandi → QT, boshqa → o'chadi, shartnoma sweep, muddati o'tganlar) */
    @Scheduled(cron = "30 */5 * * * *", zone = "Asia/Tashkent")
    public void qtSync() { run("qtSinxronlash", qt::sync); }

    /** Har 10 daqiqa: Qatnashilmadi avtomati */
    @Scheduled(cron = "0 */10 * * * *", zone = "Asia/Tashkent")
    public void qtAuto() { run("qtAvtoQatnashilmadi", () -> "o'zgardi: " + qt.autoQatnashilmadi()); }

    /** Har soat: arxiv + avto status */
    @Scheduled(cron = "0 2 * * * *", zone = "Asia/Tashkent")
    public void hourly() { run("arxivgaKochirish", archive::hourly); }

    /** Har 15 daqiqa: lot tavsiflari (30 soniya byudjet) */
    @Scheduled(cron = "15 */15 * * * *", zone = "Asia/Tashkent")
    public void descriptions() { run("az_fillDescriptions", () -> "tavsif: " + descriptions.fillBatch(30_000)); }

    /** Har 10 soniya: qo'lda kiritilgan takror qatorlar 30 soniyadan keyin o'chadi */
    @Scheduled(fixedDelay = 10_000, initialDelay = 30_000)
    public void duplicates() { run("takrorOchirish", () -> { int n = lotService.deleteStaleDuplicates(30); return n > 0 ? "o'chirildi: " + n : null; }); }

    /** Har 30 daqiqa: platformalardan yangi lotlarni tortish (Sozlamalarda yoqilgan bo'lsa) */
    @Scheduled(cron = "45 7,37 * * * *", zone = "Asia/Tashkent")
    public void autoPull() { run("avtoTortish", () -> autoPull.enabled() ? autoPull.run(false) : null); }
}
