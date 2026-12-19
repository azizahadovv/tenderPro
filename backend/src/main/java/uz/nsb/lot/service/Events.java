package uz.nsb.lot.service;

import lombok.RequiredArgsConstructor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;

/** WebSocket orqali "varaq o'zgardi" xabari — ochiq oynalar yangilanadi */
@Service
@RequiredArgsConstructor
public class Events {
    private final SimpMessagingTemplate ws;

    public void changed(String sheet) {
        try { ws.convertAndSend("/topic/sheet", Map.of("sheet", sheet, "at", System.currentTimeMillis())); }
        catch (Exception ignored) {}
    }
    public void changedAll() { changed("*"); }
}
