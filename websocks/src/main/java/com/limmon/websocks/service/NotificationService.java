package com.limmon.websocks.service;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
public class NotificationService {

    private final SimpMessagingTemplate messagingTemplate;

    public NotificationService(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    // Push to one authenticated user by their username (from JWT subject)
    public void notifyUser(String username, String type, String message) {
        Map<String, Object> notification = Map.of(
                "type", type,
                "message", message,
                "timestamp", System.currentTimeMillis());

        messagingTemplate.convertAndSendToUser(
                username,
                "/queue/notifications",
                notification);
    }

    // Broadcast to all connected authenticated users
    public void notifyAll(String type, String message) {
        Map<String, Object> notification = Map.of(
                "type", type,
                "message", message,
                "timestamp", System.currentTimeMillis());

        messagingTemplate.convertAndSend("/topic/notifications", (Object) notification);
    }
}
