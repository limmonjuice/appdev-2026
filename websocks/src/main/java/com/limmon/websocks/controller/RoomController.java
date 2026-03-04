package com.limmon.websocks.controller;

import com.limmon.websocks.dto.Message;
import com.limmon.websocks.dto.RoomDto;
import com.limmon.websocks.entity.User;
import com.limmon.websocks.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/rooms")
public class RoomController {

    private final SimpMessagingTemplate messagingTemplate;
    private final UserRepository userRepository;

    // In-memory room storage
    private final Map<String, RoomDto> rooms = new ConcurrentHashMap<>();

    // Track which users are in which rooms (for online counts per room)
    private final Map<String, Set<String>> roomOnlineUsers = new ConcurrentHashMap<>();

    public RoomController(SimpMessagingTemplate messagingTemplate, UserRepository userRepository) {
        this.messagingTemplate = messagingTemplate;
        this.userRepository = userRepository;

        // Seed default "general" room
        RoomDto general = new RoomDto("general", "general", "ROOM",
                new ArrayList<>(), "system", "GENERAL");
        rooms.put("general", general);
        roomOnlineUsers.put("general", ConcurrentHashMap.newKeySet());
    }

    // ── REST: List all rooms + user's DMs ─────────────────────
    @GetMapping
    public List<RoomDto> listRooms(Principal principal) {
        String username = principal.getName();
        return rooms.values().stream()
                .filter(r ->
                        ("ROOM".equals(r.getType()) &&
                                ("general".equals(r.getId()) || r.getMembers().contains(username)))
                                || ("DM".equals(r.getType()) && r.getMembers().contains(username)))
                .map(r -> {
                    if (r.getType().equals("DM")) {
                        // Show the OTHER person's name, not yourself
                        String otherName = r.getMembers().stream()
                                .filter(m -> !m.equals(username))
                                .findFirst().orElse(r.getName());
                        return new RoomDto(r.getId(), otherName, r.getType(),
                                r.getMembers(), r.getCreatedBy(), r.getCode());
                    }
                    return r;
                })
                .collect(Collectors.toList());
    }

    // ── REST: Create a new room ───────────────────────────────
    @PostMapping
    public RoomDto createRoom(@RequestBody Map<String, String> body, Principal principal) {
        String name = body.get("name");
        if (name == null || name.trim().isEmpty()) {
            throw new IllegalArgumentException("Room name is required");
        }

        String roomId = name.toLowerCase().replaceAll("[^a-z0-9-]", "-");
        // If ID already exists, append a short random suffix
        if (rooms.containsKey(roomId)) {
            roomId = roomId + "-" + UUID.randomUUID().toString().substring(0, 4);
        }

        String code = UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
        RoomDto room = new RoomDto(roomId, name.trim(), "ROOM",
                new ArrayList<>(List.of(principal.getName())), principal.getName(), code);
        rooms.put(roomId, room);
        roomOnlineUsers.put(roomId, ConcurrentHashMap.newKeySet());

        // Broadcast room creation to all connected users
        Map<String, Object> event = new HashMap<>();
        event.put("action", "ROOM_CREATED");
        event.put("room", room);
        messagingTemplate.convertAndSend("/topic/rooms", (Object) event);

        return room;
    }

