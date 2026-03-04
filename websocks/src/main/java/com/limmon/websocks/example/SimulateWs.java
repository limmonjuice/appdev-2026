package com.limmon.websocks.example;

import java.util.Scanner;

import org.springframework.boot.CommandLineRunner;
import com.limmon.websocks.dto.Message;
import org.springframework.stereotype.Component;
import org.springframework.messaging.simp.SimpMessagingTemplate;

@Component
public class SimulateWs implements CommandLineRunner {
    private final SimpMessagingTemplate messagingTemplate;

    public SimulateWs(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }
    @Override
    public void run(String... args) {
        Scanner sc = new Scanner(System.in);
        System.out.println("Web Socket Simulator**************");
        System.out.println("Type a message and press Enter to send....");

        while (sc.hasNextLine()) {
            String input = sc.nextLine().
            trim();
            if (input.isBlank()) 
                continue;

            Message msg = new Message(input, "SERVER");

            messagingTemplate.convertAndSend("/topic/channel1", msg);
            System.out.println("******** server sent a message " + input);
            
        }
    }
    
}
