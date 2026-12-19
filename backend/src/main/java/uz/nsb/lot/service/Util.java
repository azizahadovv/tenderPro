package uz.nsb.lot.service;

import java.math.BigDecimal;
import java.time.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class Util {
    public static final ZoneId TZ = ZoneId.of("Asia/Tashkent");
    private Util() {}

    /** normUrl: trim + lower + oxiridagi / larsiz */
    public static String normUrl(String u) {
        if (u == null) return "";
        return u.trim().toLowerCase().replaceAll("/+$", "");
    }

    /** Dublikat kaliti: protokol (http/https), www, ?… va #… qismi, oxiridagi "/" va tinish belgilarisiz, kichik harfda */
    public static String dupKey(String u) {
        if (u == null) return "";
        return u.trim().toLowerCase().replaceFirst("^https?://", "").replaceFirst("^www\\.", "")
                .replaceAll("[?#].*$", "").replaceAll("[/,;.\\s]+$", "");
    }

    /** az_lotKey_: protokol, www, ?# siz */
    public static String lotKey(String s) {
        if (s == null) return "";
        return s.trim().toLowerCase().replaceFirst("^https?://", "").replaceFirst("^www\\.", "")
                .replaceAll("[?#].*$", "").replaceAll("/+$", "");
    }

    public static String platform(String url) {
        String u = url == null ? "" : url.toLowerCase();
        if (u.contains("xarid.uzex.uz/shop")) return "shop";
        if (u.contains("xarid.uzex.uz/auction")) return "auc";
        if (u.contains("etender.uzex.uz")) return "et";
        if (u.contains("xt-xarid.uz")) return "xt";
        if (u.contains("cooperation.uz")) return "coop";
        if (u.contains("ebirja.uz")) return "ebirja";
        return "boshqa";
    }

    public static String platformLabel(String p) {
        return switch (p) {
            case "shop" -> "xarid.uzex.uz";
            case "auc" -> "Auksion (xarid.uzex.uz)";
            case "et" -> "etender.uzex.uz";
            case "xt" -> "XT XARID (xt-xarid.uz)";
            case "coop" -> "cooperation.uz";
            case "ebirja" -> "E-Birja (ebirja.uz)";
            default -> "boshqa";
        };
    }

    public static boolean isBlank(String s) { return s == null || s.trim().isEmpty(); }
    public static String trim(String s) { return s == null ? "" : s.trim(); }

    /** "1 000 000 UZS", "5 535 000 so'm", "$1000", "225$" -> raqam (yoki null) */
    private static final Pattern NUM = Pattern.compile("-?\\d[\\d\\s\\u00a0]*(?:[.,]\\d+)?");
    public static BigDecimal num(Object v) {
        if (v == null) return null;
        if (v instanceof BigDecimal b) return b;
        if (v instanceof Number n) return new BigDecimal(n.toString());
        String s = v.toString().trim();
        if (s.isEmpty()) return null;
        Matcher m = NUM.matcher(s);
        if (!m.find()) return null;
        String t = m.group().replaceAll("[\\s\\u00a0]", "");
        // 1,5 (vergul kasr) va 1,000 (ming ajratgich) — agar vergul va nuqta ikkalasi bo'lsa vergul ming ajratgich
        if (t.contains(",") && t.contains(".")) t = t.replace(",", "");
        else if (t.contains(",")) {
            int idx = t.lastIndexOf(',');
            // 3 ta raqam keyin kelsa — ming ajratgich deb olamiz
            if (t.length() - idx - 1 == 3) t = t.replace(",", ""); else t = t.replace(',', '.');
        }
        try { return new BigDecimal(t); } catch (Exception e) { return null; }
    }

    public static double d(BigDecimal b) { return b == null ? 0 : b.doubleValue(); }

    /** Kecha/bugun 23:00 (Toshkent) — muddati o'tganlarni olib tashlash kesimi */
    public static Instant cutoff(int hour) {
        ZonedDateTime now = ZonedDateTime.now(TZ);
        ZonedDateTime cut = now.toLocalDate().atTime(hour, 0).atZone(TZ);
        if (cut.isAfter(now)) cut = cut.minusDays(1);
        return cut.toInstant();
    }

    public static LocalDate today() { return LocalDate.now(TZ); }
    public static Instant startOfDay(LocalDate d) { return d.atStartOfDay(TZ).toInstant(); }

    /** WORKDAY(d, n): shanba/yakshanbasiz */
    public static LocalDate workday(LocalDate d, int n) {
        int step = n >= 0 ? 1 : -1;
        int left = Math.abs(n);
        LocalDate x = d;
        while (left > 0) {
            x = x.plusDays(step);
            DayOfWeek w = x.getDayOfWeek();
            if (w != DayOfWeek.SATURDAY && w != DayOfWeek.SUNDAY) left--;
        }
        return x;
    }

    public static String fmtDt(Instant t) {
        if (t == null) return "";
        return java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").format(t.atZone(TZ));
    }

    /** "17.12.2026 23:31" yoki ISO -> Instant */
    private static final Pattern DMY = Pattern.compile("(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})(?:\\s+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?");
    public static Instant parseDate(String s) {
        if (isBlank(s)) return null;
        s = s.trim();
        Matcher m = DMY.matcher(s);
        if (m.find()) {
            int h = m.group(4) != null ? Integer.parseInt(m.group(4)) : 0;
            int mi = m.group(5) != null ? Integer.parseInt(m.group(5)) : 0;
            return LocalDateTime.of(Integer.parseInt(m.group(3)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(1)), h, mi)
                    .atZone(TZ).toInstant();
        }
        try { return OffsetDateTime.parse(s).toInstant(); } catch (Exception ignored) {}
        try { return LocalDateTime.parse(s).atZone(TZ).toInstant(); } catch (Exception ignored) {}
        try { return LocalDateTime.parse(s.replace(' ', 'T')).atZone(TZ).toInstant(); } catch (Exception ignored) {}
        try { return LocalDate.parse(s).atStartOfDay(TZ).toInstant(); } catch (Exception ignored) {}
        return null;
    }

    public static String s(Object o) { return o == null ? "" : o.toString(); }
}
