package com.limmon.websocks.controller;

import com.limmon.websocks.dto.Message;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.util.ArrayList;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Controller
public class ChatController {

    private final SimpMessagingTemplate messagingTemplate;

    // Server-side source of truth for who is online
    private final Set<String> onlineUsers = ConcurrentHashMap.newKeySet();

    public ChatController(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    @MessageMapping("/chat")
    public void handleMessage(Message message) {

        if ("JOIN".equals(message.getType())) {
            onlineUsers.add(message.getSender());
            // Broadcast the regular JOIN message first
            messagingTemplate.convertAndSend("/topic/channel1", message);
            // Then broadcast the authoritative user list
            broadcastUserList();
            return;
        }

        if ("LEAVE".equals(message.getType())) {
            onlineUsers.remove(message.getSender());
            // Broadcast the LEAVE message first
            messagingTemplate.convertAndSend("/topic/channel1", message);
            // Then broadcast the updated user list
            broadcastUserList();
            return;
        }

        // All other types (CHAT, FILE, TYPING) — re-broadcast as-is
        messagingTemplate.convertAndSend("/topic/channel1", message);
    }

    private void broadcastUserList() {
        Message listMsg = new Message();
        listMsg.setType("USER_LIST");
        listMsg.setUsers(new ArrayList<>(onlineUsers));
        messagingTemplate.convertAndSend("/topic/channel1", listMsg);
    }
}
