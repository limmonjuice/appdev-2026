package com.limmon.websocks.controller;

import com.limmon.websocks.dto.Message;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.security.Principal;

/**
 * Handles global-level STOMP messages (typing, reactions, read receipts).
 * Room-scoped messaging is handled by RoomController.
 */
@Controller
public class ChatController {

    private final SimpMessagingTemplate messagingTemplate;

    public ChatController(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    // Legacy /app/chat endpoint — broadcasts to global topic for backwards compat
    @MessageMapping("/chat")
    @SendTo("/topic/messages")
    public Message sendMessage(@Payload Message message, Principal principal) {
        message.setSender(principal.getName());
        return message;
    }

    @MessageMapping("/chat.reaction")
    @SendTo("/topic/messages")
    public Message handleReaction(@Payload Message message, Principal principal) {
        message.setSender(principal.getName());
        return message;
    }

    @MessageMapping("/chat.read")
    @SendTo("/topic/messages")
    public Message handleRead(@Payload Message message, Principal principal) {
        message.setSender(principal.getName());
        return message;
    }
}