    // ── REST: Create or get a DM channel ──────────────────────
    @PostMapping("/dm/{username}")
    public RoomDto getOrCreateDm(@PathVariable String username, Principal principal) {
        String me = principal.getName();
        if (me.equals(username)) {
            throw new IllegalArgumentException("Cannot DM yourself");
        }

        // Verify recipient exists in DB
        userRepository.findByUsername(username)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + username));

        // DM ID is deterministic: sorted usernames joined with "--"
        String dmId = me.compareTo(username) < 0
                ? "dm-" + me + "--" + username
                : "dm-" + username + "--" + me;

        boolean isNew = !rooms.containsKey(dmId);

        RoomDto dm = rooms.computeIfAbsent(dmId, id -> {
            RoomDto newDm = new RoomDto(id, username, "DM",
                    new ArrayList<>(List.of(me, username)), me, null);
            roomOnlineUsers.put(id, ConcurrentHashMap.newKeySet());
            return newDm;
        });

        // Notify the recipient so they subscribe to this DM topic
        if (isNew) {
            // Send the DM room to the recipient — they'll see it in their sidebar
            // The name for the recipient should be the sender's name
            RoomDto recipientView = new RoomDto(dm.getId(), me, "DM",
                    dm.getMembers(), dm.getCreatedBy(), null);
            messagingTemplate.convertAndSendToUser(
                    username, "/queue/dm-created", recipientView);
        }

        return dm;
    }

    // ── REST: Join an existing room ───────────────────────────
    @PostMapping("/join")
    public ResponseEntity<RoomDto> joinRoomByCode(@RequestBody Map<String, String> body, Principal principal) {
        String code = Optional.ofNullable(body.get("code"))
                .map(String::trim)
                .map(s -> s.toUpperCase(Locale.ROOT))
                .orElse("");
        if (code.isEmpty()) {
            return ResponseEntity.badRequest().build();
        }

        RoomDto room = rooms.values().stream()
                .filter(r -> r.getType().equals("ROOM"))
                .filter(r -> code.equalsIgnoreCase(r.getCode()))
                .findFirst()
                .orElse(null);
        if (room == null) {
            return ResponseEntity.notFound().build();
        }
        if (!room.getMembers().contains(principal.getName())) {
            room.getMembers().add(principal.getName());
        }
        return ResponseEntity.ok(room);
    }

    // ── WebSocket: Room-scoped messaging ──────────────────────
    @MessageMapping("/room/{roomId}")
    public void handleRoomMessage(@DestinationVariable("roomId") String roomId,
            @Payload Message message,
            Principal principal) {
        String sender = principal.getName();
        message.setSender(sender);
        message.setRoomId(roomId);

        RoomDto room = rooms.get(roomId);
        if (room == null)
            return;

        // Auto-join on first message
        if (!room.getMembers().contains(sender)) {
            room.getMembers().add(sender);
        }

        // Handle different message types
        switch (message.getType() != null ? message.getType() : "CHAT") {
            case "JOIN":
                roomOnlineUsers.computeIfAbsent(roomId, k -> ConcurrentHashMap.newKeySet()).add(sender);
                message.setUsers(new ArrayList<>(roomOnlineUsers.getOrDefault(roomId, Set.of())));
                messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                break;

            case "LEAVE":
                Set<String> onlineSet = roomOnlineUsers.get(roomId);
                if (onlineSet != null)
                    onlineSet.remove(sender);
                message.setUsers(new ArrayList<>(roomOnlineUsers.getOrDefault(roomId, Set.of())));
                messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                break;

            case "TYPING":
                messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                break;

            case "REACTION":
                messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                break;

            case "READ":
                messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                break;

            default: // CHAT, FILE
                if (room.getType().equals("DM")) {
                    // Legacy path: route to single shared topic (deprecated for DMs but kept for
                    // compatibility during transition)
                    messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                } else {
                    messagingTemplate.convertAndSend("/topic/room/" + roomId, message);
                }
                break;
        }
    }

    // ── REST: Get online users for a room ─────────────────────
    @GetMapping("/{roomId}/online")
    public List<String> getOnlineUsers(@PathVariable String roomId) {
        Set<String> online = roomOnlineUsers.get(roomId);
        return online != null ? new ArrayList<>(online) : List.of();
    }

    // ── REST: List all users from database ─────────────────────
    @GetMapping("/users")
    public List<String> listAllUsers(Principal principal) {
        String me = principal.getName();
        return userRepository.findAll().stream()
                .map(User::getUsername)
                .filter(u -> !u.equals(me)) // exclude self
                .sorted()
                .collect(Collectors.toList());
    }
}
