package uz.nsb.lot.fetch;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import uz.nsb.lot.service.SettingsService;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** Apps Script httpGetJson / httpPostJson: to'g'ridan-to'g'ri, bloklansa Cloudflare ko'prik orqali */
@Component
@RequiredArgsConstructor
@Slf4j
public class HttpJson {
    public static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
    private final SettingsService settings;
    private final ObjectMapper om = new ObjectMapper();
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    public static class HttpError extends RuntimeException {
        public final int code;
        public HttpError(int code, String msg) { super(msg); this.code = code; }
    }

    public JsonNode get(String endpoint, String origin) {
        return call("GET", endpoint, origin, null);
    }

    /** Faqat to'g'ridan-to'g'ri (ko'priksiz) — ko'p so'rov yuboradigan joylar uchun; xatoda HttpError */
    public JsonNode getDirect(String endpoint, String origin) {
        return direct("GET", endpoint, origin, null);
    }

    public JsonNode post(String endpoint, String origin, Object body) {
        return call("POST", endpoint, origin, body);
    }

    private JsonNode call(String method, String endpoint, String origin, Object body) {
        String mode = settings.get("fetch.mode", "auto"); // direct | proxy | auto
        String proxyUrl = settings.get("proxy.url", "");
        if ("proxy".equals(mode) && !proxyUrl.isEmpty()) return viaProxy(method, endpoint, origin, body);
        try {
            return direct(method, endpoint, origin, body);
        } catch (HttpError e) {
            if ("auto".equals(mode) && !proxyUrl.isEmpty() && (e.code == 403 || e.code == 401 || e.code == 0 || e.code >= 500)) {
                log.info("direct {} {} -> {}; ko'prik orqali", method, endpoint, e.code);
                return viaProxy(method, endpoint, origin, body);
            }
            throw e;
        }
    }

    private JsonNode direct(String method, String endpoint, String origin, Object body) {
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(40))
                    .header("Accept", "application/json")
                    .header("Accept-Language", "ru,en;q=0.9")
                    .header("Referer", origin + "/")
                    .header("Origin", origin)
                    .header("User-Agent", UA);
            if ("POST".equals(method)) {
                b.header("Content-Type", "application/json")
                 .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(body)));
            } else b.GET();
            return handle(client.send(b.build(), HttpResponse.BodyHandlers.ofString()));
        } catch (HttpError e) { throw e; }
        catch (Exception e) { throw new HttpError(0, "Ulanish xatosi: " + e.getMessage()); }
    }

    private JsonNode viaProxy(String method, String endpoint, String origin, Object body) {
        try {
            String url = settings.get("proxy.url", "")
                    + "?key=" + URLEncoder.encode(settings.get("proxy.key", ""), StandardCharsets.UTF_8)
                    + "&origin=" + URLEncoder.encode(origin, StandardCharsets.UTF_8)
                    + "&url=" + URLEncoder.encode(endpoint, StandardCharsets.UTF_8);
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(40))
                    .header("Accept", "application/json");
            if ("POST".equals(method)) {
                b.header("Content-Type", "application/json")
                 .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(body)));
            } else b.GET();
            return handle(client.send(b.build(), HttpResponse.BodyHandlers.ofString()));
        } catch (HttpError e) { throw e; }
        catch (Exception e) { throw new HttpError(0, "Ko'prik xatosi: " + e.getMessage()); }
    }

    private JsonNode handle(HttpResponse<String> res) {
        int code = res.statusCode();
        String text = res.body() == null ? "" : res.body();
        if (code == 200) {
            try { return om.readTree(text); }
            catch (Exception e) { throw new HttpError(200, "JSON emas — endpoint noto'g'ri bo'lishi mumkin"); }
        }
        String snippet = text.replaceAll("<[^>]*>", " ").replaceAll("\\s+", " ").trim();
        if (snippet.length() > 120) snippet = snippet.substring(0, 120);
        if (code == 401 || code == 403) throw new HttpError(code, "Ruxsat yo'q (" + code + ") " + snippet);
        if (code == 404) throw new HttpError(404, "Lot topilmadi (404)");
        throw new HttpError(code, "HTTP " + code + (snippet.isEmpty() ? "" : " — " + snippet));
    }
}
