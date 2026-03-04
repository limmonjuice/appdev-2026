package com.limmon.websocks.controller;

import com.limmon.websocks.dto.Message;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
public class DirectMessageController {

    private final SimpMessagingTemplate messagingTemplate;

    public DirectMessageController(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    @MessageMapping("/private")
    public void handleDirectMessage(@Payload Message message, Principal principal) {
        // Stamp sender from the JWT principal — client cannot spoof this
        String sender = principal.getName();
        message.setSender(sender);

        String recipient = message.getRecipient();

        if (recipient == null || recipient.trim().isEmpty()) {
            return; // Invalid DM
        }

        // Determine deterministic DM roomId
        String dmId = sender.compareTo(recipient) < 0
                ? "dm-" + sender + "--" + recipient
                : "dm-" + recipient + "--" + sender;
        message.setRoomId(dmId);

        // Deliver to recipient
        messagingTemplate.convertAndSendToUser(
                recipient,
                "/queue/messages",
                message);

        // Echo back to sender so they see their own message
        messagingTemplate.convertAndSendToUser(
                sender,
                "/queue/messages",
                message);
    }
}
